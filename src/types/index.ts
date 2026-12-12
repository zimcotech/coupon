export interface Deal {
  id: string;
  slug: string;
  brandSlug: string;
  brandName: string;
  brandInitials: string;
  brandColor: string;
  logoUrl: string;
  categorySlug: string;
  categoryName: string;
  dealType: 'Promo Codes' | 'Discounts' | 'Free Credits' | 'Student Deals' | 'Free Trials';
  valueBadge: string;
  discountPercent: number;
  hasFreeTrial: boolean;
  title: string;
  shortDescription: string;
  code: string;
  isCodeRequired: boolean;
  verifiedAgo: string;
  verifiedTimestamp: number;
  views: number;
  clicks: number;
  dailyClicks?: number;
  dailyClicksDate?: string;
  trendingScore?: number;
  isTrending?: boolean;
  trendingRank?: number;
  isNewArrival?: boolean;
  isLimitedTime?: boolean;
  isBlackFriday?: boolean;
  extraDealsCount?: number;
  expiresAt: string;
  officialUrl: string;
  successRate: number;
  eligibility: string[];
  redemptionSteps: string[];
}

/**
 * Checks whether a deal requires a coupon code or is a direct link/automatic discount.
 */
export function hasCouponCode(deal?: Partial<Deal> | null): boolean {
  if (!deal) return false;
  if (deal.isCodeRequired === false) return false;
  if (!deal.code) return false;
  const trimmed = deal.code.trim();
  if (
    !trimmed ||
    trimmed.toUpperCase() === 'NO CODE' ||
    trimmed.toUpperCase() === 'NO_CODE' ||
    trimmed.toUpperCase() === 'AUTOMATIC' ||
    trimmed.toUpperCase() === 'NONE' ||
    trimmed.toUpperCase() === 'LINK ONLY' ||
    trimmed.toUpperCase() === 'DIRECT LINK'
  ) {
    return false;
  }
  return true;
}

export interface BrandPricingTier {
  planName: string;
  targetAudience: string;
  standardPrice: string;
  couponifyPrice: string;
  annualSavings: string;
}

export interface Brand {
  slug: string;
  name: string;
  initials: string;
  colorClass: string;
  logoUrl: string;
  categorySlug: string;
  categoryName: string;
  shortDescription: string;
  longDescription: string;
  officialUrl: string;
  foundedYear: number;
  headquarters: string;
  targetAudience: string;
  supportEmail: string;
  activeDealsCount: number;
  totalClicks: number;
  isPopular?: boolean;
  popularityRank?: number;
  bestDiscount: string;
  rating: string;
  expiredDeals: {
    title: string;
    code: string;
    expiredDate: string;
    valueBadge: string;
  }[];
  pricingTiers: BrandPricingTier[];
  faqs: { id: string; question: string; answer: string }[];
  competitorSlugs: string[];
}

export interface Category {
  slug: string;
  name: string;
  iconName: 'Bot' | 'Terminal' | 'Cloud' | 'Zap' | 'Palette' | 'TrendingUp' | 'Shield' | 'Database';
  description: string;
  curatedEditorial: string;
  activeDealsCount: number;
  topBrandSlugs: string[];
}

export interface PerkItem {
  id: string;
  brandName: string;
  brandSlug: string;
  brandInitials: string;
  brandColor: string;
  logoUrl: string;
  programType: 'startup' | 'student';
  programTitle: string;
  maxValue: string;
  eligibilityCriteria: string;
  verificationMethod: string;
  description: string;
  dealSlug: string;
}

export interface TopBannerConfig {
  id: string;
  isActive: boolean;
  badgeText: string;
  message: string;
  ctaText: string;
  linkUrl: string;
  isExternal: boolean;
  themeStyle: 'blue' | 'primary' | 'gradient' | 'dark' | 'emerald' | 'amber';
}

export interface FeaturedItemConfig {
  id: string;
  isActive: boolean;
  brandSlug: string;
  brandName: string;
  brandColor?: string;
  brandInitials?: string;
  logoUrl?: string;
  badgeLabel: string;
  verifiedText?: string;
  title: string;
  description: string;
  ctaText: string;
  ctaUrl: string;
  isExternal: boolean;
  dealId?: string;
  dealSlug?: string;
}

export interface SeoPageConfig {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  ogImage?: string;
  ogType?: 'website' | 'article' | 'product';
  twitterCard?: 'summary_large_image' | 'summary';
  canonicalUrl?: string;
  keywords?: string;
}

export type SeoConfigMap = Record<string, SeoPageConfig>;

export interface BlogArticle {
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  readingTime: string;
  publishDate: string;
  authorName: string;
  authorRole: string;
  authorInitials: string;
  authorAvatar?: string;
  isFeatured?: boolean;
  metaTitle?: string;
  metaDescription?: string;
  metaImage?: string;
  coverImage?: string;
  tags?: string[];
  content?: string;
  keyTakeaways?: string[];
  sections?: {
    heading: string;
    body: string;
  }[];
  relatedDealSlugs?: string[];
}
