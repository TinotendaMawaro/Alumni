-- =====================================================================
-- Alumni table
-- NOTE: columns are snake_case to match the live Supabase database
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.alumni (
  id text PRIMARY KEY,
  fullname text NOT NULL,
  email text NOT NULL,
  whatsapp text NOT NULL,
  program text NOT NULL,
  year text NOT NULL,
  employment text DEFAULT 'N/A',
  location text DEFAULT 'N/A',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alumni_email ON public.alumni(email);
CREATE INDEX IF NOT EXISTS idx_alumni_year ON public.alumni(year);

ALTER TABLE public.alumni ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can insert alumni" ON public.alumni;
DROP POLICY IF EXISTS "Public can view alumni" ON public.alumni;
DROP POLICY IF EXISTS "Admin can update alumni" ON public.alumni;
DROP POLICY IF EXISTS "Admin can delete alumni" ON public.alumni;

CREATE POLICY "Public can insert alumni" ON public.alumni FOR INSERT WITH CHECK (true);
CREATE POLICY "Public can view alumni" ON public.alumni FOR SELECT USING (true);
CREATE POLICY "Admin can update alumni" ON public.alumni FOR UPDATE USING (true);
CREATE POLICY "Admin can delete alumni" ON public.alumni FOR DELETE USING (true);

-- =====================================================================
-- Payment methods
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.payment_methods (
  id text PRIMARY KEY,
  name text NOT NULL,
  type text NOT NULL,
  description text DEFAULT '',
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_methods_type ON public.payment_methods(type);
CREATE INDEX IF NOT EXISTS idx_payment_methods_active ON public.payment_methods(is_active);

ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active payment methods" ON public.payment_methods;
DROP POLICY IF EXISTS "Admin can manage payment methods" ON public.payment_methods;

CREATE POLICY "Public can view active payment methods" ON public.payment_methods FOR SELECT USING (is_active = true);
CREATE POLICY "Admin can manage payment methods" ON public.payment_methods FOR ALL USING (true) WITH CHECK (true);

-- =====================================================================
-- Payments
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.payments (
  id text PRIMARY KEY,
  alumni_id text,
  alumni_name text NOT NULL,
  alumni_email text NOT NULL,
  alumni_whatsapp text,
  amount numeric NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  method_id text REFERENCES public.payment_methods(id) ON DELETE SET NULL,
  method_name text NOT NULL,
  method_type text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  reference text,
  transaction_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_method ON public.payments(method_id);
CREATE INDEX IF NOT EXISTS idx_payments_reference ON public.payments(reference);
CREATE INDEX IF NOT EXISTS idx_payments_transaction ON public.payments(transaction_id);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can insert payments" ON public.payments;
DROP POLICY IF EXISTS "Public can select payments" ON public.payments;
DROP POLICY IF EXISTS "Admin can manage payments" ON public.payments;

CREATE POLICY "Public can insert payments" ON public.payments FOR INSERT WITH CHECK (true);
CREATE POLICY "Public can select payments" ON public.payments FOR SELECT USING (true);
CREATE POLICY "Admin can manage payments" ON public.payments FOR ALL USING (true) WITH CHECK (true);

-- =====================================================================
-- Admin credentials
-- ---------------------------------------------------------------------
-- Stores the permanent password (salted SHA-256 hash) each committee
-- admin sets on their first login. Only the six whitelisted committee
-- role emails are ever written here by the application.
--
-- SECURITY NOTE: with the anon key the browser must read a row to verify
-- a password, so hashes are readable by the client. For a hardened
-- deployment move verification server-side (Supabase Auth / an edge
-- function) and tighten the SELECT policy below.
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.admin_credentials (
  email text PRIMARY KEY,
  name text,
  salt text NOT NULL,
  password_hash text NOT NULL,
  password_set boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_credentials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin credentials are readable" ON public.admin_credentials;
DROP POLICY IF EXISTS "Admin credentials can be written" ON public.admin_credentials;

CREATE POLICY "Admin credentials are readable" ON public.admin_credentials FOR SELECT USING (true);
CREATE POLICY "Admin credentials can be written" ON public.admin_credentials FOR ALL USING (true) WITH CHECK (true);

-- =====================================================================
-- Alumni Community — members-only community
-- ---------------------------------------------------------------------
-- Only alumni with a 'paid' membership payment may join (verified
-- client-side against the payments table). Admins moderate everything.
--
-- SECURITY NOTE: policies are open (anon key) to match the rest of this
-- project. For a hardened deployment, gate writes behind Supabase Auth
-- or an edge function and tighten these policies.
-- =====================================================================

-- Single-row settings controlling the community.
CREATE TABLE IF NOT EXISTS public.community_settings (
  id text PRIMARY KEY DEFAULT 'main',
  is_open boolean NOT NULL DEFAULT true,
  require_approval boolean NOT NULL DEFAULT false,
  welcome_message text DEFAULT 'Welcome to the Alumni Community. Connect, celebrate wins, share opportunities and keep the SHT family strong.',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.community_settings (id) VALUES ('main') ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.community_posts (
  id text PRIMARY KEY,
  author_email text NOT NULL,
  author_name text NOT NULL,
  author_membership text,
  category text NOT NULL DEFAULT 'general',
  body text NOT NULL,
  is_pinned boolean NOT NULL DEFAULT false,
  is_announcement boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'approved',   -- approved | pending | hidden
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_community_posts_status ON public.community_posts(status);
CREATE INDEX IF NOT EXISTS idx_community_posts_created ON public.community_posts(created_at DESC);

CREATE TABLE IF NOT EXISTS public.community_comments (
  id text PRIMARY KEY,
  post_id text NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  author_email text NOT NULL,
  author_name text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_community_comments_post ON public.community_comments(post_id);

CREATE TABLE IF NOT EXISTS public.community_reactions (
  id text PRIMARY KEY,
  post_id text NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  member_email text NOT NULL,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, member_email)
);
CREATE INDEX IF NOT EXISTS idx_community_reactions_post ON public.community_reactions(post_id);

ALTER TABLE public.community_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_settings_rw" ON public.community_settings;
DROP POLICY IF EXISTS "community_posts_rw" ON public.community_posts;
DROP POLICY IF EXISTS "community_comments_rw" ON public.community_comments;
DROP POLICY IF EXISTS "community_reactions_rw" ON public.community_reactions;

CREATE POLICY "community_settings_rw" ON public.community_settings FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "community_posts_rw" ON public.community_posts FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "community_comments_rw" ON public.community_comments FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "community_reactions_rw" ON public.community_reactions FOR ALL USING (true) WITH CHECK (true);

-- =====================================================================
-- Member profile photos
-- ---------------------------------------------------------------------
-- One row per member (lower-cased email). Photos are stored in the public
-- Storage bucket `avatars`; avatar_url is the public URL (or, if the bucket
-- is unavailable, a small inline data: URL).
--
-- SECURITY NOTE: open policies (anon key) to match the rest of this
-- project — anyone with the anon key could overwrite another member's
-- photo. For a hardened deployment, gate writes behind Supabase Auth.
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.member_profiles (
  email text PRIMARY KEY,
  name text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.member_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "member_profiles_rw" ON public.member_profiles;
CREATE POLICY "member_profiles_rw" ON public.member_profiles FOR ALL USING (true) WITH CHECK (true);

-- Public bucket for the photos (2 MB cap; the app uploads ~30 KB JPEGs).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
DROP POLICY IF EXISTS "avatars_public_upload" ON storage.objects;
CREATE POLICY "avatars_public_read" ON storage.objects FOR SELECT USING (bucket_id = 'avatars');
CREATE POLICY "avatars_public_upload" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'avatars');

-- =====================================================================
-- Alumni Community — photos in posts, statuses, channels and meetings
-- ---------------------------------------------------------------------
-- SECURITY NOTE: open policies (anon key) to match the rest of this
-- project. For a hardened deployment, gate writes behind Supabase Auth.
-- =====================================================================

-- Channels: topic groups, each with its own feed.
CREATE TABLE IF NOT EXISTS public.community_channels (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text DEFAULT '',
  emoji text DEFAULT '💬',
  created_by_email text NOT NULL,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_community_channels_name ON public.community_channels (lower(name));

CREATE TABLE IF NOT EXISTS public.community_channel_members (
  id text PRIMARY KEY,
  channel_id text NOT NULL REFERENCES public.community_channels(id) ON DELETE CASCADE,
  member_email text NOT NULL,
  member_name text,
  role text NOT NULL DEFAULT 'member',   -- owner | member
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (channel_id, member_email)
);
CREATE INDEX IF NOT EXISTS idx_channel_members_channel ON public.community_channel_members(channel_id);

-- Posts: optional photo, optional channel (NULL = main Circle feed).
ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS channel_id text
  REFERENCES public.community_channels(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_community_posts_channel ON public.community_posts(channel_id);

-- Statuses: text-on-colour or photo updates that expire after 24 hours.
CREATE TABLE IF NOT EXISTS public.community_statuses (
  id text PRIMARY KEY,
  author_email text NOT NULL,
  author_name text NOT NULL,
  body text DEFAULT '',
  image_url text,
  background text DEFAULT 'purple',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);
CREATE INDEX IF NOT EXISTS idx_community_statuses_expires ON public.community_statuses(expires_at);

-- Meetings and RSVPs.
CREATE TABLE IF NOT EXISTS public.community_meetings (
  id text PRIMARY KEY,
  title text NOT NULL,
  description text DEFAULT '',
  starts_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 60,
  mode text NOT NULL DEFAULT 'online',    -- online | in_person
  location text DEFAULT '',               -- meeting link or venue
  channel_id text REFERENCES public.community_channels(id) ON DELETE SET NULL,
  host_email text NOT NULL,
  host_name text,
  status text NOT NULL DEFAULT 'scheduled', -- scheduled | cancelled
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_community_meetings_starts ON public.community_meetings(starts_at);

CREATE TABLE IF NOT EXISTS public.community_meeting_rsvps (
  id text PRIMARY KEY,
  meeting_id text NOT NULL REFERENCES public.community_meetings(id) ON DELETE CASCADE,
  member_email text NOT NULL,
  member_name text,
  response text NOT NULL,                 -- going | maybe | no
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (meeting_id, member_email)
);
CREATE INDEX IF NOT EXISTS idx_meeting_rsvps_meeting ON public.community_meeting_rsvps(meeting_id);

ALTER TABLE public.community_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_meeting_rsvps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_channels_rw" ON public.community_channels;
DROP POLICY IF EXISTS "community_channel_members_rw" ON public.community_channel_members;
DROP POLICY IF EXISTS "community_statuses_rw" ON public.community_statuses;
DROP POLICY IF EXISTS "community_meetings_rw" ON public.community_meetings;
DROP POLICY IF EXISTS "community_meeting_rsvps_rw" ON public.community_meeting_rsvps;

CREATE POLICY "community_channels_rw" ON public.community_channels FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "community_channel_members_rw" ON public.community_channel_members FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "community_statuses_rw" ON public.community_statuses FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "community_meetings_rw" ON public.community_meetings FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "community_meeting_rsvps_rw" ON public.community_meeting_rsvps FOR ALL USING (true) WITH CHECK (true);

-- Public bucket for photos in posts and statuses (5 MB cap; the app
-- uploads resized JPEGs of ~100–300 KB).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('community-media', 'community-media', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "community_media_public_read" ON storage.objects;
DROP POLICY IF EXISTS "community_media_public_upload" ON storage.objects;
CREATE POLICY "community_media_public_read" ON storage.objects FOR SELECT USING (bucket_id = 'community-media');
CREATE POLICY "community_media_public_upload" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'community-media');

-- =====================================================================
-- Alumni Community — Opportunities board, Marketplace and video stories
-- ---------------------------------------------------------------------
-- Safe to re-run. SECURITY NOTE: open policies (anon key) to match the
-- rest of this project. For a hardened deployment, gate writes behind
-- Supabase Auth.
-- =====================================================================

-- Opportunities: jobs, internships, gigs, tenders, mentorship, partnerships.
CREATE TABLE IF NOT EXISTS public.community_opportunities (
  id text PRIMARY KEY,
  type text NOT NULL DEFAULT 'job',        -- job | internship | gig | tender | mentorship | partnership
  title text NOT NULL,
  organisation text DEFAULT '',
  location text DEFAULT '',
  work_mode text NOT NULL DEFAULT 'onsite', -- onsite | remote | hybrid
  description text DEFAULT '',
  apply_url text DEFAULT '',
  contact text DEFAULT '',
  deadline date,
  poster_email text NOT NULL,
  poster_name text,
  poster_membership text,
  status text NOT NULL DEFAULT 'open',     -- open | closed
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_community_opportunities_created ON public.community_opportunities(created_at DESC);

-- Marketplace listings.
CREATE TABLE IF NOT EXISTS public.community_listings (
  id text PRIMARY KEY,
  title text NOT NULL,
  description text DEFAULT '',
  price numeric(12, 2),                    -- NULL = price on request
  currency text NOT NULL DEFAULT 'USD',
  price_note text DEFAULT '',
  category text NOT NULL DEFAULT 'other',
  condition text DEFAULT '',
  location text DEFAULT '',
  image_url text,
  contact_phone text DEFAULT '',
  seller_email text NOT NULL,
  seller_name text,
  seller_membership text,
  status text NOT NULL DEFAULT 'available', -- available | sold
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_community_listings_created ON public.community_listings(created_at DESC);

ALTER TABLE public.community_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_listings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "community_opportunities_rw" ON public.community_opportunities;
DROP POLICY IF EXISTS "community_listings_rw" ON public.community_listings;
CREATE POLICY "community_opportunities_rw" ON public.community_opportunities FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "community_listings_rw" ON public.community_listings FOR ALL USING (true) WITH CHECK (true);

-- Video stories: statuses can hold a video (image_url holds its URL).
ALTER TABLE public.community_statuses ADD COLUMN IF NOT EXISTS media_type text DEFAULT 'image';

-- Let the community bucket accept short videos (25 MB cap).
UPDATE storage.buckets
SET file_size_limit = 26214400,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
WHERE id = 'community-media';

-- =====================================================================
-- Alumni Community — members following each other
-- ---------------------------------------------------------------------
-- Safe to re-run. Open policies (anon key) to match the rest of this
-- project.
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.community_follows (
  id text PRIMARY KEY,
  follower_email text NOT NULL,
  follower_name text,
  following_email text NOT NULL,
  following_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (follower_email, following_email),
  CHECK (follower_email <> following_email)
);
CREATE INDEX IF NOT EXISTS idx_community_follows_following ON public.community_follows(following_email);

ALTER TABLE public.community_follows ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "community_follows_rw" ON public.community_follows;
CREATE POLICY "community_follows_rw" ON public.community_follows FOR ALL USING (true) WITH CHECK (true);

-- =====================================================================
-- Seed active payment method: ClickNPay only
-- Run this ONCE on a fresh database.
-- =====================================================================
INSERT INTO public.payment_methods (id, name, type, description, config, is_active, sort_order)
VALUES
  ('default-clicknpay', 'ClickNPay Online', 'clicknpay', 'Pay securely online using ClickNPay. You will be redirected to complete your payment.',
   '{"currency":"USD","merchantName":"School of Hospitality and Tourism","instructions":"Click submit to be redirected to the ClickNPay secure payment page."}', true, 1)
ON CONFLICT (id) DO NOTHING;

-- Ensure legacy methods are hidden
UPDATE public.payment_methods
SET is_active = false
WHERE id IN ('default-paypal', 'default-bank-account', 'default-bank-transfer', 'default-ecocash', 'default-card');
