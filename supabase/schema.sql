-- ============================================================================
-- SmartPark Nagpur — Complete Supabase PostgreSQL Schema & RLS Migration
-- ============================================================================
-- Safe to execute in a fresh Supabase project's SQL Editor.
-- All frontend-facing access is protected by strict Row Level Security (RLS),
-- SECURITY INVOKER privilege-lock triggers, and server-side invariants.
-- Never expose the Supabase service_role key in client-side code.
-- ============================================================================

-- Required for gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TABLES & CONSTRAINTS
-- ============================================================================

-- 1.1 User Profiles (authoritative source of role and operator approval status)
-- Security: Authoritative roles are NEVER read from auth.users.user_metadata.
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email text NOT NULL,
  mobile text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'driver'
    CHECK (role IN ('driver', 'operator', 'admin')),
  operator_status text NOT NULL DEFAULT 'none'
    CHECK (operator_status IN ('none', 'pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  -- Bidirectional invariant: 'operator' role and 'approved' status must always match.
  CONSTRAINT profiles_operator_approval_invariant CHECK (
    (role = 'operator' AND operator_status = 'approved')
    OR (role <> 'operator' AND operator_status IN ('none', 'pending', 'rejected'))
  )
);

-- 1.2 Operator Applications (captures proposed facility info at signup)
CREATE TABLE IF NOT EXISTS public.operator_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  proposed_facility_name text NOT NULL CHECK (char_length(trim(proposed_facility_name)) >= 2),
  proposed_facility_address text NOT NULL CHECK (char_length(trim(proposed_facility_address)) >= 5),
  review_status text NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 1.3 Parking Facilities (owned and managed by approved operators)
CREATE TABLE IF NOT EXISTS public.parking_facilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE,
  operator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  area text NOT NULL DEFAULT 'Nagpur',
  address text NOT NULL CHECK (char_length(trim(address)) >= 5),
  parking_type text NOT NULL DEFAULT 'Public Parking Facility',
  total_capacity integer NOT NULL CHECK (total_capacity >= 1),
  car_charge_per_hour integer NOT NULL DEFAULT 0 CHECK (car_charge_per_hour >= 0),
  bike_charge_per_hour integer NOT NULL DEFAULT 0 CHECK (bike_charge_per_hour >= 0),
  operating_hours text NOT NULL DEFAULT '06:00 AM - 11:00 PM',
  status text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Closed')),
  latitude double precision CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
  longitude double precision CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  entry_note text,
  distance_label text,
  amenities text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 1.4 Official Parking Availability (1-to-1 with parking_facilities)
-- Isolated from parking_facilities so availability writes are strictly controlled.
CREATE TABLE IF NOT EXISTS public.parking_availability (
  facility_id uuid PRIMARY KEY REFERENCES public.parking_facilities(id) ON DELETE CASCADE,
  available_spaces integer NOT NULL CHECK (available_spaces >= 0),
  occupied_spaces integer NOT NULL CHECK (occupied_spaces >= 0),
  updated_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 1.5 Advisory Driver Availability Reports
-- Drivers submit reports; owning operators can mark them reviewed.
-- Reports NEVER modify official counts in parking_availability automatically.
CREATE TABLE IF NOT EXISTS public.availability_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id uuid NOT NULL REFERENCES public.parking_facilities(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_issue text NOT NULL CHECK (char_length(trim(reported_issue)) >= 3),
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed')),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_profiles_role_status
  ON public.profiles (role, operator_status);

CREATE INDEX IF NOT EXISTS idx_operator_applications_status
  ON public.operator_applications (review_status);

CREATE INDEX IF NOT EXISTS idx_parking_facilities_operator_id
  ON public.parking_facilities (operator_id);

CREATE INDEX IF NOT EXISTS idx_parking_facilities_area_status
  ON public.parking_facilities (area, status);

CREATE INDEX IF NOT EXISTS idx_parking_availability_updated_at
  ON public.parking_availability (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_availability_reports_facility_status
  ON public.availability_reports (facility_id, status);

CREATE INDEX IF NOT EXISTS idx_availability_reports_driver_id
  ON public.availability_reports (driver_id);

-- ============================================================================
-- 3. SECURE HELPER FUNCTIONS
-- ============================================================================
-- Note: Only read-only role lookup helpers use SECURITY DEFINER (with fixed
-- search_path) so RLS policies can check profiles without infinite recursion.

CREATE OR REPLACE FUNCTION public.is_driver()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'driver'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_approved_operator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'operator'
      AND p.operator_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_driver() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_approved_operator() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_driver() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_approved_operator() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ============================================================================
-- 4. TRIGGERS (TIMESTAMPS, SIGNUP, PRIVILEGE LOCKS, INVARIANTS)
-- ============================================================================

-- 4.1 Automatic updated_at timestamp helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_operator_applications_updated_at ON public.operator_applications;
CREATE TRIGGER trg_operator_applications_updated_at
  BEFORE UPDATE ON public.operator_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_parking_facilities_updated_at ON public.parking_facilities;
CREATE TRIGGER trg_parking_facilities_updated_at
  BEFORE UPDATE ON public.parking_facilities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_parking_availability_updated_at ON public.parking_availability;
CREATE TRIGGER trg_parking_availability_updated_at
  BEFORE UPDATE ON public.parking_availability
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_availability_reports_updated_at ON public.availability_reports;
CREATE TRIGGER trg_availability_reports_updated_at
  BEFORE UPDATE ON public.availability_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4.2 New-user profile creation trigger on auth.users
-- Security: Every new signup always starts with role = 'driver'. If an operator
-- account was requested, operator_status is set to 'pending' and an application
-- row is created. Users can NEVER self-assign role = 'operator' or 'admin'.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_full_name text;
  v_mobile text;
  v_requested_role text;
  v_operator_status text;
  v_facility_name text;
  v_facility_address text;
BEGIN
  v_full_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'full_name', '')), '');
  IF v_full_name IS NULL OR char_length(v_full_name) < 2 THEN
    v_full_name := 'SmartPark User';
  END IF;

  v_mobile := trim(COALESCE(NEW.raw_user_meta_data->>'mobile', ''));
  v_requested_role := lower(trim(COALESCE(
    NEW.raw_user_meta_data->>'requested_role',
    NEW.raw_user_meta_data->>'role',
    'driver'
  )));

  IF v_requested_role = 'operator' THEN
    v_operator_status := 'pending';
  ELSE
    v_operator_status := 'none';
  END IF;

  INSERT INTO public.profiles (id, full_name, email, mobile, role, operator_status)
  VALUES (
    NEW.id,
    v_full_name,
    COALESCE(NEW.email, ''),
    v_mobile,
    'driver',
    v_operator_status
  )
  ON CONFLICT (id) DO NOTHING;

  IF v_requested_role = 'operator' THEN
    v_facility_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'facility_name', '')), '');
    v_facility_address := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'facility_address', '')), '');

    IF v_facility_name IS NULL OR char_length(v_facility_name) < 2 THEN
      v_facility_name := 'Pending Facility Name';
    END IF;
    IF v_facility_address IS NULL OR char_length(v_facility_address) < 5 THEN
      v_facility_address := 'Nagpur, Maharashtra';
    END IF;

    INSERT INTO public.operator_applications (
      user_id,
      proposed_facility_name,
      proposed_facility_address,
      review_status
    )
    VALUES (
      NEW.id,
      v_facility_name,
      v_facility_address,
      'pending'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4.3 Role escalation prevention trigger on public.profiles
-- Security: Must be SECURITY INVOKER so current_user reflects the true caller role
-- ('authenticated', 'anon', 'service_role', or 'postgres'/'supabase_admin' in SQL Editor).
-- Ordinary authenticated users can never alter role, operator_status, id, or created_at.
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_is_trusted_db_admin boolean;
BEGIN
  v_is_trusted_db_admin :=
    (auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin', 'service_role'))
    OR public.is_admin();

  IF v_is_trusted_db_admin THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.operator_status IS DISTINCT FROM OLD.operator_status
     OR NEW.id IS DISTINCT FROM OLD.id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Insufficient privileges to modify role, approval status, or immutable profile fields.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_profile_privilege_escalation() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prevent_profile_privilege_escalation() TO authenticated;

DROP TRIGGER IF EXISTS trg_prevent_profile_privilege_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_privilege_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

-- 4.4 Facility ownership transfer lock trigger on public.parking_facilities
-- Security: Prevents approved operators from reassigning operator_id or mutating id/created_at.
CREATE OR REPLACE FUNCTION public.prevent_facility_ownership_transfer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_is_trusted_db_admin boolean;
BEGIN
  v_is_trusted_db_admin :=
    (auth.uid() IS NULL AND current_user IN ('postgres', 'supabase_admin', 'service_role'))
    OR public.is_admin();

  IF v_is_trusted_db_admin THEN
    RETURN NEW;
  END IF;

  IF NEW.operator_id IS DISTINCT FROM OLD.operator_id
     OR NEW.id IS DISTINCT FROM OLD.id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Facility ownership (operator_id) and immutable fields cannot be modified.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_facility_ownership_transfer() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prevent_facility_ownership_transfer() TO authenticated;

DROP TRIGGER IF EXISTS trg_prevent_facility_ownership_transfer ON public.parking_facilities;
CREATE TRIGGER trg_prevent_facility_ownership_transfer
  BEFORE UPDATE ON public.parking_facilities
  FOR EACH ROW EXECUTE FUNCTION public.prevent_facility_ownership_transfer();

-- 4.5 Availability validation & auto-calculation trigger
-- Enforces 0 <= available_spaces <= total_capacity, blocks non-zero open spaces on
-- Closed facilities, computes occupied_spaces server-side, and stamps updated_by.
CREATE OR REPLACE FUNCTION public.validate_parking_availability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_capacity integer;
  v_status text;
BEGIN
  SELECT pf.total_capacity, pf.status
  INTO v_capacity, v_status
  FROM public.parking_facilities pf
  WHERE pf.id = NEW.facility_id;

  IF v_capacity IS NULL THEN
    RAISE EXCEPTION 'Referenced parking facility (%) does not exist.', NEW.facility_id;
  END IF;

  IF NEW.available_spaces < 0 OR NEW.available_spaces > v_capacity THEN
    RAISE EXCEPTION 'Available spaces (%) must be between 0 and total capacity (%).',
      NEW.available_spaces, v_capacity;
  END IF;

  IF v_status = 'Closed' AND NEW.available_spaces > 0 THEN
    RAISE EXCEPTION 'Closed facilities must have 0 available spaces.';
  END IF;

  NEW.occupied_spaces := v_capacity - NEW.available_spaces;

  IF auth.uid() IS NOT NULL THEN
    NEW.updated_by := auth.uid();
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_parking_availability() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_parking_availability() TO authenticated;

DROP TRIGGER IF EXISTS trg_validate_parking_availability ON public.parking_availability;
CREATE TRIGGER trg_validate_parking_availability
  BEFORE INSERT OR UPDATE ON public.parking_availability
  FOR EACH ROW EXECUTE FUNCTION public.validate_parking_availability();

-- Keep parking_availability valid when facility total_capacity or status changes
-- (Closing sets available_spaces = 0; shrinking capacity clamps available_spaces;
--  reopening keeps available_spaces at 0 until the operator sets current spaces).
CREATE OR REPLACE FUNCTION public.sync_availability_on_facility_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_next_available integer;
BEGIN
  IF NEW.total_capacity IS DISTINCT FROM OLD.total_capacity
     OR NEW.status IS DISTINCT FROM OLD.status THEN

    IF NEW.status = 'Closed' THEN
      v_next_available := 0;
    ELSE
      SELECT LEAST(pa.available_spaces, NEW.total_capacity)
      INTO v_next_available
      FROM public.parking_availability pa
      WHERE pa.facility_id = NEW.id;
    END IF;

    IF v_next_available IS NOT NULL THEN
      UPDATE public.parking_availability
      SET
        available_spaces = v_next_available,
        occupied_spaces = NEW.total_capacity - v_next_available,
        updated_by = COALESCE(auth.uid(), NEW.operator_id)
      WHERE facility_id = NEW.id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_availability_on_facility_change() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_availability_on_facility_change() TO authenticated;

DROP TRIGGER IF EXISTS trg_sync_availability_on_facility_change ON public.parking_facilities;
CREATE TRIGGER trg_sync_availability_on_facility_change
  AFTER UPDATE OF total_capacity, status ON public.parking_facilities
  FOR EACH ROW EXECUTE FUNCTION public.sync_availability_on_facility_change();

-- 4.6 Report review integrity trigger (SECURITY INVOKER, no current_user trust)
-- Security: Original report content (facility_id, driver_id, reported_issue, notes,
-- created_at) is strictly immutable for all non-admin callers. Operators can only
-- mark pending reports as 'reviewed' and cannot revert or alter driver comments.
CREATE OR REPLACE FUNCTION public.enforce_report_update_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  -- Keep original driver report details immutable across all updates
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.facility_id IS DISTINCT FROM OLD.facility_id
     OR NEW.driver_id IS DISTINCT FROM OLD.driver_id
     OR NEW.reported_issue IS DISTINCT FROM OLD.reported_issue
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Original report details cannot be modified.';
  END IF;

  -- Once reviewed, a report cannot be reverted back to pending
  IF OLD.status = 'reviewed' AND NEW.status <> 'reviewed' THEN
    RAISE EXCEPTION 'Reviewed reports cannot be reverted to pending.';
  END IF;

  IF NEW.status = 'reviewed' THEN
    NEW.reviewed_by := COALESCE(auth.uid(), NEW.reviewed_by);
    NEW.reviewed_at := COALESCE(OLD.reviewed_at, now());
  ELSE
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_report_update_rules() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.enforce_report_update_rules() TO authenticated;

DROP TRIGGER IF EXISTS trg_enforce_report_update_rules ON public.availability_reports;
CREATE TRIGGER trg_enforce_report_update_rules
  BEFORE UPDATE ON public.availability_reports
  FOR EACH ROW EXECUTE FUNCTION public.enforce_report_update_rules();

-- ============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES & GRANTS
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operator_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parking_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parking_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_reports ENABLE ROW LEVEL SECURITY;

-- Minimal least-privilege grants (actual row access is enforced by RLS below)
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, UPDATE ON public.operator_applications TO authenticated;

GRANT SELECT ON public.parking_facilities TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.parking_facilities TO authenticated;

GRANT SELECT ON public.parking_availability TO anon, authenticated;
GRANT INSERT, UPDATE ON public.parking_availability TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.availability_reports TO authenticated;

-- ----------------------------------------------------------------------------
-- 5.1 profiles policies
-- ----------------------------------------------------------------------------
-- Users can view their own profile; admins can view all profiles.
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

-- Users can update their own basic profile fields; trigger locks role/operator_status.
DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());

-- No client INSERT or DELETE policies on profiles.

-- ----------------------------------------------------------------------------
-- 5.2 operator_applications policies
-- ----------------------------------------------------------------------------
-- Applicants can read their own application status; admins can read all.
DROP POLICY IF EXISTS "operator_applications_select_own_or_admin" ON public.operator_applications;
CREATE POLICY "operator_applications_select_own_or_admin"
  ON public.operator_applications
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- Only verified admins can update application review status. Operators cannot self-approve.
DROP POLICY IF EXISTS "operator_applications_admin_update" ON public.operator_applications;
CREATE POLICY "operator_applications_admin_update"
  ON public.operator_applications
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5.3 parking_facilities policies
-- ----------------------------------------------------------------------------
-- Public parking discovery: homepage and drivers can view facilities.
DROP POLICY IF EXISTS "parking_facilities_public_select" ON public.parking_facilities;
CREATE POLICY "parking_facilities_public_select"
  ON public.parking_facilities
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Only approved operators can create facilities assigned to themselves.
DROP POLICY IF EXISTS "parking_facilities_operator_insert" ON public.parking_facilities;
CREATE POLICY "parking_facilities_operator_insert"
  ON public.parking_facilities
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (public.is_approved_operator() AND operator_id = auth.uid())
    OR public.is_admin()
  );

