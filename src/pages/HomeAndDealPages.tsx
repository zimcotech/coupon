import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { sanitizeExternalUrl } from '../utils/url';
import {
  Sparkles,
  Star,
  Flame,
  ArrowRight,
  TrendingUp,
  CheckCircle2,
  Calendar,
  Eye,
  MousePointerClick,
  Copy,
  Check,
  ExternalLink,
  ThumbsUp,
  ThumbsDown,
  ShieldCheck,
  Zap,
  Crown,
  Search,
  BellRing,
  Tag,
  Clock,
  ChevronLeft,
  ChevronRight,
  Bot,
  Terminal,
  Cloud,
  Palette,
  GraduationCap,
  Layers,
  KeyRound,
  ArrowUpRight,
  Loader2,
  Bookmark,
  Share2,
} from 'lucide-react';
import {
  Card,
  Badge,
  Button,
  Pagination,
  Breadcrumb,
  Separator,
  cn,
} from '../components/ui/shadcn';
import { BrandLogo } from '../components/BrandLogo';
import { CategoryBadge } from '../components/CategoryBadge';
import { DealCard } from '../components/DealCard';
import {
  DealGridSkeleton,
  FeaturedSpotlightSkeleton,
  PopularBrandsSkeleton,
  DealDetailSkeleton,
} from '../components/DealGridSkeleton';
import { useDealsLoading } from '../context/DealsLoadingContext';
import { useSavedDeals } from '../context/SavedDealsContext';
import {
  formatVerifiedAgo,
  formatVerifiedExactDate,
  formatVerifiedLabel,
  toIsoTimestamp,
} from '../utils/time';
import { useIntersectionObserver } from '../hooks/useIntersectionObserver';
import {
  dealGridContainerVariants,
  dealCardItemVariants,
  springTransition,
} from '../utils/motionVariants';
import { Deal, Category, Brand, FeaturedItemConfig, hasCouponCode } from '../types';
import { subscribeNewsletterInSupabase } from '../lib/supabaseService';
import { submitToFormspree } from '../lib/formspree';
import { rankPopularBrands, rankTrendingDeals } from '../utils/ranking';

export function getDealTypeHashtag(dealType?: Deal['dealType']): string {
  if (dealType === 'Free Credits') return '#Credits';
  if (dealType === 'Promo Codes') return '#Promo Codes';
  if (dealType === 'Student Deals') return '#Student';
  if (dealType === 'Free Trials') return '#FreeTrial';
  return '#Discounts';
}

export function formatStatNumber(num?: number): string {
  if (!num) return '0';
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return num.toString();
}

// ============================================================================
// PAGE 1: HOME / EXPLORE DEALS PAGE (/)
// ============================================================================
interface HomePageProps {
  deals: Deal[];
  categories: Category[];
  brands: Brand[];
  onNavigate: (path: string) => void;
  onRevealDeal: (deal: Deal) => void;
  onOpenCommandPalette?: () => void;
  featuredItem?: FeaturedItemConfig;
  featuredItems?: FeaturedItemConfig[];
  searchWords?: string[];
}

