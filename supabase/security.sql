-- =====================================================================
-- Admin login, member sign-in, payments and language protection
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
-- 2. Members and payments: only our server may confirm a payment or sign
--    a member in. It proves itself with DB_SERVER_SECRET (kept in Vercel);
--    only the SHA-256 of that random 256-bit secret is stored here.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_server(p_secret text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
BEGIN
  IF p_secret IS NULL OR encode(digest(p_secret, 'sha256'), 'hex') <> 'ab0462ecdb06c26b0e3ec7939018043aa212acd0bc68f3e74f8d0e2f771d9003' THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.member_sessions (
  token_hash text PRIMARY KEY,
  email text NOT NULL,
  name text NOT NULL,
  membership text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS public.member_codes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
ALTER TABLE public.member_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_sessions, public.member_codes FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS payments_email_lower_idx ON public.payments (lower(trim(alumni_email)));

-- The signed-in member's email, from the session token sent with the request.
-- Access ends at once if an admin deletes the payment or marks it unpaid.
CREATE OR REPLACE FUNCTION public.current_member() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
  SELECT s.email FROM public.member_sessions s
  WHERE s.expires_at > now() AND s.token_hash = encode(digest(
    NULLIF(current_setting('request.headers', true), '')::json ->> 'x-member-token', 'sha256'), 'hex')
    AND EXISTS (SELECT 1 FROM public.payments p WHERE lower(trim(p.alumni_email)) = s.email AND p.status = 'paid');
$$;

CREATE OR REPLACE FUNCTION public.membership_number(p_meta jsonb) RETURNS integer
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_meta ->> 'membershipNumber' ~ '^[0-9]{1,9}$'
    THEN NULLIF((p_meta ->> 'membershipNumber')::integer, 0) END;
$$;

-- A paid payment always carries a number: the member's existing one, or the
-- next in sequence. It cannot be chosen or changed from outside.
CREATE OR REPLACE FUNCTION public.assign_membership() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_no integer; v_since text;
BEGIN
  NEW.metadata := coalesce(NEW.metadata, '{}'::jsonb) - 'membershipNumber' - 'membershipIssuedAt';
  IF TG_OP = 'UPDATE' THEN
    v_no := public.membership_number(OLD.metadata);
    v_since := OLD.metadata ->> 'membershipIssuedAt';
  END IF;
  IF v_no IS NULL AND NEW.status = 'paid' THEN
    PERFORM pg_advisory_xact_lock(hashtext('membership_number'));
    SELECT public.membership_number(p.metadata), p.metadata ->> 'membershipIssuedAt' INTO v_no, v_since
      FROM public.payments p
      WHERE lower(trim(p.alumni_email)) = lower(trim(NEW.alumni_email)) AND p.status = 'paid' AND public.membership_number(p.metadata) IS NOT NULL
      ORDER BY 1 LIMIT 1;
    IF v_no IS NULL THEN
      SELECT coalesce(max(public.membership_number(p.metadata)), 0) + 1 INTO v_no FROM public.payments p;
      v_since := NULL;
    END IF;
  END IF;
  IF v_no IS NOT NULL THEN
    NEW.metadata := NEW.metadata || jsonb_build_object('membershipNumber', v_no,
      'membershipIssuedAt', coalesce(v_since, to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS assign_membership ON public.payments;
CREATE TRIGGER assign_membership BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.assign_membership();

-- Members who paid but never got a number receive one now, oldest first.
DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.payments
    WHERE status = 'paid' AND public.membership_number(metadata) IS NULL ORDER BY created_at LOOP
    UPDATE public.payments SET status = status WHERE id = r.id;
  END LOOP;
END $do$;

-- { email, name, membershipNumber, memberSince } of a paid member, or NULL.
CREATE OR REPLACE FUNCTION public.member_profile(p_email text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object('email', lower(trim(p.alumni_email)), 'name', p.alumni_name,
    'membershipNumber', public.membership_number(p.metadata),
    'memberSince', coalesce(p.metadata ->> 'membershipIssuedAt', p.created_at::text))
  FROM public.payments p
  WHERE lower(trim(p.alumni_email)) = lower(trim(p_email)) AND p.status = 'paid'
  ORDER BY public.membership_number(p.metadata) NULLS LAST, p.created_at LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.member_start_session(p_email text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE v_token text := encode(gen_random_bytes(32), 'hex'); m jsonb := public.member_profile(p_email);
BEGIN
  IF m IS NULL THEN RETURN NULL; END IF;
  DELETE FROM public.member_sessions WHERE expires_at < now();
  INSERT INTO public.member_sessions (token_hash, email, name, membership, expires_at)
  VALUES (encode(digest(v_token, 'sha256'), 'hex'), m ->> 'email', m ->> 'name',
    'SCH' || lpad(m ->> 'membershipNumber', greatest(4, length(m ->> 'membershipNumber')), '0'), now() + interval '30 days');
  RETURN m || jsonb_build_object('token', v_token);
END $$;

CREATE OR REPLACE FUNCTION public.server_payment_create(p_secret text, p_payment jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
BEGIN
  PERFORM public.check_server(p_secret);
  INSERT INTO public.payments (id, alumni_name, alumni_email, alumni_whatsapp, amount, currency,
    method_name, method_type, status, reference, transaction_id, metadata)
  VALUES ('pay_' || encode(gen_random_bytes(9), 'hex'), p_payment ->> 'name', lower(trim(p_payment ->> 'email')),
    p_payment ->> 'whatsapp', (p_payment ->> 'amount')::numeric, coalesce(p_payment ->> 'currency', 'USD'),
    coalesce(p_payment ->> 'methodName', 'ClickNPay Online'), 'clicknpay', 'pending',
    p_payment ->> 'reference', p_payment ->> 'transactionId', jsonb_build_object('clicknpay', p_payment -> 'raw'));
END $$;

-- Records what ClickNPay told our server. A paid payment never goes back.
CREATE OR REPLACE FUNCTION public.server_payment_confirm(
  p_secret text, p_reference text, p_status text, p_raw jsonb, p_codes_on boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE p public.payments%ROWTYPE; v_first boolean; v_session jsonb;
BEGIN
  PERFORM public.check_server(p_secret);
  IF p_status NOT IN ('paid', 'failed', 'pending') THEN RAISE EXCEPTION 'Bad status'; END IF;
  SELECT * INTO p FROM public.payments
    WHERE reference = p_reference AND method_type = 'clicknpay' ORDER BY created_at LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  IF p.status <> 'paid' THEN
    UPDATE public.payments SET status = p_status, updated_at = now(),
      metadata = metadata || jsonb_build_object('clicknPay', p_raw) WHERE id = p.id RETURNING * INTO p;
  END IF;
  IF p.status <> 'paid' THEN RETURN jsonb_build_object('found', true, 'status', p.status); END IF;
  -- Paying signs you in, except when the email already belongs to a member:
  -- paying for someone else's email must not open their account.
  v_first := NOT EXISTS (SELECT 1 FROM public.payments o
    WHERE o.id <> p.id AND o.status = 'paid' AND lower(trim(o.alumni_email)) = lower(trim(p.alumni_email)));
  IF p.created_at > now() - interval '1 day' AND (v_first OR NOT p_codes_on) THEN
    v_session := public.member_start_session(p.alumni_email);
  END IF;
  RETURN jsonb_build_object('found', true, 'status', 'paid',
    'member', coalesce(v_session, public.member_profile(p.alumni_email)));
END $$;

CREATE OR REPLACE FUNCTION public.server_member_code(p_secret text, p_email text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE m jsonb; v_email text := lower(trim(p_email)); v_code text; b bytea := gen_random_bytes(4);
BEGIN
  PERFORM public.check_server(p_secret);
  m := public.member_profile(v_email);
  IF m IS NULL THEN RETURN jsonb_build_object('status', 'not_member'); END IF;
  DELETE FROM public.member_codes WHERE created_at < now() - interval '1 hour';
  IF (SELECT count(*) FROM public.member_codes WHERE email = v_email) >= 5 THEN
    RETURN jsonb_build_object('status', 'too_many');
  END IF;
  v_code := lpad((((get_byte(b, 0) & 127)::bigint * 16777216 + get_byte(b, 1) * 65536 + get_byte(b, 2) * 256 + get_byte(b, 3)) % 1000000)::text, 6, '0');
  UPDATE public.member_codes SET expires_at = now() WHERE email = v_email AND expires_at > now();
  INSERT INTO public.member_codes (email, code_hash, expires_at)
  VALUES (v_email, crypt(v_code, gen_salt('bf', 8)), now() + interval '10 minutes');
  RETURN jsonb_build_object('status', 'ok', 'code', v_code, 'name', m ->> 'name');
END $$;

CREATE OR REPLACE FUNCTION public.server_member_login(
  p_secret text, p_email text, p_code text, p_require_code boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE c public.member_codes%ROWTYPE; v_email text := lower(trim(p_email)); m jsonb;
BEGIN
  PERFORM public.check_server(p_secret);
  IF p_require_code IS DISTINCT FROM false THEN
    SELECT * INTO c FROM public.member_codes
      WHERE email = v_email AND expires_at > now() ORDER BY id DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND OR c.attempts >= 5 THEN RETURN jsonb_build_object('status', 'expired'); END IF;
    IF c.code_hash IS DISTINCT FROM crypt(coalesce(trim(p_code), ''), c.code_hash) THEN
      UPDATE public.member_codes SET attempts = attempts + 1 WHERE id = c.id;
      RETURN jsonb_build_object('status', 'wrong');
    END IF;
    UPDATE public.member_codes SET expires_at = now() WHERE id = c.id;
  END IF;
  m := public.member_start_session(v_email);
  IF m IS NULL THEN RETURN jsonb_build_object('status', 'not_member'); END IF;
  RETURN jsonb_build_object('status', 'ok', 'member', m);
END $$;

CREATE OR REPLACE FUNCTION public.server_card(p_secret text, p_email text, p_mark_sent boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE m jsonb; v_id text; v_sent text; v_photo text;
BEGIN
  PERFORM public.check_server(p_secret);
  m := public.member_profile(p_email);
  IF m IS NULL THEN RETURN NULL; END IF;
  SELECT id, metadata ->> 'membershipEmailSentAt' INTO v_id, v_sent FROM public.payments
    WHERE lower(trim(alumni_email)) = m ->> 'email' AND status = 'paid'
    ORDER BY public.membership_number(metadata) NULLS LAST, created_at LIMIT 1;
  IF p_mark_sent THEN
    UPDATE public.payments SET metadata = metadata || jsonb_build_object('membershipEmailSentAt', now()) WHERE id = v_id;
  END IF;
  SELECT avatar_url INTO v_photo FROM public.member_profiles WHERE email = m ->> 'email';
  RETURN m || jsonb_build_object('sentAt', v_sent, 'photo', v_photo);
END $$;

-- For signed-in members.
CREATE OR REPLACE FUNCTION public.member_me() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT public.member_profile(public.current_member());
$$;
CREATE OR REPLACE FUNCTION public.member_directory()
RETURNS TABLE (email text, name text, membership_number integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT * FROM (
    SELECT DISTINCT ON (lower(trim(p.alumni_email))) lower(trim(p.alumni_email)), p.alumni_name, public.membership_number(p.metadata) AS no
    FROM public.payments p WHERE p.status = 'paid' AND (public.current_member() IS NOT NULL OR public.is_admin())
    ORDER BY lower(trim(p.alumni_email)), public.membership_number(p.metadata) NULLS LAST
  ) d ORDER BY no DESC NULLS LAST;
$$;
CREATE OR REPLACE FUNCTION public.member_logout() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
  DELETE FROM public.member_sessions WHERE token_hash = encode(digest(
    NULLIF(current_setting('request.headers', true), '')::json ->> 'x-member-token', 'sha256'), 'hex');
$$;

REVOKE ALL ON FUNCTION public.check_server(text), public.member_profile(text), public.member_start_session(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_member(), public.member_me(), public.member_directory(), public.member_logout(),
  public.server_payment_create(text, jsonb), public.server_payment_confirm(text, text, text, jsonb, boolean),
  public.server_member_code(text, text), public.server_member_login(text, text, text, boolean),
  public.server_card(text, text, boolean) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Who may read and change what
-- ---------------------------------------------------------------------
DO $do$
DECLARE r record; own text;
BEGIN
  -- Remove every earlier policy, whatever it was called.
  FOR r IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' AND tablename IN (
    'alumni', 'payments', 'payment_methods', 'admin_credentials', 'admin_sessions', 'member_sessions', 'member_codes',
    'community_settings', 'community_posts', 'community_comments', 'community_reactions', 'community_statuses',
    'community_channels', 'community_channel_members', 'community_meetings', 'community_meeting_rsvps',
    'community_opportunities', 'community_listings', 'community_follows', 'member_profiles') LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;

  -- Community tables: members read, and change only their own rows.
  FOR r IN SELECT * FROM (VALUES
    ('community_posts', 'author_email', false), ('community_comments', 'author_email', false),
    ('community_statuses', 'author_email', false), ('community_reactions', 'member_email', true),
    ('community_channels', 'created_by_email', false), ('community_channel_members', 'member_email', true),
    ('community_meetings', 'host_email', true), ('community_meeting_rsvps', 'member_email', true),
    ('community_opportunities', 'poster_email', true), ('community_listings', 'seller_email', true),
    ('community_follows', 'follower_email', false), ('member_profiles', 'email', true)
  ) AS t(tbl, col, can_update) LOOP
    CONTINUE WHEN to_regclass('public.' || r.tbl) IS NULL;
    own := format('((SELECT public.is_admin()) OR lower(%I) = (SELECT public.current_member()))', r.col);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tbl);
    EXECUTE format('CREATE POLICY "member_read" ON public.%I FOR SELECT USING %s', r.tbl,
      CASE WHEN r.tbl = 'community_posts'
        THEN '(' || own || ' OR (status = ''approved'' AND (SELECT public.current_member()) IS NOT NULL))'
        ELSE '((SELECT public.is_admin()) OR (SELECT public.current_member()) IS NOT NULL)' END);
    EXECUTE format('CREATE POLICY "own_insert" ON public.%I FOR INSERT WITH CHECK %s', r.tbl, own);
    EXECUTE format('CREATE POLICY "own_delete" ON public.%I FOR DELETE USING %s', r.tbl, own);
    IF r.can_update THEN
      EXECUTE format('CREATE POLICY "own_update" ON public.%I FOR UPDATE USING %s WITH CHECK %s', r.tbl, own, own);
    ELSE
      EXECUTE format('CREATE POLICY "admin_update" ON public.%I FOR UPDATE USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()))', r.tbl);
    END IF;
  END LOOP;
END $do$;

ALTER TABLE public.alumni ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public_register" ON public.alumni FOR INSERT WITH CHECK (true);
CREATE POLICY "admin_read" ON public.alumni FOR SELECT USING ((SELECT public.is_admin()));
CREATE POLICY "admin_update" ON public.alumni FOR UPDATE USING ((SELECT public.is_admin()));
CREATE POLICY "admin_delete" ON public.alumni FOR DELETE USING ((SELECT public.is_admin()));

-- ClickNPay payments are created and confirmed by our server only. Other
-- methods may be requested by anyone, but only an admin can mark them paid.
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin_all" ON public.payments FOR ALL USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));
CREATE POLICY "public_request" ON public.payments FOR INSERT WITH CHECK (status = 'pending' AND method_type <> 'clicknpay');

ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public_read" ON public.payment_methods FOR SELECT USING (is_active = true);
CREATE POLICY "admin_all" ON public.payment_methods FOR ALL USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

ALTER TABLE public.community_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public_read" ON public.community_settings FOR SELECT USING (true);
CREATE POLICY "admin_all" ON public.community_settings FOR ALL USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));

-- A member's name and number come from their session, never from the
-- browser, and only admins can announce, pin or skip approval.
CREATE OR REPLACE FUNCTION public.stamp_member() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE s public.member_sessions%ROWTYPE; cfg public.community_settings%ROWTYPE; patch jsonb;
BEGIN
  IF public.is_admin() THEN RETURN NEW; END IF;
  SELECT * INTO s FROM public.member_sessions WHERE expires_at > now() AND token_hash = encode(digest(
    NULLIF(current_setting('request.headers', true), '')::json ->> 'x-member-token', 'sha256'), 'hex');
  IF NOT FOUND THEN RETURN NEW; END IF; -- row level security decides
  patch := jsonb_build_object(TG_ARGV[0], s.name);
  IF TG_NARGS > 1 THEN patch := patch || jsonb_build_object(TG_ARGV[1], s.membership); END IF;
  IF TG_TABLE_NAME = 'community_posts' THEN
    SELECT * INTO cfg FROM public.community_settings WHERE id = 'main';
    IF cfg.is_open = false THEN RAISE EXCEPTION 'The Community is closed for new posts at the moment.'; END IF;
    patch := patch || jsonb_build_object('is_pinned', false, 'is_announcement', false,
      'status', CASE WHEN cfg.require_approval THEN 'pending' ELSE 'approved' END);
    IF to_jsonb(NEW) ->> 'category' = 'announcement' THEN patch := patch || '{"category":"general"}'; END IF;
  END IF;
  IF TG_TABLE_NAME = 'community_channel_members' THEN
    patch := patch || jsonb_build_object('role', CASE WHEN EXISTS (SELECT 1 FROM public.community_channels c
      WHERE c.id = to_jsonb(NEW) ->> 'channel_id' AND lower(c.created_by_email) = s.email) THEN 'owner' ELSE 'member' END);
  END IF;
  RETURN jsonb_populate_record(NEW, patch);
END $$;

DO $do$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('community_posts', '''author_name'', ''author_membership'''), ('community_comments', '''author_name'''),
    ('community_statuses', '''author_name'''), ('community_channels', '''created_by_name'''),
    ('community_channel_members', '''member_name'''), ('community_meetings', '''host_name'''),
    ('community_meeting_rsvps', '''member_name'''), ('community_follows', '''follower_name'''),
    ('community_opportunities', '''poster_name'', ''poster_membership'''),
    ('community_listings', '''seller_name'', ''seller_membership'''), ('member_profiles', '''name''')
  ) AS t(tbl, args) LOOP
    CONTINUE WHEN to_regclass('public.' || r.tbl) IS NULL;
    EXECUTE format('DROP TRIGGER IF EXISTS stamp_member ON public.%I', r.tbl);
    EXECUTE format('CREATE TRIGGER stamp_member BEFORE INSERT OR UPDATE ON public.%I
      FOR EACH ROW EXECUTE FUNCTION public.stamp_member(%s)', r.tbl, r.args);
  END LOOP;
END $do$;

-- Photos and videos: a file may only be uploaded under a name the database
-- has just given to a signed-in member or admin. Names are random, so they
-- reveal nothing about who uploaded the file.
CREATE TABLE IF NOT EXISTS public.upload_tickets (
  name text PRIMARY KEY,
  bucket text NOT NULL,
  owner text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.upload_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.upload_tickets FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.new_upload_name(p_bucket text, p_ext text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = extensions, public, pg_temp AS $$
DECLARE v_name text; v_owner text := CASE WHEN public.is_admin() THEN 'admin' ELSE public.current_member() END;
BEGIN
  IF v_owner IS NULL THEN RAISE EXCEPTION 'Please sign in to the Community to upload files.'; END IF;
  IF p_bucket IS NULL OR p_bucket NOT IN ('avatars', 'community-media')
    OR p_ext IS NULL OR p_ext NOT IN ('jpg', 'mp4', 'webm', 'mov', 'm4v') THEN
    RAISE EXCEPTION 'This type of file is not allowed.';
  END IF;
  DELETE FROM public.upload_tickets WHERE created_at < now() - interval '1 hour';
  IF v_owner <> 'admin' AND (SELECT count(*) FROM public.upload_tickets WHERE owner = v_owner) >= 40 THEN
    RAISE EXCEPTION 'You have uploaded a lot of files. Please try again in an hour.';
  END IF;
  v_name := encode(gen_random_bytes(16), 'hex') || '.' || p_ext;
  INSERT INTO public.upload_tickets (name, bucket, owner) VALUES (v_name, p_bucket, v_owner);
  RETURN v_name;
END $$;

CREATE OR REPLACE FUNCTION public.has_upload_ticket(p_bucket text, p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.upload_tickets
    WHERE name = p_name AND bucket = p_bucket AND created_at > now() - interval '15 minutes');
$$;
GRANT EXECUTE ON FUNCTION public.new_upload_name(text, text), public.has_upload_ticket(text, text) TO anon, authenticated;

-- Both buckets are public, so photos still show on the site by their link,
-- but nobody can list the files any more.
DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
DROP POLICY IF EXISTS "avatars_public_upload" ON storage.objects;
DROP POLICY IF EXISTS "community_media_public_read" ON storage.objects;
DROP POLICY IF EXISTS "community_media_public_upload" ON storage.objects;
DROP POLICY IF EXISTS "ticket_upload" ON storage.objects;
DROP POLICY IF EXISTS "ticket_read" ON storage.objects;
CREATE POLICY "ticket_upload" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id IN ('avatars', 'community-media') AND public.has_upload_ticket(bucket_id, name));
CREATE POLICY "ticket_read" ON storage.objects FOR SELECT
  USING (bucket_id IN ('avatars', 'community-media') AND public.has_upload_ticket(bucket_id, name));

-- ---------------------------------------------------------------------
-- 4. Offensive language: refused by the database itself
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
-- 5. New one-time setup codes. Copy them now: they are shown only once.
-- ---------------------------------------------------------------------
SELECT name AS role, email, public.admin_issue_setup_code(email) AS one_time_setup_code
FROM public.admin_credentials WHERE NOT password_set ORDER BY name;
