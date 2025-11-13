-- Migration: Create agent_configs table for LangChain orchestrator
-- This table stores all agent configuration (prompts, LLM settings, tools)
-- Inspired by the prompts table from SuperSDR project

CREATE TABLE IF NOT EXISTS agent_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Agent reference
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,

  -- LLM Provider Configuration
  provider TEXT NOT NULL CHECK (provider IN ('openai', 'anthropic', 'groq', 'google')),
  model TEXT NOT NULL,
  temperature REAL DEFAULT 0.7 CHECK (temperature >= 0 AND temperature <= 2),
  max_tokens INTEGER DEFAULT 4096 CHECK (max_tokens > 0),
  top_p REAL DEFAULT 1.0 CHECK (top_p >= 0 AND top_p <= 1),
  frequency_penalty REAL DEFAULT 0.0 CHECK (frequency_penalty >= -2 AND frequency_penalty <= 2),
  presence_penalty REAL DEFAULT 0.0 CHECK (presence_penalty >= -2 AND presence_penalty <= 2),

  -- Fallback Configuration (if primary model fails)
  provider_fallback TEXT CHECK (provider_fallback IN ('openai', 'anthropic', 'groq', 'google')),
  model_fallback TEXT,

  -- System Prompt Configuration
  system_prompt TEXT NOT NULL,
  prompt_version INTEGER DEFAULT 1 CHECK (prompt_version > 0),

  -- Output Format (JSON Schema for structured output)
  output_format JSONB DEFAULT '{
    "type": "object",
    "properties": {
      "fullResponse": {"type": "string"},
      "responseMode": {"type": "string", "enum": ["text", "audio"]},
      "splitResponse": {"type": "array", "items": {"type": "string"}}
    },
    "required": ["fullResponse", "responseMode", "splitResponse"]
  }'::jsonb,

  -- Tools Configuration
  enabled_tools TEXT[] DEFAULT ARRAY[]::TEXT[],
  tool_config JSONB DEFAULT '{}'::jsonb,

  -- Memory Configuration
  memory_type TEXT DEFAULT 'postgres' CHECK (memory_type IN ('postgres', 'redis', 'buffer')),
  memory_window INTEGER DEFAULT 20 CHECK (memory_window > 0),
  memory_config JSONB DEFAULT '{}'::jsonb,

  -- Metadata
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'testing')),
  tags TEXT[] DEFAULT ARRAY[]::TEXT[],
  description TEXT,

  -- API Keys (encrypted - store references to Vault)
  api_key_vault_id TEXT,

  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,

  -- Constraints
  UNIQUE(agent_id, prompt_version)
);

-- Create index for faster lookups
CREATE INDEX idx_agent_configs_agent_id ON agent_configs(agent_id);
CREATE INDEX idx_agent_configs_business_id ON agent_configs(business_id);
CREATE INDEX idx_agent_configs_status ON agent_configs(status);
CREATE INDEX idx_agent_configs_last_used ON agent_configs(last_used_at DESC);

-- Create updated_at trigger
CREATE OR REPLACE FUNCTION update_agent_configs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER agent_configs_updated_at
  BEFORE UPDATE ON agent_configs
  FOR EACH ROW
  EXECUTE FUNCTION update_agent_configs_updated_at();

-- Add RLS policies
ALTER TABLE agent_configs ENABLE ROW LEVEL SECURITY;

-- Policy: Allow service role full access
CREATE POLICY agent_configs_service_role_all ON agent_configs
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- Comments for documentation
COMMENT ON TABLE agent_configs IS 'Stores LangChain agent configurations including prompts, LLM settings, and tool configurations';
COMMENT ON COLUMN agent_configs.provider IS 'LLM provider: openai, anthropic, groq, or google';
COMMENT ON COLUMN agent_configs.model IS 'Model name (e.g., gpt-4o-mini, llama-3.1-70b-versatile, claude-3-5-sonnet)';
COMMENT ON COLUMN agent_configs.system_prompt IS 'Full system prompt for the agent (replaces n8n prompt)';
COMMENT ON COLUMN agent_configs.prompt_version IS 'Version number for A/B testing and rollback';
COMMENT ON COLUMN agent_configs.enabled_tools IS 'Array of tool names available to the agent';
COMMENT ON COLUMN agent_configs.output_format IS 'JSON Schema for structured output validation';
COMMENT ON COLUMN agent_configs.memory_window IS 'Number of messages to keep in context window';
