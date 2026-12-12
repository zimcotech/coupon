import { createClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_PROJECT_URL = 'https://lzuadofltvtnmkbxvdvg.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_JVHvSbfCllHu48Yn4fj2XA_68Q0Id_i';

/**
 * Normalizes a Supabase project URL or REST endpoint URL (e.g., stripping /rest/v1/)
 * into the base Supabase project URL expected by @supabase/supabase-js.
 */
export function normalizeSupabaseUrl(rawUrl?: string): string {
  const input = (rawUrl || DEFAULT_SUPABASE_PROJECT_URL).trim();
  return input
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

const envUrl =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env.VITE_SUPABASE_URL as string | undefined)
    : undefined;

const envKey =
  typeof import.meta !== 'undefined' && import.meta.env
    ? ((import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined)
    : undefined;

export const SUPABASE_URL = normalizeSupabaseUrl(envUrl || DEFAULT_SUPABASE_PROJECT_URL);
export const SUPABASE_REST_URL = `${SUPABASE_URL}/rest/v1/`;
export const SUPABASE_PUBLISHABLE_KEY = (envKey || DEFAULT_SUPABASE_PUBLISHABLE_KEY).trim();

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

/**
 * Returns a persistent anonymous client identifier for syncing user-specific
 * saved deals to Supabase without requiring mandatory login.
 */
export function getOrCreateClientId(): string {
  const key = 'couponify_supabase_client_id';
  try {
    let existing = localStorage.getItem(key);
    if (!existing) {
      existing =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? `client_${crypto.randomUUID()}`
          : `client_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
      localStorage.setItem(key, existing);
    }
    return existing;
  } catch {
    return 'client_anonymous_default';
  }
}
