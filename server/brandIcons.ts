export type BrandIconSource = 'dashboard' | 'lobehub' | 'simple';
export type BrandIconFilterSource = 'all' | BrandIconSource;
export type BrandIconFormat = 'svg' | 'png';

export interface BrandIconRecord {
  id: string;
  name: string;
  slug: string;
  source: BrandIconSource;
  hex: string | null;
  format: BrandIconFormat;
  isMonochrome: boolean;
  aliases: string[];
  searchTokens: string;
}

export interface BrandIconSearchItem {
  id: string;
  name: string;
  slug: string;
  source: BrandIconSource;
  hex: string | null;
  format: BrandIconFormat;
  isMonochrome: boolean;
  proxyUrl: string;
}

const ALLOWED_SOURCES: ReadonlySet<string> = new Set(['dashboard', 'lobehub', 'simple']);
const ALLOWED_FORMATS: ReadonlySet<string> = new Set(['svg', 'png']);
const SAFE_SLUG_REGEX = /^[a-z0-9][a-z0-9._-]{0,119}$/i;
const SAFE_HEX_REGEX = /^[0-9a-fA-F]{6}$/;
const SAFE_SEMVER_REGEX = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/;

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_ASSET_BYTES = Math.floor(1.5 * 1024 * 1024); // 1.5 MB
const MAX_METADATA_BYTES = 16 * 1024 * 1024; // 16 MB for upstream JSON indexes
const ASSET_TIMEOUT_MS = 10_000;
const METADATA_TIMEOUT_MS = 15_000;

const DASHBOARD_METADATA_URL =
  'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/metadata.json';
const LOBEHUB_PACKAGE_META_URL =
  'https://data.jsdelivr.com/v1/packages/npm/@lobehub/icons-static-svg';
const SIMPLE_ICONS_DATA_URL =
  'https://cdn.jsdelivr.net/npm/simple-icons@latest/data/simple-icons.json';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

interface IndexCacheState {
  items: BrandIconRecord[];
  lobehubVersion: string | null;
  expiresAt: number;
  sourceStatus: Record<BrandIconSource, boolean>;
}

let indexCache: IndexCacheState | null = null;
let inflightIndexPromise: Promise<IndexCacheState> | null = null;

function isValidSource(value: unknown): value is BrandIconSource {
  return typeof value === 'string' && ALLOWED_SOURCES.has(value);
}

function isValidFormat(value: unknown): value is BrandIconFormat {
  return typeof value === 'string' && ALLOWED_FORMATS.has(value);
}

export function isValidSlug(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (!SAFE_SLUG_REGEX.test(value)) return false;
  if (value.includes('..') || value.includes('/') || value.includes('\\') || value.includes('%')) {
    return false;
  }
  return true;
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && SAFE_HEX_REGEX.test(value);
}

function normalizeHex(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^#/, '');
  return SAFE_HEX_REGEX.test(cleaned) ? cleaned.toUpperCase() : null;
}

function humanizeSlug(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
}

/**
 * Standard Simple Icons title-to-slug conversion for records that omit an explicit slug field.
 */
function simpleIconsTitleToSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/\+/g, 'plus')
    .replace(/\./g, 'dot')
    .replace(/&/g, 'and')
    .replace(/đ/g, 'd')
    .replace(/ħ/g, 'h')
    .replace(/ı/g, 'i')
    .replace(/ĸ/g, 'k')
    .replace(/ŀ/g, 'l')
    .replace(/ł/g, 'l')
    .replace(/ß/g, 'ss')
    .replace(/ŧ/g, 't')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