export const HomePage: React.FC<HomePageProps> = ({
  deals,
  categories,
  brands,
  onNavigate,
  onRevealDeal,
  onOpenCommandPalette,
  featuredItem,
  featuredItems,
  searchWords,
}) => {
  const [currentPage, setCurrentPage] = useState(1);
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);
  const [newsletterSubmitting, setNewsletterSubmitting] = useState(false);
  const [newsletterError, setNewsletterError] = useState<string | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [selectedCategoryChip, setSelectedCategoryChip] = useState('all');
  const [recentlyVerifiedTab, setRecentlyVerifiedTab] = useState<'latest' | 'updated' | 'popular'>('latest');
  const [blackFridayTab, setBlackFridayTab] = useState<'all' | 'highest' | 'ai-cloud' | 'dev-tools'>('all');

  // Global Skeleton Loading State Integration
  const { isGlobalLoading, isSectionLoading, triggerLazyFetch } = useDealsLoading();

  // Home Page Deal Sections Pagination States
  const [verifiedPage, setVerifiedPage] = useState(1);
  const [verifiedPageSize, setVerifiedPageSize] = useState(9);
  const [blackFridayPage, setBlackFridayPage] = useState(1);
  const blackFridayPageSize = 4;
  const [newArrivalsPage, setNewArrivalsPage] = useState(1);
  const newArrivalsPageSize = 4;

  // Trending Deals Carousel Ref & Navigation
  const trendingScrollRef = useRef<HTMLDivElement>(null);

  const scrollTrending = (direction: 'left' | 'right') => {
    if (trendingScrollRef.current) {
      const scrollAmount = direction === 'left' ? -340 : 340;
      trendingScrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  // Reset pagination to page 1 and trigger seamless lazy fetch when category chip or sorting tab changes
  useEffect(() => {
    setVerifiedPage(1);
    triggerLazyFetch('verified-deals', 260);
  }, [selectedCategoryChip, recentlyVerifiedTab, triggerLazyFetch]);

  useEffect(() => {
    setBlackFridayPage(1);
    triggerLazyFetch('black-friday', 260);
  }, [blackFridayTab, triggerLazyFetch]);

  // Viewflipper animation words for search placeholder from Supabase
  const searchFlipperWords = useMemo(() => {
    if (searchWords && searchWords.length > 0) return searchWords;
    return ['verified SaaS deals & promo codes'];
  }, [searchWords]);
  const [searchFlipperIndex, setSearchFlipperIndex] = useState(0);

  // Auto-flip placeholder text every 2.6 seconds
  useEffect(() => {
    if (searchFlipperIndex >= searchFlipperWords.length) {
      setSearchFlipperIndex(0);
    }
    if (searchFlipperWords.length <= 1) return;
    const timer = setInterval(() => {
      setSearchFlipperIndex((prev) => (prev + 1) % searchFlipperWords.length);
    }, 2600);
    return () => clearInterval(timer);
  }, [searchFlipperWords.length, searchFlipperIndex]);

  // Featured Deals Carousel State & Active Items
  const activeFeaturedItems = useMemo(() => {
    if (featuredItems && featuredItems.length > 0) {
      const active = featuredItems.filter((item) => item.isActive);
      if (active.length > 0) return active;
    }
    if (featuredItem && featuredItem.isActive) {
      return [featuredItem];
    }
    return [];
  }, [featuredItems, featuredItem]);

  const [currentFeaturedIndex, setCurrentFeaturedIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev'>('next');

  // Guard current index when active list updates
  useEffect(() => {
    if (currentFeaturedIndex >= activeFeaturedItems.length && activeFeaturedItems.length > 0) {
      setCurrentFeaturedIndex(0);
    }
  }, [activeFeaturedItems.length, currentFeaturedIndex]);

  // Scroll-based loading triggers via useIntersectionObserver (freezeOnceVisible ensures only rendering once in viewport)
  const [featuredRef, featuredVisible] = useIntersectionObserver<HTMLDivElement>({
    rootMargin: '150px 0px',
    freezeOnceVisible: true,
  });

  const [blackFridayRef, blackFridayVisible] = useIntersectionObserver<HTMLDivElement>({
    rootMargin: '150px 0px',
    freezeOnceVisible: true,
  });

  const [newArrivalsRef, newArrivalsVisible] = useIntersectionObserver<HTMLDivElement>({
    rootMargin: '150px 0px',
    freezeOnceVisible: true,
  });

  const [trendingRef, trendingVisible] = useIntersectionObserver<HTMLDivElement>({
    rootMargin: '150px 0px',
    freezeOnceVisible: true,
  });

  const [verifiedRef, verifiedVisible] = useIntersectionObserver<HTMLDivElement>({
    rootMargin: '150px 0px',
    freezeOnceVisible: true,
  });

  // Auto-advance carousel every 5 seconds when in viewport and 2 or more featured deals exist
  useEffect(() => {
    if (activeFeaturedItems.length < 2 || !featuredVisible) return;

    const timer = setInterval(() => {
      setSlideDirection('next');
      setCurrentFeaturedIndex((prev) => (prev + 1) % activeFeaturedItems.length);
    }, 5000);

    return () => clearInterval(timer);
  }, [activeFeaturedItems.length, featuredVisible]);

  const handleSelectFeaturedSlide = (idx: number) => {
    setSlideDirection(idx > currentFeaturedIndex ? 'next' : 'prev');
    setCurrentFeaturedIndex(idx);
  };

  // Popular Brands List ranked by Popularity Score (Pinned rank -> Popular flag -> Live Engagement)
  const popularBrandsList = useMemo(() => {
    if (brands.length > 0) {
      return rankPopularBrands(brands, deals)
        .slice(0, 12)
        .map((b) => ({
          name: b.name,
          slug: b.slug,
          logoUrl: b.logoUrl,
          initials: b.initials,
          colorClass: b.colorClass,
          isPopular: b.isPopular,
          liveDealsCount: b.liveDealsCount,
        }));
    }
    const grouped = new Map<
      string,
      {
        name: string;
        slug: string;
        logoUrl?: string;
        initials?: string;
        colorClass?: string;
        clicks: number;
        views: number;
        count: number;
      }
    >();
    for (const d of deals) {
      if (!d.brandSlug) continue;
      const prev = grouped.get(d.brandSlug) || {
        name: d.brandName,
        slug: d.brandSlug,
        logoUrl: d.logoUrl,
        initials: d.brandInitials,
        colorClass: d.brandColor,
        clicks: 0,
        views: 0,
        count: 0,
      };
      if (!prev.logoUrl && d.logoUrl) prev.logoUrl = d.logoUrl;
      prev.clicks += d.clicks || 0;
      prev.views += d.views || 0;
      prev.count += 1;
      grouped.set(d.brandSlug, prev);
    }
    return Array.from(grouped.values())
      .sort((a, b) => b.clicks * 5 + b.views * 0.5 + b.count * 40 - (a.clicks * 5 + a.views * 0.5 + a.count * 40))
      .slice(0, 12)
      .map((item) => ({
        name: item.name,
        slug: item.slug,
        logoUrl: item.logoUrl,
        initials: item.initials,
        colorClass: item.colorClass,
        isPopular: false,
        liveDealsCount: item.count,
      }));
  }, [brands, deals]);

  // Trending Deals ranked by Trending Score & Priority Rank
  const trendingList = useMemo(() => rankTrendingDeals(deals), [deals]);

  // Hot Deals (deals flagged in DB or titled as Hot Deal / Black Friday)
  const blackFridayDeals = useMemo(
    () =>
      deals.filter(
        (d) =>
          Boolean(d.isBlackFriday) ||
          d.title.toLowerCase().includes('black friday') ||
          d.title.toLowerCase().includes('hot deal') ||
          d.code.toUpperCase().startsWith('BF')
      ),
    [deals]
  );

  const sortedBlackFridayDeals = useMemo(
    () =>
      blackFridayDeals.filter((deal) => {
        if (blackFridayTab === 'highest') {
          return deal.discountPercent >= 60;
        }
        if (blackFridayTab === 'ai-cloud') {
          return deal.categorySlug === 'ai-tools' || deal.categorySlug === 'cloud-hosting';
        }
        if (blackFridayTab === 'dev-tools') {
          return deal.categorySlug === 'dev-tools' || deal.categorySlug === 'productivity';
        }
        return true;
      }),
    [blackFridayDeals, blackFridayTab]
  );

  // New Arrivals sorted newest first
  const newArrivalsDeals = useMemo(
    () =>
      [...deals].sort(
        (a, b) => (b.verifiedTimestamp || 0) - (a.verifiedTimestamp || 0)
      ),
    [deals]
  );

  const filteredDeals = selectedCategoryChip === 'all'
    ? deals
    : deals.filter((d) => d.categorySlug === selectedCategoryChip);

  const displayList = filteredDeals.length > 0 ? filteredDeals : deals;

  const sortedVerifiedDeals = [...displayList].sort((a, b) => {
    if (recentlyVerifiedTab === 'popular') {
      return b.clicks - a.clicks;
    }
    if (recentlyVerifiedTab === 'updated') {
      return b.views - a.views;
    }
    return (b.verifiedTimestamp || 0) - (a.verifiedTimestamp || 0);
  });

  // Paginated Slices for HomePage Sections
  const paginatedBlackFridayDeals = useMemo(() => {
    const start = (blackFridayPage - 1) * blackFridayPageSize;
    return sortedBlackFridayDeals.slice(start, start + blackFridayPageSize);
  }, [sortedBlackFridayDeals, blackFridayPage, blackFridayPageSize]);

  const paginatedNewArrivals = useMemo(() => {
    const start = (newArrivalsPage - 1) * newArrivalsPageSize;
    return newArrivalsDeals.slice(start, start + newArrivalsPageSize);
  }, [newArrivalsDeals, newArrivalsPage, newArrivalsPageSize]);

  const paginatedVerifiedDeals = useMemo(() => {
    const start = (verifiedPage - 1) * verifiedPageSize;
    return sortedVerifiedDeals.slice(start, start + verifiedPageSize);
  }, [sortedVerifiedDeals, verifiedPage, verifiedPageSize]);

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 space-y-8 overflow-x-hidden">
      {/* 1. Refined Hero Section with Tactile Dot Texture & Flush Alignment */}
      <section className="relative -mt-4 sm:-mt-6 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 pt-6 pb-8 sm:pt-10 sm:pb-12 border-b border-slate-200/80 dark:border-slate-800 bg-gradient-to-b from-blue-50/50 via-white to-transparent dark:from-blue-950/20 dark:via-slate-950 dark:to-transparent overflow-hidden">
        {/* Subtle dot matrix texture layer */}
        <div className="pointer-events-none absolute inset-0 bg-grid-dots opacity-40 dark:opacity-20 [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />

        {/* Soft top ambient glow */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-full max-w-2xl h-80 bg-gradient-to-b from-blue-500/12 via-indigo-500/6 to-transparent blur-3xl rounded-full" />
        </div>

        {/* Editorial Display Headline & Refined Curved Accent Underline */}
        <div className="relative space-y-2.5 text-left">
          <p className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-[0.14em] text-[#1565FF] dark:text-blue-400">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>AI-Powered Deal Discovery</span>
          </p>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.12] sm:leading-[1.1]">
            Digital Deals,{' '}
            <span className="relative inline-block text-blue-600 dark:text-blue-400 pb-1 font-display">
              Sorted.
              <svg
                className="christmas-gold-stroke absolute -bottom-0.5 left-0 w-full h-2.5 text-blue-600 dark:text-blue-400 pointer-events-none"
                viewBox="0 0 100 10"
                fill="none"
                preserveAspectRatio="none"
              >
                <path
                  d="M2 6.5 C 20 10.5, 42 2.5, 62 8 C 78 11.5, 88 4, 98 6"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </h1>

          <p className="max-w-xl text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed font-normal">
            The best digital discounts, developer credits, SaaS coupons, and student packs — hand-tested and verified daily.
          </p>
        </div>

        {/* Hero Search Bar Trigger */}
        <div className="mt-6 max-w-xl">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Search verified SaaS deals and promo codes"
            className="w-full h-13 sm:h-14 pl-4 sm:pl-5 pr-2 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-blue-400/70 dark:hover:border-blue-500/60 shadow-xs flex items-center justify-between gap-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1565FF]"
          >
            <span className="flex items-center gap-3 min-w-0 text-sm text-slate-500 dark:text-slate-400">
              <Search className="h-4 w-4 sm:h-5 sm:w-5 text-slate-400 shrink-0" />
              <span className="truncate">
                Search{' '}
                <span className="text-slate-700 dark:text-slate-200 font-medium">
                  &ldquo;{searchFlipperWords[searchFlipperIndex] || 'verified SaaS deals & promo codes'}&rdquo;
                </span>
              </span>
            </span>
            <span className="h-9 w-9 sm:h-10 sm:w-10 rounded-full bg-[#1565FF] hover:bg-blue-700 text-white flex items-center justify-center shrink-0 transition-colors">
              <ArrowRight className="h-4 w-4" />
            </span>
          </button>
        </div>

        {/* Scrollable Category Chips derived from database categories */}
        <div className="relative mt-5 flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 scroll-pl-4 sm:scroll-pl-6 lg:scroll-pl-8 pb-1 overscroll-x-contain touch-manipulation">
          {[
            { id: 'all', label: 'All Deals', icon: Zap },
            ...categories.map((cat) => {
              const iconMap: Record<string, typeof Zap> = {
                'ai-tools': Bot,
                'cloud-hosting': Cloud,
                'dev-tools': Terminal,
                'design-creative': Palette,
                productivity: TrendingUp,
                'student-startup': GraduationCap,
              };
              return {
                id: cat.slug,
                label: cat.name,
                icon: iconMap[cat.slug] || Tag,
              };
            }),
          ].map((chip) => {
            const isSelected = selectedCategoryChip === chip.id;
            const Icon = chip.icon;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSelectedCategoryChip(chip.id)}
                className={cn(
                  'shrink-0 whitespace-nowrap focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer active:scale-95 transition-all duration-150',
                  isSelected
                    ? 'inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-blue-600 text-white shadow-sm shadow-blue-500/25 ring-1 ring-blue-600'
                    : 'inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-medium bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/80 shadow-2xs'
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{chip.label}</span>
              </button>
            );
          })}
          {/* Skeleton category pills while Supabase hydrates */}
          {isGlobalLoading && categories.length === 0 && (
            <>
              {[1, 2, 3, 4, 5, 6].map((idx) => (
                <span
                  key={idx}
                  aria-hidden="true"
                  className="shrink-0 h-8 sm:h-9 w-24 sm:w-28 rounded-full skeleton-shimmer border border-slate-200/70 dark:border-slate-800"
                />
              ))}
            </>
          )}
          {/* Proper trailing right-side padding after the last chip */}
          <span className="shrink-0 w-3 sm:w-4 pointer-events-none" aria-hidden="true" />
        </div>

        {/* Balanced 3-Column Trust Metrics Bar */}
        <div className="relative mt-6 grid grid-cols-3 divide-x divide-slate-200/80 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 backdrop-blur-xs py-3 px-2 sm:px-4 text-center shadow-2xs">
          <div className="py-1 px-1 sm:px-2 flex flex-col items-center">
            <div className="flex items-center gap-1 text-slate-900 dark:text-slate-100 font-bold text-xs sm:text-sm tracking-tight">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>100% Tested</span>
            </div>
            <p className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
              At checkout daily
            </p>
          </div>
          <div className="py-1 px-1 sm:px-2 flex flex-col items-center">
            <div className="flex items-center gap-1 text-slate-900 dark:text-slate-100 font-bold text-xs sm:text-sm tracking-tight">
              <Sparkles className="w-3.5 h-3.5 text-[#1565FF] dark:text-blue-400 shrink-0" />
              <span>AI-Matched</span>
            </div>
            <p className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
              Tailored to your stack
            </p>
          </div>
          <div className="py-1 px-1 sm:px-2 flex flex-col items-center">
            <div className="flex items-center gap-1 text-slate-900 dark:text-slate-100 font-bold text-xs sm:text-sm tracking-tight">
              <CheckCircle2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span>Zero Paywall</span>
            </div>
            <p className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
              Free code access
            </p>
          </div>
        </div>
      </section>

      {/* 2. Featured Sponsor / Spotlight Deal Card (with Auto-Carousel for 2+ deals) */}
      {isGlobalLoading && activeFeaturedItems.length === 0 ? (
        <FeaturedSpotlightSkeleton />
      ) : activeFeaturedItems.length > 0 && (() => {
        const currentItem = activeFeaturedItems[currentFeaturedIndex] || activeFeaturedItems[0];
        const hasMultiple = activeFeaturedItems.length >= 2;

        const handleCtaClick = () => {
          if (currentItem.dealSlug) {
            const deal = deals.find((d) => d.slug === currentItem.dealSlug || d.id === currentItem.dealSlug);
            if (deal) {
              onNavigate(`/deals/${deal.slug}`);
              return;
            }
          }
          if (currentItem.brandSlug) {
            const brandDeal = deals.find((d) => d.brandSlug === currentItem.brandSlug);
            if (brandDeal) {
              onNavigate(`/deals/${brandDeal.slug}`);
              return;
            }
          }
          if (currentItem.ctaUrl && currentItem.ctaUrl.startsWith('/')) {
            onNavigate(currentItem.ctaUrl);
            return;
          }
          onNavigate('/brands');
        };

        return (
          <div ref={featuredRef} className="mt-6">
            <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs text-left transition-colors">
              {/* Top Header Row */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg border border-slate-100 dark:border-slate-800 p-1 shrink-0 flex items-center justify-center bg-white dark:bg-slate-800">
                    <BrandLogo
                      brandSlug={currentItem.brandSlug || 'google-workspace'}
                      brandName={currentItem.brandName || 'Google Workspace'}
                      logoUrl={currentItem.logoUrl || undefined}
                      size="sm"
                      borderless
                      className="h-6 w-6"
                    />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#D7E3FF]/60 dark:bg-blue-950/80 text-[#1565FF] dark:text-blue-300">
                    {currentItem.badgeLabel || 'FEATURED DEAL'}
                  </span>
                </div>

                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200/70 dark:border-emerald-800/60 shrink-0">
                  <ShieldCheck className="h-3 w-3" />
                  {currentItem.verifiedText || 'Verified'}
                </span>
              </div>

              {/* Card Content with Smooth Slide Animation */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentItem.id || currentFeaturedIndex}
                  initial={{ opacity: 0, x: slideDirection === 'next' ? 12 : -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: slideDirection === 'next' ? -12 : 12 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                >
                  {/* Card Title & Description */}
                  <h2 className="mt-3 text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                    {currentItem.title}
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    {currentItem.description}
                  </p>

                  {/* CTA Action */}
                  {currentItem.isExternal && sanitizeExternalUrl(currentItem.ctaUrl) ? (
                    <a
                      href={sanitizeExternalUrl(currentItem.ctaUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 w-full h-11 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-transform active:scale-[0.99] cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                    >
                      <span>{currentItem.ctaText || 'Claim Free Trial'}</span>
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={handleCtaClick}
                      className="mt-4 w-full h-11 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-transform active:scale-[0.99] cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                    >
                      <span>{currentItem.ctaText || 'Claim Free Trial'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Auto Carousel Indicator Dots - Redesigned Round Dot Indicators */}
            {hasMultiple && (
              <div
                className="flex items-center justify-center gap-1.5 pt-3.5"
                role="tablist"
                aria-label="Featured deals carousel pagination"
              >
                {activeFeaturedItems.map((item, idx) => {
                  const isSelected = idx === currentFeaturedIndex;
                  return (
                    <button
                      key={item.id || idx}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      aria-label={`Go to featured deal ${idx + 1} of ${activeFeaturedItems.length}`}
                      onClick={() => handleSelectFeaturedSlide(idx)}
                      className="group flex h-7 w-7 items-center justify-center rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1565FF] touch-manipulation"
                    >
                      <span
                        className={cn(
                          'rounded-full transition-all duration-300 ease-out block',
                          isSelected
                            ? 'h-2.5 w-2.5 bg-[#1565FF] dark:bg-blue-400 ring-4 ring-[#1565FF]/20 dark:ring-blue-400/25 shadow-xs scale-105'
                            : 'h-2 w-2 bg-slate-300 dark:bg-slate-600 group-hover:bg-slate-400 dark:group-hover:bg-slate-500 group-hover:scale-125'
                        )}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* 2.5. Hot Deals Section (Only shown when flagged hot deals exist) */}
      {blackFridayDeals.length > 0 && (
      <section ref={blackFridayRef} className="space-y-4 pt-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Hot Deals
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold uppercase tracking-wider bg-slate-950 text-white dark:bg-white dark:text-slate-950 shadow-2xs">
              LIVE NOW
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/brands')}
            className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <span>Show all</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Filter Tabs (Same UI as Recently Verified) */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
          {[
            { id: 'all', label: 'All Hot Deals' },
            { id: 'highest', label: 'Highest Discounts (60%+)' },
            { id: 'ai-cloud', label: 'AI & Cloud' },
            { id: 'dev-tools', label: 'Dev Tools & Workspaces' },
          ].map((tab) => {
            const isSelected = blackFridayTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBlackFridayTab(tab.id as 'all' | 'highest' | 'ai-cloud' | 'dev-tools')}
                className={cn(
                  'whitespace-nowrap shrink-0 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1565FF]',
                  isSelected
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Vertical List of Deals (Original UI matching Screenshot 2) */}
        {!blackFridayVisible || isSectionLoading('black-friday') ? (
          <DealGridSkeleton variant="list" count={blackFridayPageSize} />
        ) : (
          <motion.div
            key={`${blackFridayTab}-${blackFridayPage}`}
            variants={dealGridContainerVariants}
            initial="hidden"
            animate="show"
            className="divide-y divide-slate-100 dark:divide-slate-800 pt-1"
          >
            <AnimatePresence mode="popLayout">
              {paginatedBlackFridayDeals.map((deal) => {
                return (
                  <motion.div
                    layout="position"
                    layoutId={`bf-deal-${deal.id}`}
                    key={deal.id}
                    variants={dealCardItemVariants}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    transition={springTransition}
                    onClick={() => onRevealDeal(deal)}
                    className="py-4 first:pt-2 last:pb-2 flex items-start gap-3.5 sm:gap-4.5 cursor-pointer group hover:bg-slate-50/70 dark:hover:bg-slate-900/50 rounded-xl px-2 -mx-2 transition-colors"
                  >
                    {/* Left Column: Brand Logo + Badge ("+X Deals") */}
                    <div className="shrink-0 flex flex-col items-center">
                      <BrandLogo
                        brandSlug={deal.brandSlug}
                        brandName={deal.brandName}
                        logoUrl={deal.logoUrl}
                        initials={deal.brandInitials}
                        colorClass={deal.brandColor}
                        size="md"
                        className="w-12 h-12 rounded-xl shadow-2xs"
                      />
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-semibold mt-1.5 whitespace-nowrap">
                        +{deal.extraDealsCount || 2} {deal.extraDealsCount === 1 ? 'Deal' : 'Deals'}
                      </span>
                    </div>

                    {/* Right Column: Metadata, Timestamp, Title & Snippet */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {deal.brandName}
                        </span>
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          #HotDeal
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Eye className="h-3 w-3" />
                          {formatStatNumber(deal.views)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MousePointerClick className="h-3 w-3 text-slate-400" />
                          {formatStatNumber(deal.clicks)} clicks
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          <time
                            dateTime={toIsoTimestamp(deal.verifiedTimestamp)}
                            title={formatVerifiedExactDate(deal.verifiedTimestamp)}
                          >
                            {formatVerifiedAgo(deal.verifiedTimestamp, deal.verifiedAgo)}
                          </time>
                        </span>
                        <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium">
                          Limited Time
                        </span>
                      </div>

                      <div className="pt-0.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200/80 dark:border-red-900/50">
                          {deal.valueBadge}
                        </span>
                      </div>

                      <h3 className="text-[15px] sm:text-base font-semibold leading-snug text-slate-900 dark:text-slate-100 line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 text-left pt-0.5">
                        {deal.title}
                      </h3>

                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2 text-left pt-0.5">
                        {deal.shortDescription}
                      </p>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}

        {/* Hot Deals Pagination Buttons */}
        {sortedBlackFridayDeals.length > blackFridayPageSize && (
          <div className="pt-2">
            <Pagination
              currentPage={blackFridayPage}
              totalPages={Math.ceil(sortedBlackFridayDeals.length / blackFridayPageSize)}
              onPageChange={(p) => {
                setBlackFridayPage(p);
                triggerLazyFetch('black-friday', 200);
              }}
              totalItems={sortedBlackFridayDeals.length}
              pageSize={blackFridayPageSize}
              itemLabel="hot deals"
            />
          </div>
        )}
      </section>
      )}

      {/* 3. New Arrivals Section */}
      <section ref={newArrivalsRef} className="space-y-4 pt-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              New Arrivals
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
              NEW
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/brands')}
            className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Show all</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Clean Stacked Cards for New Arrivals with Shimmer Skeleton */}
        {!newArrivalsVisible || isSectionLoading('new-arrivals') ? (
          <DealGridSkeleton variant="stacked" count={newArrivalsPageSize} />
        ) : (
          <motion.div
            key={`new-arrivals-page-${newArrivalsPage}`}
            variants={dealGridContainerVariants}
            initial="hidden"
            animate="show"
            className="space-y-3.5 sm:space-y-4"
          >
            <AnimatePresence mode="popLayout">
              {paginatedNewArrivals.map((deal) => {
                return (
                  <motion.div
                    layout="position"
                    layoutId={`new-arrival-${deal.id}`}
                    key={deal.id}
                    variants={dealCardItemVariants}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    transition={springTransition}
                    onClick={() => onRevealDeal(deal)}
                    className="group rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-2xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 active:scale-[0.99] transition-all cursor-pointer text-left flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      {/* Top: Logo & Brand + Badge */}
                      <div className="flex items-start gap-3.5">
                        <BrandLogo
                          brandSlug={deal.brandSlug}
                          brandName={deal.brandName}
                          logoUrl={deal.logoUrl}
                          initials={deal.brandInitials}
                          colorClass={deal.brandColor}
                          size="md"
                          className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl shadow-2xs shrink-0 mt-0.5"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {deal.brandName}
                            </span>
                            <span className="inline-block max-w-full truncate text-[10.5px] sm:text-[11px] font-bold uppercase tracking-wider bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 border border-blue-200/80 dark:border-blue-900/60 px-2.5 py-0.5 rounded-md">
                              {deal.valueBadge}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3 text-emerald-500 shrink-0" />
                            <time
                              dateTime={toIsoTimestamp(deal.verifiedTimestamp)}
                              title={formatVerifiedExactDate(deal.verifiedTimestamp)}
                            >
                              {formatVerifiedLabel(
                                deal.verifiedTimestamp,
                                'Verified',
                                deal.verifiedAgo
                              )}
                            </time>
                          </p>
                        </div>
                      </div>

                      {/* Title & Description */}
                      <div className="space-y-1 pt-0.5">
                        <h3 className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-slate-50 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors line-clamp-2 leading-snug">
                          {deal.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {deal.shortDescription}
                        </p>
                      </div>
                    </div>

                    {/* Bottom CTA Button */}
                    <div className="pt-2 mt-3.5">
                      <button
                        type="button"
                        className="w-full h-10 sm:h-11 rounded-xl bg-slate-950 group-hover:bg-slate-800 dark:bg-white dark:group-hover:bg-slate-100 text-white dark:text-slate-950 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                      >
                        <span>{hasCouponCode(deal) ? 'Get Code' : 'Claim Deal'}</span>
                        {hasCouponCode(deal) ? (
                          <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                        )}
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}

        {/* New Arrivals Pagination Buttons */}
        {deals.length > newArrivalsPageSize && (
          <div className="pt-2">
            <Pagination
              currentPage={newArrivalsPage}
              totalPages={Math.min(4, Math.ceil(deals.length / newArrivalsPageSize))}
              onPageChange={(p) => {
                setNewArrivalsPage(p);
                triggerLazyFetch('new-arrivals', 200);
              }}
              totalItems={Math.min(16, deals.length)}
              pageSize={newArrivalsPageSize}
              itemLabel="new arrivals"
            />
          </div>
        )}
      </section>

      {/* 4. Popular Brands Section (Compact Brand Directory Grid) */}
      <section className="space-y-4 pt-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Crown className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Popular Brands
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/brands')}
            className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <span>Show all</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Compact Brand Directory Grid with Skeleton while Supabase hydrates */}
        {isGlobalLoading && popularBrandsList.length === 0 ? (
          <PopularBrandsSkeleton count={12} />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
            {popularBrandsList.map((brand) => (
              <button
                key={brand.slug}
                type="button"
                onClick={() => onNavigate(`/brands/${brand.slug}`)}
                className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-shadow text-left cursor-pointer group shadow-2xs"
              >
                <BrandLogo
                  brandSlug={brand.slug}
                  brandName={brand.name}
                  logoUrl={brand.logoUrl}
                  initials={brand.initials}
                  colorClass={brand.colorClass}
                  size="sm"
                  className="h-8 w-8 shrink-0"
                />
                <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate min-w-0 flex-1">
                  {brand.name}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 5. Trending Deals Section (Original Scroll Snap Carousel UI) */}
      <section ref={trendingRef} className="space-y-4 pt-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Trending Deals
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300">
              HOT
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Scroll Navigation Arrows */}
            <div className="hidden sm:flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollTrending('left')}
                className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Scroll left"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollTrending('right')}
                className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Scroll right"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/brands')}
              className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>Show all</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Scroll Snap Carousel matching original UI */}
        {!trendingVisible || isSectionLoading('trending-deals') ? (
          <DealGridSkeleton variant="carousel" count={4} />
        ) : (
          <div
            ref={trendingScrollRef}
            className="flex items-stretch gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0 scroll-pl-4 sm:scroll-pl-0 scroll-pr-4 sm:scroll-pr-0 pb-2 overscroll-x-contain touch-manipulation"
          >
            {trendingList.map((deal) => (
              <div
                key={deal.id}
                onClick={() => onRevealDeal(deal)}
                className="w-[84vw] min-w-[270px] max-w-[325px] sm:w-[320px] shrink-0 snap-start p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 active:scale-[0.99] transition-all text-left flex flex-col justify-between cursor-pointer group min-h-[220px]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <BrandLogo
                      brandSlug={deal.brandSlug}
                      brandName={deal.brandName}
                      logoUrl={deal.logoUrl}
                      initials={deal.brandInitials}
                      colorClass={deal.brandColor}
                      size="md"
                      className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl shadow-2xs shrink-0"
                    />
                    <span
                      title={deal.valueBadge}
                      className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-900/60 px-2.5 py-0.5 rounded-md shrink min-w-0 truncate max-w-[65%]"
                    >
                      {deal.valueBadge}
                    </span>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {deal.brandName}
                    </span>
                    <h4 className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors line-clamp-2 leading-snug">
                      {deal.title}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 pt-0.5 leading-relaxed">
                      {deal.shortDescription}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                    <Flame className="h-3.5 w-3.5" />
                    Popular this week
                  </span>
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {getDealTypeHashtag(deal.dealType)}
                  </span>
                </div>
              </div>
            ))}
            {/* Trailing spacer to preserve end padding on mobile scroll */}
            <div className="shrink-0 w-3 sm:hidden pointer-events-none" aria-hidden="true" />
          </div>
        )}
      </section>

      {/* 6. Recently Verified Section */}
      <section id="recently-verified-section" ref={verifiedRef} className="space-y-4 pt-2 scroll-mt-20">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-slate-700 dark:text-slate-300" />
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Recently Verified
          </h2>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
          {[
            { id: 'latest', label: 'Latest' },
            { id: 'updated', label: 'Recently Updated' },
            { id: 'popular', label: 'Most Popular' },
          ].map((tab) => {
            const isSelected = recentlyVerifiedTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRecentlyVerifiedTab(tab.id as 'latest' | 'updated' | 'popular')}
                className={cn(
                  'whitespace-nowrap shrink-0 px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1565FF]',
                  isSelected
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Vertical List of Deals with Shimmer Skeleton & Pagination */}
        {!verifiedVisible || isSectionLoading('verified-deals') ? (
          <DealGridSkeleton variant="list" count={verifiedPageSize} />
        ) : (
          <motion.div
            key={`${recentlyVerifiedTab}-${selectedCategoryChip}-${verifiedPage}`}
            variants={dealGridContainerVariants}
            initial="hidden"
            animate="show"
            className="divide-y divide-slate-100 dark:divide-slate-800 pt-1"
          >
            <AnimatePresence mode="popLayout">
              {paginatedVerifiedDeals.map((deal) => {
                return (
                  <motion.div
                    layout="position"
                    layoutId={`verified-deal-${deal.id}`}
                    key={deal.id}
                    variants={dealCardItemVariants}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    transition={springTransition}
                    onClick={() => onRevealDeal(deal)}
                    className="py-4 first:pt-2 last:pb-2 flex items-start gap-3.5 sm:gap-4.5 cursor-pointer group hover:bg-slate-50/70 dark:hover:bg-slate-900/50 rounded-xl px-2 -mx-2 transition-colors"
                  >
                    {/* Left Column: Brand Logo + Badge ("+X Deals") */}
                    <div className="shrink-0 flex flex-col items-center">
                      <BrandLogo
                        brandSlug={deal.brandSlug}
                        brandName={deal.brandName}
                        logoUrl={deal.logoUrl}
                        initials={deal.brandInitials}
                        colorClass={deal.brandColor}
                        size="md"
                        className="w-12 h-12 rounded-xl shadow-2xs"
                      />
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-semibold mt-1.5 whitespace-nowrap">
                        +{deal.extraDealsCount || 1} {deal.extraDealsCount === 1 ? 'Deal' : 'Deals'}
                      </span>
                    </div>

                    {/* Right Column: Metadata, Timestamp, Title & Snippet */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {deal.brandName}
                        </span>
                        <span className="font-medium">
                          {getDealTypeHashtag(deal.dealType)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Eye className="h-3 w-3" />
                          {formatStatNumber(deal.views)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MousePointerClick className="h-3 w-3 text-slate-400" />
                          {formatStatNumber(deal.clicks)} clicks
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          <time
                            dateTime={toIsoTimestamp(deal.verifiedTimestamp)}
                            title={formatVerifiedExactDate(deal.verifiedTimestamp)}
                          >
                            {formatVerifiedAgo(deal.verifiedTimestamp, deal.verifiedAgo)}
                          </time>
                        </span>
                        {deal.isLimitedTime && (
                          <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                            Limited Time
                          </span>
                        )}
                      </div>

                      <h3 className="text-[15px] sm:text-base font-semibold leading-snug text-slate-900 dark:text-slate-100 line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 text-left pt-0.5">
                        {deal.title}
                      </h3>

                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2 text-left pt-0.5">
                        {deal.shortDescription}
                      </p>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}

        {/* Recently Verified Deals Pagination Buttons */}
        <div className="pt-2">
          <Pagination
            currentPage={verifiedPage}
            totalPages={Math.ceil(sortedVerifiedDeals.length / verifiedPageSize)}
            onPageChange={(p) => {
              setVerifiedPage(p);
              triggerLazyFetch('verified-deals', 200);
              const el = document.getElementById('recently-verified-section');
              if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }}
            totalItems={sortedVerifiedDeals.length}
            pageSize={verifiedPageSize}
            onPageSizeChange={(s) => {
              setVerifiedPageSize(s);
              setVerifiedPage(1);
              triggerLazyFetch('verified-deals', 200);
            }}
            pageSizeOptions={[6, 9, 12, 18]}
            itemLabel="verified deals"
          />
        </div>
      </section>

      {/* Newsletter Card */}
      <div className="rounded-xl sm:rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 text-center space-y-4 shadow-2xs">
        <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
          <BellRing className="h-4 w-4 text-blue-600" />
          <span>STAY UPDATED</span>
        </div>

        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
          Get exclusive software packs, cloud credits, and verified digital deals straight to your inbox weekly.
        </p>

        {newsletterSubscribed ? (
          <div className="space-y-2 pt-2">
            <Sparkles className="h-6 w-6 text-blue-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              You're in! Check your inbox for deals.
            </p>
          </div>
        ) : (
          <div className="space-y-2 max-w-sm mx-auto pt-1">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const cleanEmail = newsletterEmail.trim();
                if (!cleanEmail || newsletterSubmitting) return;
                setNewsletterSubmitting(true);
                setNewsletterError(null);

                const [formspreeRes] = await Promise.all([
                  submitToFormspree({
                    _subject: 'Couponify Newsletter Subscription (Homepage)',
                    formType: 'Newsletter Subscription',
                    source: 'homepage',
                    email: cleanEmail,
                  }),
                  subscribeNewsletterInSupabase(cleanEmail, 'homepage').catch(() => false),
                ]);

                setNewsletterSubmitting(false);
                if (formspreeRes.ok) {
                  setNewsletterSubscribed(true);
                } else {
                  setNewsletterError(formspreeRes.error || 'Subscription failed. Please try again.');
                }
              }}
              className="flex flex-col sm:flex-row items-center justify-center gap-2"
            >
              <input
                type="email"
                name="email"
                required
                disabled={newsletterSubmitting}
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="Your email address..."
                className="w-full h-10 px-3.5 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-[#1565FF] disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={newsletterSubmitting}
                className="w-full sm:w-auto h-10 px-5 rounded-lg sm:rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-xs sm:text-sm shrink-0 transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1565FF]"
              >
                {newsletterSubmitting ? 'Subscribing...' : 'Subscribe'}
              </button>
            </form>
            {newsletterError && (
              <p className="text-xs text-red-600 dark:text-red-400">{newsletterError}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// PAGE 2: STANDALONE DEAL DETAIL PAGE (/deals/[slug])
// ============================================================================
interface DealDetailPageProps {
  deal?: Deal;
  allDeals: Deal[];
  onNavigate: (path: string) => void;
  onRevealDeal: (deal: Deal) => void;
  onIncrementClick: (dealId: string) => void;
}

export const DealDetailPage: React.FC<DealDetailPageProps> = ({
  deal,
  allDeals,
  onNavigate,
  onRevealDeal,
  onIncrementClick,
}) => {
  const [codeRevealed, setCodeRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [topCopied, setTopCopied] = useState(false);
  const [shared, setShared] = useState(false);
  const [voteState, setVoteState] = useState<'up' | 'down' | null>(null);
  const { isGlobalLoading, isSectionLoading } = useDealsLoading();

  // Scroll-based loading trigger for Related Deals in coupon details
  const [relatedRef, relatedVisible] = useIntersectionObserver<HTMLDivElement>({
    rootMargin: '150px 0px',
    freezeOnceVisible: true,
  });

  if (!deal && isGlobalLoading) {
    return <DealDetailSkeleton />;
  }

  if (!deal) {
    return (
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          Deal not found
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          This promotion may have expired or been moved. Explore active verified discounts below.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button onClick={() => onNavigate('/')}>Back to Deals</Button>
          <Button variant="outline" onClick={() => onNavigate('/brands')}>
            Browse Brands
          </Button>
        </div>
      </div>
    );
  }

  const relatedDeals = allDeals
    .filter((d) => d.categorySlug === deal.categorySlug && d.id !== deal.id)
    .slice(0, 3);

  const fallbackRelated =
    relatedDeals.length >= 3
      ? relatedDeals
      : [
          ...relatedDeals,
          ...allDeals.filter((d) => d.id !== deal.id && !relatedDeals.includes(d)),
        ].slice(0, 3);

  const handleCopy = () => {
    setCodeRevealed(true);
    onIncrementClick(deal.id);
    navigator.clipboard?.writeText(deal.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleTopCopy = () => {
    onIncrementClick(deal.id);
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setTopCopied(true);
    setTimeout(() => setTopCopied(false), 2500);
  };

  const handleShare = async () => {
    const shareData = {
      title: `${deal.brandName} - ${deal.title}`,
      text: `Get ${deal.valueBadge} on ${deal.brandName} with Couponify!`,
      url: window.location.href,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    // Fallback if native Web Share is unavailable
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setShared(true);
    setTimeout(() => setShared(false), 2500);
  };

  const displayedSuccessRate =
    voteState === 'up'
      ? Math.min(100, deal.successRate + 1)
      : voteState === 'down'
      ? Math.max(85, deal.successRate - 1)
      : deal.successRate;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 space-y-6 sm:space-y-8 overflow-x-hidden">
      {/* Top Header Row: Breadcrumb & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Breadcrumb
          onNavigate={onNavigate}
          items={[
            { label: 'Home', path: '/' },
            { label: 'Deals', path: '/' },
            { label: deal.categoryName, path: `/categories/${deal.categorySlug}` },
            { label: deal.brandName },
          ]}
        />

        {/* Action Buttons: Copy Link & Share */}
        <div className="flex items-center gap-2 self-start sm:self-auto -mt-3 sm:-mt-5">
          <button
            type="button"
            onClick={handleTopCopy}
            className={cn(
              'h-8.5 min-w-[76px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-2xs overflow-hidden',
              topCopied
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
            )}
            title="Copy shareable link"
          >
            <AnimatePresence mode="wait" initial={false}>
              {topCopied ? (
                <motion.span
                  key="copied"
                  initial={{ opacity: 0, y: 3, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -3, scale: 0.92 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold"
                >
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copied!</span>
                </motion.span>
              ) : (
                <motion.span
                  key="copy"
                  initial={{ opacity: 0, y: 3, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -3, scale: 0.92 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="inline-flex items-center gap-1.5"
                >
                  <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Copy</span>
                </motion.span>
              )}
            </AnimatePresence>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="h-8.5 px-3 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-2xs"
            title="Share this deal"
          >
            {shared ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span>Link Copied</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                <span>Share</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Responsive Grid: Main Content + Sticky Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Main Content (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 lg:p-8 space-y-5 sm:space-y-6 shadow-2xs text-left">
            {/* Top Brand & Metadata Header (Strictly responsive, zero overflow) */}
            <div className="flex items-start gap-3.5 sm:gap-4.5">
              <button
                type="button"
                onClick={() => onNavigate(`/brands/${deal.brandSlug}`)}
                className="cursor-pointer shrink-0 mt-0.5"
                aria-label={`View ${deal.brandName} brand`}
              >
                <BrandLogo
                  brandSlug={deal.brandSlug}
                  brandName={deal.brandName}
                  logoUrl={deal.logoUrl}
                  initials={deal.brandInitials}
                  colorClass={deal.brandColor}
                  size="lg"
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl shadow-2xs"
                />
              </button>

              <div className="min-w-0 flex-1 space-y-1.5">
                {/* Brand Name, Category & Verified Status */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/brands/${deal.brandSlug}`)}
                    className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50 hover:text-blue-600 transition-colors cursor-pointer truncate"
                  >
                    {deal.brandName}
                  </button>
                  <CategoryBadge
                    categorySlug={deal.categorySlug}
                    categoryName={deal.categoryName}
                    size="xs"
                    onClick={() => onNavigate(`/categories/${deal.categorySlug}`)}
                  />
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200/80 dark:border-emerald-800/80 shrink-0">
                    <ShieldCheck className="h-3 w-3" />
                    Verified
                  </span>
                </div>

                {/* Quiet Metadata Line */}
                <p className="text-xs text-slate-500 dark:text-slate-400 pt-0.5 flex items-center gap-1.5 flex-wrap">
                  <span>{hasCouponCode(deal) ? `Verified ${deal.dealType.toLowerCase()}` : 'Direct Promotion • No Code Needed'}</span>
                  <span className="text-slate-300 dark:text-slate-600">•</span>
                  <time
                    dateTime={toIsoTimestamp(deal.verifiedTimestamp)}
                    title={formatVerifiedExactDate(deal.verifiedTimestamp)}
                  >
                    {formatVerifiedLabel(deal.verifiedTimestamp, 'Tested', deal.verifiedAgo)}
                  </time>
                  <span className="text-slate-300 dark:text-slate-600">•</span>
                  <span>{deal.clicks.toLocaleString()} claims</span>
                </p>
              </div>
            </div>

            {/* Deal Title */}
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50 leading-snug break-words">
              {deal.title}
            </h1>

            {/* Short Description */}
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed font-normal">
              {deal.shortDescription}
            </p>

            {/* Large Interactive Offer / Promo Box */}
            {hasCouponCode(deal) ? (
              <div className="rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-gradient-to-b from-blue-50/60 via-blue-50/20 to-transparent dark:from-blue-950/30 dark:via-slate-900 dark:to-slate-900 p-4 sm:p-5 lg:p-6 space-y-3.5 shadow-xs">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-blue-600" />
                    <span>Coupon Code</span>
                  </span>
                </div>

                {/* Inner Code Reveal Card */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-xl border border-dashed border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-2xs">
                  <div className="flex flex-col items-center sm:items-start justify-center min-w-0 flex-1 px-2">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-0.5">
                      Coupon Code
                    </span>
                    <code className="text-center sm:text-left text-lg sm:text-xl font-mono font-bold tracking-widest text-blue-600 dark:text-blue-400 select-all">
                      {codeRevealed ? deal.code : `${deal.code.slice(0, 4)}••••••`}
                    </code>
                  </div>

                  <Button
                    size="default"
                    variant={copied ? 'emerald' : 'default'}
                    onClick={handleCopy}
                    className="h-11 sm:h-12 px-6 font-semibold rounded-xl focus-visible:ring-2 focus-visible:ring-blue-600 active:scale-[0.98] transition-all cursor-pointer shadow-xs shrink-0"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {copied ? (
                        <motion.span
                          key="copied"
                          initial={{ opacity: 0, y: 3, scale: 0.92 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -3, scale: 0.92 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className="inline-flex items-center gap-2 text-sm"
                        >
                          <Check className="h-4 w-4 text-white" />
                          <span>Copied!</span>
                        </motion.span>
                      ) : (
                        <motion.span
                          key="copy"
                          initial={{ opacity: 0, y: 3, scale: 0.92 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -3, scale: 0.92 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className="inline-flex items-center gap-2 text-sm"
                        >
                          <Copy className="h-4 w-4" />
                          <span>{codeRevealed ? 'Copy Code' : 'Reveal & Copy Code'}</span>
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </Button>
                </div>

                {/* Code Box Footer Stats (Responsive wrapping) */}
                <div className="flex flex-col xs:flex-row items-start xs:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-blue-100 dark:border-blue-900/40">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>
                      <time
                        dateTime={toIsoTimestamp(deal.verifiedTimestamp)}
                        title={formatVerifiedExactDate(deal.verifiedTimestamp)}
                      >
                        {formatVerifiedLabel(deal.verifiedTimestamp, 'Tested', deal.verifiedAgo)}
                      </time>{' '}
                      by editorial team
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <MousePointerClick className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>{deal.clicks.toLocaleString()} successful redemptions</span>
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-gradient-to-b from-emerald-50/60 via-emerald-50/20 to-transparent dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900 p-4 sm:p-5 lg:p-6 space-y-3.5 shadow-xs">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Direct Promotion • No Code Required</span>
                  </span>
                </div>

                {/* Inner Direct Claim Card */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-2xs">
                  <div className="flex flex-col items-center sm:items-start justify-center min-w-0 flex-1 px-2">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-0.5">
                      Offer Activation
                    </span>
                    <div className="text-center sm:text-left text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400">
                      Offer Activated Automatically
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 text-center sm:text-left">
                      No coupon code required. Discount is activated directly through the partner link.
                    </p>
                  </div>

                  {sanitizeExternalUrl(deal.officialUrl) && (
                    <a
                      href={sanitizeExternalUrl(deal.officialUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onIncrementClick(deal.id)}
                      className="h-11 sm:h-12 px-6 font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm inline-flex items-center justify-center gap-2 focus-visible:ring-2 focus-visible:ring-emerald-500 active:scale-[0.98] transition-all cursor-pointer shadow-xs shrink-0"
                    >
                      <span>Claim Deal on {deal.brandName}</span>
                      <ArrowUpRight className="h-4 w-4" />
                    </a>
                  )}
                </div>

                {/* Offer Box Footer Stats */}
                <div className="flex flex-col xs:flex-row items-start xs:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-emerald-100 dark:border-emerald-900/40">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>
                      <time
                        dateTime={toIsoTimestamp(deal.verifiedTimestamp)}
                        title={formatVerifiedExactDate(deal.verifiedTimestamp)}
                      >
                        {formatVerifiedLabel(deal.verifiedTimestamp, 'Tested', deal.verifiedAgo)}
                      </time>{' '}
                      by editorial team
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <MousePointerClick className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>{deal.clicks.toLocaleString()} successful redemptions</span>
                  </span>
                </div>
              </div>
            )}

            {/* Redemption Instructions (Numbered steps) */}
            <div className="space-y-3.5 pt-3">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2">
                How to Redeem this Deal
              </h2>
              <div className="space-y-2.5">
                {(hasCouponCode(deal)
                  ? deal.redemptionSteps
                  : [
                      `Click "Claim Deal on ${deal.brandName}" to open the official offer page.`,
                      `The ${deal.valueBadge} discount or credit will be automatically applied to your session.`,
                      `Complete signup or checkout on ${deal.brandName} to enjoy your verified savings!`,
                    ]
                ).map((step, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-300 text-left"
                  >
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed flex-1">{step}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Terms & Conditions */}
            <div className="space-y-3 pt-3 border-t border-slate-200/80 dark:border-slate-800">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2">
                Terms & Conditions
              </h2>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed text-left">
                {(deal.eligibility || ['Valid for registered accounts. Redeemable during checkout.']).map((term: string, idx: number) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{term}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Sticky Sidebar (4 cols) */}
        <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-20">
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-2xs text-left">
            <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-slate-100">
              Deal Verification Status
            </h3>

            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-400 divide-y divide-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between pt-1">
                <span className="text-slate-500">Status</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified Active
                </span>
              </div>
              <div className="flex items-center justify-between pt-2.5">
                <span className="text-slate-500">Last Tested</span>
                <time
                  className="font-medium text-slate-700 dark:text-slate-300"
                  dateTime={toIsoTimestamp(deal.verifiedTimestamp)}
                  title={formatVerifiedExactDate(deal.verifiedTimestamp)}
                >
                  {formatVerifiedAgo(deal.verifiedTimestamp, deal.verifiedAgo)}
                </time>
              </div>
              <div className="flex items-center justify-between pt-2.5">
                <span className="text-slate-500">Success Rate</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{displayedSuccessRate}%</span>
              </div>
              <div className="flex items-center justify-between pt-2.5">
                <span className="text-slate-500 flex items-center gap-1">
                  <MousePointerClick className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span>Total Clicks</span>
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">{deal.clicks.toLocaleString()}</span>
              </div>
            </div>

            {/* Visit Official Site Action */}
            {sanitizeExternalUrl(deal.officialUrl) && (
              <a
                href={sanitizeExternalUrl(deal.officialUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-11 sm:h-12 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-xs active:scale-[0.98] transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span>Visit Official Site</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            )}

            {/* Feedback Thumbs */}
            <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5 text-center">
              <p className="text-xs text-slate-500">Did this deal work for you?</p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setVoteState('up')}
                  className={cn(
                    'h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-95',
                    voteState === 'up'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-700'
                      : 'border-slate-200/90 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                  )}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  <span>Yes, worked</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoteState('down')}
                  className={cn(
                    'h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-95',
                    voteState === 'down'
                      ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-950/80 dark:text-red-300 dark:border-red-700'
                      : 'border-slate-200/90 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                  )}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                  <span>No, expired</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Related Deals Section with Custom High-Polish Cards */}
      <section ref={relatedRef} className="space-y-4 pt-6 border-t border-slate-200/80 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-left">
              Related Deals in {deal.categoryName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 text-left">
              More verified software discounts and packs in {deal.categoryName}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate(`/categories/${deal.categorySlug}`)}
            className="text-xs sm:text-sm font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 inline-flex items-center gap-1 self-start sm:self-auto cursor-pointer transition-colors"
          >
            <span>View all in {deal.categoryName}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {!relatedVisible || isSectionLoading('related-deals') ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-2xs text-left space-y-3"
              >
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl skeleton-shimmer shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-4 w-24 rounded skeleton-shimmer" />
                    <div className="h-3.5 w-32 rounded skeleton-shimmer" />
                  </div>
                </div>
                <div className="h-4 w-4/5 rounded skeleton-shimmer mt-2" />
                <div className="h-3 w-36 rounded skeleton-shimmer" />
                <div className="h-10 w-full rounded-xl skeleton-shimmer mt-3" />
              </div>
            ))}
          </div>
        ) : (
          <motion.div
            variants={dealGridContainerVariants}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
          >
            <AnimatePresence mode="popLayout">
              {fallbackRelated.map((relDeal) => {
                return (
                  <motion.div
                    layout="position"
                    layoutId={`rel-deal-${relDeal.id}`}
                    key={relDeal.id}
                    variants={dealCardItemVariants}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    transition={springTransition}
                    onClick={() => onNavigate(`/deals/${relDeal.slug}`)}
                    className="group rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-2xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 active:scale-[0.99] transition-all cursor-pointer text-left flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      {/* Top: Logo & Brand + Badge */}
                      <div className="flex items-start gap-3.5">
                        <BrandLogo
                          brandSlug={relDeal.brandSlug}
                          brandName={relDeal.brandName}
                          logoUrl={relDeal.logoUrl}
                          initials={relDeal.brandInitials}
                          colorClass={relDeal.brandColor}
                          size="md"
                          className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl shadow-2xs shrink-0 mt-0.5"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {relDeal.brandName}
                            </span>
                            <span className="inline-block max-w-full truncate text-[10.5px] font-bold uppercase tracking-wider bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 border border-blue-200/80 dark:border-blue-900/60 px-2 py-0.5 rounded-md">
                              {relDeal.valueBadge}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3 text-emerald-500 shrink-0" />
                            <time
                              dateTime={toIsoTimestamp(relDeal.verifiedTimestamp)}
                              title={formatVerifiedExactDate(relDeal.verifiedTimestamp)}
                            >
                              {formatVerifiedLabel(
                                relDeal.verifiedTimestamp,
                                'Verified',
                                relDeal.verifiedAgo
                              )}
                            </time>
                          </p>
                        </div>
                      </div>

                      {/* Title & Description */}
                      <div className="space-y-1 pt-0.5">
                        <h3 className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-slate-50 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors line-clamp-2 leading-snug">
                          {relDeal.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {relDeal.shortDescription}
                        </p>
                      </div>
                    </div>

                    {/* Bottom CTA Button */}
                    <div className="pt-2 mt-3.5">
                      <button
                        type="button"
                        className="w-full h-10 rounded-xl bg-slate-950 group-hover:bg-slate-800 dark:bg-white dark:group-hover:bg-slate-100 text-white dark:text-slate-950 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                      >
                        <span>{hasCouponCode(relDeal) ? 'Get Code' : 'Claim Deal'}</span>
                        {hasCouponCode(relDeal) ? (
                          <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                        )}
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        )}
      </section>
    </div>
  );
};
