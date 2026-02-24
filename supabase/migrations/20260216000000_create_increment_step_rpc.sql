-- =============================================================================
-- Migration: Create increment_step RPC function
-- Created: 2026-02-16
-- Description: Atomic RPC to increment current_step in contact_journeys after
--              each scheduled_action is executed by process-scheduled-actions.
--              Automatically marks the journey as 'completed' when current_step
--              reaches the total number of steps for that journey.
--
-- Security: SECURITY DEFINER + SET search_path = '' to satisfy Supabase
--           mutable search_path advisor warning.
--
-- Called by: supabase/functions/process-scheduled-actions/index.ts
--   supabase.rpc("increment_step", { p_journey_id: action.contact_journey_id })
-- =============================================================================

-- Drop the function if it already exists so this migration is idempotent.
-- We use DROP ... IF EXISTS instead of CREATE OR REPLACE to allow changing
-- the return type cleanly across re-runs.
DROP FUNCTION IF EXISTS public.increment_step(UUID);

-- =============================================================================
-- FUNCTION: increment_step
-- =============================================================================
-- Parameters:
--   p_journey_id  UUID  -- contact_journeys.id (the enrollment record, NOT agent_journeys.id)
--
-- Returns:
--   INTEGER  -- the NEW current_step value after incrementing
--
-- Side effects:
--   1. Increments contact_journeys.current_step by 1.
--   2. Updates contact_journeys.updated_at to NOW().
--   3. If the new current_step equals the total count of scheduled_actions
--      for this contact_journey_id, sets status = 'completed' and
--      completed_at = NOW().
-- =============================================================================
CREATE OR REPLACE FUNCTION public.increment_step(p_journey_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
-- SECURITY DEFINER: runs with the privileges of the function owner (postgres)
-- so that Edge Functions calling with the service_role JWT can bypass RLS
-- without needing an explicit RLS policy on contact_journeys.
SECURITY DEFINER
-- SET search_path = '': prevents search_path injection attacks.
-- All table references inside the function body MUST be schema-qualified
-- (e.g. public.contact_journeys) because the empty search_path means no
-- schema is implicitly searched.
SET search_path = ''
AS $$
DECLARE
  v_new_step       INTEGER;
  v_total_steps    INTEGER;
BEGIN
  -- ------------------------------------------------------------------
  -- STEP 1: Atomically increment current_step and capture the new value.
  -- Using UPDATE ... RETURNING guarantees no race condition between
  -- a SELECT and a subsequent UPDATE.
  -- ------------------------------------------------------------------
  UPDATE public.contact_journeys
  SET
    current_step = current_step + 1,
    updated_at   = NOW()
  WHERE id = p_journey_id
  RETURNING current_step INTO v_new_step;

  -- Guard: if no row was found, raise a clear error rather than returning NULL.
  IF v_new_step IS NULL THEN
    RAISE EXCEPTION
      'increment_step: contact_journey not found for id = %', p_journey_id
      USING ERRCODE = 'no_data_found';
  END IF;

  -- ------------------------------------------------------------------
  -- STEP 2: Count the total steps for this journey enrollment.
  -- We count ALL scheduled_actions (any status) tied to this
  -- contact_journey_id; this represents the full journey length,
  -- regardless of which ones succeeded or failed.
  -- ------------------------------------------------------------------
  SELECT COUNT(*)::INTEGER
  INTO v_total_steps
  FROM public.scheduled_actions
  WHERE contact_journey_id = p_journey_id;

  -- ------------------------------------------------------------------
  -- STEP 3: Auto-complete the journey when all steps are done.
  -- If no scheduled_actions exist yet (v_total_steps = 0) we do NOT
  -- mark the journey complete — the journey may still be building its
  -- action queue (e.g. dynamic step generation). Completion requires
  -- at least 1 step and current_step == total steps.
  -- ------------------------------------------------------------------
  IF v_total_steps > 0 AND v_new_step >= v_total_steps THEN
    UPDATE public.contact_journeys
    SET
      status       = 'completed',
      completed_at = NOW(),
      updated_at   = NOW()
    WHERE id = p_journey_id
      -- Only transition from non-terminal states to avoid overwriting a
      -- manual cancellation that happened concurrently.
      AND status NOT IN ('completed', 'cancelled');
  END IF;

  RETURN v_new_step;
END;
$$;

-- =============================================================================
-- PERMISSIONS
-- =============================================================================

-- Revoke default PUBLIC execute so anonymous callers cannot invoke this function.
REVOKE EXECUTE ON FUNCTION public.increment_step(UUID) FROM PUBLIC;

-- Grant execute to service_role only (used by Supabase Edge Functions).
GRANT EXECUTE ON FUNCTION public.increment_step(UUID) TO service_role;

-- =============================================================================
-- DOCUMENTATION
-- =============================================================================

COMMENT ON FUNCTION public.increment_step(UUID) IS
  'Atomically increments current_step on contact_journeys and auto-completes '
  'the journey when all scheduled_actions have been processed. '
  'Parameter p_journey_id is contact_journeys.id. '
  'Returns the new INTEGER current_step value. '
  'Called by the process-scheduled-actions Edge Function after each '
  'successful orchestrator invocation.';