async function fetchBufferWithLimit(
  url: string,
  maxBytes: number,
  timeoutMs: number
): Promise<{ buffer: Buffer; contentType: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: '*/*',
        'User-Agent': 'Couponify-BrandIconProxy/1.0',
      },
    });

    // Guard against redirects escaping the hardcoded jsDelivr origins
    if (response.url) {
      const finalUrl = new URL(response.url);
      if (
        finalUrl.protocol !== 'https:' ||
        (finalUrl.hostname !== 'cdn.jsdelivr.net' && finalUrl.hostname !== 'data.jsdelivr.com')
      ) {
        throw new Error('Blocked unexpected upstream redirect host.');
      }
    }

    if (!response.ok) {
      const err = new Error(`Upstream request failed with status ${response.status}.`);
      (err as Error & { statusCode?: number }).statusCode = response.status === 404 ? 404 : 502;
      throw err;
    }

    const declaredLength = Number(response.headers.get('content-length') || '0');
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      const err = new Error('Upstream asset exceeds the maximum allowed size.');
      (err as Error & { statusCode?: number }).statusCode = 413;
      throw err;
    }

    if (!response.body) {
      const arr = await response.arrayBuffer();
      if (arr.byteLength > maxBytes) {
        const err = new Error('Upstream asset exceeds the maximum allowed size.');
        (err as Error & { statusCode?: number }).statusCode = 413;
        throw err;
      }
      return {
        buffer: Buffer.from(arr),
        contentType: response.headers.get('content-type') || '',
      };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          const err = new Error('Upstream asset exceeds the maximum allowed size.');
          (err as Error & { statusCode?: number }).statusCode = 413;
          throw err;
        }
        chunks.push(value);
      }
    }

    return {
      buffer: Buffer.concat(chunks, total),
      contentType: response.headers.get('content-type') || '',
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      const timeoutErr = new Error('Upstream icon request timed out.');
      (timeoutErr as Error & { statusCode?: number }).statusCode = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJsonWithLimit<T>(url: string): Promise<T> {
  const { buffer } = await fetchBufferWithLimit(url, MAX_METADATA_BYTES, METADATA_TIMEOUT_MS);
  return JSON.parse(buffer.toString('utf8')) as T;
}

async function loadDashboardIcons(): Promise<BrandIconRecord[]> {
  const raw = await fetchJsonWithLimit<Record<string, any>>(DASHBOARD_METADATA_URL);
  const items: BrandIconRecord[] = [];

  if (!raw || typeof raw !== 'object') return items;

  for (const [slug, meta] of Object.entries(raw)) {
    if (!isValidSlug(slug)) continue;
    const base = typeof meta?.base === 'string' ? meta.base.toLowerCase() : 'svg';
    const format: BrandIconFormat = base === 'png' ? 'png' : 'svg';
    const aliases = Array.isArray(meta?.aliases)
      ? meta.aliases.filter((a: unknown): a is string => typeof a === 'string' && a.length <= 80)
      : [];
    const categories = Array.isArray(meta?.categories)
      ? meta.categories.filter((c: unknown): c is string => typeof c === 'string' && c.length <= 60)
      : [];
    const name =
      typeof meta?.name === 'string' && meta.name.trim() ? meta.name.trim() : humanizeSlug(slug);
    const hex = normalizeHex(meta?.hex ?? meta?.color);

    items.push({
      id: `dashboard:${slug}`,
      name,
      slug,
      source: 'dashboard',
      hex,
      format,
      isMonochrome: false,
      aliases,
      searchTokens: [slug, name, ...aliases, ...categories].join(' ').toLowerCase(),
    });
  }

  return items;
}

async function loadLobehubIcons(): Promise<{ version: string; items: BrandIconRecord[] }> {
  const pkgMeta = await fetchJsonWithLimit<{
    tags?: { latest?: string };
    versions?: Array<{ version?: string } | string>;
  }>(LOBEHUB_PACKAGE_META_URL);

  const firstVersion = pkgMeta?.versions?.[0];
  const candidateVersion =
    pkgMeta?.tags?.latest ||
    (typeof firstVersion === 'string' ? firstVersion : firstVersion?.version) ||
    '';

  if (!SAFE_SEMVER_REGEX.test(candidateVersion)) {
    throw new Error('Could not resolve a valid LobeHub icons package version.');
  }

  const flatUrl = `https://data.jsdelivr.com/v1/packages/npm/@lobehub/icons-static-svg@${candidateVersion}?structure=flat`;
  const flatData = await fetchJsonWithLimit<{ files?: Array<{ name?: string }> }>(flatUrl);
  const items: BrandIconRecord[] = [];
  const seen = new Set<string>();

  for (const file of flatData?.files || []) {
    const filePath = typeof file?.name === 'string' ? file.name : '';
    const match = filePath.match(/^\/icons\/([^/]+)\.svg$/i);
    if (!match) continue;
    const slug = match[1];
    if (!isValidSlug(slug) || seen.has(slug)) continue;
    seen.add(slug);

    // Exclude wide wordmark lockups so square preview tiles show recognizable brand marks cleanly
    if (/(?:-text|-brand)(?:-color)?$/i.test(slug)) continue;

    const isColorVariant = slug.toLowerCase().endsWith('-color');
    const baseSlug = isColorVariant ? slug.slice(0, -6) : slug;
    const displayName = humanizeSlug(baseSlug);

    items.push({
      id: `lobehub:${slug}`,
      name: isColorVariant ? `${displayName} (Color)` : displayName,
      slug,
      source: 'lobehub',
      hex: null,
      format: 'svg',
      isMonochrome: !isColorVariant,
      aliases: baseSlug !== slug ? [baseSlug] : [],
      searchTokens: `${slug} ${baseSlug} ${displayName} ai`.toLowerCase(),
    });
  }

  return { version: candidateVersion, items };
}

async function loadSimpleIcons(): Promise<BrandIconRecord[]> {
  const raw = await fetchJsonWithLimit<any>(SIMPLE_ICONS_DATA_URL);
  const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.icons) ? raw.icons : [];
  const items: BrandIconRecord[] = [];
  const seen = new Set<string>();

  for (const entry of list) {
    const title = typeof entry?.title === 'string' ? entry.title.trim() : '';
    if (!title) continue;
    const slug =
      typeof entry?.slug === 'string' && entry.slug.trim()
        ? entry.slug.trim()
        : simpleIconsTitleToSlug(title);
    if (!isValidSlug(slug) || seen.has(slug)) continue;
    seen.add(slug);

    const aliasList: string[] = [];
    if (entry?.aliases && typeof entry.aliases === 'object') {
      if (Array.isArray(entry.aliases.aka)) {
        for (const aka of entry.aliases.aka) {
          if (typeof aka === 'string') aliasList.push(aka);
        }
      }
      if (Array.isArray(entry.aliases.old)) {
        for (const oldName of entry.aliases.old) {
          if (typeof oldName === 'string') aliasList.push(oldName);
        }
      }
    }

    items.push({
      id: `simple:${slug}`,
      name: title,
      slug,
      source: 'simple',
      hex: normalizeHex(entry?.hex),
      format: 'svg',
      isMonochrome: true,
      aliases: aliasList,
      searchTokens: [slug, title, ...aliasList].join(' ').toLowerCase(),
    });
  }

  return items;
}

