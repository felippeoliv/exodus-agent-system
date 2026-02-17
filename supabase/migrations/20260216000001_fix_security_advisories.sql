-- =============================================================================
-- Migration: Fix Security Advisories
-- Created: 2026-02-16
-- Description: Fixes three classes of Supabase security advisories:
--   1. Checkpoint tables have RLS enabled but no policies (LangChain tables)
--   2. Mutable search_path on public functions (SQL injection risk)
--   3. unaccent extension in public schema (should be in extensions schema)
-- =============================================================================

-- =============================================================================
-- SECTION 1: RLS Policies for LangChain Checkpoint Tables
-- =============================================================================
-- These tables are accessed exclusively via service_role_key by LangChain's
-- PostgresSaver. They need at least one policy so RLS does not silently block
-- all access.
-- =============================================================================

-- checkpoints
DROP POLICY IF EXISTS "Service role full access" ON public.checkpoints;
CREATE POLICY "Service role full access"
  ON public.checkpoints
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- checkpoint_blobs
DROP POLICY IF EXISTS "Service role full access" ON public.checkpoint_blobs;
CREATE POLICY "Service role full access"
  ON public.checkpoint_blobs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- checkpoint_writes
DROP POLICY IF EXISTS "Service role full access" ON public.checkpoint_writes;
CREATE POLICY "Service role full access"
  ON public.checkpoint_writes
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- checkpoint_migrations
DROP POLICY IF EXISTS "Service role full access" ON public.checkpoint_migrations;
CREATE POLICY "Service role full access"
  ON public.checkpoint_migrations
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- =============================================================================
-- SECTION 2: Fix Mutable search_path on Public Functions
-- =============================================================================
-- A mutable search_path allows an attacker with CREATE privilege to inject
-- malicious objects into the function's resolution path. Setting search_path=''
-- forces fully-qualified object references, eliminating this attack surface.
--
-- Strategy: Use a DO block to iterate over the target functions, query each
-- one's identity arguments from pg_proc, and issue the ALTER FUNCTION
-- dynamically. This is safe even if a function does not exist (it is skipped).
-- =============================================================================

DO $$
DECLARE
  r RECORD;
  v_sql TEXT;
  v_target_functions TEXT[] := ARRAY[
    'auto_tag_contacts',
    'check_deal_business_consistency',
    'find_contacts_with_all_tags',
    'generate_tag_slug',
    'get_business_members',
    'get_current_assignment',
    'get_user_business_ids',
    'migrate_tags_from_metadata',
    'normalize_phone_number',
    'update_contact_memory_updated_at',
    'update_deal_activity',
    'update_tags_updated_at',
    'update_updated_at_column'
  ];
BEGIN
  FOR r IN
    SELECT
      p.proname AS func_name,
      pg_get_function_identity_arguments(p.oid) AS func_args,
      p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public'
      AND p.proname = ANY(v_target_functions)
  LOOP
    -- Build ALTER FUNCTION statement with correct signature
    IF r.func_args = '' THEN
      v_sql := format(
        'ALTER FUNCTION public.%I() SET search_path = ''''',
        r.func_name
      );
    ELSE
      v_sql := format(
        'ALTER FUNCTION public.%I(%s) SET search_path = ''''',
        r.func_name,
        r.func_args
      );
    END IF;

    RAISE NOTICE 'Executing: %', v_sql;

    EXECUTE v_sql;
  END LOOP;
END$$;

-- =============================================================================
-- SECTION 3: Move unaccent Extension to extensions Schema
-- =============================================================================
-- Extensions in the public schema expose their functions to all users and can
-- conflict with user-defined objects. Supabase convention is to keep extensions
-- in the dedicated 'extensions' schema.
-- =============================================================================

DO $$
BEGIN
  -- Only move if unaccent exists in public schema
  IF EXISTS (
    SELECT 1
    FROM pg_extension e
    JOIN pg_namespace n ON e.extnamespace = n.oid
    WHERE e.extname = 'unaccent'
      AND n.nspname = 'public'
  ) THEN
    ALTER EXTENSION unaccent SET SCHEMA extensions;
    RAISE NOTICE 'Moved unaccent extension from public to extensions schema';
  ELSIF EXISTS (
    SELECT 1 FROM pg_extension WHERE extname = 'unaccent'
  ) THEN
    RAISE NOTICE 'unaccent extension already in non-public schema, no action needed';
  ELSE
    RAISE NOTICE 'unaccent extension not installed, no action needed';
  END IF;
END$$;

-- =============================================================================
-- VERIFICATION QUERIES (run manually after migration to confirm)
-- =============================================================================
--
-- 1. Verify checkpoint table policies:
-- SELECT tablename, policyname, roles, cmd
-- FROM pg_policies
-- WHERE tablename IN ('checkpoints', 'checkpoint_blobs', 'checkpoint_writes', 'checkpoint_migrations')
-- ORDER BY tablename;
--
-- 2. Verify function search_path settings:
-- SELECT p.proname, p.proconfig
-- FROM pg_proc p
-- JOIN pg_namespace n ON p.pronamespace = n.oid
-- WHERE n.nspname = 'public'
--   AND p.proname IN (
--     'auto_tag_contacts', 'check_deal_business_consistency',
--     'find_contacts_with_all_tags', 'generate_tag_slug',
--     'get_business_members', 'get_current_assignment',
--     'get_user_business_ids', 'migrate_tags_from_metadata',
--     'normalize_phone_number', 'update_contact_memory_updated_at',
--     'update_deal_activity', 'update_tags_updated_at',
--     'update_updated_at_column'
--   )
-- ORDER BY p.proname;
-- Expected: proconfig should contain 'search_path=' for each row
--
-- 3. Verify unaccent extension schema:
-- SELECT e.extname, n.nspname
-- FROM pg_extension e
-- JOIN pg_namespace n ON e.extnamespace = n.oid
-- WHERE e.extname = 'unaccent';
-- Expected: nspname = 'extensions'
--
-- =============================================================================
