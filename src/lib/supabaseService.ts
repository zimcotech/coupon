import { supabase, SUPABASE_URL, SUPABASE_REST_URL, getOrCreateClientId } from './supabase';
import {
  Deal,
  Brand,
  Category,
  PerkItem,
  BlogArticle,
  TopBannerConfig,
  FeaturedItemConfig,
  SeoConfigMap,
} from '../types';
import {
  calculateDealTrendingScore,
  getEffectiveDailyClicks,
  getTodayUtcDateString,
} from '../utils/ranking';
import { formatVerifiedAgo, normalizeTimestampMs } from '../utils/time';

// ============================================================================
// TYPES FOR SUPABASE DIAGNOSTICS & SUBMISSIONS
// ============================================================================

export interface SupabaseTableHealth {
  table: string;
  exists: boolean;
  rowCount: number;
  error?: string;
}

export interface SupabaseStatusReport {
  connected: boolean;
  projectUrl: string;
  restUrl: string;
  allTablesReady: boolean;
  tables: SupabaseTableHealth[];
  checkedAt: string;
}

export interface ContactSubmissionRecord {
  id?: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  status?: string;
  created_at?: string;
}

export interface NewsletterSubscriberRecord {
  id?: number;
  email: string;
  source?: string;
  created_at?: string;
}

export interface DealSubmissionRecord {
  id?: number;
  brand_name: string;
  title: string;
  value_badge: string;
  code: string;
  category_slug: string;
  official_url: string;
  short_description: string;
  contact_email?: string;
  deal_id?: string;
  status?: string;
  created_at?: string;
}

// ============================================================================
// ROW MAPPERS (POSTGRES SNAKE_CASE <-> TYPESCRIPT CAMELCASE)
// ============================================================================

function dealToRow(deal: Deal, includeExtendedTrendingColumns = true) {
  const dailyClicks = getEffectiveDailyClicks(deal);
  const dailyClicksDate = getTodayUtcDateString();
  const trendingScore = calculateDealTrendingScore({
    ...deal,
    dailyClicks,
    dailyClicksDate,
  });

  const verifiedTimestamp = normalizeTimestampMs(deal.verifiedTimestamp);
  const verifiedAgo = formatVerifiedAgo(verifiedTimestamp, deal.verifiedAgo);

  const enrichedRaw: Deal = {
    ...deal,
    verifiedTimestamp,
    verifiedAgo,
    dailyClicks,
    dailyClicksDate,
    trendingScore,
  };

  const baseRow: Record<string, any> = {
    id: deal.id,
    slug: deal.slug,
    brand_slug: deal.brandSlug,
    brand_name: deal.brandName,
    brand_initials: deal.brandInitials || '',
    brand_color: deal.brandColor || 'bg-blue-600',
    logo_url: deal.logoUrl || '',
    category_slug: deal.categorySlug,
    category_name: deal.categoryName,
    deal_type: deal.dealType,
    value_badge: deal.valueBadge,
    discount_percent: deal.discountPercent ?? 0,
    has_free_trial: Boolean(deal.hasFreeTrial),
    title: deal.title,
    short_description: deal.shortDescription || '',
    code: deal.code || '',
    is_code_required: deal.isCodeRequired !== false,
    verified_ago: verifiedAgo,
    verified_timestamp: verifiedTimestamp,
    views: deal.views ?? 0,
    clicks: deal.clicks ?? 0,
    is_trending: Boolean(deal.isTrending),
    is_new_arrival: Boolean(deal.isNewArrival),
    is_limited_time: Boolean(deal.isLimitedTime),
    is_black_friday: Boolean(deal.isBlackFriday),
    extra_deals_count: deal.extraDealsCount ?? 0,
    expires_at: deal.expiresAt || 'Ongoing',
    official_url: deal.officialUrl,
    success_rate: deal.successRate ?? 100,
    eligibility: Array.isArray(deal.eligibility) ? deal.eligibility : [],
    redemption_steps: Array.isArray(deal.redemptionSteps) ? deal.redemptionSteps : [],
    raw_data: enrichedRaw,
    updated_at: new Date().toISOString(),
  };

  if (includeExtendedTrendingColumns) {
    baseRow.daily_clicks = dailyClicks;
    baseRow.daily_clicks_date = dailyClicksDate;
    baseRow.trending_score = trendingScore;
    baseRow.trending_rank = deal.trendingRank ?? null;
  }

  return baseRow;
}

