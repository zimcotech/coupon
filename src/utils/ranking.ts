import { Brand, Deal } from '../types';

export interface RankedBrand extends Brand {
  liveDealsCount: number;
  liveClicks: number;
  liveViews: number;
  popularityScore: number;
  computedRank: number;
}

export interface RankedDeal extends Deal {
  dailyClicks: number;
  trendingScore: number;
  computedTrendingRank: number;
}

/**
 * Returns today's UTC date string (YYYY-MM-DD) matching Postgres (NOW() AT TIME ZONE 'UTC')::DATE
 */
export function getTodayUtcDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Returns today's effective daily click count for a deal, resetting cleanly to 0 on a new UTC day.
 */
export function getEffectiveDailyClicks(deal: Deal): number {
  const today = getTodayUtcDateString();
  if (!deal.dailyClicksDate || deal.dailyClicksDate === today) {
    return Math.max(0, Number(deal.dailyClicks || 0));
  }
  return 0;
}

/**
 * Calculates a composite trending_score matching the PostgreSQL
 * `public.compute_deal_trending_score(...)` formula:
 * - Today's daily clicks (weighted heavily: 25x) for real-time velocity
 * - Lifetime clicks (4x) + views (0.35x)
 * - Click-through efficiency bonus (up to +200)
 * - Recency decay based on verifiedTimestamp
 * - Verification success bonus, urgency bonus, editorial trending flag, and discount strength
 */
export function calculateDealTrendingScore(deal: Deal): number {
  const now = Date.now();
  const ts = deal.verifiedTimestamp || now;
  const ageHours = Math.max(1, (now - ts) / (1000 * 60 * 60));

  const dailyClicks = getEffectiveDailyClicks(deal);
  const totalClicks = Math.max(0, Number(deal.clicks || 0));
  const views = Math.max(0, Number(deal.views || 0));

  const dailyVelocityScore = dailyClicks * 25;
  const engagementScore = totalClicks * 4 + views * 0.35;
  const ctrBonus =
    views > 0 ? Math.min(200, (totalClicks / Math.max(1, views)) * 300) : 0;
  const recencyBoost = 550 / Math.pow(ageHours + 2, 0.65);
  const successBonus = Math.max(0, ((deal.successRate ?? 95) - 50) * 2);
  const urgencyBonus = deal.isLimitedTime ? 45 : 0;
  const editorialTrendingBonus = deal.isTrending ? 120 : 0;
  const discountBonus = (deal.discountPercent || 0) * 0.8;

  return Math.round(
    dailyVelocityScore +
      engagementScore +
      ctrBonus +
      recencyBoost +
      successBonus +
      urgencyBonus +
      editorialTrendingBonus +
      discountBonus
  );
}

/**
 * Ranks deals by trending_score in real time:
 * 1. Explicit trendingRank (if set > 0, ascending: 1, 2, 3...)
 * 2. Live composite trendingScore (descending) factoring daily clicks & engagement
 * 3. Newest verifiedTimestamp as tiebreaker
 *
 * When `includeNonTrending` is true (default), all deals are eligible to trend
 * dynamically as daily clicks grow, while admin-pinned `isTrending` deals keep a boost.
 */
