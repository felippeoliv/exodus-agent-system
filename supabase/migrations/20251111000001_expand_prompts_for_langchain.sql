-- Migration: Expand prompts table for full LangChain configuration
-- Adds LLM settings, tools config, output format, and fallback options

-- Add new columns to prompts table
ALTER TABLE prompts
  -- Provider config
  ADD COLUMN IF NOT EXISTS provider TEXT DEFAULT 'openai' CHECK (provider IN ('openai', 'anthropic', 'groq', 'google')),
  ADD COLUMN IF NOT EXISTS top_p REAL DEFAULT 1.0 CHECK (top_p >= 0 AND top_p <= 1),
  ADD COLUMN IF NOT EXISTS max_tokens INTEGER DEFAULT 4096 CHECK (max_tokens > 0),
  ADD COLUMN IF NOT EXISTS frequency_penalty REAL DEFAULT 0.0 CHECK (frequency_penalty >= -2 AND frequency_penalty <= 2),
  ADD COLUMN IF NOT EXISTS presence_penalty REAL DEFAULT 0.0 CHECK (presence_penalty >= -2 AND presence_penalty <= 2),

  -- Fallback config
  ADD COLUMN IF NOT EXISTS provider_fallback TEXT CHECK (provider_fallback IN ('openai', 'anthropic', 'groq', 'google')),
  ADD COLUMN IF NOT EXISTS model_fallback TEXT,

  -- Tools config
  ADD COLUMN IF NOT EXISTS enabled_tools TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS tool_config JSONB DEFAULT '{}'::jsonb,

  -- Output format (JSON Schema)
  ADD COLUMN IF NOT EXISTS output_format JSONB DEFAULT '{
    "type": "object",
    "properties": {
      "fullResponse": {"type": "string"},
      "responseMode": {"type": "string", "enum": ["text", "audio"]},
      "splitResponse": {"type": "array", "items": {"type": "string"}}
    },
    "required": ["fullResponse", "responseMode", "splitResponse"]
  }'::jsonb,

  -- Memory config
  ADD COLUMN IF NOT EXISTS memory_type TEXT DEFAULT 'postgres' CHECK (memory_type IN ('postgres', 'redis', 'buffer')),
  ADD COLUMN IF NOT EXISTS memory_window INTEGER DEFAULT 20 CHECK (memory_window > 0),
  ADD COLUMN IF NOT EXISTS memory_config JSONB DEFAULT '{}'::jsonb,

  -- Version control
  ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1 CHECK (version > 0),
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ,

  -- Metadata
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS tags TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Update temperature constraint (was already there, but ensure it has proper range)
ALTER TABLE prompts DROP CONSTRAINT IF EXISTS prompts_temperature_check;
ALTER TABLE prompts ADD CONSTRAINT prompts_temperature_check
  CHECK (temperature >= 0 AND temperature <= 2);

-- Create indexes for faster lookups
CREATE INDEX IF NOT EXISTS idx_prompts_agent_id ON prompts(agent_id);
CREATE INDEX IF NOT EXISTS idx_prompts_business_id ON prompts(business_id);
CREATE INDEX IF NOT EXISTS idx_prompts_is_active ON prompts(is_active);
CREATE INDEX IF NOT EXISTS idx_prompts_version ON prompts(agent_id, version DESC);

-- Create trigger for updated_at
CREATE OR REPLACE FUNCTION update_prompts_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS prompts_updated_at ON prompts;
CREATE TRIGGER prompts_updated_at
  BEFORE UPDATE ON prompts
  FOR EACH ROW
  EXECUTE FUNCTION update_prompts_updated_at();

-- Add comments for documentation
COMMENT ON COLUMN prompts.provider IS 'LLM provider: openai, anthropic, groq, or google';
COMMENT ON COLUMN prompts.model IS 'Model name (e.g., gpt-4o-mini, llama-3.1-70b-versatile, claude-3-5-sonnet)';
COMMENT ON COLUMN prompts.enabled_tools IS 'Array of tool names available to the agent (e.g., ["save_contact_data", "add_contact_tag"])';
COMMENT ON COLUMN prompts.output_format IS 'JSON Schema for structured output validation';
COMMENT ON COLUMN prompts.memory_window IS 'Number of messages to keep in LangChain memory context';
COMMENT ON COLUMN prompts.version IS 'Version number for A/B testing and rollback';
COMMENT ON COLUMN prompts.is_active IS 'Only active prompts are used by the orchestrator';