export function rowToDeal(row: any): Deal {
  const raw = row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {};
  const today = getTodayUtcDateString();
  const rowDateRaw = row.daily_clicks_date ?? raw.dailyClicksDate;
  const normalizedDate = rowDateRaw ? String(rowDateRaw).slice(0, 10) : today;
  const rawDailyClicks = Number(row.daily_clicks ?? raw.dailyClicks ?? 0);
  const dailyClicks = normalizedDate === today ? rawDailyClicks : 0;
  const verifiedTimestamp = normalizeTimestampMs(
    row.verified_timestamp,
    raw.verifiedTimestamp,
    row.created_at,
    row.updated_at
  );
  const verifiedAgo = formatVerifiedAgo(
    verifiedTimestamp,
    row.verified_ago ?? raw.verifiedAgo
  );

  const deal: Deal = {
    ...raw,
    id: row.id ?? raw.id,
    slug: row.slug ?? raw.slug,
    brandSlug: row.brand_slug ?? raw.brandSlug ?? '',
    brandName: row.brand_name ?? raw.brandName ?? '',
    brandInitials: row.brand_initials ?? raw.brandInitials ?? '',
    brandColor: row.brand_color ?? raw.brandColor ?? 'bg-blue-600',
    logoUrl: row.logo_url ?? raw.logoUrl ?? '',
    categorySlug: row.category_slug ?? raw.categorySlug ?? '',
    categoryName: row.category_name ?? raw.categoryName ?? '',
    dealType: (row.deal_type ?? raw.dealType ?? 'Promo Codes') as Deal['dealType'],
    valueBadge: row.value_badge ?? raw.valueBadge ?? '',
    discountPercent: Number(row.discount_percent ?? raw.discountPercent ?? 0),
    hasFreeTrial: Boolean(row.has_free_trial ?? raw.hasFreeTrial ?? false),
    title: row.title ?? raw.title ?? '',
    shortDescription: row.short_description ?? raw.shortDescription ?? '',
    code: row.code ?? raw.code ?? '',
    isCodeRequired: row.is_code_required ?? raw.isCodeRequired ?? true,
    verifiedAgo,
    verifiedTimestamp,
    views: Number(row.views ?? raw.views ?? 0),
    clicks: Number(row.clicks ?? raw.clicks ?? 0),
    dailyClicks,
    dailyClicksDate: today,
    isTrending: Boolean(row.is_trending ?? raw.isTrending ?? false),
    trendingRank:
      row.trending_rank !== undefined && row.trending_rank !== null
        ? Number(row.trending_rank)
        : raw.trendingRank
        ? Number(raw.trendingRank)
        : undefined,
    isNewArrival: Boolean(row.is_new_arrival ?? raw.isNewArrival ?? false),
    isLimitedTime: Boolean(row.is_limited_time ?? raw.isLimitedTime ?? false),
    isBlackFriday: Boolean(row.is_black_friday ?? raw.isBlackFriday ?? false),
    extraDealsCount: Number(row.extra_deals_count ?? raw.extraDealsCount ?? 0),
    expiresAt: row.expires_at ?? raw.expiresAt ?? '',
    officialUrl: row.official_url ?? raw.officialUrl ?? '',
    successRate: Number(row.success_rate ?? raw.successRate ?? 100),
    eligibility: Array.isArray(row.eligibility)
      ? row.eligibility
      : Array.isArray(raw.eligibility)
      ? raw.eligibility
      : [],
    redemptionSteps: Array.isArray(row.redemption_steps)
      ? row.redemption_steps
      : Array.isArray(raw.redemptionSteps)
      ? raw.redemptionSteps
      : [],
  };

  // Recompute or preserve DB trending_score synced to today's UTC date
  const dbScore = row.trending_score ?? raw.trendingScore;
  deal.trendingScore =
    normalizedDate === today && dbScore !== undefined && dbScore !== null
      ? Number(dbScore)
      : calculateDealTrendingScore(deal);

  return deal;
}

function brandToRow(brand: Brand) {
  return {
    slug: brand.slug,
    name: brand.name,
    initials: brand.initials || '',
    color_class: brand.colorClass || 'bg-blue-600 text-white',
    logo_url: brand.logoUrl || '',
    category_slug: brand.categorySlug || '',
    category_name: brand.categoryName || '',
    tagline: brand.shortDescription || '',
    description: brand.longDescription || '',
    official_url: brand.officialUrl || '',
    active_deals_count: brand.activeDealsCount ?? 0,
    is_verified_partner: true,
    raw_data: brand,
    updated_at: new Date().toISOString(),
  };
}

function rowToBrand(row: any): Brand {
  const raw = row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {};
  return {
    ...raw,
    slug: row.slug ?? raw.slug,
    name: row.name ?? raw.name,
    initials: row.initials ?? raw.initials ?? '',
    colorClass: row.color_class ?? raw.colorClass ?? 'bg-blue-600 text-white',
    logoUrl: row.logo_url ?? raw.logoUrl ?? '',
    categorySlug: row.category_slug ?? raw.categorySlug ?? '',
    categoryName: row.category_name ?? raw.categoryName ?? '',
    shortDescription: row.tagline ?? raw.shortDescription ?? '',
    longDescription: row.description ?? raw.longDescription ?? '',
    officialUrl: row.official_url ?? raw.officialUrl ?? '',
    activeDealsCount: Number(row.active_deals_count ?? raw.activeDealsCount ?? 0),
    totalClicks: Number(raw.totalClicks ?? 0),
    isPopular: Boolean(raw.isPopular ?? false),
    popularityRank: raw.popularityRank ? Number(raw.popularityRank) : undefined,
    bestDiscount: raw.bestDiscount ?? '',
    rating: raw.rating ?? '',
    foundedYear: Number(raw.foundedYear ?? new Date().getFullYear()),
    headquarters: raw.headquarters ?? '',
    targetAudience: raw.targetAudience ?? '',
    supportEmail: raw.supportEmail ?? '',
    expiredDeals: Array.isArray(raw.expiredDeals) ? raw.expiredDeals : [],
    pricingTiers: Array.isArray(raw.pricingTiers) ? raw.pricingTiers : [],
    faqs: Array.isArray(raw.faqs) ? raw.faqs : [],
    competitorSlugs: Array.isArray(raw.competitorSlugs) ? raw.competitorSlugs : [],
  };
}

