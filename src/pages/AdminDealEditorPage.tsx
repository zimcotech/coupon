import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  Check,
  RotateCcw,
  Laptop,
  Smartphone,
  Eye,
  SlidersHorizontal,
  ExternalLink,
  Copy,
  ShieldCheck,
  Flame,
  Clock,
  KeyRound,
  Tag,
  AlertCircle,
  Building2,
  FolderTree,
  Plus,
  Star,
  X,
  Upload,
  Trash2,
  Loader2,
  ImageIcon,
} from 'lucide-react';
import { DealCard } from '../components/DealCard';
import { BrandLogo } from '../components/BrandLogo';
import { BrandLogoFinder, BrandLogoFinderButton } from '../components/BrandLogoFinder';
import { CategoryBadge } from '../components/CategoryBadge';
import { Deal, Brand, Category } from '../types';
import { CustomDropdown } from '../components/CustomDropdown';
import { Dialog, DialogHeader, DialogTitle, DialogDescription, Button, Badge, cn } from '../components/ui/shadcn';
import { uploadDealLogoToSupabase, deleteDealLogoFromSupabase } from '../lib/supabaseService';
import { normalizeSubmittedUrl } from '../utils/url';
import {
  formatVerifiedAgo,
  formatVerifiedExactDate,
  formatVerifiedLabel,
} from '../utils/time';

const BRAND_COLORS = [
  'bg-blue-600',
  'bg-indigo-600',
  'bg-emerald-600',
  'bg-violet-600',
  'bg-amber-600',
  'bg-rose-600',
  'bg-cyan-600',
  'bg-slate-800',
];

interface AdminDealEditorPageProps {
  dealId?: string; // If provided, edit mode; otherwise, create mode
  deals: Deal[];
  brands: Brand[];
  categories: Category[];
  onAddDeal: (newDeal: Deal) => void;
  onUpdateDeal: (updatedDeal: Deal) => void;
  onAddBrand?: (newBrand: Brand) => void;
  onUpdateBrand?: (updatedBrand: Brand) => void;
  onNavigate: (path: string) => void;
}