-- Only the owning approved operator (or admin) can update facility details.
DROP POLICY IF EXISTS "parking_facilities_operator_update" ON public.parking_facilities;
CREATE POLICY "parking_facilities_operator_update"
  ON public.parking_facilities
  FOR UPDATE
  TO authenticated
  USING (
    (public.is_approved_operator() AND operator_id = auth.uid())
    OR public.is_admin()
  )
  WITH CHECK (
    (public.is_approved_operator() AND operator_id = auth.uid())
    OR public.is_admin()
  );

-- Only the owning approved operator (or admin) can delete a facility.
DROP POLICY IF EXISTS "parking_facilities_operator_delete" ON public.parking_facilities;
CREATE POLICY "parking_facilities_operator_delete"
  ON public.parking_facilities
  FOR DELETE
  TO authenticated
  USING (
    (public.is_approved_operator() AND operator_id = auth.uid())
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 5.4 parking_availability policies
-- ----------------------------------------------------------------------------
-- Public parking discovery: anyone can read official availability counts.
DROP POLICY IF EXISTS "parking_availability_public_select" ON public.parking_availability;
CREATE POLICY "parking_availability_public_select"
  ON public.parking_availability
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Only the owning approved operator (or admin) can insert initial availability.
-- Drivers have NO insert or update policies on parking_availability.
DROP POLICY IF EXISTS "parking_availability_operator_insert" ON public.parking_availability;
CREATE POLICY "parking_availability_operator_insert"
  ON public.parking_availability
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_approved_operator()
      AND updated_by = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.parking_facilities pf
        WHERE pf.id = facility_id
          AND pf.operator_id = auth.uid()
      )
    )
  );