async function getBrandIconIndex(): Promise<IndexCacheState> {
  const now = Date.now();
  if (indexCache && indexCache.expiresAt > now) {
    return indexCache;
  }

  if (inflightIndexPromise) {
    return inflightIndexPromise;
  }

  inflightIndexPromise = (async () => {
    const [dashboardRes, lobehubRes, simpleRes] = await Promise.allSettled([
      loadDashboardIcons(),
      loadLobehubIcons(),
      loadSimpleIcons(),
    ]);

    const items: BrandIconRecord[] = [];
    let lobehubVersion: string | null = indexCache?.lobehubVersion ?? null;
    const sourceStatus: Record<BrandIconSource, boolean> = {
      dashboard: false,
      lobehub: false,
      simple: false,
    };

    if (dashboardRes.status === 'fulfilled') {
      items.push(...dashboardRes.value);
      sourceStatus.dashboard = true;
    } else {
      console.warn('[BrandIcons] Dashboard Icons load failed:', dashboardRes.reason);
    }

    if (lobehubRes.status === 'fulfilled') {
      lobehubVersion = lobehubRes.value.version;
      items.push(...lobehubRes.value.items);
      sourceStatus.lobehub = true;
    } else {
      console.warn('[BrandIcons] LobeHub Icons load failed:', lobehubRes.reason);
    }

    if (simpleRes.status === 'fulfilled') {
      items.push(...simpleRes.value);
      sourceStatus.simple = true;
    } else {
      console.warn('[BrandIcons] Simple Icons load failed:', simpleRes.reason);
    }

    if (items.length === 0) {
      if (indexCache) return indexCache;
      throw new Error('Unable to load brand icon repositories right now. Please try again shortly.');
    }

    const allHealthy = sourceStatus.dashboard && sourceStatus.lobehub && sourceStatus.simple;
    const nextCache: IndexCacheState = {
      items,
      lobehubVersion,
      // Retry sooner if one upstream repo temporarily failed
      expiresAt: Date.now() + (allHealthy ? CACHE_TTL_MS : 10 * 60 * 1000),
      sourceStatus,
    };
    indexCache = nextCache;
    return nextCache;
  })();

  try {
    return await inflightIndexPromise;
  } finally {
    inflightIndexPromise = null;
  }
}