export const AdminDealEditorPage: React.FC<AdminDealEditorPageProps> = ({
  dealId,
  deals,
  brands,
  categories,
  onAddDeal,
  onUpdateDeal,
  onAddBrand,
  onUpdateBrand,
  onNavigate,
}) => {
  const existingDeal = useMemo(() => {
    if (!dealId) return null;
    return deals.find((d) => d.id === dealId) || null;
  }, [dealId, deals]);

  const defaultDealForm: Omit<Deal, 'id'> = {
    title: '',
    slug: '',
    brandName: brands[0]?.name || '',
    brandSlug: brands[0]?.slug || '',
    brandInitials: brands[0]?.initials || '',
    brandColor: brands[0]?.colorClass || 'bg-blue-600',
    logoUrl: brands[0]?.logoUrl || '',
    categorySlug: categories[0]?.slug || '',
    categoryName: categories[0]?.name || '',
    dealType: 'Promo Codes',
    valueBadge: '',
    discountPercent: 0,
    hasFreeTrial: false,
    shortDescription: '',
    code: '',
    isCodeRequired: true,
    verifiedAgo: 'Just now',
    verifiedTimestamp: Date.now(),
    views: 0,
    clicks: 0,
    isTrending: false,
    trendingRank: undefined,
    isNewArrival: true,
    isLimitedTime: false,
    isBlackFriday: false,
    extraDealsCount: 0,
    expiresAt: '',
    officialUrl: brands[0]?.officialUrl || '',
    successRate: 100,
    eligibility: [],
    redemptionSteps: [],
  };

  const [dealForm, setDealForm] = useState<Omit<Deal, 'id'>>(() => {
    if (existingDeal) {
      const { id, ...rest } = existingDeal;
      return rest;
    }
    return defaultDealForm;
  });
  const [markReverified, setMarkReverified] = useState(false);

  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [previewModeTab, setPreviewModeTab] = useState<'card' | 'trending' | 'row'>('card');
  const [testModalDeal, setTestModalDeal] = useState<Deal | null>(null);
  const [copiedPreviewCode, setCopiedPreviewCode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Deal Logo Upload State (Supabase Storage)
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoUploadError, setLogoUploadError] = useState<string | null>(null);
  const [uploadingBrandLogo, setUploadingBrandLogo] = useState(false);
  const [showDealLogoFinder, setShowDealLogoFinder] = useState(false);
  const [showInlineBrandLogoFinder, setShowInlineBrandLogoFinder] = useState(false);

  // Inline Brand Creator State
  const [showAddBrandPanel, setShowAddBrandPanel] = useState(false);
  const [brandPanelError, setBrandPanelError] = useState<string | null>(null);
  const [newBrandForm, setNewBrandForm] = useState({
    name: '',
    slug: '',
    categorySlug: categories[0]?.slug || 'ai-tools',
    officialUrl: '',
    logoUrl: '',
    bestDiscount: '',
    shortDescription: '',
    isPopular: true,
    popularityRank: '',
  });

  const selectedBrandRecord = useMemo(
    () => brands.find((b) => b.slug === dealForm.brandSlug) || null,
    [brands, dealForm.brandSlug]
  );

  const handleCreateInlineBrand = () => {
    const trimmedName = newBrandForm.name.trim();
    if (!trimmedName) {
      setBrandPanelError('Please enter a Brand Name.');
      return;
    }

    const generatedSlug =
      newBrandForm.slug.trim() ||
      trimmedName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');

    if (brands.some((b) => b.slug === generatedSlug)) {
      setBrandPanelError(`Brand slug "${generatedSlug}" already exists. Select it from the dropdown or change the name.`);
      return;
    }

    const catObj =
      categories.find((c) => c.slug === (newBrandForm.categorySlug || dealForm.categorySlug)) ||
      categories[0];

    const initials = trimmedName
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || trimmedName.slice(0, 2).toUpperCase();

    const colorClass = BRAND_COLORS[brands.length % BRAND_COLORS.length];
    const parsedRank = newBrandForm.popularityRank.trim()
      ? Math.max(1, Number(newBrandForm.popularityRank))
      : undefined;

    const shortDesc =
      newBrandForm.shortDescription.trim() ||
      `Verified software discounts and promo codes for ${trimmedName}.`;

    const createdBrand: Brand = {
      slug: generatedSlug,
      name: trimmedName,
      initials,
      colorClass,
      logoUrl: newBrandForm.logoUrl.trim() || '',
      categorySlug: catObj?.slug || dealForm.categorySlug || 'ai-tools',
      categoryName: catObj?.name || dealForm.categoryName || 'AI Tools',
      shortDescription: shortDesc,
      longDescription: shortDesc,
      officialUrl: newBrandForm.officialUrl.trim() || dealForm.officialUrl || 'https://',
      foundedYear: new Date().getFullYear(),
      headquarters: 'Global',
      targetAudience: 'Developers, Teams & Startups',
      supportEmail: '',
      activeDealsCount: 1,
      totalClicks: 0,
      bestDiscount: newBrandForm.bestDiscount.trim() || dealForm.valueBadge || 'Verified Deals',
      rating: '4.8',
      expiredDeals: [],
      pricingTiers: [],
      faqs: [],
      competitorSlugs: [],
      isPopular: newBrandForm.isPopular,
      popularityRank: newBrandForm.isPopular && parsedRank && Number.isFinite(parsedRank) ? parsedRank : undefined,
    };

    onAddBrand?.(createdBrand);

    setDealForm((prev) => ({
      ...prev,
      brandSlug: createdBrand.slug,
      brandName: createdBrand.name,
      brandInitials: createdBrand.initials,
      brandColor: createdBrand.colorClass || 'bg-blue-600',
      logoUrl: createdBrand.logoUrl || prev.logoUrl,
      categorySlug: createdBrand.categorySlug,
      categoryName: createdBrand.categoryName,
      officialUrl:
        createdBrand.officialUrl && createdBrand.officialUrl !== 'https://'
          ? createdBrand.officialUrl
          : prev.officialUrl,
    }));

    setBrandPanelError(null);
    setShowAddBrandPanel(false);
    setNewBrandForm({
      name: '',
      slug: '',
      categorySlug: categories[0]?.slug || 'ai-tools',
      officialUrl: '',
      logoUrl: '',
      bestDiscount: '',
      shortDescription: '',
      isPopular: true,
      popularityRank: '',
    });
  };

  // Live preview Deal object
  const previewDeal: Deal = useMemo(() => {
    const verifiedTimestamp = existingDeal
      ? markReverified
        ? Date.now()
        : existingDeal.verifiedTimestamp
      : dealForm.verifiedTimestamp;
    const verifiedAgo =
      existingDeal && markReverified
        ? 'Just now'
        : formatVerifiedAgo(
            verifiedTimestamp,
            existingDeal ? existingDeal.verifiedAgo : dealForm.verifiedAgo
          );

    return {
      id: existingDeal?.id || 'deal-preview',
      ...dealForm,
      verifiedTimestamp,
      verifiedAgo,
    };
  }, [dealForm, existingDeal, markReverified]);

  const handleDealLogoUpload = async (file?: File | null) => {
    if (!file) return;
    setUploadingLogo(true);
    setLogoUploadError(null);
    try {
      const slugHint = dealForm.brandSlug || dealForm.slug || dealForm.title || 'deal';
      const result = await uploadDealLogoToSupabase(file, slugHint);
      setDealForm((prev) => ({
        ...prev,
        logoUrl: result.publicUrl,
      }));
    } catch (err: any) {
      setLogoUploadError(err?.message || 'Failed to upload logo to Supabase Storage.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveDealLogo = async () => {
    const previousUrl = dealForm.logoUrl;
    setDealForm((prev) => ({ ...prev, logoUrl: '' }));
    setLogoUploadError(null);
    if (previousUrl) {
      deleteDealLogoFromSupabase(previousUrl).catch(() => {});
    }
  };

  const handleInlineBrandLogoUpload = async (file?: File | null) => {
    if (!file) return;
    setUploadingBrandLogo(true);
    setBrandPanelError(null);
    try {
      const slugHint = newBrandForm.slug || newBrandForm.name || 'brand';
      const result = await uploadDealLogoToSupabase(file, slugHint);
      setNewBrandForm((prev) => ({ ...prev, logoUrl: result.publicUrl }));
    } catch (err: any) {
      setBrandPanelError(err?.message || 'Failed to upload brand logo.');
    } finally {
      setUploadingBrandLogo(false);
    }
  };

  const handleBrandSelect = (brandSlug: string) => {
    const found = brands.find((b) => b.slug === brandSlug);
    if (found) {
      setDealForm((prev) => ({
        ...prev,
        brandName: found.name,
        brandSlug: found.slug,
        brandInitials: found.initials,
        brandColor: found.colorClass || 'bg-blue-600',
        logoUrl: prev.logoUrl || found.logoUrl || '',
        categorySlug: found.categorySlug,
        categoryName: found.categoryName,
        officialUrl: found.officialUrl || prev.officialUrl,
      }));
    }
  };

  const handleCategorySelect = (categorySlug: string) => {
    const found = categories.find((c) => c.slug === categorySlug);
    if (found) {
      setDealForm((prev) => ({
        ...prev,
        categorySlug: found.slug,
        categoryName: found.name,
      }));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = dealForm.title.trim();
    const trimmedCode = dealForm.code.trim();
    const requiresCode = dealForm.isCodeRequired !== false;

    if (!trimmedTitle) {
      setErrorMessage('Please provide a Deal Title.');
      return;
    }
    if (requiresCode && !trimmedCode) {
      setErrorMessage('Please provide a Promo Code, or switch this deal to a direct-link offer.');
      return;
    }

    let normalizedUrl = dealForm.officialUrl.trim();
    if (normalizedUrl) {
      const safeUrl = normalizeSubmittedUrl(normalizedUrl);
      if (!safeUrl) {
        setErrorMessage('Please enter a valid http:// or https:// website URL for the official deal link.');
        return;
      }
      normalizedUrl = safeUrl;
    }

    const sanitizedForm = {
      ...dealForm,
      title: trimmedTitle,
      code: requiresCode ? trimmedCode : trimmedCode,
      officialUrl: normalizedUrl,
    };

    const slug = dealForm.slug.trim() || trimmedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    if (existingDeal) {
      const nextVerifiedTimestamp = markReverified
        ? Date.now()
        : existingDeal.verifiedTimestamp;
      onUpdateDeal({
        ...existingDeal,
        ...sanitizedForm,
        slug,
        verifiedTimestamp: nextVerifiedTimestamp,
        verifiedAgo: markReverified
          ? 'Just now'
          : formatVerifiedAgo(existingDeal.verifiedTimestamp, existingDeal.verifiedAgo),
      });
    } else {
      const newDeal: Deal = {
        id: `deal-custom-${Date.now()}`,
        ...sanitizedForm,
        slug,
        views: dealForm.views || 1,
        clicks: dealForm.clicks || 0,
        verifiedTimestamp: Date.now(),
        verifiedAgo: 'Just now',
      };
      onAddDeal(newDeal);
    }

    onNavigate('/admin');
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedPreviewCode(true);
    setTimeout(() => setCopiedPreviewCode(false), 2500);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-24 space-y-6 overflow-x-hidden text-left">
      {/* Top Breadcrumb & Page Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-5">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer group mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5 group-hover:-translate-x-0.5 transition-transform" />
            <span>Back to Admin Panel</span>
          </button>

          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {existingDeal ? 'Edit Deal' : 'Add New Deal'}
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-full border border-emerald-200/70 dark:border-emerald-800/60">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              Live Preview Studio
            </span>
          </div>

          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
            Configure promotional metadata, discount details, and preview in real time how this offer will appear to users before saving.
          </p>
        </div>

        {/* Top Header Actions */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className="h-10 px-4 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="submit"
            form="deal-editor-full-form"
            className="h-10 px-5 rounded-lg sm:rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1565FF]"
          >
            <Check className="h-4 w-4" />
            <span>{existingDeal ? 'Save Deal Changes' : 'Publish Deal to Site'}</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-xs sm:text-sm font-medium text-red-700 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Workspace Layout: Left 7 cols for Form, Right 5 cols for Sticky Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* =========================================================================
            LEFT COLUMN: FULL-PAGE FORM
            ========================================================================= */}
        <div className="lg:col-span-7 space-y-6">
          <form id="deal-editor-full-form" onSubmit={handleSubmit} className="space-y-6">
            {/* Card 1: Brand & Category Association */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-2xs">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-blue-600" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                    1. Brand Association & Classification
                  </h2>
                </div>
                {onAddBrand && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddBrandPanel((v) => !v);
                      setBrandPanelError(null);
                    }}
                    className={cn(
                      'h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer border',
                      showAddBrandPanel
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                        : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                    )}
                  >
                    {showAddBrandPanel ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    <span>{showAddBrandPanel ? 'Close Brand Creator' : 'Add Popular Brand'}</span>
                  </button>
                )}
              </div>

              {/* Inline Add Popular Brand Panel */}
              {showAddBrandPanel && (
                <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/40 dark:bg-blue-950/20 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                      <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                      Create & Select Brand
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Saves straight to Supabase & selects for this deal
                    </span>
                  </div>

                  {brandPanelError && (
                    <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                      {brandPanelError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Brand Name *
                      </label>
                      <input
                        type="text"
                        value={newBrandForm.name}
                        onChange={(e) => {
                          const name = e.target.value;
                          setNewBrandForm((prev) => ({
                            ...prev,
                            name,
                            slug: name
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, '-')
                              .replace(/(^-|-$)/g, ''),
                          }));
                        }}
                        placeholder="e.g. Cursor AI, Linear, Vercel"
                        className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Category Vertical
                      </label>
                      <CustomDropdown
                        value={newBrandForm.categorySlug}
                        onChange={(val) => setNewBrandForm((prev) => ({ ...prev, categorySlug: val }))}
                        options={categories.map((c) => ({ value: c.slug, label: c.name }))}
                        size="sm"
                        className="w-full"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Official Website URL
                      </label>
                      <input
                        type="url"
                        value={newBrandForm.officialUrl}
                        onChange={(e) => setNewBrandForm((prev) => ({ ...prev, officialUrl: e.target.value }))}
                        placeholder="https://cursor.com"
                        className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Best Offer Label (optional)
                      </label>
                      <input
                        type="text"
                        value={newBrandForm.bestDiscount}
                        onChange={(e) => setNewBrandForm((prev) => ({ ...prev, bestDiscount: e.target.value }))}
                        placeholder="e.g. 50% OFF"
                        className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Brand Logo (Upload to Supabase Storage or Paste URL)
                      </label>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <BrandLogo
                          brandSlug={newBrandForm.slug || 'brand'}
                          brandName={newBrandForm.name || 'Brand'}
                          logoUrl={newBrandForm.logoUrl || undefined}
                          size="sm"
                        />
                        <label className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                          {uploadingBrandLogo ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                          ) : (
                            <Upload className="h-3.5 w-3.5 text-blue-600" />
                          )}
                          <span>{uploadingBrandLogo ? 'Uploading...' : 'Upload Logo'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                            className="hidden"
                            disabled={uploadingBrandLogo}
                            onChange={(e) => {
                              handleInlineBrandLogoUpload(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <BrandLogoFinderButton
                          isOpen={showInlineBrandLogoFinder}
                          onToggle={() => setShowInlineBrandLogoFinder((prev) => !prev)}
                          disabled={uploadingBrandLogo}
                        />
                        <input
                          type="url"
                          value={newBrandForm.logoUrl}
                          onChange={(e) => setNewBrandForm((prev) => ({ ...prev, logoUrl: e.target.value }))}
                          placeholder="Or paste logo image URL..."
                          className="flex-1 min-w-[180px] h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <BrandLogoFinder
                        isOpen={showInlineBrandLogoFinder}
                        onClose={() => setShowInlineBrandLogoFinder(false)}
                        initialQuery={newBrandForm.name}
                        onSelectUploaded={(publicUrl) => {
                          setBrandPanelError(null);
                          setNewBrandForm((prev) => ({ ...prev, logoUrl: publicUrl }));
                          setShowInlineBrandLogoFinder(false);
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={newBrandForm.isPopular}
                          onChange={(e) => setNewBrandForm((prev) => ({ ...prev, isPopular: e.target.checked }))}
                          className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500 cursor-pointer"
                        />
                        <span>Feature in Popular Brands</span>
                      </label>

                      {newBrandForm.isPopular && (
                        <div className="flex items-center gap-2">
                          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                            Rank #:
                          </label>
                          <input
                            type="number"
                            min={1}
                            placeholder="Auto"
                            value={newBrandForm.popularityRank}
                            onChange={(e) =>
                              setNewBrandForm((prev) => ({ ...prev, popularityRank: e.target.value }))
                            }
                            className="w-20 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleCreateInlineBrand}
                      className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Save Brand & Select</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Select Brand / Vendor *
                  </label>
                  <CustomDropdown
                    value={dealForm.brandSlug}
                    onChange={(val) => handleBrandSelect(val)}
                    options={brands.map((b) => ({
                      value: b.slug,
                      label: `${b.name}${b.isPopular ? ' ★ Popular' : ''} (${b.categoryName})`,
                    }))}
                    searchable
                    className="w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Custom Brand Name (or Override)
                  </label>
                  <input
                    type="text"
                    value={dealForm.brandName}
                    onChange={(e) =>
                      setDealForm({
                        ...dealForm,
                        brandName: e.target.value,
                        brandInitials: e.target.value.slice(0, 2).toUpperCase(),
                      })
                    }
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                  />
                </div>
              </div>

              {/* Popular Brand Status Bar for Selected Brand */}
              {selectedBrandRecord && onUpdateBrand && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedBrandRecord.isPopular)}
                      onChange={(e) =>
                        onUpdateBrand({
                          ...selectedBrandRecord,
                          isPopular: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500 cursor-pointer"
                    />
                    <Star
                      className={cn(
                        'h-3.5 w-3.5',
                        selectedBrandRecord.isPopular
                          ? 'text-amber-500 fill-amber-500'
                          : 'text-slate-400'
                      )}
                    />
                    <span>Feature "{selectedBrandRecord.name}" in Popular Brands</span>
                  </label>

                  {selectedBrandRecord.isPopular && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Priority Rank #:
                      </span>
                      <input
                        type="number"
                        min={1}
                        placeholder="Auto"
                        value={selectedBrandRecord.popularityRank || ''}
                        onChange={(e) =>
                          onUpdateBrand({
                            ...selectedBrandRecord,
                            popularityRank: e.target.value ? Math.max(1, Number(e.target.value)) : undefined,
                          })
                        }
                        className="w-20 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Category Vertical *
                  </label>
                  <CustomDropdown
                    value={dealForm.categorySlug}
                    onChange={(val) => handleCategorySelect(val)}
                    options={categories.map((c) => ({
                      value: c.slug,
                      label: c.name,
                    }))}
                    className="w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Deal Type
                  </label>
                  <CustomDropdown
                    value={dealForm.dealType}
                    onChange={(val) => setDealForm({ ...dealForm, dealType: val as any })}
                    options={[
                      { value: 'Promo Codes', label: 'Promo Codes' },
                      { value: 'Discounts', label: 'Discounts' },
                      { value: 'Free Credits', label: 'Free Credits' },
                      { value: 'Student Deals', label: 'Student Deals' },
                      { value: 'Free Trials', label: 'Free Trials' },
                    ]}
                    className="w-full"
                  />
                </div>
              </div>

              {/* Deal Logo Upload (Supabase Storage) */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <ImageIcon className="h-3.5 w-3.5 text-blue-600" />
                    <span>Deal Logo (Upload to Supabase Storage)</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    PNG, SVG, JPG, WebP · Max 2 MB
                  </span>
                </div>

                {logoUploadError && (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
                    <span>{logoUploadError}</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60">
                  <BrandLogo
                    brandSlug={previewDeal.brandSlug}
                    brandName={previewDeal.brandName}
                    initials={previewDeal.brandInitials}
                    colorClass={previewDeal.brandColor}
                    logoUrl={previewDeal.logoUrl}
                    size="lg"
                    className="shrink-0"
                  />

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer">
                        {uploadingLogo ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>{uploadingLogo ? 'Uploading Logo...' : dealForm.logoUrl ? 'Replace Logo' : 'Upload Deal Logo'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                          className="hidden"
                          disabled={uploadingLogo}
                          onChange={(e) => {
                            handleDealLogoUpload(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>

                      <BrandLogoFinderButton
                        isOpen={showDealLogoFinder}
                        onToggle={() => setShowDealLogoFinder((prev) => !prev)}
                        disabled={uploadingLogo}
                      />

                      {dealForm.logoUrl && (
                        <button
                          type="button"
                          onClick={handleRemoveDealLogo}
                          className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>

                    <input
                      type="url"
                      value={dealForm.logoUrl || ''}
                      onChange={(e) => setDealForm({ ...dealForm, logoUrl: e.target.value })}
                      placeholder="https://.../storage/v1/object/public/deal-logos/... (or leave blank for auto brand icon)"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 font-mono"
                    />
                  </div>
                </div>

                <BrandLogoFinder
                  isOpen={showDealLogoFinder}
                  onClose={() => setShowDealLogoFinder(false)}
                  initialQuery={dealForm.brandName || ''}
                  onSelectUploaded={(publicUrl) => {
                    setLogoUploadError(null);
                    setDealForm((prev) => ({ ...prev, logoUrl: publicUrl }));
                    setShowDealLogoFinder(false);
                  }}
                />
              </div>
            </div>

            {/* Card 2: Headline, Value Badge & Description */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-2xs">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <Tag className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  2. Deal Title & Promotional Messaging
                </h2>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Deal Title (Primary headline) *
                </label>
                <input
                  type="text"
                  required
                  value={dealForm.title}
                  onChange={(e) => setDealForm({ ...dealForm, title: e.target.value })}
                  placeholder="e.g. Vultr Cloud: $300 Free Credits Promo Code"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Value Badge (e.g., 50% OFF, $300 Free) *
                  </label>
                  <input
                    type="text"
                    required
                    value={dealForm.valueBadge}
                    onChange={(e) => setDealForm({ ...dealForm, valueBadge: e.target.value })}
                    placeholder="e.g. 50% OFF"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Discount Percentage (numeric optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={dealForm.discountPercent || ''}
                    onChange={(e) =>
                      setDealForm({
                        ...dealForm,
                        discountPercent: e.target.value ? Number(e.target.value) : 0,
                      })
                    }
                    placeholder="e.g. 40"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Deal Description (Clean 2-line summary)
                </label>
                <textarea
                  rows={2}
                  value={dealForm.shortDescription}
                  onChange={(e) => setDealForm({ ...dealForm, shortDescription: e.target.value })}
                  placeholder="Provide a clear, value-focused summary of what users get with this deal..."
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                />
              </div>
            </div>

            {/* Card 3: Promo Code & Checkout URL */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-2xs">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <KeyRound className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  3. Coupon Code & Redemption URL
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Promo Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={dealForm.code}
                    onChange={(e) => setDealForm({ ...dealForm, code: e.target.value.toUpperCase() })}
                    placeholder="e.g. BUILDER50"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 tracking-wider focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Official Checkout URL
                  </label>
                  <input
                    type="url"
                    value={dealForm.officialUrl}
                    onChange={(e) => setDealForm({ ...dealForm, officialUrl: e.target.value })}
                    placeholder="https://brand.com/pricing"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Expires At (Text Label)
                  </label>
                  <input
                    type="text"
                    value={dealForm.expiresAt || ''}
                    onChange={(e) => setDealForm({ ...dealForm, expiresAt: e.target.value })}
                    placeholder="e.g. December 2026, Limited Time"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    URL Slug
                  </label>
                  <input
                    type="text"
                    value={dealForm.slug}
                    onChange={(e) => setDealForm({ ...dealForm, slug: e.target.value })}
                    placeholder="e.g. cursor-ai-pro-discount"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus-visible:ring-2 focus-visible:ring-[#1565FF]"
                  />
                </div>
              </div>
            </div>

            {/* Card 4: Badges & Display Toggles */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-2xs">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <Flame className="h-4 w-4 text-amber-500" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  4. Placement & Editorial Flags
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60">
                <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={dealForm.isTrending || false}
                    onChange={(e) => setDealForm({ ...dealForm, isTrending: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span>Feature in Trending</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={dealForm.isLimitedTime || false}
                    onChange={(e) => setDealForm({ ...dealForm, isLimitedTime: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500 cursor-pointer"
                  />
                  <span>Limited Time Badge</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={dealForm.isCodeRequired || false}
                    onChange={(e) => setDealForm({ ...dealForm, isCodeRequired: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span>Code Required</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={dealForm.isBlackFriday || false}
                    onChange={(e) => setDealForm({ ...dealForm, isBlackFriday: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-700 cursor-pointer"
                  />
                  <span>Hot Deal</span>
                </label>
              </div>

              {existingDeal && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={markReverified}
                    onChange={(e) => setMarkReverified(e.target.checked)}
                    className="h-4 w-4 mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                  />
                  <span className="space-y-0.5">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 block">
                      Mark as re-verified now
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      Currently{' '}
                      {formatVerifiedLabel(
                        existingDeal.verifiedTimestamp,
                        'Verified',
                        existingDeal.verifiedAgo
                      ).toLowerCase()}
                      {formatVerifiedExactDate(existingDeal.verifiedTimestamp)
                        ? ` (${formatVerifiedExactDate(existingDeal.verifiedTimestamp)})`
                        : ''}
                      . Leave unchecked to keep the existing verification timestamp.
                    </span>
                  </span>
                </label>
              )}

              {dealForm.isTrending && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-amber-800 dark:text-amber-300 block">
                      Trending Priority Rank (Optional)
                    </span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">
                      Leave empty to rank automatically by clicks, views, CTR, and freshness — or enter 1, 2, 3... to pin its order.
                    </span>
                  </div>
                  <input
                    type="number"
                    min={1}
                    placeholder="Auto"
                    value={dealForm.trendingRank || ''}
                    onChange={(e) =>
                      setDealForm({
                        ...dealForm,
                        trendingRank: e.target.value ? Math.max(1, Number(e.target.value)) : undefined,
                      })
                    }
                    className="w-24 h-9 px-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 shrink-0"
                  />
                </div>
              )}
            </div>

            {/* Bottom Form Actions */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onNavigate('/admin')}
                className="h-11 px-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Discard & Return
              </button>

              <button
                type="submit"
                className="h-11 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1565FF]"
              >
                <Check className="h-4 w-4" />
                <span>{existingDeal ? 'Save Deal Changes' : 'Publish Deal to Site'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* =========================================================================
            RIGHT COLUMN: STICKY REAL-TIME USER PANEL PREVIEW
            ========================================================================= */}
        <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
            {/* Header: Mode Switcher & Device Toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider block">
                  Live Card Simulator
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Simulating user panel appearance
                </span>
              </div>

              {/* Device Selector */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={cn(
                    'flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                    previewDevice === 'desktop'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
                  )}
                  title="Desktop View"
                >
                  <Laptop className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={cn(
                    'flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                    previewDevice === 'mobile'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
                  )}
                  title="Mobile 380px Frame"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Mobile</span>
                </button>
              </div>
            </div>

            {/* Layout Mode Selector (Catalog Card vs Trending Carousel vs Recently Verified) */}
            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-xl">
              <button
                type="button"
                onClick={() => setPreviewModeTab('card')}
                className={cn(
                  'flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors text-center cursor-pointer',
                  previewModeTab === 'card'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                )}
              >
                Catalog Card
              </button>
              <button
                type="button"
                onClick={() => setPreviewModeTab('trending')}
                className={cn(
                  'flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors text-center cursor-pointer',
                  previewModeTab === 'trending'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                )}
              >
                Trending Deal
              </button>
              <button
                type="button"
                onClick={() => setPreviewModeTab('row')}
                className={cn(
                  'flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors text-center cursor-pointer',
                  previewModeTab === 'row'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                )}
              >
                Verified Row
              </button>
            </div>

            {/* Preview Viewport Container */}
            <div
              className={cn(
                'mx-auto transition-shadow p-3 sm:p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50',
                previewDevice === 'mobile' ? 'max-w-[370px] shadow-md border-slate-300 dark:border-slate-700' : 'w-full'
              )}
            >
              {previewDevice === 'mobile' && (
                <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-200 dark:border-slate-800 text-[10px] text-slate-400 font-mono">
                  <span>9:41 AM</span>
                  <div className="flex items-center gap-1.5">
                    <span>5G</span>
                    <span>100%</span>
                  </div>
                </div>
              )}

              {/* View 1: Standard Catalog Card */}
              {previewModeTab === 'card' && (
                <div className="space-y-2">
                  <DealCard deal={previewDeal} onRevealDeal={setTestModalDeal} onNavigate={onNavigate} />
                  <p className="text-[11px] text-center text-slate-400 dark:text-slate-500 pt-1">
                    Click "Get Code" on this card to test the user claim modal.
                  </p>
                </div>
              )}

              {/* View 2: Trending Deals Carousel Card */}
              {previewModeTab === 'trending' && (
                <div className="space-y-2">
                  <div
                    onClick={() => setTestModalDeal(previewDeal)}
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs hover:shadow-md transition-shadow text-left space-y-3 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <BrandLogo
                        brandSlug={previewDeal.brandSlug}
                        brandName={previewDeal.brandName}
                        initials={previewDeal.brandInitials}
                        colorClass={previewDeal.brandColor}
                        logoUrl={previewDeal.logoUrl}
                        size="md"
                      />
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                        {previewDeal.valueBadge}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {previewDeal.brandName}
                      </span>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                        {previewDeal.title}
                      </h4>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Flame className="h-3.5 w-3.5 text-amber-500" />
                        Popular this week
                      </span>
                      <span className="font-semibold text-blue-600">#{previewDeal.dealType}</span>
                    </div>
                  </div>

                  <p className="text-[11px] text-center text-slate-400 dark:text-slate-500 pt-1">
                    Click card to simulate the user redemption popup.
                  </p>
                </div>
              )}

              {/* View 3: Recently Verified Row */}
              {previewModeTab === 'row' && (
                <div className="space-y-2">
                  <div
                    onClick={() => setTestModalDeal(previewDeal)}
                    className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-start gap-3.5 shadow-2xs hover:shadow-md transition-shadow cursor-pointer text-left"
                  >
                    <BrandLogo
                      brandSlug={previewDeal.brandSlug}
                      brandName={previewDeal.brandName}
                      initials={previewDeal.brandInitials}
                      colorClass={previewDeal.brandColor}
                      logoUrl={previewDeal.logoUrl}
                      size="md"
                    />

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {previewDeal.brandName}
                        </span>
                        <CategoryBadge
                          categorySlug={previewDeal.categorySlug}
                          categoryName={previewDeal.categoryName}
                          size="xs"
                        />
                        <span
                          className="text-[11px] text-slate-400"
                          title={formatVerifiedExactDate(previewDeal.verifiedTimestamp)}
                        >
                          · {formatVerifiedAgo(previewDeal.verifiedTimestamp, previewDeal.verifiedAgo)}
                        </span>
                      </div>

                      <h4 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                        {previewDeal.title}
                      </h4>

                      <p className="text-xs text-slate-500 line-clamp-1">{previewDeal.shortDescription}</p>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="inline-flex px-2 py-0.5 rounded text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        {previewDeal.valueBadge}
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] text-center text-slate-400 dark:text-slate-500 pt-1">
                    Click row to test the user claim modal.
                  </p>
                </div>
              )}
            </div>

            {/* Quick Helper Explainer */}
            <div className="rounded-xl bg-blue-50/60 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-900/60 p-3.5 text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <span className="font-bold flex items-center gap-1.5 text-blue-700 dark:text-blue-300">
                <ShieldCheck className="h-4 w-4" />
                Live Verification Guarantee
              </span>
              <p className="leading-relaxed">
                Changes to the title, value badge, category, or code update the cards instantly. What you see is pixel-for-pixel what users will encounter on the homepage and deals directory.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Simulated User Claim Modal when clicking cards in preview mode */}
      <Dialog open={!!testModalDeal} onOpenChange={(open) => !open && setTestModalDeal(null)}>
        {testModalDeal && (
          <div className="space-y-5 text-left max-w-lg w-full">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <BrandLogo
                  brandSlug={testModalDeal.brandSlug}
                  brandName={testModalDeal.brandName}
                  initials={testModalDeal.brandInitials}
                  colorClass={testModalDeal.brandColor}
                  logoUrl={testModalDeal.logoUrl}
                  size="md"
                />
                <div>
                  <DialogTitle className="text-lg font-bold text-slate-900 dark:text-slate-50">
                    {testModalDeal.brandName}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                    Interactive simulation of user redemption dialog
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {testModalDeal.title}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {testModalDeal.shortDescription}
              </p>
            </div>

            {/* Simulated Code Box */}
            <div className="p-4 rounded-xl border border-dashed border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30 flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-blue-600 tracking-wider block">
                  Coupon Code
                </span>
                <span className="font-mono text-base font-extrabold text-slate-900 dark:text-slate-50 tracking-wider">
                  {testModalDeal.code}
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleCopyCode(testModalDeal.code)}
                className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedPreviewCode ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedPreviewCode ? 'Copied!' : 'Copy Code'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <span
                className="text-xs text-slate-400"
                title={formatVerifiedExactDate(testModalDeal.verifiedTimestamp)}
              >
                {formatVerifiedLabel(
                  testModalDeal.verifiedTimestamp,
                  'Verified',
                  testModalDeal.verifiedAgo
                )}{' '}
                · {testModalDeal.successRate}% Success
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setTestModalDeal(null)}
                className="text-xs"
              >
                Close Preview
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
};
