-- ============================================================================
-- COUPONIFY — COMPLETE SUPABASE DATABASE SCHEMA
-- Project URL: https://lzuadofltvtnmkbxvdvg.supabase.co
-- Run this script in your Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. DEALS TABLE
CREATE TABLE IF NOT EXISTS public.deals (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  brand_slug TEXT NOT NULL,
  brand_name TEXT NOT NULL,
  brand_initials TEXT DEFAULT '',
  brand_color TEXT DEFAULT 'bg-blue-600',
  logo_url TEXT DEFAULT '',
  category_slug TEXT NOT NULL,
  category_name TEXT NOT NULL,
  deal_type TEXT NOT NULL DEFAULT 'Promo Codes',
  value_badge TEXT NOT NULL,
  discount_percent NUMERIC DEFAULT 0,
  has_free_trial BOOLEAN DEFAULT false,
  title TEXT NOT NULL,
  short_description TEXT DEFAULT '',
  code TEXT DEFAULT '',
  is_code_required BOOLEAN DEFAULT true,
  verified_ago TEXT DEFAULT 'Just now',
  verified_timestamp BIGINT DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  views INTEGER DEFAULT 0,
  clicks INTEGER DEFAULT 0,
  daily_clicks INTEGER DEFAULT 0,
  daily_clicks_date DATE DEFAULT (NOW() AT TIME ZONE 'UTC')::DATE,
  trending_score NUMERIC DEFAULT 0,
  trending_rank INTEGER,
  is_trending BOOLEAN DEFAULT false,
  is_new_arrival BOOLEAN DEFAULT false,
  is_limited_time BOOLEAN DEFAULT false,
  is_black_friday BOOLEAN DEFAULT false,
  extra_deals_count INTEGER DEFAULT 0,
  expires_at TEXT DEFAULT 'Ongoing',
  official_url TEXT NOT NULL,
  success_rate NUMERIC DEFAULT 100,
  eligibility JSONB DEFAULT '[]'::JSONB,
  redemption_steps JSONB DEFAULT '[]'::JSONB,
  raw_data JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Safe idempotent column upgrades for existing installations
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS daily_clicks INTEGER DEFAULT 0;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS daily_clicks_date DATE DEFAULT (NOW() AT TIME ZONE 'UTC')::DATE;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS trending_score NUMERIC DEFAULT 0;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS trending_rank INTEGER;

-- 1B. DAILY DEAL CLICKS LOG TABLE (Tracks per-day click velocity per deal)
CREATE TABLE IF NOT EXISTS public.deal_daily_clicks (
  deal_id TEXT NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  click_date DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')::DATE,
  clicks INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (deal_id, click_date)
);

-- 2. BRANDS TABLE
CREATE TABLE IF NOT EXISTS public.brands (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  initials TEXT DEFAULT '',
  color_class TEXT DEFAULT 'bg-blue-600 text-white',
  logo_url TEXT DEFAULT '',
  category_slug TEXT NOT NULL,
  category_name TEXT NOT NULL,
  tagline TEXT DEFAULT '',
  description TEXT DEFAULT '',
  official_url TEXT DEFAULT '',
  active_deals_count INTEGER DEFAULT 0,
  is_verified_partner BOOLEAN DEFAULT true,
  raw_data JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. CATEGORIES TABLE
CREATE TABLE IF NOT EXISTS public.categories (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  icon_name TEXT DEFAULT 'Sparkles',
  active_deals_count INTEGER DEFAULT 0,
  popular_brands JSONB DEFAULT '[]'::JSONB,
  raw_data JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. PACKS (STARTUP & STUDENT PERKS) TABLE
CREATE TABLE IF NOT EXISTS public.packs (
  id TEXT PRIMARY KEY,
  brand_slug TEXT NOT NULL,
  brand_name TEXT NOT NULL,
  brand_initials TEXT DEFAULT '',
  brand_color TEXT DEFAULT 'bg-blue-600 text-white',
  logo_url TEXT DEFAULT '',
  program_type TEXT NOT NULL DEFAULT 'startup',
  program_title TEXT NOT NULL,
  max_value TEXT NOT NULL,
  description TEXT DEFAULT '',
  eligibility_criteria TEXT DEFAULT '',
  verification_method TEXT DEFAULT '',
  deal_slug TEXT DEFAULT '',
  raw_data JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. BLOG ARTICLES TABLE
CREATE TABLE IF NOT EXISTS public.blog_articles (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  excerpt TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'AI Tools',
  reading_time TEXT DEFAULT '5 min read',
  publish_date TEXT DEFAULT '',
  author_name TEXT DEFAULT 'Couponify Editorial',
  author_role TEXT DEFAULT 'Editorial Team',
  author_initials TEXT DEFAULT 'CP',
  author_avatar TEXT DEFAULT '',
  is_featured BOOLEAN DEFAULT false,
  meta_title TEXT DEFAULT '',
  meta_description TEXT DEFAULT '',
  meta_image TEXT DEFAULT '',
  cover_image TEXT DEFAULT '',
  tags JSONB DEFAULT '[]'::JSONB,
  content TEXT DEFAULT '',
  key_takeaways JSONB DEFAULT '[]'::JSONB,
  sections JSONB DEFAULT '[]'::JSONB,
  related_deal_slugs JSONB DEFAULT '[]'::JSONB,
  raw_data JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. SITE SETTINGS TABLE (Top Banner, Featured Carousel, Search Words, SEO Configs)
CREATE TABLE IF NOT EXISTS public.site_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. SAVED DEALS TABLE (Per-client / Per-user saved bookmarks)
CREATE TABLE IF NOT EXISTS public.saved_deals (
  client_id TEXT PRIMARY KEY,
  deal_ids JSONB NOT NULL DEFAULT '[]'::JSONB,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. NEWSLETTER SUBSCRIBERS TABLE
CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  source TEXT DEFAULT 'website',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. CONTACT MESSAGES TABLE
CREATE TABLE IF NOT EXISTS public.contact_messages (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT DEFAULT 'General',
  message TEXT NOT NULL,
  status TEXT DEFAULT 'new',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. DEAL SUBMISSIONS TABLE
CREATE TABLE IF NOT EXISTS public.deal_submissions (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  brand_name TEXT NOT NULL,
  title TEXT NOT NULL,
  value_badge TEXT NOT NULL,
  code TEXT NOT NULL,
  category_slug TEXT DEFAULT 'ai-tools',
  official_url TEXT NOT NULL,
  short_description TEXT DEFAULT '',
  contact_email TEXT DEFAULT '',
  deal_id TEXT DEFAULT '',
  status TEXT DEFAULT 'approved',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) & POLICIES FOR PUBLIC / PUBLISHABLE KEY ACCESS
-- ============================================================================

ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.packs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_daily_clicks ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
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
    'deal_daily_clicks'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Allow public read %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Allow public read %I" ON public.%I FOR SELECT TO anon, authenticated USING (true);', t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Allow public insert %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Allow public insert %I" ON public.%I FOR INSERT TO anon, authenticated WITH CHECK (true);', t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Allow public update %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Allow public update %I" ON public.%I FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);', t, t);

    EXECUTE format('DROP POLICY IF EXISTS "Allow public delete %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Allow public delete %I" ON public.%I FOR DELETE TO anon, authenticated USING (true);', t, t);
  END LOOP;
END $$;

-- Helpful indexes for filtering and sorting
CREATE INDEX IF NOT EXISTS idx_deals_brand_slug ON public.deals (brand_slug);
CREATE INDEX IF NOT EXISTS idx_deals_category_slug ON public.deals (category_slug);
CREATE INDEX IF NOT EXISTS idx_deals_created_at ON public.deals (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deals_trending_score ON public.deals (trending_score DESC, daily_clicks DESC);
CREATE INDEX IF NOT EXISTS idx_deal_daily_clicks_date ON public.deal_daily_clicks (click_date DESC, clicks DESC);
CREATE INDEX IF NOT EXISTS idx_brands_category_slug ON public.brands (category_slug);
CREATE INDEX IF NOT EXISTS idx_blog_articles_category ON public.blog_articles (category);

-- ============================================================================
-- TRENDING SCORE ENGINE (SQL FUNCTION, TRIGGER & DAILY CLICK RPC)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.compute_deal_trending_score(
  p_daily_clicks INTEGER,
  p_total_clicks INTEGER,
  p_views INTEGER,
  p_verified_timestamp BIGINT,
  p_success_rate NUMERIC,
  p_is_limited_time BOOLEAN,
  p_is_trending BOOLEAN,
  p_discount_percent NUMERIC
) RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_now_ms DOUBLE PRECISION;
  v_age_hours DOUBLE PRECISION;
  v_daily_clicks INTEGER := GREATEST(0, COALESCE(p_daily_clicks, 0));
  v_total_clicks INTEGER := GREATEST(0, COALESCE(p_total_clicks, 0));
  v_views INTEGER := GREATEST(0, COALESCE(p_views, 0));
  v_daily_velocity DOUBLE PRECISION;
  v_engagement DOUBLE PRECISION;
  v_ctr_bonus DOUBLE PRECISION;
  v_recency_boost DOUBLE PRECISION;
  v_success_bonus DOUBLE PRECISION;
  v_urgency_bonus DOUBLE PRECISION;
  v_editorial_bonus DOUBLE PRECISION;
  v_discount_bonus DOUBLE PRECISION;
BEGIN
  v_now_ms := EXTRACT(EPOCH FROM NOW()) * 1000.0;
  v_age_hours := GREATEST(1.0, (v_now_ms - COALESCE(p_verified_timestamp::DOUBLE PRECISION, v_now_ms)) / 3600000.0);

  v_daily_velocity := v_daily_clicks * 25.0;
  v_engagement := v_total_clicks * 4.0 + v_views * 0.35;
  v_ctr_bonus := CASE
    WHEN v_views > 0 THEN LEAST(200.0, (v_total_clicks::DOUBLE PRECISION / GREATEST(1, v_views)::DOUBLE PRECISION) * 300.0)
    ELSE 0.0
  END;
  v_recency_boost := 550.0 / POWER(v_age_hours + 2.0, 0.65);
  v_success_bonus := GREATEST(0.0, (COALESCE(p_success_rate, 95) - 50.0) * 2.0);
  v_urgency_bonus := CASE WHEN COALESCE(p_is_limited_time, false) THEN 45.0 ELSE 0.0 END;
  v_editorial_bonus := CASE WHEN COALESCE(p_is_trending, false) THEN 120.0 ELSE 0.0 END;
  v_discount_bonus := COALESCE(p_discount_percent, 0) * 0.8;

  RETURN ROUND((
    v_daily_velocity +
    v_engagement +
    v_ctr_bonus +
    v_recency_boost +
    v_success_bonus +
    v_urgency_bonus +
    v_editorial_bonus +
    v_discount_bonus
  )::NUMERIC);
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_deals_recompute_trending_score()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
BEGIN
  -- Reset daily_clicks cleanly if the stored date belongs to an earlier UTC day
  IF NEW.daily_clicks_date IS NULL OR NEW.daily_clicks_date <> v_today THEN
    IF TG_OP = 'UPDATE' AND OLD.daily_clicks_date IS DISTINCT FROM v_today AND NEW.daily_clicks_date IS NOT DISTINCT FROM OLD.daily_clicks_date THEN
      NEW.daily_clicks := 0;
    END IF;
    NEW.daily_clicks_date := v_today;
  END IF;

  NEW.daily_clicks := GREATEST(0, COALESCE(NEW.daily_clicks, 0));

  NEW.trending_score := public.compute_deal_trending_score(
    NEW.daily_clicks,
    NEW.clicks,
    NEW.views,
    NEW.verified_timestamp,
    NEW.success_rate,
    NEW.is_limited_time,
    NEW.is_trending,
    NEW.discount_percent
  );

  -- Keep raw_data synchronized with computed DB metrics
  IF NEW.raw_data IS NULL THEN
    NEW.raw_data := '{}'::JSONB;
  END IF;
  NEW.raw_data := NEW.raw_data
    || jsonb_build_object(
      'dailyClicks', NEW.daily_clicks,
      'dailyClicksDate', to_char(NEW.daily_clicks_date, 'YYYY-MM-DD'),
      'trendingScore', NEW.trending_score,
      'clicks', COALESCE(NEW.clicks, 0),
      'views', COALESCE(NEW.views, 0)
    );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_deals_recompute_trending_score ON public.deals;
CREATE TRIGGER trg_deals_recompute_trending_score
  BEFORE INSERT OR UPDATE ON public.deals
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_deals_recompute_trending_score();

-- Atomic RPC called by the frontend on every deal click/reveal
CREATE OR REPLACE FUNCTION public.record_deal_daily_click(p_deal_id TEXT)
RETURNS public.deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_updated public.deals;
BEGIN
  UPDATE public.deals
  SET
    daily_clicks = CASE
      WHEN daily_clicks_date = v_today THEN COALESCE(daily_clicks, 0) + 1
      ELSE 1
    END,
    daily_clicks_date = v_today,
    clicks = COALESCE(clicks, 0) + 1,
    views = COALESCE(views, 0) + 1,
    updated_at = NOW()
  WHERE id = p_deal_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.deal_daily_clicks (deal_id, click_date, clicks, views, updated_at)
  VALUES (p_deal_id, v_today, 1, 1, NOW())
  ON CONFLICT (deal_id, click_date)
  DO UPDATE SET
    clicks = public.deal_daily_clicks.clicks + 1,
    views = public.deal_daily_clicks.views + 1,
    updated_at = NOW();

  RETURN v_updated;
END;
$$;

-- Helper RPC to refresh trending_score across all deals (e.g. on day rollover)
CREATE OR REPLACE FUNCTION public.refresh_all_trending_scores()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_count INTEGER;
BEGIN
  UPDATE public.deals
  SET
    daily_clicks = CASE WHEN daily_clicks_date = v_today THEN COALESCE(daily_clicks, 0) ELSE 0 END,
    daily_clicks_date = v_today,
    updated_at = NOW();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_deal_daily_click(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_all_trending_scores() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_deal_trending_score(INTEGER, INTEGER, INTEGER, BIGINT, NUMERIC, BOOLEAN, BOOLEAN, NUMERIC) TO anon, authenticated;

-- Enable Supabase Realtime safely (idempotent)
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'deals',
    'deal_daily_clicks',
    'brands',
    'categories',
    'packs',
    'blog_articles',
    'site_settings',
    'saved_deals'
  ]
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', t);
    EXCEPTION WHEN duplicate_object OR undefined_object THEN
      NULL;
    END;
  END LOOP;
END $$;

-- Seed standard software categories if empty (idempotent)
INSERT INTO public.categories (slug, name, description, icon_name, active_deals_count, popular_brands)
VALUES
  ('ai-tools', 'AI Tools', 'AI assistants, LLM APIs, code copilots, video & image generators, and creative AI tools.', 'Bot', 0, '[]'::JSONB),
  ('cloud-hosting', 'Cloud & Hosting', 'Cloud compute credits, VPS infrastructure, managed databases, and serverless hosting.', 'Cloud', 0, '[]'::JSONB),
  ('dev-tools', 'Developer Tools', 'IDEs, code editors, CI/CD pipelines, monitoring, testing, and API tooling.', 'Terminal', 0, '[]'::JSONB),
  ('design-creative', 'Design & Creative', 'UI/UX design platforms, prototyping suites, vector tools, and creative media software.', 'Palette', 0, '[]'::JSONB),
  ('productivity', 'Productivity', 'Workspaces, note-taking apps, project trackers, email clients, and automation suites.', 'TrendingUp', 0, '[]'::JSONB),
  ('student-startup', 'Student & Startup Packs', 'Verified educational freebies, GitHub Student packs, and startup cloud grant credits.', 'Zap', 0, '[]'::JSONB),
  ('security-vpn', 'Security & VPN', 'Password managers, VPN services, zero-trust networking, and identity security.', 'Shield', 0, '[]'::JSONB),
  ('data-analytics', 'Data & Analytics', 'Product analytics, data warehouses, BI dashboards, and SQL/vector data platforms.', 'Database', 0, '[]'::JSONB)
ON CONFLICT (slug) DO NOTHING;

-- Backfill initial trending_score for all existing deals
UPDATE public.deals SET updated_at = NOW();

-- ============================================================================
-- SUPABASE STORAGE BUCKET & POLICIES FOR DEAL / BRAND LOGOS ('deal-logos')
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'deal-logos',
  'deal-logos',
  true,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read deal-logos" ON storage.objects;
CREATE POLICY "Public read deal-logos"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'deal-logos');

DROP POLICY IF EXISTS "Public upload deal-logos" ON storage.objects;
CREATE POLICY "Public upload deal-logos"
  ON storage.objects FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'deal-logos');

DROP POLICY IF EXISTS "Public update deal-logos" ON storage.objects;
CREATE POLICY "Public update deal-logos"
  ON storage.objects FOR UPDATE
  TO anon, authenticated
  USING (bucket_id = 'deal-logos')
  WITH CHECK (bucket_id = 'deal-logos');

DROP POLICY IF EXISTS "Public delete deal-logos" ON storage.objects;
CREATE POLICY "Public delete deal-logos"
  ON storage.objects FOR DELETE
  TO anon, authenticated
  USING (bucket_id = 'deal-logos');

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
