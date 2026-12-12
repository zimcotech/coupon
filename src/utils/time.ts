/**
 * Single source of truth for normalizing, formatting, and filtering deal
 * verification timestamps dynamically from epoch milliseconds.
 */

const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const MONTH_MS = 30 * DAY_MS;
const YEAR_MS = 365 * DAY_MS;

// Values below this threshold are treated as Unix epoch seconds (up to year ~5138)
const SECONDS_THRESHOLD = 1e11;

/**
 * Strips redundant leading "Verified" or "Tested" prefixes from legacy static strings.
 */
export function stripVerificationPrefix(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^(?:(?:verified|tested)\s*[:·-]?\s*)+/i, '')
    .trim();
}

/**
 * Normalizes a timestamp (epoch ms, epoch s, numeric string, or ISO date string)
 * into valid epoch milliseconds. Returns `null` when input cannot be parsed.
 */
export function parseTimestampMs(value?: number | string | null): number | null {
  if (value === null || value === undefined || value === '') return null;

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    return value < SECONDS_THRESHOLD ? Math.round(value * 1000) : Math.round(value);
  }

  const trimmed = value.trim();
  if (!trimmed) return null;

  const numeric = Number(trimmed);
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric < SECONDS_THRESHOLD ? Math.round(numeric * 1000) : Math.round(numeric);
  }

  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Resolves a valid epoch millisecond timestamp with ordered fallbacks.
 */
export function normalizeTimestampMs(
  primary?: number | string | null,
  ...fallbacks: Array<number | string | null | undefined>
): number {
  const candidates = [primary, ...fallbacks];
  for (const candidate of candidates) {
    const parsed = parseTimestampMs(candidate);
    if (parsed !== null) return parsed;
  }
  return Date.now();
}

/**
 * Formats a verification timestamp as a concise, consistent relative label
 * computed dynamically against `nowMs`.
 *
 * Examples: "Just now", "5m ago", "3h ago", "2d ago", "3w ago", "2mo ago", "1y ago"
 */
export function formatVerifiedAgo(
  timestamp?: number | string | null,
  fallbackLabel?: string | null,
  nowMs: number = Date.now()
): string {
  const ts = parseTimestampMs(timestamp);
  if (ts === null) {
    const cleaned = stripVerificationPrefix(fallbackLabel);
    return cleaned || 'Recently';
  }

  const diffMs = nowMs - ts;

  // Guard against minor client/server clock skew or sub-minute freshness
  if (diffMs < MINUTE_MS) return 'Just now';
  if (diffMs < HOUR_MS) return `${Math.floor(diffMs / MINUTE_MS)}m ago`;
  if (diffMs < DAY_MS) return `${Math.floor(diffMs / HOUR_MS)}h ago`;
  if (diffMs < WEEK_MS) return `${Math.floor(diffMs / DAY_MS)}d ago`;
  if (diffMs < MONTH_MS) return `${Math.floor(diffMs / WEEK_MS)}w ago`;
  if (diffMs < YEAR_MS) return `${Math.floor(diffMs / MONTH_MS)}mo ago`;
  return `${Math.floor(diffMs / YEAR_MS)}y ago`;
}

/**
 * Formats a verification phrase such as "Verified just now", "Verified 3h ago",
 * or "Tested 2d ago" with consistent sentence casing and zero duplicate prefixes.
 */
export function formatVerifiedLabel(
  timestamp?: number | string | null,
  prefix: 'Verified' | 'Tested' = 'Verified',
  fallbackLabel?: string | null,
  nowMs: number = Date.now()
): string {
  const relative = formatVerifiedAgo(timestamp, fallbackLabel, nowMs);
  const lowerIfWord = /^(Just now|Recently)$/i.test(relative)
    ? relative.toLowerCase()
    : relative;
  return `${prefix} ${lowerIfWord}`;
}

/**
 * Returns a localized exact date/time string for tooltip (`title`) attributes.
 */
export function formatVerifiedExactDate(timestamp?: number | string | null): string | undefined {
  const ts = parseTimestampMs(timestamp);
  if (ts === null) return undefined;
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toUTCString();
  }
}

/**
 * Returns true if the verification timestamp falls within the trailing `hours` window.
 */
export function isVerifiedWithinHours(
  timestamp?: number | string | null,
  hours: number = 24,
  nowMs: number = Date.now()
): boolean {
  const ts = parseTimestampMs(timestamp);
  if (ts === null) return false;
  const diffMs = nowMs - ts;
  return diffMs <= hours * HOUR_MS;
}

/**
 * Returns an ISO 8601 string for semantic `<time dateTime={...}>` attributes.
 */
export function toIsoTimestamp(timestamp?: number | string | null): string | undefined {
  const ts = parseTimestampMs(timestamp);
  if (ts === null) return undefined;
  return new Date(ts).toISOString();
}