export function rankTrendingDeals(
  deals: Deal[],
  includeNonTrending = true
): RankedDeal[] {
  const filtered = includeNonTrending
    ? deals
    : deals.filter((d) => Boolean(d.isTrending) || getEffectiveDailyClicks(d) > 0);

  const withScores = filtered.map((deal) => {
    const computedScore = calculateDealTrendingScore(deal);
    const effectiveDaily = getEffectiveDailyClicks(deal);
    // Prefer fresh local computation whenever clicks exist, or fall back to DB trendingScore if higher/equal
    const trendingScore =
      deal.trendingScore !== undefined && deal.dailyClicksDate === getTodayUtcDateString()
        ? Math.max(computedScore, Number(deal.trendingScore || 0))
        : computedScore;

    return {
      ...deal,
      dailyClicks: effectiveDaily,
      trendingScore,
      computedTrendingRank: 0,
    };
  });

  withScores.sort((a, b) => {
    const rankA = a.trendingRank && a.trendingRank > 0 ? a.trendingRank : Number.MAX_SAFE_INTEGER;
    const rankB = b.trendingRank && b.trendingRank > 0 ? b.trendingRank : Number.MAX_SAFE_INTEGER;

    if (rankA !== rankB) {
      return rankA - rankB;
    }

    if (b.trendingScore !== a.trendingScore) {
      return b.trendingScore - a.trendingScore;
    }

    if (b.dailyClicks !== a.dailyClicks) {
      return b.dailyClicks - a.dailyClicks;
    }

    return (b.verifiedTimestamp || 0) - (a.verifiedTimestamp || 0);
  });

  return withScores.map((item, index) => ({
    ...item,
    computedTrendingRank: index + 1,
  }));
}

/**
 * Calculates a composite popularity score for a brand combining:
 * - Admin Popular Brand boost
 * - Aggregated live clicks & views across all active deals for that brand
 * - Active verified deal count & discount strength
 */
export function calculateBrandPopularityScore(
  brand: Brand,
  deals: Deal[]
): {
  liveDealsCount: number;
  liveClicks: number;
  liveViews: number;
  popularityScore: number;
} {
  const brandDeals = deals.filter((d) => d.brandSlug === brand.slug);
  const liveDealsCount = brandDeals.length > 0 ? brandDeals.length : brand.activeDealsCount || 0;
  const aggregatedClicks = brandDeals.reduce((sum, d) => sum + (d.clicks || 0), 0);
  const aggregatedViews = brandDeals.reduce((sum, d) => sum + (d.views || 0), 0);

  const liveClicks = Math.max(aggregatedClicks, brand.totalClicks || 0);
  const liveViews = aggregatedViews;

  const maxDiscount = brandDeals.reduce(
    (max, d) => Math.max(max, d.discountPercent || 0),
    0
  );

  const popularBoost = brand.isPopular ? 10000 : 0;
  const organicScore =
    liveClicks * 5 +
    liveViews * 0.5 +
    liveDealsCount * 40 +
    maxDiscount * 1.5;

  return {
    liveDealsCount,
    liveClicks,
    liveViews,
    popularityScore: Math.round(popularBoost + organicScore),
  };
}

/**
 * Ranks brands for Popular Brands sections & Brand Directory:
 * 1. Pinned Popular Brands (`isPopular` + `popularityRank > 0`) sorted ascending by `popularityRank`
 * 2. Marked Popular Brands (`isPopular === true`) sorted by `popularityScore` descending
 * 3. Remaining brands sorted organically by live engagement (`popularityScore`) descending
 */
export function rankPopularBrands(brands: Brand[], deals: Deal[]): RankedBrand[] {
  const withScores = brands.map((brand) => {
    const metrics = calculateBrandPopularityScore(brand, deals);
    return {
      ...brand,
      ...metrics,
      computedRank: 0,
    };
  });

  withScores.sort((a, b) => {
    const aPinned = Boolean(a.isPopular) && (a.popularityRank || 0) > 0;
    const bPinned = Boolean(b.isPopular) && (b.popularityRank || 0) > 0;

    if (aPinned && bPinned) {
      const rankDiff = (a.popularityRank || 0) - (b.popularityRank || 0);
      if (rankDiff !== 0) return rankDiff;
    } else if (aPinned !== bPinned) {
      return aPinned ? -1 : 1;
    }

    if (Boolean(a.isPopular) !== Boolean(b.isPopular)) {
      return a.isPopular ? -1 : 1;
    }

    if (b.popularityScore !== a.popularityScore) {
      return b.popularityScore - a.popularityScore;
    }

    return a.name.localeCompare(b.name);
  });

  return withScores.map((item, index) => ({
    ...item,
    computedRank: index + 1,
  }));
}