function categoryToRow(cat: Category) {
  return {
    slug: cat.slug,
    name: cat.name,
    description: cat.description || '',
    icon_name: cat.iconName || 'Bot',
    active_deals_count: cat.activeDealsCount ?? 0,
    popular_brands: Array.isArray(cat.topBrandSlugs) ? cat.topBrandSlugs : [],
    raw_data: cat,
    updated_at: new Date().toISOString(),
  };
}

function rowToCategory(row: any): Category {
  const raw = row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {};
  return {
    ...raw,
    slug: row.slug ?? raw.slug,
    name: row.name ?? raw.name,
    description: row.description ?? raw.description ?? '',
    curatedEditorial: raw.curatedEditorial ?? row.description ?? '',
    iconName: (row.icon_name ?? raw.iconName ?? 'Bot') as Category['iconName'],
    activeDealsCount: Number(row.active_deals_count ?? raw.activeDealsCount ?? 0),
    topBrandSlugs: Array.isArray(row.popular_brands)
      ? row.popular_brands
      : Array.isArray(raw.topBrandSlugs)
      ? raw.topBrandSlugs
      : [],
  };
}

function perkToRow(perk: PerkItem) {
  return {
    id: perk.id,
    brand_slug: perk.brandSlug,
    brand_name: perk.brandName,
    brand_initials: perk.brandInitials || '',
    brand_color: perk.brandColor || 'bg-blue-600 text-white',
    logo_url: perk.logoUrl || '',
    program_type: perk.programType || 'startup',
    program_title: perk.programTitle,
    max_value: perk.maxValue,
    description: perk.description || '',
    eligibility_criteria: perk.eligibilityCriteria || '',
    verification_method: perk.verificationMethod || '',
    deal_slug: perk.dealSlug || '',
    raw_data: perk,
    updated_at: new Date().toISOString(),
  };
}

function rowToPerk(row: any): PerkItem {
  const raw = row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {};
  return {
    ...raw,
    id: row.id ?? raw.id,
    brandSlug: row.brand_slug ?? raw.brandSlug ?? '',
    brandName: row.brand_name ?? raw.brandName ?? '',
    brandInitials: row.brand_initials ?? raw.brandInitials ?? '',
    brandColor: row.brand_color ?? raw.brandColor ?? 'bg-blue-600 text-white',
    logoUrl: row.logo_url ?? raw.logoUrl ?? '',
    programType: (row.program_type ?? raw.programType ?? 'startup') as 'startup' | 'student',
    programTitle: row.program_title ?? raw.programTitle ?? '',
    maxValue: row.max_value ?? raw.maxValue ?? '',
    description: row.description ?? raw.description ?? '',
    eligibilityCriteria: row.eligibility_criteria ?? raw.eligibilityCriteria ?? '',
    verificationMethod: row.verification_method ?? raw.verificationMethod ?? '',
    dealSlug: row.deal_slug ?? raw.dealSlug ?? '',
  };
}

function articleToRow(article: BlogArticle) {
  return {
    slug: article.slug,
    title: article.title,
    excerpt: article.excerpt || '',
    category: article.category || 'General',
    reading_time: article.readingTime || '5 min read',
    publish_date: article.publishDate || '',
    author_name: article.authorName || '',
    author_role: article.authorRole || '',
    author_initials: article.authorInitials || '',
    author_avatar: article.authorAvatar || '',
    is_featured: Boolean(article.isFeatured),
    meta_title: article.metaTitle || '',
    meta_description: article.metaDescription || '',
    meta_image: article.metaImage || '',
    cover_image: article.coverImage || '',
    tags: Array.isArray(article.tags) ? article.tags : [],
    content: article.content || '',
    key_takeaways: Array.isArray(article.keyTakeaways) ? article.keyTakeaways : [],
    sections: Array.isArray(article.sections) ? article.sections : [],
    related_deal_slugs: Array.isArray(article.relatedDealSlugs) ? article.relatedDealSlugs : [],
    raw_data: article,
    updated_at: new Date().toISOString(),
  };
}

