-- =====================================================================
-- Admin login + offensive language protection
-- ---------------------------------------------------------------------
-- Run this whole file in Supabase > SQL Editor AFTER schema.sql.
--
-- The first run cancels every old admin password, because that table could
-- be read and changed by anyone. The last statement prints a one-time setup
-- code for each committee account that has no password yet. Send each code privately. It works
-- once and expires after 7 days.
--
-- To give ONE admin a new code later (forgotten password), run only:
--   SELECT public.admin_issue_setup_code('IT@schotoalumni.co.zw');
-- =====================================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ---------------------------------------------------------------------
-- 1. Admin accounts: private to the database
-- ---------------------------------------------------------------------
ALTER TABLE public.admin_credentials ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admin credentials are readable" ON public.admin_credentials;
DROP POLICY IF EXISTS "Admin credentials can be written" ON public.admin_credentials;
REVOKE ALL ON public.admin_credentials FROM PUBLIC, anon, authenticated;

ALTER TABLE public.admin_credentials ALTER COLUMN salt DROP NOT NULL;
ALTER TABLE public.admin_credentials ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE public.admin_credentials ADD COLUMN IF NOT EXISTS setup_code_hash text;
ALTER TABLE public.admin_credentials ADD COLUMN IF NOT EXISTS setup_code_expires_at timestamptz;
ALTER TABLE public.admin_credentials ADD COLUMN IF NOT EXISTS failed_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE public.admin_credentials ADD COLUMN IF NOT EXISTS locked_until timestamptz;

-- Passwords from the old, publicly readable table are cancelled. New ones
-- have no salt column, so running this file again leaves them alone.
UPDATE public.admin_credentials SET password_set = false, password_hash = NULL, salt = NULL WHERE salt IS NOT NULL;

-- Only the committee accounts may exist.
DELETE FROM public.admin_credentials WHERE email NOT IN (
  'chairperson@schotoalumni.co.zw', 'vicechairperson@schotoalumni.co.zw', 'treasury@schotoalumni.co.zw',
  'secretarygeneral@schotoalumni.co.zw', 'it@schotoalumni.co.zw', 'logistics@schotoalumni.co.zw');
INSERT INTO public.admin_credentials (email, name) VALUES
  ('chairperson@schotoalumni.co.zw', 'Chairperson'),
  ('vicechairperson@schotoalumni.co.zw', 'Vice Chairperson'),
  ('treasury@schotoalumni.co.zw', 'Treasurer'),
  ('secretarygeneral@schotoalumni.co.zw', 'Secretary General'),
  ('it@schotoalumni.co.zw', 'IT Administrator'),
  ('logistics@schotoalumni.co.zw', 'Logistics')
ON CONFLICT (email) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.admin_sessions (
  token_hash text PRIMARY KEY,
  email text NOT NULL REFERENCES public.admin_credentials(email) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_sessions FROM PUBLIC, anon, authenticated;

-- True when the request carries a valid admin session token.
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_sessions s
    WHERE s.expires_at > now()
      AND s.token_hash = encode(digest(
        NULLIF(current_setting('request.headers', true), '')::json ->> 'x-admin-token', 'sha256'), 'hex')
  );
$$;

