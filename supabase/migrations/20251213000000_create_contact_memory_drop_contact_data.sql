-- =============================================================================
-- Migration: Create contact_memory table and drop contact_data
-- Created: 2025-12-13
-- Description: Implements long-term memory for contacts following LangGraph
--              best practices. Replaces contact_data with a more flexible
--              key-value store with scope support (business/agent).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Drop contact_data table
-- -----------------------------------------------------------------------------

-- Drop dependent objects first (if any)
DROP TABLE IF EXISTS contact_data CASCADE;

-- -----------------------------------------------------------------------------
-- STEP 2: Create contact_memory table
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS contact_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Core references
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES agents(id) ON DELETE CASCADE,

  -- Scope: 'business' = shared across all agents, 'agent' = specific to one agent
  scope TEXT NOT NULL DEFAULT 'business' CHECK (scope IN ('business', 'agent')),

  -- Key-value storage
  key TEXT NOT NULL,
  value JSONB NOT NULL,

  -- Metadata
  source TEXT NOT NULL DEFAULT 'unknown',
  confidence FLOAT DEFAULT 1.0 CHECK (confidence >= 0 AND confidence <= 1),

  -- TTL support
  expires_at TIMESTAMPTZ,

  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Unique constraint: one key per contact+scope+agent combination
  -- For scope='business', agent_id is NULL
  -- For scope='agent', agent_id is required
  CONSTRAINT contact_memory_unique_key UNIQUE NULLS NOT DISTINCT (contact_id, scope, agent_id, key),

  -- Validation: scope='agent' requires agent_id
  CONSTRAINT contact_memory_agent_scope_check CHECK (
    (scope = 'business' AND agent_id IS NULL) OR
    (scope = 'agent' AND agent_id IS NOT NULL)
  )
);

-- -----------------------------------------------------------------------------
-- STEP 3: Create indexes
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_contact_memory_contact_id
  ON contact_memory(contact_id);

CREATE INDEX IF NOT EXISTS idx_contact_memory_business_id
  ON contact_memory(business_id);

CREATE INDEX IF NOT EXISTS idx_contact_memory_lookup
  ON contact_memory(contact_id, scope, agent_id);

CREATE INDEX IF NOT EXISTS idx_contact_memory_key
  ON contact_memory(key);

CREATE INDEX IF NOT EXISTS idx_contact_memory_expires
  ON contact_memory(expires_at)
  WHERE expires_at IS NOT NULL;

-- -----------------------------------------------------------------------------
-- STEP 4: Create updated_at trigger
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION update_contact_memory_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS contact_memory_updated_at ON contact_memory;

CREATE TRIGGER contact_memory_updated_at
  BEFORE UPDATE ON contact_memory
  FOR EACH ROW
  EXECUTE FUNCTION update_contact_memory_updated_at();

-- -----------------------------------------------------------------------------
-- STEP 5: Enable RLS and create policies
-- -----------------------------------------------------------------------------

ALTER TABLE contact_memory ENABLE ROW LEVEL SECURITY;

-- Policy: Allow service role full access (Edge Functions use service role)
CREATE POLICY contact_memory_service_role_all ON contact_memory
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- STEP 6: Add comments for documentation
-- -----------------------------------------------------------------------------

COMMENT ON TABLE contact_memory IS 'Long-term memory storage for contacts. Follows LangGraph Store pattern with namespace support via scope field.';

COMMENT ON COLUMN contact_memory.scope IS 'Memory scope: business (shared across all agents) or agent (specific to one agent)';
COMMENT ON COLUMN contact_memory.key IS 'Memory key (e.g., name, company, pain_points, last_session_summary)';
COMMENT ON COLUMN contact_memory.value IS 'Memory value as JSONB for flexibility';
COMMENT ON COLUMN contact_memory.source IS 'Who saved this memory (agent name, system, auto_extract)';
COMMENT ON COLUMN contact_memory.confidence IS 'Confidence score 0.0-1.0 for uncertain facts';
COMMENT ON COLUMN contact_memory.expires_at IS 'Optional TTL - memory will be ignored after this timestamp';
