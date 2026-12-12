import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Search,
  Upload,
  Loader2,
  X,
  Check,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Image as ImageIcon,
} from 'lucide-react';
import { cn } from './ui/shadcn';
import {
  sanitizeLogoFilePrefix,
  uploadDealLogoToSupabase,
} from '../lib/supabaseService';

export type BrandIconSource = 'dashboard' | 'lobehub' | 'simple';
export type BrandIconFilterSource = 'all' | BrandIconSource;
export type TileBackgroundMode = 'white' | 'dark' | 'brand' | 'transparent';

export interface BrandIconSearchItem {
  id: string;
  name: string;
  slug: string;
  source: BrandIconSource;
  hex: string | null;
  format: 'svg' | 'png';
  isMonochrome: boolean;
  proxyUrl: string;
}

interface BrandLogoFinderButtonProps {
  isOpen: boolean;
  onToggle: () => void;
  disabled?: boolean;
  className?: string;
}

export const BrandLogoFinderButton: React.FC<BrandLogoFinderButtonProps> = ({
  isOpen,
  onToggle,
  disabled = false,
  className,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onToggle}
    aria-expanded={isOpen}
    className={cn(
      'h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-60',
      isOpen
        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-500'
        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800',
      className
    )}
  >
    <Search className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
    <span>Find Brand Logo</span>
  </button>
);

interface BrandLogoFinderProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
  onSelectUploaded: (publicUrl: string, storagePath: string, icon: BrandIconSearchItem) => void;
  onStorageRefresh?: () => void;
}

const SOURCE_TABS: Array<{ id: BrandIconFilterSource; label: string }> = [
  { id: 'all', label: 'All Repos' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'lobehub', label: 'LobeHub AI' },
  { id: 'simple', label: 'Simple Icons' },
];

const SOURCE_BADGE_META: Record<
  BrandIconSource,
  { label: string; className: string }
