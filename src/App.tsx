import React, { useState, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import {
  BlogArticle,
  Brand,
  Deal,
  Category,
  PerkItem,
  SeoConfigMap,
  TopBannerConfig,
  FeaturedItemConfig,
} from './types';
import { supabase } from './lib/supabase';
import {
  fetchFullWebsiteStateFromSupabase,
  upsertDealToSupabase,
  deleteDealFromSupabase,
  incrementDealEngagementInSupabase,
  upsertBrandToSupabase,
  deleteBrandFromSupabase,
  upsertCategoryToSupabase,
  deleteCategoryFromSupabase,
  restoreDefaultCategoriesInSupabase,
  upsertArticleToSupabase,
  deleteArticleFromSupabase,
  upsertSiteSettingToSupabase,
  rowToDeal,
  HydratedSiteData,
} from './lib/supabaseService';
import {
  calculateDealTrendingScore,
  getEffectiveDailyClicks,
  getTodayUtcDateString,
} from './utils/ranking';
import { formatVerifiedAgo, normalizeTimestampMs } from './utils/time';
import { LayoutShell } from './components/LayoutShell';
import { AdminAuthGate } from './components/AdminAuthGate';
import { HomePage, DealDetailPage } from './pages/HomeAndDealPages';
import {
  BrandsDirectoryPage,
  BrandDetailPage,
  CategoriesDirectoryPage,
  CategoryDetailPage,
} from './pages/BrandsAndCategoriesPages';
import {
  PerksPage,
  SubmitAndAdvertisePage,
} from './pages/PerksBlogSubmitPages';
import { BlogPage } from './pages/BlogPage';
import {
  AboutPage,
  ContactPage,
  PrivacyPolicyPage,
  TermsAndDisclosurePage,
} from './pages/CompanyAndLegalPages';
import { SavedDealsProvider } from './context/SavedDealsContext';
import { CustomPopupProvider } from './context/CustomPopupContext';
import { DealsLoadingProvider } from './context/DealsLoadingContext';
import { SavedDealsPage } from './pages/SavedDealsPage';
import { RecentAlertsPage } from './pages/RecentAlertsPage';
import { SearchPage } from './pages/SearchPage';
import { AdminPanelPage } from './pages/AdminPanelPage';
import { AdminDealEditorPage } from './pages/AdminDealEditorPage';
import { AdminBlogEditorPage } from './pages/AdminBlogEditorPage';

const EMPTY_BANNER: TopBannerConfig = {
  id: 'banner-main',
  isActive: false,
  badgeText: '',
  message: '',
  ctaText: '',
  linkUrl: '',
  isExternal: false,
  themeStyle: 'primary',
};

const EMPTY_FEATURED_ITEM: FeaturedItemConfig = {
  id: 'featured-empty',
  isActive: false,
  brandSlug: '',
  brandName: '',
  badgeLabel: '',
  title: '',
  description: '',
  ctaText: '',
  ctaUrl: '',
  isExternal: false,
};

export default function App() {
  const [currentPath, setCurrentPath] = useState<string>(() => {
    const p = window.location.pathname;
    return p && p !== '' ? p : '/';
  });

  // In-memory admin session token (intentionally cleared on reload; never persisted to web storage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  // Persistent dark mode UI preference via localStorage
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('couponify_theme');
      if (saved !== null) {
        return saved === 'dark';
      }
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches || false;
    } catch {
      return false;
    }
  });

  // Persistent seasonal Christmas theme preference via localStorage (enabled by default)
  const [christmasMode, setChristmasMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('couponify_christmas_theme');
      if (saved !== null) {
        return saved === 'on';
      }
      return true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('christmas', christmasMode);
    try {
      localStorage.setItem('couponify_christmas_theme', christmasMode ? 'on' : 'off');
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }, [christmasMode]);

  const handleToggleChristmasMode = useCallback(() => {
    setChristmasMode((prev) => !prev);
  }, []);

  // Database-only application states (100% hydrated from Supabase)
  const [deals, setDeals] = useState<Deal[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [perks, setPerks] = useState<PerkItem[]>([]);
  const [articles, setArticles] = useState<BlogArticle[]>([]);
  const [topBanner, setTopBanner] = useState<TopBannerConfig>(EMPTY_BANNER);
  const [featuredItems, setFeaturedItems] = useState<FeaturedItemConfig[]>([]);
  const [searchWords, setSearchWords] = useState<string[]>([]);
  const [seoConfigs, setSeoConfigs] = useState<SeoConfigMap>({});

  const featuredItem = featuredItems[0] || EMPTY_FEATURED_ITEM;

  const [activeModalDeal, setActiveModalDeal] = useState<Deal | null>(null);

  // Keep relative verification labels fresh while the tab remains open
  useEffect(() => {
    const refreshLabels = () => {
      const now = Date.now();
      setDeals((prev) => {
        let changed = false;
        const next = prev.map((deal) => {
          const nextLabel = formatVerifiedAgo(deal.verifiedTimestamp, deal.verifiedAgo, now);
          if (nextLabel === deal.verifiedAgo) return deal;
          changed = true;
          return { ...deal, verifiedAgo: nextLabel };
        });
        return changed ? next : prev;
      });
      setActiveModalDeal((prev) => {
        if (!prev) return prev;
        const nextLabel = formatVerifiedAgo(prev.verifiedTimestamp, prev.verifiedAgo, now);
        return nextLabel === prev.verifiedAgo ? prev : { ...prev, verifiedAgo: nextLabel };
      });
    };

    const intervalId = window.setInterval(refreshLabels, 60_000);
    return () => window.clearInterval(intervalId);
  }, []);
  const [commandOpen, setCommandOpen] = useState<boolean>(false);
  const [isInitialHydrating, setIsInitialHydrating] = useState<boolean>(true);

  // Apply hydrated state from Supabase directly
  const applyHydratedSiteData = useCallback((hydrated: HydratedSiteData) => {
    setDeals(hydrated.deals || []);
    setBrands(hydrated.brands || []);
    setCategories(hydrated.categories || []);
    setPerks(hydrated.perks || []);
    setArticles(hydrated.articles || []);
    setTopBanner(hydrated.topBanner || EMPTY_BANNER);
    setFeaturedItems(hydrated.featuredItems || []);
    setSearchWords(hydrated.searchWords || []);
    setSeoConfigs(hydrated.seoConfigs || {});
  }, []);

  // Hydrate entire website strictly from Supabase on startup & subscribe to realtime table updates
  useEffect(() => {
    let cancelled = false;
    fetchFullWebsiteStateFromSupabase()
      .then((hydrated) => {
        if (cancelled || !hydrated.tablesReady) return;
        applyHydratedSiteData(hydrated);
      })
      .finally(() => {
        if (!cancelled) {
          setIsInitialHydrating(false);
        }
      });

    const channel = supabase
      .channel('couponify-realtime-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'deals' },
        (payload) => {
          if (cancelled) return;
          if (payload.eventType === 'DELETE' && payload.old?.id) {
            setDeals((prev) => prev.filter((d) => d.id !== payload.old.id));
            return;
          }
          if ((payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') && payload.new) {
            const incoming = rowToDeal(payload.new);
            setDeals((prev) => {
              const exists = prev.some((d) => d.id === incoming.id);
              return exists
                ? prev.map((d) => (d.id === incoming.id ? incoming : d))
                : [incoming, ...prev];
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'brands' },
        () => {
          fetchFullWebsiteStateFromSupabase().then((updated) => {
            if (!cancelled && updated.tablesReady) {
              applyHydratedSiteData(updated);
            }
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'categories' },
        () => {
          fetchFullWebsiteStateFromSupabase().then((updated) => {
            if (!cancelled && updated.tablesReady) {
              applyHydratedSiteData(updated);
            }
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'site_settings' },
        () => {
          fetchFullWebsiteStateFromSupabase().then((updated) => {
            if (!cancelled && updated.tablesReady) {
              applyHydratedSiteData(updated);
            }
          });
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [applyHydratedSiteData]);

  // Sync dark mode class on <html> and persist UI preference
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      try {
        localStorage.setItem('couponify_theme', 'dark');
      } catch {}
    } else {
      root.classList.remove('dark');
      try {
        localStorage.setItem('couponify_theme', 'light');
      } catch {}
    }
  }, [darkMode]);

  const handleToggleDarkMode = () => {
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-theme-transition-lock', 'true');
    styleEl.textContent =
      '*, *::before, *::after { -webkit-transition: none !important; -moz-transition: none !important; -o-transition: none !important; -ms-transition: none !important; transition: none !important; }';
    document.head.appendChild(styleEl);

    const nextMode = !darkMode;

    const root = document.documentElement;
    if (nextMode) {
      root.classList.add('dark');
      try {
        localStorage.setItem('couponify_theme', 'dark');
      } catch {}
    } else {
      root.classList.remove('dark');
      try {
        localStorage.setItem('couponify_theme', 'light');
      } catch {}
    }

    flushSync(() => {
      setDarkMode(nextMode);
    });

    if (document.body) {
      window.getComputedStyle(document.body).opacity;
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (styleEl.parentNode) {
          styleEl.parentNode.removeChild(styleEl);
        }
      });
    });
  };

  // Listen for browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname || '/');
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleNavigate = (path: string) => {
    setCurrentPath(path);
    try {
      window.history.pushState({}, '', path);
    } catch {
      // Ignore history pushState restriction in sandboxed iframe if any
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [currentPath]);

  // Synchronize document <title>, <meta description>, and OpenGraph / Twitter tags from DB SEO config
  useEffect(() => {
    const [path] = currentPath.split('?');
    let configKey = 'home';
    if (path === '/' || path === '') configKey = 'home';
    else if (path === '/categories' || path.startsWith('/categories/')) configKey = 'categories';
    else if (path === '/brands' || path.startsWith('/brands/')) configKey = 'brands';
    else if (path === '/packs' || path === '/perks') configKey = 'packs';
    else if (path === '/blog' || path.startsWith('/blog/')) configKey = 'blog';
    else if (path === '/alerts') configKey = 'alerts';
    else if (path === '/search') configKey = 'search';

    const currentSeo = seoConfigs[configKey] || seoConfigs['home'];
    if (!currentSeo) return;

    if (currentSeo.title) {
      document.title = currentSeo.title;
    }

    const setMetaTag = (attribute: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector(`meta[${attribute}="${key}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attribute, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    if (currentSeo.description) {
      setMetaTag('name', 'description', currentSeo.description);
    }
    if (currentSeo.ogTitle || currentSeo.title) {
      setMetaTag('property', 'og:title', currentSeo.ogTitle || currentSeo.title);
      setMetaTag('name', 'twitter:title', currentSeo.ogTitle || currentSeo.title);
    }
    if (currentSeo.ogDescription || currentSeo.description) {
      setMetaTag('property', 'og:description', currentSeo.ogDescription || currentSeo.description);
      setMetaTag('name', 'twitter:description', currentSeo.ogDescription || currentSeo.description);
    }
    if (currentSeo.ogType) {
      setMetaTag('property', 'og:type', currentSeo.ogType);
    }
    if (currentSeo.twitterCard) {
      setMetaTag('name', 'twitter:card', currentSeo.twitterCard);
    }
    if (currentSeo.keywords) {
      setMetaTag('name', 'keywords', currentSeo.keywords);
    }
  }, [currentPath, seoConfigs]);

  const handleIncrementClick = (dealId: string) => {
    const today = getTodayUtcDateString();
    let updatedSnapshot: Deal | null = null;

    setDeals((prev) =>
      prev.map((d) => {
        if (d.id === dealId) {
          const nextDailyClicks = getEffectiveDailyClicks(d) + 1;
          const nextDeal: Deal = {
            ...d,
            clicks: (d.clicks || 0) + 1,
            views: (d.views || 0) + 1,
            dailyClicks: nextDailyClicks,
            dailyClicksDate: today,
          };
          nextDeal.trendingScore = calculateDealTrendingScore(nextDeal);
          updatedSnapshot = nextDeal;
          return nextDeal;
        }
        return d;
      })
    );

    if (updatedSnapshot) {
      incrementDealEngagementInSupabase(updatedSnapshot).then((serverDeal) => {
        if (!serverDeal) return;
        setDeals((prev) =>
          prev.map((d) =>
            d.id === serverDeal.id
              ? {
                  ...serverDeal,
                  clicks: Math.max(serverDeal.clicks || 0, d.clicks || 0),
                  views: Math.max(serverDeal.views || 0, d.views || 0),
                  dailyClicks: Math.max(serverDeal.dailyClicks || 0, d.dailyClicks || 0),
                  trendingScore: Math.max(serverDeal.trendingScore || 0, d.trendingScore || 0),
                }
              : d
          )
        );
      });
    }
  };

  const handleRevealDeal = (deal: Deal) => {
    handleIncrementClick(deal.id);
    handleNavigate(`/deals/${deal.slug}`);
  };

  // Deal Management Handlers
  const handleAddDeal = (newDeal: Deal) => {
    const verifiedTimestamp = normalizeTimestampMs(newDeal.verifiedTimestamp);
    const normalizedDeal: Deal = {
      ...newDeal,
      verifiedTimestamp,
      verifiedAgo: formatVerifiedAgo(verifiedTimestamp, newDeal.verifiedAgo),
    };
    setDeals((prev) => [normalizedDeal, ...prev]);
    upsertDealToSupabase(normalizedDeal);
  };

  const handleUpdateDeal = (updatedDeal: Deal) => {
    const verifiedTimestamp = normalizeTimestampMs(updatedDeal.verifiedTimestamp);
    const normalizedDeal: Deal = {
      ...updatedDeal,
      verifiedTimestamp,
      verifiedAgo: formatVerifiedAgo(verifiedTimestamp, updatedDeal.verifiedAgo),
    };
    setDeals((prev) => prev.map((d) => (d.id === normalizedDeal.id ? normalizedDeal : d)));
    upsertDealToSupabase(normalizedDeal);
  };

  const handleDeleteDeal = (dealId: string) => {
    setDeals((prev) => prev.filter((d) => d.id !== dealId));
    deleteDealFromSupabase(dealId);
  };

  // Brand Management Handlers
  const handleAddBrand = (newBrand: Brand) => {
    setBrands((prev) => [newBrand, ...prev]);
    upsertBrandToSupabase(newBrand);
  };

  const handleUpdateBrand = (updatedBrand: Brand) => {
    setBrands((prev) => prev.map((b) => (b.slug === updatedBrand.slug ? updatedBrand : b)));
    upsertBrandToSupabase(updatedBrand);
  };

  const handleDeleteBrand = (brandSlug: string) => {
    setBrands((prev) => prev.filter((b) => b.slug !== brandSlug));
    deleteBrandFromSupabase(brandSlug);
  };

  // Category Management Handlers
  const handleAddCategory = (newCategory: Category) => {
    setCategories((prev) => {
      const exists = prev.some((c) => c.slug === newCategory.slug);
      return exists
        ? prev.map((c) => (c.slug === newCategory.slug ? newCategory : c))
        : [...prev, newCategory];
    });
    upsertCategoryToSupabase(newCategory);
  };

  const handleUpdateCategory = (updatedCategory: Category) => {
    setCategories((prev) =>
      prev.map((c) => (c.slug === updatedCategory.slug ? updatedCategory : c))
    );
    upsertCategoryToSupabase(updatedCategory);
  };

  const handleDeleteCategory = (categorySlug: string) => {
    setCategories((prev) => prev.filter((c) => c.slug !== categorySlug));
    deleteCategoryFromSupabase(categorySlug);
  };

  const handleRestoreDefaultCategories = async () => {
    const restored = await restoreDefaultCategoriesInSupabase();
    setCategories((prev) => {
      const existingMap = new Map<string, Category>(prev.map((c) => [c.slug, c]));
      for (const def of restored) {
        if (!existingMap.has(def.slug)) {
          existingMap.set(def.slug, def);
        }
      }
      return Array.from(existingMap.values());
    });
  };

  // Top Banner Management Handlers
  const handleUpdateTopBanner = (newBanner: TopBannerConfig) => {
    setTopBanner(newBanner);
    upsertSiteSettingToSupabase('top_banner', newBanner);
  };

  // Featured Items Management Handlers
  const handleUpdateFeaturedItems = (newItems: FeaturedItemConfig[]) => {
    setFeaturedItems(newItems);
    upsertSiteSettingToSupabase('featured_items', newItems);
  };

  const handleUpdateFeaturedItem = (newItem: FeaturedItemConfig) => {
    setFeaturedItems((prev) => {
      const idx = prev.findIndex((i) => i.id === newItem.id);
      const updated =
        idx >= 0 ? prev.map((item, i) => (i === idx ? newItem : item)) : [newItem, ...prev];
      upsertSiteSettingToSupabase('featured_items', updated);
      return updated;
    });
  };

  // Blog Articles Management Handlers
  const handleAddArticle = (newArticle: BlogArticle) => {
    setArticles((prev) => {
      const base = newArticle.isFeatured
        ? prev.map((a) => ({ ...a, isFeatured: false }))
        : prev;
      const filtered = base.filter((a) => a.slug !== newArticle.slug);
      return [newArticle, ...filtered];
    });
    upsertArticleToSupabase(newArticle);
  };

  const handleUpdateArticle = (updatedArticle: BlogArticle, originalSlug?: string) => {
    setArticles((prev) => {
      const targetSlug = originalSlug || updatedArticle.slug;
      const base = updatedArticle.isFeatured
        ? prev.map((a) => (a.slug === targetSlug ? a : { ...a, isFeatured: false }))
        : prev;
      const exists = base.some((a) => a.slug === targetSlug);
      return exists
        ? base.map((a) => (a.slug === targetSlug ? updatedArticle : a))
        : [updatedArticle, ...base];
    });
    upsertArticleToSupabase(updatedArticle, originalSlug);
  };

  const handleDeleteArticle = (articleSlug: string) => {
    setArticles((prev) => prev.filter((a) => a.slug !== articleSlug));
    deleteArticleFromSupabase(articleSlug);
  };

  // Search Words Management Handlers
  const handleUpdateSearchWords = (newWords: string[]) => {
    setSearchWords(newWords);
    upsertSiteSettingToSupabase('search_words', newWords);
  };

  // SEO Configurations Management Handlers
  const handleUpdateSeoConfigs = (newConfigs: SeoConfigMap) => {
    setSeoConfigs(newConfigs);
    upsertSiteSettingToSupabase('seo_configs', newConfigs);
  };

  // Refresh state directly from Supabase
  const handleResetAllData = () => {
    setIsInitialHydrating(true);
    fetchFullWebsiteStateFromSupabase()
      .then((hydrated) => {
        if (hydrated.tablesReady) {
          applyHydratedSiteData(hydrated);
        }
      })
      .finally(() => {
        setIsInitialHydrating(false);
      });
  };

  // Parse path & query
  const [cleanPath, queryString] = currentPath.split('?');

  const renderPage = () => {
    // Search Deals Page (/search)
    if (cleanPath === '/search') {
      const searchParam = new URLSearchParams(queryString || '').get('q') || '';
      return (
        <SearchPage
          deals={deals}
          brands={brands}
          categories={categories}
          initialQuery={searchParam}
          onNavigate={handleNavigate}
          onRevealDeal={handleRevealDeal}
        />
      );
    }

    // Recent Deal Alerts Page (/alerts)
    if (cleanPath === '/alerts') {
      return (
        <RecentAlertsPage
          deals={deals}
          categories={categories}
          brands={brands}
          onNavigate={handleNavigate}
          onRevealDeal={handleRevealDeal}
        />
      );
    }

    // Page 1: Home / Explore Deals Page (/)
    if (cleanPath === '/' || cleanPath === '') {
      return (
        <HomePage
          deals={deals}
          categories={categories}
          brands={brands}
          onNavigate={handleNavigate}
          onRevealDeal={handleRevealDeal}
          onOpenCommandPalette={() => handleNavigate('/search')}
          featuredItem={featuredItem}
          featuredItems={featuredItems}
          searchWords={searchWords}
        />
      );
    }

    // Page 2: Standalone Deal Detail Page (/deals/[slug])
    if (cleanPath.startsWith('/deals/')) {
      const slug = cleanPath.replace('/deals/', '');
      const deal = deals.find((d) => d.slug === slug);
      return (
        <DealDetailPage
          deal={deal}
          allDeals={deals}
          onNavigate={handleNavigate}
          onRevealDeal={handleRevealDeal}
          onIncrementClick={handleIncrementClick}
        />
      );
    }

    // Page 3: All Brands Directory Page (/brands)
    if (cleanPath === '/brands') {
      return (
        <BrandsDirectoryPage
          brands={brands}
          categories={categories}
          deals={deals}
          onNavigate={handleNavigate}
        />
      );
    }

    // Page 4: Standalone Brand Detail Page (/brands/[slug])
    if (cleanPath.startsWith('/brands/')) {
      const slug = cleanPath.replace('/brands/', '');
      const brand = brands.find((b) => b.slug === slug);
      const brandDeals = brand ? deals.filter((d) => d.brandSlug === brand.slug) : [];
      return (
        <BrandDetailPage
          brand={brand}
          allBrands={brands}
          brandDeals={brandDeals}
          deals={brandDeals}
          onNavigate={handleNavigate}
          onRevealDeal={handleRevealDeal}
        />
      );
    }

    // Page 5: Categories Directory Page (/categories)
    if (cleanPath === '/categories') {
      return (
        <CategoriesDirectoryPage
          categories={categories}
          brands={brands}
          deals={deals}
          onNavigate={handleNavigate}
        />
      );
    }

    // Page 6: Standalone Category Detail Page (/categories/[slug])
    if (cleanPath.startsWith('/categories/')) {
      const slug = cleanPath.replace('/categories/', '');
      const category = categories.find((c) => c.slug === slug);
      const categoryDeals = category ? deals.filter((d) => d.categorySlug === category.slug) : [];
      return (
        <CategoryDetailPage
          category={category}
          categoryDeals={categoryDeals}
          deals={categoryDeals}
          onNavigate={handleNavigate}
          onRevealDeal={handleRevealDeal}
        />
      );
    }

    // Page 7: Startup & Student Packs Page (/packs)
    if (cleanPath === '/packs' || cleanPath === '/perks') {
      return (
        <PerksPage
          perks={perks}
          deals={deals}
          onNavigate={handleNavigate}
          onRevealDeal={handleRevealDeal}
        />
      );
    }

    // Page 8: Blog & Savings Guides Page (/blog and /blog/[slug])
    if (cleanPath === '/blog' || cleanPath.startsWith('/blog/')) {
      const slug = cleanPath.startsWith('/blog/')
        ? cleanPath.replace('/blog/', '')
        : undefined;
      return (
        <BlogPage
          articles={articles}
          selectedSlug={slug}
          deals={deals}
          onNavigate={handleNavigate}
          onRevealDeal={handleRevealDeal}
        />
      );
    }

    // Page 9: Submit a Deal & Advertise Page (/submit)
    if (cleanPath === '/submit') {
      const initialTab =
        queryString && queryString.includes('tab=advertise')
          ? 'advertise'
          : 'submit';
      return (
        <SubmitAndAdvertisePage
          categories={categories}
          initialTab={initialTab}
          onNavigate={handleNavigate}
          onRevealDeal={handleRevealDeal}
        />
      );
    }

    // Page 10: About Us Page (/about)
    if (cleanPath === '/about') {
      return <AboutPage onNavigate={handleNavigate} />;
    }

    // Page 11: Contact Us Page (/contact)
    if (cleanPath === '/contact') {
      return <ContactPage />;
    }

    // Page 12: Privacy Policy Page (/privacy)
    if (cleanPath === '/privacy') {
      return <PrivacyPolicyPage />;
    }

    // Page 13: Terms of Service & Affiliate Disclosure Page (/terms)
    if (cleanPath === '/terms') {
      return <TermsAndDisclosurePage />;
    }

    // Page 14: Saved Deals Page (/saved)
    if (cleanPath === '/saved') {
      return (
        <SavedDealsPage
          allDeals={deals}
          onNavigate={handleNavigate}
          onRevealDeal={handleRevealDeal}
        />
      );
    }

    // Pages 15-19: Protected Admin Management Routes (/admin and /admin/*)
    if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
      let adminView: React.ReactNode = null;

      if (cleanPath === '/admin') {
        adminView = (
          <AdminPanelPage
            deals={deals}
            brands={brands}
            categories={categories}
            perks={perks}
            articles={articles}
            onAddDeal={handleAddDeal}
            onUpdateDeal={handleUpdateDeal}
            onDeleteDeal={handleDeleteDeal}
            onAddBrand={handleAddBrand}
            onUpdateBrand={handleUpdateBrand}
            onDeleteBrand={handleDeleteBrand}
            onAddCategory={handleAddCategory}
            onUpdateCategory={handleUpdateCategory}
            onDeleteCategory={handleDeleteCategory}
            onRestoreDefaultCategories={handleRestoreDefaultCategories}
            onAddArticle={handleAddArticle}
            onUpdateArticle={handleUpdateArticle}
            onDeleteArticle={handleDeleteArticle}
            searchWords={searchWords}
            onUpdateSearchWords={handleUpdateSearchWords}
            seoConfigs={seoConfigs}
            onUpdateSeoConfigs={handleUpdateSeoConfigs}
            onResetAllData={handleResetAllData}
            onNavigate={handleNavigate}
            topBanner={topBanner}
            onUpdateTopBanner={handleUpdateTopBanner}
            featuredItem={featuredItem}
            featuredItems={featuredItems}
            onUpdateFeaturedItem={handleUpdateFeaturedItem}
            onUpdateFeaturedItems={handleUpdateFeaturedItems}
          />
        );
      } else if (cleanPath === '/admin/deals/new' || cleanPath === '/admin/new-deal') {
        adminView = (
          <AdminDealEditorPage
            deals={deals}
            brands={brands}
            categories={categories}
            onAddDeal={handleAddDeal}
            onUpdateDeal={handleUpdateDeal}
            onAddBrand={handleAddBrand}
            onUpdateBrand={handleUpdateBrand}
            onNavigate={handleNavigate}
          />
        );
      } else if (
        cleanPath.startsWith('/admin/deals/edit/') ||
        cleanPath.startsWith('/admin/edit-deal/')
      ) {
        const dealId = cleanPath.startsWith('/admin/deals/edit/')
          ? cleanPath.replace('/admin/deals/edit/', '')
          : cleanPath.replace('/admin/edit-deal/', '');
        adminView = (
          <AdminDealEditorPage
            dealId={dealId}
            deals={deals}
            brands={brands}
            categories={categories}
            onAddDeal={handleAddDeal}
            onUpdateDeal={handleUpdateDeal}
            onAddBrand={handleAddBrand}
            onUpdateBrand={handleUpdateBrand}
            onNavigate={handleNavigate}
          />
        );
      } else if (cleanPath === '/admin/blogs/new' || cleanPath === '/admin/new-blog') {
        adminView = (
          <AdminBlogEditorPage
            articles={articles}
            deals={deals}
            onAddArticle={handleAddArticle}
            onUpdateArticle={handleUpdateArticle}
            onNavigate={handleNavigate}
          />
        );
      } else if (
        cleanPath.startsWith('/admin/blogs/edit/') ||
        cleanPath.startsWith('/admin/edit-blog/')
      ) {
        const articleSlug = cleanPath.startsWith('/admin/blogs/edit/')
          ? cleanPath.replace('/admin/blogs/edit/', '')
          : cleanPath.replace('/admin/edit-blog/', '');
        adminView = (
          <AdminBlogEditorPage
            articleSlug={articleSlug}
            articles={articles}
            deals={deals}
            onAddArticle={handleAddArticle}
            onUpdateArticle={handleUpdateArticle}
            onNavigate={handleNavigate}
          />
        );
      } else {
        adminView = (
          <div className="w-full max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
              Admin page not found
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              The admin section you requested doesn&apos;t exist.
            </p>
            <button
              type="button"
              onClick={() => handleNavigate('/admin')}
              className="h-10 px-5 rounded-xl bg-[#1565FF] hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Go to Admin Dashboard
            </button>
          </div>
        );
      }

      return (
        <AdminAuthGate
          token={adminToken}
          onTokenChange={setAdminToken}
          navigate={handleNavigate}
        >
          {adminView}
        </AdminAuthGate>
      );
    }

    return (
      <div className="w-full max-w-2xl mx-auto px-4 sm:px-6 py-24 text-center space-y-5">
        <p className="text-xs font-bold uppercase tracking-widest text-[#1565FF]">
          Error 404
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Page not found
        </h1>
        <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          The link you followed may be broken or the page may have moved. Try browsing verified SaaS deals below.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => handleNavigate('/')}
            className="h-10 px-5 rounded-xl bg-[#1565FF] hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Back to Homepage
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('/brands')}
            className="h-10 px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors cursor-pointer"
          >
            Browse Brands
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('/categories')}
            className="h-10 px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors cursor-pointer"
          >
            Categories
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('/search')}
            className="h-10 px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors cursor-pointer"
          >
            Search Deals
          </button>
        </div>
      </div>
    );
  };

  return (
    <CustomPopupProvider>
      <SavedDealsProvider>
        <DealsLoadingProvider isHydrating={isInitialHydrating}>
          <LayoutShell
            currentPath={cleanPath}
            onNavigate={handleNavigate}
            darkMode={darkMode}
            onToggleDarkMode={handleToggleDarkMode}
            christmasMode={christmasMode}
            onToggleChristmasMode={handleToggleChristmasMode}
            deals={deals}
            brands={brands}
            categories={categories}
            articles={articles}
            activeModalDeal={activeModalDeal}
            onCloseModalDeal={() => setActiveModalDeal(null)}
            onOpenCommandPalette={() => handleNavigate('/search')}
            commandOpen={commandOpen}
            setCommandOpen={setCommandOpen}
            topBanner={topBanner}
          >
            <div key={cleanPath}>
              {renderPage()}
            </div>
          </LayoutShell>
        </DealsLoadingProvider>
      </SavedDealsProvider>
    </CustomPopupProvider>
  );
}