function buildProxyUrl(item: BrandIconRecord): string {
  const params = new URLSearchParams({
    source: item.source,
    slug: item.slug,
    format: item.format,
  });
  return `/api/brand-icons/asset?${params.toString()}`;
}

const SOURCE_PRIORITY_BONUS: Record<BrandIconSource, number> = {
  dashboard: 300,
  lobehub: 200,
  simple: 100,
};

function scoreIcon(item: BrandIconRecord, rawQuery: string, queryWords: string[]): number {
  const slugLower = item.slug.toLowerCase();
  const baseSlug =
    item.source === 'lobehub' && slugLower.endsWith('-color') ? slugLower.slice(0, -6) : slugLower;
  const nameLower = item.name.toLowerCase().replace(/\s*\(color\)$/i, '');
  const compactQuery = rawQuery.replace(/[^a-z0-9]/g, '');
  const compactSlug = baseSlug.replace(/[^a-z0-9]/g, '');

  let matchTier = 0;

  if (baseSlug === rawQuery || nameLower === rawQuery || (compactQuery && compactSlug === compactQuery)) {
    matchTier = 5000;
  } else if (item.aliases.some((a) => a.toLowerCase() === rawQuery)) {
    matchTier = 4500;
  } else if (
    baseSlug.startsWith(rawQuery) ||
    nameLower.startsWith(rawQuery) ||
    (compactQuery && compactSlug.startsWith(compactQuery))
  ) {
    matchTier = 3500;
  } else if (item.aliases.some((a) => a.toLowerCase().startsWith(rawQuery))) {
    matchTier = 3000;
  } else if (nameLower.includes(rawQuery) || baseSlug.includes(rawQuery)) {
    matchTier = 2000;
  } else if (queryWords.length > 1 && queryWords.every((word) => item.searchTokens.includes(word))) {
    matchTier = 1500;
  } else if (item.searchTokens.includes(rawQuery)) {
    matchTier = 1000;
  } else {
    return 0;
  }

  const colorVariantBonus = item.isMonochrome ? 0 : 60;
  const lengthPenalty = Math.min(baseSlug.length, 40);

  return matchTier + SOURCE_PRIORITY_BONUS[item.source] + colorVariantBonus - lengthPenalty;
}

const FEATURED_DEFAULT_SLUGS = [
  'dashboard:notion',
  'lobehub:claude-color',
  'lobehub:openai',
  'dashboard:figma',
  'dashboard:vercel',
  'dashboard:github',
  'dashboard:supabase',
  'dashboard:linear',
  'dashboard:stripe',
  'dashboard:spotify',
  'dashboard:netflix',
  'dashboard:slack',
  'dashboard:discord',
  'lobehub:cursor',
  'lobehub:perplexity-color',
  'lobehub:gemini-color',
  'dashboard:cloudflare',
  'dashboard:docker',
  'dashboard:aws',
  'dashboard:framer',
  'simple:notion',
  'simple:anthropic',
  'simple:openai',
  'simple:stripe',
];