-- Only the owning approved operator (or admin) can update official availability.
DROP POLICY IF EXISTS "parking_availability_operator_update" ON public.parking_availability;
CREATE POLICY "parking_availability_operator_update"
  ON public.parking_availability
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_approved_operator()
      AND EXISTS (
        SELECT 1
        FROM public.parking_facilities pf
        WHERE pf.id = facility_id
          AND pf.operator_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_approved_operator()
      AND updated_by = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.parking_facilities pf
        WHERE pf.id = facility_id
          AND pf.operator_id = auth.uid()
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 5.5 availability_reports policies
-- ----------------------------------------------------------------------------
-- Drivers can read their own submitted reports; approved operators can read reports
-- only for facilities they own.
DROP POLICY IF EXISTS "availability_reports_select_driver_or_owner" ON public.availability_reports;
CREATE POLICY "availability_reports_select_driver_or_owner"
  ON public.availability_reports
  FOR SELECT
  TO authenticated
  USING (
    driver_id = auth.uid()
    OR public.is_admin()
    OR (
      public.is_approved_operator()
      AND EXISTS (
        SELECT 1
        FROM public.parking_facilities pf
        WHERE pf.id = facility_id
          AND pf.operator_id = auth.uid()
      )
    )
  );

-- Only actual driver accounts (profiles.role = 'driver') can submit reports,
-- strictly under their own auth.uid(), always starting with status = 'pending'.
DROP POLICY IF EXISTS "availability_reports_driver_insert" ON public.availability_reports;
CREATE POLICY "availability_reports_driver_insert"
  ON public.availability_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_driver()
    AND driver_id = auth.uid()
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

-- Only the owning approved operator (or admin) can mark a report as reviewed.
-- Drivers have NO UPDATE or DELETE policies on availability_reports.
DROP POLICY IF EXISTS "availability_reports_operator_review_update" ON public.availability_reports;
CREATE POLICY "availability_reports_operator_review_update"
  ON public.availability_reports
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_approved_operator()
      AND EXISTS (
        SELECT 1
        FROM public.parking_facilities pf
        WHERE pf.id = facility_id
          AND pf.operator_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_approved_operator()
      AND status = 'reviewed'
      AND EXISTS (
        SELECT 1
        FROM public.parking_facilities pf
        WHERE pf.id = facility_id
          AND pf.operator_id = auth.uid()
      )
    )
  );