> = {
  dashboard: {
    label: 'Dashboard',
    className:
      'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-900/60',
  },
  lobehub: {
    label: 'LobeHub',
    className:
      'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-900/60',
  },
  simple: {
    label: 'Simple',
    className:
      'bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

const CANVAS_SIZE = 512;
const CANVAS_PADDING = 92; // Leaves a centered 328x328 bounding box with balanced breathing room

/**
 * Computes WCAG relative luminance for a 6-character hex string (without #).
 */
function getHexLuminance(hex: string): number {
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function resolveForegroundHex(
  icon: BrandIconSearchItem,
  tileMode: TileBackgroundMode,
  transparentInk: 'dark' | 'light'
): string | undefined {
  if (!icon.isMonochrome) return undefined;
  if (tileMode === 'dark') return 'FFFFFF';
  if (tileMode === 'white') {
    // Use official brand hex on white when it has strong enough contrast; otherwise dark slate
    if (icon.hex && getHexLuminance(icon.hex) < 0.55) {
      return icon.hex;
    }
    return '0F172A';
  }
  if (tileMode === 'brand' && icon.hex) {
    return getHexLuminance(icon.hex) > 0.48 ? '0F172A' : 'FFFFFF';
  }
  return transparentInk === 'light' ? 'FFFFFF' : '0F172A';
}

function resolveTileFillHex(
  icon: BrandIconSearchItem,
  tileMode: TileBackgroundMode
): string | null {
  if (tileMode === 'white') return '#FFFFFF';
  if (tileMode === 'dark') return '#0F172A';
  if (tileMode === 'brand' && icon.hex) return `#${icon.hex}`;
  return null;
}

function buildSafeAssetUrl(icon: BrandIconSearchItem, colorHex?: string): string {
  const base = icon.proxyUrl.startsWith('/api/brand-icons/asset?')
    ? icon.proxyUrl
    : `/api/brand-icons/asset?${new URLSearchParams({
        source: icon.source,
        slug: icon.slug,
        format: icon.format,
      }).toString()}`;

  if (!colorHex || !/^[0-9a-fA-F]{6}$/.test(colorHex)) {
    return base;
  }
  return `${base}&color=${colorHex.toUpperCase()}`;
}

async function renderIconToCanvas(
  canvas: HTMLCanvasElement,
  assetUrl: string,
  backgroundFill: string | null,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(assetUrl, { signal, credentials: 'same-origin' });
  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({}));
    throw new Error(errPayload?.error || 'Could not load icon asset.');
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode icon preview image.'));
      el.src = objectUrl;
    });

    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas rendering context is unavailable.');
    }

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    if (backgroundFill) {
      ctx.fillStyle = backgroundFill;
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    }

    const innerMax = CANVAS_SIZE - CANVAS_PADDING * 2;
    const naturalW = img.naturalWidth > 0 ? img.naturalWidth : innerMax;
    const naturalH = img.naturalHeight > 0 ? img.naturalHeight : innerMax;
    const scale = Math.min(innerMax / naturalW, innerMax / naturalH);
    const drawW = naturalW * scale;
    const drawH = naturalH * scale;
    const offsetX = (CANVAS_SIZE - drawW) / 2;
    const offsetY = (CANVAS_SIZE - drawH) / 2;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const BrandLogoFinder: React.FC<BrandLogoFinderProps> = ({
  isOpen,
  onClose,
  initialQuery = '',
  onSelectUploaded,
  onStorageRefresh,
}) => {
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [sourceFilter, setSourceFilter] = useState<BrandIconFilterSource>('all');
  const [items, setItems] = useState<BrandIconSearchItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedIcon, setSelectedIcon] = useState<BrandIconSearchItem | null>(null);
  const [tileMode, setTileMode] = useState<TileBackgroundMode>('white');
  const [transparentInk, setTransparentInk] = useState<'dark' | 'light'>('dark');
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wasOpenRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Pre-fill query from the form's brand name when opening freshly
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const seed = initialQuery.trim();
      if (seed) {
        setSearchInput(seed);
        setDebouncedQuery(seed);
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialQuery]);

  // Debounce search text
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchIcons = useCallback(
    async (query: string, source: BrandIconFilterSource, signal?: AbortSignal) => {
      setIsLoading(true);
      setFetchError(null);
      try {
        const params = new URLSearchParams({ q: query, source });
        const response = await fetch(`/api/brand-icons/search?${params.toString()}`, {
          signal,
          credentials: 'same-origin',
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            typeof payload?.error === 'string' && payload.error
              ? payload.error
              : 'Failed to search brand icons.'
          );
        }
        setItems(Array.isArray(payload?.items) ? payload.items : []);
        setTotalCount(typeof payload?.total === 'number' ? payload.total : 0);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message =
          err instanceof Error && err.message ? err.message : 'Unable to fetch brand icons.';
        setFetchError(message);
        setItems([]);
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    void fetchIcons(debouncedQuery, sourceFilter, controller.signal);
    return () => controller.abort();
  }, [isOpen, debouncedQuery, sourceFilter, fetchIcons]);

  // Render pixel-exact WYSIWYG 512x512 canvas whenever selection or tile options change
  useEffect(() => {
    if (!isOpen || !selectedIcon || !previewCanvasRef.current) return;
    const effectiveMode: TileBackgroundMode =
      tileMode === 'brand' && !selectedIcon.hex ? 'white' : tileMode;
    const fgHex = resolveForegroundHex(selectedIcon, effectiveMode, transparentInk);
    const bgFill = resolveTileFillHex(selectedIcon, effectiveMode);
    const assetUrl = buildSafeAssetUrl(selectedIcon, fgHex);

    const controller = new AbortController();
    setIsRenderingPreview(true);
    setPreviewError(null);

    renderIconToCanvas(previewCanvasRef.current, assetUrl, bgFill, controller.signal)
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setPreviewError(err instanceof Error ? err.message : 'Could not render icon preview.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsRenderingPreview(false);
        }
      });

    return () => controller.abort();
  }, [isOpen, selectedIcon, tileMode, transparentInk]);

  const handleSelectIcon = (icon: BrandIconSearchItem) => {
    setSelectedIcon(icon);
    setTileMode((prev) => {
      if (prev === 'brand' && !icon.hex) return 'white';
      return prev;
    });
  };

  const handleUploadSelected = async () => {
    if (!selectedIcon) return;
    setIsUploading(true);
    try {
      const effectiveMode: TileBackgroundMode =
        tileMode === 'brand' && !selectedIcon.hex ? 'white' : tileMode;
      const fgHex = resolveForegroundHex(selectedIcon, effectiveMode, transparentInk);
      const bgFill = resolveTileFillHex(selectedIcon, effectiveMode);
      const assetUrl = buildSafeAssetUrl(selectedIcon, fgHex);

      const offscreen = document.createElement('canvas');
      await renderIconToCanvas(offscreen, assetUrl, bgFill);

      const blob = await new Promise<Blob>((resolve, reject) => {
        offscreen.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error('Failed to export logo as PNG.'));
        }, 'image/png');
      });

      const prefix = sanitizeLogoFilePrefix(selectedIcon.slug, 'brand-logo');
      const pngFile = new File([blob], `${prefix}.png`, { type: 'image/png' });
      const uploaded = await uploadDealLogoToSupabase(pngFile, prefix);

      onSelectUploaded(uploaded.publicUrl, uploaded.path, selectedIcon);
      onStorageRefresh?.();

      const savedFileName = uploaded.path.split('/').pop() || `${prefix}.png`;
      showToast('success', `Uploaded ${savedFileName} to Supabase Storage.`);
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Failed to upload brand logo to storage.';
      showToast('error', message);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      {isOpen && (
        <div className="mt-2.5 rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-3.5 shadow-sm">
          {/* Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <ImageIcon className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  Find Official Brand Logo
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Search open-source icons and export a 512×512 PNG straight to storage.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close brand logo finder"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Search Input + Source Tabs */}
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Notion, Claude, Netflix, Spotify..."
                aria-label="Search brand icons"
                className="w-full h-9.5 pl-9 pr-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedQuery('');
                  }}
                  aria-label="Clear icon search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {SOURCE_TABS.map((tab) => {
                  const active = sourceFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSourceFilter(tab.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                        active
                          ? 'bg-blue-600 text-white shadow-2xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              {!isLoading && !fetchError && (
                <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                  {debouncedQuery
                    ? `${totalCount.toLocaleString()} match${totalCount === 1 ? '' : 'es'}`
                    : 'Popular icons'}
                </span>
              )}
            </div>
          </div>

          {/* Selected Icon Customization & Upload Studio */}
          {selectedIcon && (
            <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-slate-50/80 dark:bg-slate-950/70 p-3.5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 shadow-2xs bg-[length:14px_14px] bg-[image:linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[position:0_0,0_7px,7px_-7px,-7px_0] bg-white">
                <canvas
                  ref={previewCanvasRef}
                  aria-label={`${selectedIcon.name} 512 by 512 logo preview`}
                  className="w-full h-full block"
                />
                {isRenderingPreview && (
                  <div className="absolute inset-0 bg-white/70 dark:bg-slate-950/70 flex items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-2.5 w-full">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {selectedIcon.name}
                      </span>
                      <span
                        className={cn(
                          'text-[10px] font-semibold px-1.5 py-0.5 rounded border',
                          SOURCE_BADGE_META[selectedIcon.source].className
                        )}
                      >
                        {SOURCE_BADGE_META[selectedIcon.source].label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
                      {sanitizeLogoFilePrefix(selectedIcon.slug, 'brand-logo')}-xxxxxxxx.png · 512×512
                      {selectedIcon.hex ? ` · #${selectedIcon.hex}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedIcon(null)}
                    aria-label="Deselect icon"
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-md cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Background Tile Toggles */}
                <div className="space-y-1.5">
                  <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Background Tile
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'white', label: 'White', disabled: false },
                        { id: 'dark', label: 'Dark', disabled: false },
                        {
                          id: 'brand',
                          label: selectedIcon.hex ? `Brand #${selectedIcon.hex}` : 'Brand Color',
                          disabled: !selectedIcon.hex,
                        },
                        { id: 'transparent', label: 'Transparent', disabled: false },
                      ] as const
                    ).map((opt) => {
                      const active =
                        (tileMode === 'brand' && !selectedIcon.hex ? 'white' : tileMode) === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={opt.disabled}
                          onClick={() => setTileMode(opt.id)}
                          title={
                            opt.disabled
                              ? 'This repository icon does not provide an official brand hex color'
                              : opt.label
                          }
                          className={cn(
                            'px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                            active
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                          )}
                        >
                          {active && <Check className="h-3 w-3 shrink-0" />}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}

                    {selectedIcon.isMonochrome && tileMode === 'transparent' && (
                      <button
                        type="button"
                        onClick={() =>
                          setTransparentInk((prev) => (prev === 'dark' ? 'light' : 'dark'))
                        }
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Ink: {transparentInk === 'dark' ? 'Dark' : 'White'}
                      </button>
                    )}
                  </div>
                </div>

                {previewError && (
                  <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                    {previewError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={isUploading || isRenderingPreview || Boolean(previewError)}
                    onClick={() => void handleUploadSelected()}
                    className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                  >
                    {isUploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>{isUploading ? 'Uploading PNG...' : 'Upload to Storage'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Results Grid / Skeleton / Empty / Error */}
          {isLoading ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
              {Array.from({ length: 12 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-2.5 flex flex-col items-center gap-2"
                >
                  <div className="w-10 h-10 rounded-lg skeleton-shimmer" />
                  <div className="h-2.5 w-14 rounded skeleton-shimmer" />
                  <div className="h-3 w-12 rounded skeleton-shimmer" />
                </div>
              ))}
            </div>
          ) : fetchError ? (
            <div className="rounded-xl border border-red-200/80 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20 p-6 text-center space-y-2">
              <AlertCircle className="h-5 w-5 text-red-500 mx-auto" />
              <p className="text-xs font-semibold text-red-700 dark:text-red-300">{fetchError}</p>
              <button
                type="button"
                onClick={() => void fetchIcons(debouncedQuery, sourceFilter)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center space-y-1">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                No icons matched &ldquo;{debouncedQuery}&rdquo;
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Try a shorter brand name or switch the filter back to All Repos.
              </p>
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto pr-1 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
              {items.map((icon) => {
                const isSelected = selectedIcon?.id === icon.id;
                const thumbColor = icon.isMonochrome
                  ? icon.hex && getHexLuminance(icon.hex) < 0.65
                    ? icon.hex
                    : '0F172A'
                  : undefined;
                const thumbUrl = buildSafeAssetUrl(icon, thumbColor);
                const badge = SOURCE_BADGE_META[icon.source];

                return (
                  <button
                    key={icon.id}
                    type="button"
                    onClick={() => handleSelectIcon(icon)}
                    title={`${icon.name} (${badge.label})`}
                    className={cn(
                      'group rounded-xl border p-2.5 flex flex-col items-center gap-1.5 text-center transition-all cursor-pointer active:scale-[0.98]',
                      isSelected
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 ring-2 ring-blue-500/25'
                        : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-900'
                    )}
                  >
                    <div className="w-10 h-10 rounded-lg bg-white border border-slate-200/70 flex items-center justify-center p-1.5 shadow-2xs shrink-0">
                      <img
                        src={thumbUrl}
                        alt={icon.name}
                        loading="lazy"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 line-clamp-1 w-full">
                      {icon.name}
                    </span>
                    <span
                      className={cn(
                        'text-[9.5px] font-semibold px-1.5 py-0.5 rounded border leading-none',
                        badge.className
                      )}
                    >
                      {badge.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Floating Upload Status Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            'fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-3.5 py-2.5 shadow-lg flex items-center gap-2 text-xs font-semibold',
            toast.type === 'success'
              ? 'bg-emerald-600 border-emerald-500 text-white'
              : 'bg-red-600 border-red-500 text-white'
          )}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="opacity-80 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