function rowToArticle(row: any): BlogArticle {
  const raw = row.raw_data && typeof row.raw_data === 'object' ? row.raw_data : {};
  return {
    ...raw,
    slug: row.slug ?? raw.slug,
    title: row.title ?? raw.title ?? '',
    excerpt: row.excerpt ?? raw.excerpt ?? '',
    category: row.category ?? raw.category ?? 'General',
    readingTime: row.reading_time ?? raw.readingTime ?? '',
    publishDate: row.publish_date ?? raw.publishDate ?? '',
    authorName: row.author_name ?? raw.authorName ?? '',
    authorRole: row.author_role ?? raw.authorRole ?? '',
    authorInitials: row.author_initials ?? raw.authorInitials ?? '',
    authorAvatar: row.author_avatar ?? raw.authorAvatar ?? undefined,
    isFeatured: Boolean(row.is_featured ?? raw.isFeatured ?? false),
    metaTitle: row.meta_title || raw.metaTitle || undefined,
    metaDescription: row.meta_description || raw.metaDescription || undefined,
    metaImage: row.meta_image || raw.metaImage || undefined,
    coverImage: row.cover_image || raw.coverImage || undefined,
    tags: Array.isArray(row.tags) ? row.tags : Array.isArray(raw.tags) ? raw.tags : [],
    content: row.content ?? raw.content ?? undefined,
    keyTakeaways: Array.isArray(row.key_takeaways)
      ? row.key_takeaways
      : Array.isArray(raw.keyTakeaways)
      ? raw.keyTakeaways
      : [],
    sections: Array.isArray(row.sections)
      ? row.sections
      : Array.isArray(raw.sections)
      ? raw.sections
      : [],
    relatedDealSlugs: Array.isArray(row.related_deal_slugs)
      ? row.related_deal_slugs
      : Array.isArray(raw.relatedDealSlugs)
      ? raw.relatedDealSlugs
      : [],
  };
}

// ============================================================================
// CORE SUPABASE CRUD OPERATIONS
// ============================================================================

export async function upsertDealToSupabase(deal: Deal): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('deals')
      .upsert(dealToRow(deal, true), { onConflict: 'id' });
    if (!error) return true;
    // Fallback if trending_score/daily_clicks columns have not been migrated on the remote DB yet
    const { error: fallbackErr } = await supabase
      .from('deals')
      .upsert(dealToRow(deal, false), { onConflict: 'id' });
    return !fallbackErr;
  } catch {
    return false;
  }
}

export async function deleteDealFromSupabase(dealId: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('deals').delete().eq('id', dealId);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Records a daily click atomically in Supabase via `record_deal_daily_click` RPC
 * (which increments `daily_clicks`, `clicks`, `views`, logs to `deal_daily_clicks`,
 * and triggers `trending_score` recomputation), falling back gracefully to direct update.
 */
export async function incrementDealEngagementInSupabase(deal: Deal): Promise<Deal | null> {
  const today = getTodayUtcDateString();
  const computedTrendingScore = calculateDealTrendingScore(deal);
  const enrichedDeal: Deal = {
    ...deal,
    dailyClicks: getEffectiveDailyClicks(deal),
    dailyClicksDate: today,
    trendingScore: computedTrendingScore,
  };

  try {
    // 1. Primary path: atomic Postgres RPC with server-side date rollover + trending_score calculation
    const { data: rpcData, error: rpcError } = await supabase.rpc('record_deal_daily_click', {
      p_deal_id: deal.id,
    });

    if (!rpcError && rpcData) {
      return rowToDeal(rpcData);
    }

    // 2. Fallback path if RPC is not yet created on Supabase: update extended columns + raw_data
    const { data: updatedRow, error: colError } = await supabase
      .from('deals')
      .update({
        clicks: enrichedDeal.clicks,
        views: enrichedDeal.views,
        daily_clicks: enrichedDeal.dailyClicks,
        daily_clicks_date: today,
        trending_score: computedTrendingScore,
        raw_data: enrichedDeal,
        updated_at: new Date().toISOString(),
      })
      .eq('id', deal.id)
      .select()
      .maybeSingle();

    if (!colError && updatedRow) {
      return rowToDeal(updatedRow);
    }

    // 3. Final fallback if only base schema columns exist
    const { data: baseRow, error: baseErr } = await supabase
      .from('deals')
      .update({
        clicks: enrichedDeal.clicks,
        views: enrichedDeal.views,
        raw_data: enrichedDeal,
        updated_at: new Date().toISOString(),
      })
      .eq('id', deal.id)
      .select()
      .maybeSingle();

    return !baseErr && baseRow ? rowToDeal(baseRow) : enrichedDeal;
  } catch {
    return enrichedDeal;
  }
}

export async function upsertBrandToSupabase(brand: Brand): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('brands')
      .upsert(brandToRow(brand), { onConflict: 'slug' });
    return !error;
  } catch {
    return false;
  }
}