export async function searchBrandIcons(
  query: string,
  source: BrandIconFilterSource = 'all',
  limit = 48
): Promise<{ items: BrandIconSearchItem[]; total: number; sourceStatus: Record<BrandIconSource, boolean> }> {
  const cache = await getBrandIconIndex();
  const normalizedQuery = query.trim().toLowerCase().slice(0, 100);
  const safeLimit = Math.max(1, Math.min(limit, 80));

  const pool =
    source === 'all' ? cache.items : cache.items.filter((item) => item.source === source);

  if (!normalizedQuery) {
    const byId = new Map(pool.map((item) => [item.id, item]));
    const defaults: BrandIconRecord[] = [];
    const seen = new Set<string>();

    for (const id of FEATURED_DEFAULT_SLUGS) {
      const hit = byId.get(id);
      if (hit && !seen.has(hit.id)) {
        seen.add(hit.id);
        defaults.push(hit);
      }
    }

    for (const item of pool) {
      if (defaults.length >= safeLimit) break;
      if (!seen.has(item.id)) {
        if (source === 'lobehub' && item.isMonochrome) continue;
        seen.add(item.id);
        defaults.push(item);
      }
    }

    return {
      items: defaults.slice(0, safeLimit).map((item) => ({
        id: item.id,
        name: item.name,
        slug: item.slug,
        source: item.source,
        hex: item.hex,
        format: item.format,
        isMonochrome: item.isMonochrome,
        proxyUrl: buildProxyUrl(item),
      })),
      total: defaults.length,
      sourceStatus: cache.sourceStatus,
    };
  }

  const queryWords = normalizedQuery.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: BrandIconRecord; score: number }> = [];

  for (const item of pool) {
    const score = scoreIcon(item, normalizedQuery, queryWords);
    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));

  return {
    items: scored.slice(0, safeLimit).map(({ item }) => ({
      id: item.id,
      name: item.name,
      slug: item.slug,
      source: item.source,
      hex: item.hex,
      format: item.format,
      isMonochrome: item.isMonochrome,
      proxyUrl: buildProxyUrl(item),
    })),
    total: scored.length,
    sourceStatus: cache.sourceStatus,
  };
}

/**
 * Sanitizes an upstream SVG document by stripping dangerous active tags,
 * inline event handlers, and unsafe URI schemes before proxying.
 */
function sanitizeSvg(rawSvg: string): string {
  const trimmed = rawSvg.trim();
  if (!/<svg[\s>]/i.test(trimmed)) {
    const err = new Error('Upstream file is not a valid SVG document.');
    (err as Error & { statusCode?: number }).statusCode = 422;
    throw err;
  }

  let safe = trimmed;
  // Strip active embedded tags (paired and self-closing)
  const dangerousTags = ['script', 'foreignObject', 'iframe', 'object', 'embed', 'applet'];
  for (const tag of dangerousTags) {
    safe = safe.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi'), '');
    safe = safe.replace(new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi'), '');
  }

  // Strip XML entity / DOCTYPE declarations to block entity expansion tricks
  safe = safe.replace(/<!DOCTYPE[\s\S]*?>/gi, '');
  safe = safe.replace(/<!ENTITY[\s\S]*?>/gi, '');

  // Strip inline event handler attributes (on*=)
  safe = safe.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Strip javascript:, vbscript:, and data:text/html links in href / xlink:href / src
  safe = safe.replace(
    /\s+(?:xlink:)?(?:href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*'|[^\s>]*(?:javascript|vbscript):[^\s>]*)/gi,
    ''
  );

  // Neutralize javascript:/vbscript: inside CSS url(...)
  safe = safe.replace(
    /url\(\s*['"]?\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^)]*\)/gi,
    'none'
  );

  // Final strict guard after stripping
  if (/<script\b/i.test(safe) || /\bjavascript\s*:/i.test(safe)) {
    const err = new Error('SVG asset failed safety verification.');
    (err as Error & { statusCode?: number }).statusCode = 422;
    throw err;
  }

  return safe;
}

function applyMonochromeColor(svg: string, source: BrandIconSource, hexColor: string): string {
  const fillHex = `#${hexColor.toUpperCase()}`;

  if (source === 'simple') {
    // Simple Icons are single-color glyphs; replace root fill or add it to <svg>
    return svg.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
      if (/\bfill\s*=/i.test(attrs)) {
        return `<svg${attrs.replace(/\bfill\s*=\s*(?:"[^"]*"|'[^']*')/i, `fill="${fillHex}"`)}>`;
      }
      return `<svg${attrs} fill="${fillHex}">`;
    });
  }

  if (source === 'lobehub' && /currentColor/i.test(svg)) {
    let colored = svg.replace(/currentColor/gi, fillHex);
    colored = colored.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
      if (/\bcolor\s*=/i.test(attrs)) {
        return `<svg${attrs.replace(/\bcolor\s*=\s*(?:"[^"]*"|'[^']*')/i, `color="${fillHex}"`)}>`;
      }
      return `<svg${attrs} color="${fillHex}">`;
    });
    return colored;
  }

  return svg;
}