CREATE OR REPLACE FUNCTION public.admin_start_session(p_email text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE v_token text := encode(gen_random_bytes(32), 'hex');
BEGIN
  DELETE FROM public.admin_sessions WHERE expires_at < now();
  INSERT INTO public.admin_sessions (token_hash, email, expires_at)
  VALUES (encode(digest(v_token, 'sha256'), 'hex'), p_email, now() + interval '12 hours');
  RETURN v_token;
END $$;

-- Counts a wrong attempt; 8 in a row lock the account for 15 minutes.
CREATE OR REPLACE FUNCTION public.admin_fail(p_email text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE public.admin_credentials SET
    locked_until = CASE WHEN failed_attempts + 1 >= 8 THEN now() + interval '15 minutes' ELSE locked_until END,
    failed_attempts = CASE WHEN failed_attempts + 1 >= 8 THEN 0 ELSE failed_attempts + 1 END
  WHERE email = p_email;
  RETURN jsonb_build_object('status', 'error', 'message', 'Incorrect email or password.');
END $$;

-- p_password is the password, or the one-time setup code on first login.
CREATE OR REPLACE FUNCTION public.admin_login(p_email text, p_password text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE a public.admin_credentials%ROWTYPE; v_email text := lower(trim(p_email));
BEGIN
  SELECT * INTO a FROM public.admin_credentials WHERE email = v_email FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM crypt(coalesce(p_password, ''), gen_salt('bf', 10)); -- same time as a real check
    RETURN jsonb_build_object('status', 'error', 'message', 'Incorrect email or password.');
  END IF;
  IF a.locked_until > now() THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'Too many attempts. Please try again in 15 minutes.');
  END IF;
  IF a.password_set AND a.password_hash = crypt(p_password, a.password_hash) THEN
    UPDATE public.admin_credentials SET failed_attempts = 0, locked_until = NULL WHERE email = v_email;
    RETURN jsonb_build_object('status', 'ok', 'name', a.name, 'email', a.email, 'token', public.admin_start_session(v_email));
  END IF;
  IF a.setup_code_expires_at > now() AND a.setup_code_hash = crypt(trim(p_password), a.setup_code_hash) THEN
    RETURN jsonb_build_object('status', 'must_set_password', 'name', a.name, 'email', a.email);
  END IF;
  RETURN public.admin_fail(v_email);
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_password(p_email text, p_code text, p_password text, p_name text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE a public.admin_credentials%ROWTYPE; v_email text := lower(trim(p_email)); v_name text;
BEGIN
  SELECT * INTO a FROM public.admin_credentials WHERE email = v_email FOR UPDATE;
  IF NOT FOUND OR a.locked_until > now() THEN
    RETURN jsonb_build_object('status', 'error', 'message', 'Could not set the password. Please try again later.');
  END IF;
  IF a.setup_code_hash IS NULL OR a.setup_code_expires_at IS NULL OR a.setup_code_expires_at <= now()
     OR a.setup_code_hash <> crypt(trim(coalesce(p_code, '')), a.setup_code_hash) THEN
    RETURN public.admin_fail(v_email);
  END IF;
  IF length(coalesce(p_password, '')) < 8 OR p_password !~ '[A-Za-z]' OR p_password !~ '[0-9]' THEN
    RETURN jsonb_build_object('status', 'error', 'message',
      'Password must be at least 8 characters and contain both letters and numbers.');
  END IF;
  v_name := coalesce(NULLIF(left(trim(p_name), 80), ''), a.name);
  UPDATE public.admin_credentials SET
    name = v_name, salt = NULL, password_hash = crypt(p_password, gen_salt('bf', 10)), password_set = true,
    setup_code_hash = NULL, setup_code_expires_at = NULL, failed_attempts = 0, locked_until = NULL, updated_at = now()
  WHERE email = v_email;
  DELETE FROM public.admin_sessions WHERE email = v_email;
  RETURN jsonb_build_object('status', 'ok', 'name', v_name, 'email', v_email, 'token', public.admin_start_session(v_email));
END $$;

CREATE OR REPLACE FUNCTION public.admin_logout() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
  DELETE FROM public.admin_sessions WHERE token_hash = encode(digest(
    NULLIF(current_setting('request.headers', true), '')::json ->> 'x-admin-token', 'sha256'), 'hex');
$$;

-- SQL Editor only: clears the password and returns a one-time setup code.
CREATE OR REPLACE FUNCTION public.admin_issue_setup_code(p_email text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE v_code text := encode(gen_random_bytes(8), 'hex');
BEGIN
  UPDATE public.admin_credentials SET
    password_set = false, password_hash = NULL, salt = NULL, failed_attempts = 0, locked_until = NULL,
    setup_code_hash = crypt(v_code, gen_salt('bf', 10)), setup_code_expires_at = now() + interval '7 days', updated_at = now()
  WHERE email = lower(trim(p_email));
  IF NOT FOUND THEN RAISE EXCEPTION 'No admin account for %', p_email; END IF;
  DELETE FROM public.admin_sessions WHERE email = lower(trim(p_email));
  RETURN v_code;
END $$;

-- Lets the sign-up form spot duplicates without exposing the alumni list.
CREATE OR REPLACE FUNCTION public.alumni_email_exists(p_email text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.alumni WHERE lower(email) = lower(trim(p_email)));
$$;

REVOKE ALL ON FUNCTION public.admin_start_session(text), public.admin_fail(text), public.admin_issue_setup_code(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin(), public.admin_login(text, text), public.admin_logout(),
  public.admin_set_password(text, text, text, text), public.alumni_email_exists(text) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Admin-only data
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "Public can view alumni" ON public.alumni;
DROP POLICY IF EXISTS "Admin can view alumni" ON public.alumni;
DROP POLICY IF EXISTS "Admin can update alumni" ON public.alumni;
DROP POLICY IF EXISTS "Admin can delete alumni" ON public.alumni;
CREATE POLICY "Admin can view alumni" ON public.alumni FOR SELECT USING ((SELECT public.is_admin()));
CREATE POLICY "Admin can update alumni" ON public.alumni FOR UPDATE USING ((SELECT public.is_admin()));
CREATE POLICY "Admin can delete alumni" ON public.alumni FOR DELETE USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Admin can manage payment methods" ON public.payment_methods;
CREATE POLICY "Admin can manage payment methods" ON public.payment_methods
  FOR ALL USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- Payers' browsers still update their own payment after ClickNPay returns.
DROP POLICY IF EXISTS "Admin can manage payments" ON public.payments;
DROP POLICY IF EXISTS "Public can update payments" ON public.payments;
DROP POLICY IF EXISTS "Admin can delete payments" ON public.payments;
CREATE POLICY "Public can update payments" ON public.payments FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Admin can delete payments" ON public.payments FOR DELETE USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "community_settings_rw" ON public.community_settings;
DROP POLICY IF EXISTS "community_settings_read" ON public.community_settings;
DROP POLICY IF EXISTS "community_settings_admin" ON public.community_settings;
CREATE POLICY "community_settings_read" ON public.community_settings FOR SELECT USING (true);
CREATE POLICY "community_settings_admin" ON public.community_settings
  FOR ALL USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- ---------------------------------------------------------------------
-- 3. Offensive language: refused by the database itself
--    The pattern is generated: edit src/utils/language.js, then run
--    node scripts/sync-language.mjs
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_offensive(p_text text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t text := coalesce(p_text, '');
BEGIN
  t := regexp_replace(normalize(t, NFKD), '[\u0300-\u036f\u200b-\u200f\u2060\ufeff\u00ad]', '', 'g');
  t := translate(lower(t), '@$', 'as');
  t := regexp_replace(t, '([a-z])0(?=[a-z])', '\1o', 'g');
  t := regexp_replace(t, '([a-z])[1!](?=[a-z])', '\1i', 'g');
  t := regexp_replace(t, '([a-z])3(?=[a-z])', '\1e', 'g');
  t := regexp_replace(t, '([a-z])4(?=[a-z])', '\1a', 'g');
  t := regexp_replace(t, '([a-z])5(?=[a-z])', '\1s', 'g');
  RETURN t ~ $pattern$(^|[^a-z])((m+o+t+h+e+r+ ?)?f+u+c+k+[a-z]*|f+c+k+(i+n+g+|e+d+|e+r+)?|f+u+k+(i+n+g+|e+r+|e+d+)|p+h+u+c+k+[a-z]*|s+t+f+u+|w+t+f+|(b+u+l+l+|h+o+r+s+e+|d+i+p+)?s+h+i+t+(s+|t+y+|t+i+n+g+|t+e+d+|h+o+l+e+|h+o+l+e+s+|h+e+a+d+|h+e+a+d+s+|b+a+g+|b+a+g+s+)?|c+u+n+t+[a-z]*|b+i+t+c+h+[a-z]*|b+a+s+t+a+r+d+(s+|y+)?|(d+u+m+b+|j+a+c+k+|s+m+a+r+t+)?a+s+s+(e+s+)?|(a+s+s+|a+r+s+e+)h+o+l+e+(s+)?|a+r+s+e+(s+)?|d+i+c+k+h+e+a+d+(s+)?|c+o+c+k+s+u+c+k+[a-z]*|p+u+s+s+y+|p+u+s+s+i+e+s+|t+w+a+t+(s+)?|w+a+n+k+(s+|e+r+|e+r+s+|i+n+g+)?|b+o+l+l+o+c+k+s+|t+i+t+s+|p+i+s+s+(e+d+|i+n+g+)?|w+h+o+r+e+(s+)?|s+l+u+t+(s+|t+y+)?|d+i+l+d+o+(s+)?|b+l+o+w+j+o+b+(s+)?|p+o+r+n+(o+|o+g+r+a+p+h+y+|o+g+r+a+p+h+i+c+)?|n+i+g+g+(e+r+|e+r+s+|a+|a+s+|a+z+)|k+a+f+i+r+(s+)?(?! l+i+m+e+)|f+a+g+g+o+t+(s+)?|r+e+t+a+r+d+(s+|e+d+)?|p+a+k+i+(s+)?|i+d+i+o+t+(s+|i+c+)?|m+o+r+o+n+(s+|i+c+)?|i+m+b+e+c+i+l+e+(s+)?|m+b+o+r+o+|m+h+a+t+a+|b+e+c+h+e+(?! ?-?d+e+)|(m+a+)?h+u+r+e+|(m+a+)?(d+u+|t+u+)z+v+i+|(k+u+)?s+v+i+r+a+|n+g+o+c+h+a+n+i+|(u+)?m+s+u+n+u+|(u+)?m+n+q+u+n+d+u+|(u+)?m+g+o+d+o+y+i+|p+o+e+s+|k+a+k+|f+[^a-z0-9]{1,3}u+[^a-z0-9]{1,3}c+[^a-z0-9]{1,3}k+|s+[^a-z0-9]{1,3}h+[^a-z0-9]{1,3}i+[^a-z0-9]{1,3}t+|c+[^a-z0-9]{1,3}u+[^a-z0-9]{1,3}n+[^a-z0-9]{1,3}t+|b+[^a-z0-9]{1,3}i+[^a-z0-9]{1,3}t+[^a-z0-9]{1,3}c+[^a-z0-9]{1,3}h+|n+[^a-z0-9]{1,3}i+[^a-z0-9]{1,3}g+[^a-z0-9]{1,3}g+[^a-z0-9]{1,3}e+[^a-z0-9]{1,3}r+|n+[^a-z0-9]{1,3}i+[^a-z0-9]{1,3}g+[^a-z0-9]{1,3}g+[^a-z0-9]{1,3}a+|w+[^a-z0-9]{1,3}h+[^a-z0-9]{1,3}o+[^a-z0-9]{1,3}r+[^a-z0-9]{1,3}e+|s+[^a-z0-9]{1,3}l+[^a-z0-9]{1,3}u+[^a-z0-9]{1,3}t+|p+[^a-z0-9]{1,3}u+[^a-z0-9]{1,3}s+[^a-z0-9]{1,3}s+[^a-z0-9]{1,3}y+|m+[^a-z0-9]{1,3}b+[^a-z0-9]{1,3}o+[^a-z0-9]{1,3}r+[^a-z0-9]{1,3}o+|m+[^a-z0-9]{1,3}h+[^a-z0-9]{1,3}a+[^a-z0-9]{1,3}t+[^a-z0-9]{1,3}a+)([^a-z]|$)$pattern$;
END $$;

-- Trigger arguments are the columns to check. On update only changed text
-- is checked, so older rows can still be pinned, closed or hidden.
CREATE OR REPLACE FUNCTION public.reject_offensive_text() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE c text; n jsonb := to_jsonb(NEW); o jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
BEGIN
  FOREACH c IN ARRAY TG_ARGV LOOP
    IF (n ->> c) IS DISTINCT FROM (o ->> c) AND public.is_offensive(n ->> c) THEN
      RAISE EXCEPTION 'Please keep it professional. Your text contains language that is not allowed here.';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;

DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('community_posts', '''body'''),
    ('community_comments', '''body'''),
    ('community_statuses', '''body'''),
    ('community_channels', '''name'', ''description'''),
    ('community_meetings', '''title'', ''description'', ''location'''),
    ('community_opportunities', '''title'', ''organisation'', ''location'', ''description'''),
    ('community_listings', '''title'', ''description'', ''price_note'', ''location'''),
    ('alumni', '''program'', ''employment'', ''location''')
  ) AS t(tbl, cols) LOOP
    IF to_regclass('public.' || r.tbl) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS reject_offensive_text ON public.%I', r.tbl);
      EXECUTE format('CREATE TRIGGER reject_offensive_text BEFORE INSERT OR UPDATE ON public.%I
        FOR EACH ROW EXECUTE FUNCTION public.reject_offensive_text(%s)', r.tbl, r.cols);
    END IF;
  END LOOP;
END $do$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- 4. New one-time setup codes. Copy them now: they are shown only once.
-- ---------------------------------------------------------------------
SELECT name AS role, email, public.admin_issue_setup_code(email) AS one_time_setup_code
FROM public.admin_credentials WHERE NOT password_set ORDER BY name;