export async function deleteBrandFromSupabase(brandSlug: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('brands').delete().eq('slug', brandSlug);
    return !error;
  } catch {
    return false;
  }
}

export const DEFAULT_TAXONOMY_CATEGORIES: Category[] = [
  {
    slug: 'ai-tools',
    name: 'AI Tools',
    iconName: 'Bot',
    description: 'AI assistants, LLM APIs, code copilots, video & image generators, and creative AI tools.',
    curatedEditorial: 'Verified credits, student pro upgrades, and API discounts across leading AI tools.',
    activeDealsCount: 0,
    topBrandSlugs: [],
  },
  {
    slug: 'cloud-hosting',
    name: 'Cloud & Hosting',
    iconName: 'Cloud',
    description: 'Cloud compute credits, VPS infrastructure, managed databases, and serverless hosting.',
    curatedEditorial: 'Infrastructure grants, GPU compute trials, and hosting discounts for engineering teams.',
    activeDealsCount: 0,
    topBrandSlugs: [],
  },
  {
    slug: 'dev-tools',
    name: 'Developer Tools',
    iconName: 'Terminal',
    description: 'IDEs, code editors, CI/CD pipelines, monitoring, testing, and API tooling.',
    curatedEditorial: 'Promotional codes and team credits for modern software development workflows.',
    activeDealsCount: 0,
    topBrandSlugs: [],
  },
  {
    slug: 'design-creative',
    name: 'Design & Creative',
    iconName: 'Palette',
    description: 'UI/UX design platforms, prototyping suites, vector tools, and creative media software.',
    curatedEditorial: 'Exclusive creative suite discounts, free pro workspaces, and student licenses.',
    activeDealsCount: 0,
    topBrandSlugs: [],
  },
  {
    slug: 'productivity',
    name: 'Productivity',
    iconName: 'TrendingUp',
    description: 'Workspaces, note-taking apps, project trackers, email clients, and automation suites.',
    curatedEditorial: 'Save on daily team operating systems, documentation hubs, and async collaboration.',
    activeDealsCount: 0,
    topBrandSlugs: [],
  },
  {
    slug: 'student-startup',
    name: 'Student & Startup Packs',
    iconName: 'Zap',
    description: 'Verified educational freebies, GitHub Student packs, and startup cloud grant credits.',
    curatedEditorial: 'Free developer licenses and founder credit bundles backed by verification.',
    activeDealsCount: 0,
    topBrandSlugs: [],
  },
  {
    slug: 'security-vpn',
    name: 'Security & VPN',
    iconName: 'Shield',
    description: 'Password managers, VPN services, zero-trust networking, and identity security.',
    curatedEditorial: 'Discounts on personal and organizational security tools.',
    activeDealsCount: 0,
    topBrandSlugs: [],
  },
  {
    slug: 'data-analytics',
    name: 'Data & Analytics',
    iconName: 'Database',
    description: 'Product analytics, data warehouses, BI dashboards, and SQL/vector data platforms.',
    curatedEditorial: 'Startup data credits and discounted analytics tiers.',
    activeDealsCount: 0,
    topBrandSlugs: [],
  },
];

export async function upsertCategoryToSupabase(cat: Category): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('categories')
      .upsert(categoryToRow(cat), { onConflict: 'slug' });
    return !error;
  } catch {
    return false;
  }
}

export async function deleteCategoryFromSupabase(categorySlug: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('categories').delete().eq('slug', categorySlug);
    return !error;
  } catch {
    return false;
  }
}

export async function restoreDefaultCategoriesInSupabase(): Promise<Category[]> {
  try {
    await supabase
      .from('categories')
      .upsert(DEFAULT_TAXONOMY_CATEGORIES.map(categoryToRow), { onConflict: 'slug' });
    await upsertSiteSettingToSupabase('categories_initialized', true);
  } catch {
    // Ignore errors cleanly
  }
  return DEFAULT_TAXONOMY_CATEGORIES;
}

export async function upsertPerkToSupabase(perk: PerkItem): Promise<boolean> {
  try {
    const { error } = await supabase.from('packs').upsert(perkToRow(perk), { onConflict: 'id' });
    return !error;
  } catch {
    return false;
  }
}

export async function upsertArticleToSupabase(
  article: BlogArticle,
  originalSlug?: string
): Promise<boolean> {
  try {
    if (originalSlug && originalSlug !== article.slug) {
      await supabase.from('blog_articles').delete().eq('slug', originalSlug);
    }
    const { error } = await supabase
      .from('blog_articles')
      .upsert(articleToRow(article), { onConflict: 'slug' });
    return !error;
  } catch {
    return false;
  }
}

export async function deleteArticleFromSupabase(articleSlug: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('blog_articles').delete().eq('slug', articleSlug);
    return !error;
  } catch {
    return false;
  }
}