export async function fetchProxiedBrandIcon(params: {
  source: unknown;
  slug: unknown;
  format?: unknown;
  color?: unknown;
}): Promise<{ body: Buffer; contentType: string; isSvg: boolean }> {
  if (!isValidSource(params.source)) {
    const err = new Error('Invalid icon source. Must be dashboard, lobehub, or simple.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  if (!isValidSlug(params.slug)) {
    const err = new Error('Invalid icon slug.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const rawFormat = params.format === undefined || params.format === '' ? 'svg' : params.format;
  if (!isValidFormat(rawFormat)) {
    const err = new Error('Invalid icon format. Must be svg or png.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const rawColor = typeof params.color === 'string' ? params.color.trim() : '';
  if (rawColor !== '' && !isValidHexColor(rawColor)) {
    const err = new Error('Invalid color. Expected a 6-character hex value without #.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const source = params.source;
  const slug = params.slug;
  const format: BrandIconFormat = source === 'dashboard' ? rawFormat : 'svg';

  let upstreamUrl: string;
  if (source === 'dashboard') {
    upstreamUrl = `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/${format}/${encodeURIComponent(slug)}.${format}`;
  } else if (source === 'lobehub') {
    const cache = await getBrandIconIndex();
    const version = cache.lobehubVersion;
    if (!version || !SAFE_SEMVER_REGEX.test(version)) {
      const err = new Error('LobeHub icons version is currently unavailable.');
      (err as Error & { statusCode?: number }).statusCode = 502;
      throw err;
    }
    upstreamUrl = `https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@${version}/icons/${encodeURIComponent(slug)}.svg`;
  } else {
    upstreamUrl = `https://cdn.jsdelivr.net/npm/simple-icons@latest/icons/${encodeURIComponent(slug)}.svg`;
  }

  const { buffer } = await fetchBufferWithLimit(upstreamUrl, MAX_ASSET_BYTES, ASSET_TIMEOUT_MS);

  if (format === 'png') {
    if (buffer.length < PNG_MAGIC.length || !buffer.subarray(0, 8).equals(PNG_MAGIC)) {
      const err = new Error('Upstream file is not a valid PNG image.');
      (err as Error & { statusCode?: number }).statusCode = 422;
      throw err;
    }
    return {
      body: buffer,
      contentType: 'image/png',
      isSvg: false,
    };
  }

  const sanitized = sanitizeSvg(buffer.toString('utf8'));
  const finalSvg = rawColor ? applyMonochromeColor(sanitized, source, rawColor) : sanitized;
  return {
    body: Buffer.from(finalSvg, 'utf8'),
    contentType: 'image/svg+xml; charset=utf-8',
    isSvg: true,
  };
}