export async function upsertSiteSettingToSupabase(key: string, value: any): Promise<boolean> {
  try {
    const { error } = await supabase.from('site_settings').upsert(
      {
        key,
        value,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
    return !error;
  } catch {
    return false;
  }
}

// ============================================================================
// USER ENGAGEMENT: SAVED DEALS, NEWSLETTER, CONTACT, DEAL SUBMISSIONS
// ============================================================================

export async function fetchSavedDealsFromSupabase(): Promise<string[]> {
  try {
    const clientId = getOrCreateClientId();
    const { data, error } = await supabase
      .from('saved_deals')
      .select('deal_ids')
      .eq('client_id', clientId)
      .maybeSingle();

    if (error || !data) return [];
    return Array.isArray(data.deal_ids) ? data.deal_ids : [];
  } catch {
    return [];
  }
}

export async function syncSavedDealsToSupabase(dealIds: string[]): Promise<boolean> {
  try {
    const clientId = getOrCreateClientId();
    const { error } = await supabase.from('saved_deals').upsert(
      {
        client_id: clientId,
        deal_ids: dealIds,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'client_id' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function subscribeNewsletterInSupabase(
  email: string,
  source: string = 'website'
): Promise<boolean> {
  try {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return false;
    const { error } = await supabase.from('newsletter_subscribers').upsert(
      {
        email: cleanEmail,
        source,
      },
      { onConflict: 'email' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function submitContactMessageToSupabase(
  payload: ContactSubmissionRecord
): Promise<boolean> {
  try {
    const { error } = await supabase.from('contact_messages').insert({
      name: payload.name.trim(),
      email: payload.email.trim(),
      subject: payload.subject || 'General',
      message: payload.message.trim(),
      status: 'new',
    });
    return !error;
  } catch {
    return false;
  }
}

export async function submitCommunityDealToSupabase(
  payload: DealSubmissionRecord
): Promise<boolean> {
  try {
    const { error } = await supabase.from('deal_submissions').insert({
      brand_name: payload.brand_name,
      title: payload.title,
      value_badge: payload.value_badge,
      code: payload.code,
      category_slug: payload.category_slug,
      official_url: payload.official_url,
      short_description: payload.short_description,
      contact_email: payload.contact_email || '',
      deal_id: payload.deal_id || '',
      status: 'approved',
    });
    return !error;
  } catch {
    return false;
  }
}

export async function fetchAdminSubmissionsFromSupabase(): Promise<{
  contacts: ContactSubmissionRecord[];
  subscribers: NewsletterSubscriberRecord[];
  dealSubmissions: DealSubmissionRecord[];
}> {
  const [contactsRes, subscribersRes, submissionsRes] = await Promise.all([
    supabase.from('contact_messages').select('*').order('created_at', { ascending: false }).limit(50),
    supabase
      .from('newsletter_subscribers')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),
    supabase.from('deal_submissions').select('*').order('created_at', { ascending: false }).limit(50),
  ]);

  return {
    contacts: Array.isArray(contactsRes.data) ? contactsRes.data : [],
    subscribers: Array.isArray(subscribersRes.data) ? subscribersRes.data : [],
    dealSubmissions: Array.isArray(submissionsRes.data) ? submissionsRes.data : [],
  };
}

// ============================================================================
// FULL WEBSITE HYDRATION & DATABASE SYNC
// ============================================================================

export interface HydratedSiteData {
  deals: Deal[];
  brands: Brand[];
  categories: Category[];
  perks: PerkItem[];
  articles: BlogArticle[];
  topBanner?: TopBannerConfig;
  featuredItems: FeaturedItemConfig[];
  searchWords: string[];
  seoConfigs: SeoConfigMap;
  tablesReady: boolean;
}

/**
 * Persists the current in-memory platform records to Supabase.
 */
export async function syncStateToSupabase(state: {
  deals: Deal[];
  brands: Brand[];
  categories: Category[];
  perks: PerkItem[];
  articles: BlogArticle[];
  topBanner?: TopBannerConfig;
  featuredItems: FeaturedItemConfig[];
  searchWords: string[];
  seoConfigs: SeoConfigMap;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const ops: PromiseLike<{ error: any }>[] = [];

    if (state.deals.length > 0) {
      ops.push(supabase.from('deals').upsert(state.deals.map((d) => dealToRow(d, true)), { onConflict: 'id' }));
    }
    if (state.brands.length > 0) {
      ops.push(supabase.from('brands').upsert(state.brands.map(brandToRow), { onConflict: 'slug' }));
    }
    if (state.categories.length > 0) {
      ops.push(
        supabase.from('categories').upsert(state.categories.map(categoryToRow), { onConflict: 'slug' })
      );
    }
    if (state.perks.length > 0) {
      ops.push(supabase.from('packs').upsert(state.perks.map(perkToRow), { onConflict: 'id' }));
    }
    if (state.articles.length > 0) {
      ops.push(
        supabase.from('blog_articles').upsert(state.articles.map(articleToRow), { onConflict: 'slug' })
      );
    }

    const settingsRows: { key: string; value: any; updated_at: string }[] = [];
    if (state.topBanner) {
      settingsRows.push({
        key: 'top_banner',
        value: state.topBanner,
        updated_at: new Date().toISOString(),
      });
    }
    if (state.featuredItems.length > 0) {
      settingsRows.push({
        key: 'featured_items',
        value: state.featuredItems,
        updated_at: new Date().toISOString(),
      });
    }
    if (state.searchWords.length > 0) {
      settingsRows.push({
        key: 'search_words',
        value: state.searchWords,
        updated_at: new Date().toISOString(),
      });
    }
    if (Object.keys(state.seoConfigs).length > 0) {
      settingsRows.push({
        key: 'seo_configs',
        value: state.seoConfigs,
        updated_at: new Date().toISOString(),
      });
    }

    if (settingsRows.length > 0) {
      ops.push(supabase.from('site_settings').upsert(settingsRows, { onConflict: 'key' }));
    }

    const results = await Promise.all(ops);
    const firstError = results.find((r) => r.error)?.error;
    if (firstError) {
      return { ok: false, error: firstError.message };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Unexpected error while syncing Supabase' };
  }
}

/**
 * Fetches the entire website state directly from Supabase (no mock data fallbacks).
 */
export async function fetchFullWebsiteStateFromSupabase(): Promise<HydratedSiteData> {
  const emptyState: HydratedSiteData = {
    deals: [],
    brands: [],
    categories: [],
    perks: [],
    articles: [],
    featuredItems: [],
    searchWords: [],
    seoConfigs: {},
    tablesReady: false,
  };

  try {
    const [dealsRes, brandsRes, categoriesRes, packsRes, articlesRes, settingsRes] =
      await Promise.all([
        supabase.from('deals').select('*').order('created_at', { ascending: false }),
        supabase.from('brands').select('*'),
        supabase.from('categories').select('*'),
        supabase.from('packs').select('*'),
        supabase.from('blog_articles').select('*'),
        supabase.from('site_settings').select('*'),
      ]);

    if (dealsRes.error && dealsRes.error.code === 'PGRST205') {
      return emptyState;
    }

    const hydrated: HydratedSiteData = {
      ...emptyState,
      tablesReady: true,
      deals: Array.isArray(dealsRes.data) ? dealsRes.data.map(rowToDeal) : [],
      brands: Array.isArray(brandsRes.data) ? brandsRes.data.map(rowToBrand) : [],
      categories: Array.isArray(categoriesRes.data)
        ? categoriesRes.data.map(rowToCategory)
        : [],
      perks: Array.isArray(packsRes.data) ? packsRes.data.map(rowToPerk) : [],
      articles: Array.isArray(articlesRes.data) ? articlesRes.data.map(rowToArticle) : [],
    };

    let categoriesInitialized = false;
    if (Array.isArray(settingsRes.data)) {
      for (const row of settingsRes.data) {
        if (row.key === 'top_banner' && row.value) {
          hydrated.topBanner = row.value as TopBannerConfig;
        } else if (row.key === 'featured_items' && Array.isArray(row.value)) {
          hydrated.featuredItems = row.value as FeaturedItemConfig[];
        } else if (row.key === 'search_words' && Array.isArray(row.value)) {
          hydrated.searchWords = row.value as string[];
        } else if (row.key === 'seo_configs' && row.value) {
          hydrated.seoConfigs = row.value as SeoConfigMap;
        } else if (row.key === 'categories_initialized' && row.value === true) {
          categoriesInitialized = true;
        }
      }
    }

    // Automatically restore core software taxonomy categories into Supabase if empty & uninitialized
    if (!categoriesRes.error && hydrated.categories.length === 0 && !categoriesInitialized) {
      hydrated.categories = await restoreDefaultCategoriesInSupabase();
    }

    return hydrated;
  } catch {
    return emptyState;
  }
}

/**
 * Checks connectivity and table readiness across all 10 Supabase tables.
 */
export async function checkSupabaseConnectionAndTables(): Promise<SupabaseStatusReport> {
  const tableNames = [
    'deals',
    'brands',
    'categories',
    'packs',
    'blog_articles',
    'site_settings',
    'saved_deals',
    'newsletter_subscribers',
    'contact_messages',
    'deal_submissions',
  ];

  const checks = await Promise.all(
    tableNames.map(async (table): Promise<SupabaseTableHealth> => {
      try {
        const { count, error } = await supabase
          .from(table)
          .select('*', { count: 'exact', head: true });

        if (error) {
          return {
            table,
            exists: error.code !== 'PGRST205' && !error.message?.includes('Could not find the table'),
            rowCount: 0,
            error: error.message,
          };
        }

        return {
          table,
          exists: true,
          rowCount: count ?? 0,
        };
      } catch (err: any) {
        return {
          table,
          exists: false,
          rowCount: 0,
          error: err?.message || 'Network error',
        };
      }
    })
  );

  const anyNetworkFailure = checks.every(
    (c) => !c.exists && c.error?.toLowerCase().includes('fetch')
  );
  const allTablesReady = checks.every((c) => c.exists);

  return {
    connected: !anyNetworkFailure,
    projectUrl: SUPABASE_URL,
    restUrl: SUPABASE_REST_URL,
    allTablesReady,
    tables: checks,
    checkedAt: new Date().toLocaleTimeString(),
  };
}

// ============================================================================
// SUPABASE STORAGE: DEAL & BRAND LOGO UPLOADS ('deal-logos' bucket)
// ============================================================================

export const DEAL_LOGOS_BUCKET = 'deal-logos';
const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024; // 2MB
const ALLOWED_LOGO_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif'];

export interface UploadedLogoResult {
  publicUrl: string;
  path: string;
}

function generateRandomHex(length = 8): string {
  const byteCount = Math.ceil(length / 2);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(byteCount);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, length);
  }
  return Array.from({ length }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

export function sanitizeLogoFilePrefix(raw?: string, fallback = 'logo'): string {
  if (!raw) return fallback;
  const cleaned = raw
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,6}$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
  return cleaned || fallback;
}

/**
 * Uploads an image file to the public `deal-logos` Supabase Storage bucket
 * and returns its public CDN URL. Uses a sanitized lowercase prefix plus an
 * 8-character random hex suffix (e.g. `logos/notion-a1b2c3d4.png`).
 */
export async function uploadDealLogoToSupabase(
  file: File,
  fileNamePrefix = 'logo'
): Promise<UploadedLogoResult> {
  if (!file) {
    throw new Error('No image file selected.');
  }

  const extFromName = (file.name.split('.').pop() || '').toLowerCase();
  const isAllowedImageMime = file.type.startsWith('image/');
  const isAllowedExt = ALLOWED_LOGO_EXTENSIONS.includes(extFromName);

  if (!isAllowedImageMime && !isAllowedExt) {
    throw new Error('Please upload a valid image file (PNG, JPG, WebP, SVG, or GIF).');
  }

  if (file.size > MAX_LOGO_SIZE_BYTES) {
    throw new Error('Logo file is too large. Maximum allowed size is 2 MB.');
  }

  const cleanPrefix = sanitizeLogoFilePrefix(fileNamePrefix, 'logo');
  const ext = isAllowedExt ? extFromName : 'png';
  const hexSuffix = generateRandomHex(8);
  const filePath = `logos/${cleanPrefix}-${hexSuffix}.${ext}`;

  const uploadOptions = {
    cacheControl: '3600',
    upsert: true,
    contentType: file.type || (ext === 'svg' ? 'image/svg+xml' : `image/${ext}`),
  };

  let { data, error } = await supabase.storage
    .from(DEAL_LOGOS_BUCKET)
    .upload(filePath, file, uploadOptions);

  // If the bucket does not exist yet, attempt to auto-provision it cleanly and retry once
  if (error && /bucket.*not found|not found/i.test(error.message || '')) {
    const createRes = await supabase.storage.createBucket(DEAL_LOGOS_BUCKET, {
      public: true,
      fileSizeLimit: MAX_LOGO_SIZE_BYTES,
    });
    if (!createRes.error) {
      const retryRes = await supabase.storage
        .from(DEAL_LOGOS_BUCKET)
        .upload(filePath, file, uploadOptions);
      data = retryRes.data;
      error = retryRes.error;
    }
  }

  if (error || !data) {
    const rawMsg = error?.message || 'Upload failed.';
    if (/bucket.*not found/i.test(rawMsg)) {
      throw new Error(
        'Supabase Storage bucket "deal-logos" was not found. Create a public bucket named "deal-logos" in Supabase Storage or run the updated supabase_schema.sql.'
      );
    }
    if (/row-level security|permission|unauthorized/i.test(rawMsg)) {
      throw new Error(
        'Supabase Storage upload blocked by RLS policy. Run the storage policy SQL in supabase_schema.sql for the "deal-logos" bucket.'
      );
    }
    throw new Error(rawMsg);
  }

  const { data: urlData } = supabase.storage
    .from(DEAL_LOGOS_BUCKET)
    .getPublicUrl(data.path);

  if (!urlData?.publicUrl) {
    throw new Error('Upload succeeded, but failed to resolve the public logo URL.');
  }

  return {
    publicUrl: urlData.publicUrl,
    path: data.path,
  };
}

/**
 * Best-effort cleanup of a previously uploaded Supabase Storage logo URL.
 */
export async function deleteDealLogoFromSupabase(logoUrlOrPath?: string): Promise<void> {
  if (!logoUrlOrPath) return;
  try {
    const marker = `/storage/v1/object/public/${DEAL_LOGOS_BUCKET}/`;
    const idx = logoUrlOrPath.indexOf(marker);
    const storagePath = idx >= 0 ? logoUrlOrPath.slice(idx + marker.length) : '';
    if (!storagePath) return;
    await supabase.storage.from(DEAL_LOGOS_BUCKET).remove([storagePath]);
  } catch {
    // Non-blocking cleanup
  }
}
