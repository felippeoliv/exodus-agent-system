-- Add web_scraping to integration_provider_type enum
DO $$
BEGIN
  -- Check if the enum type exists
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'integration_provider_type') THEN
    -- Add web_scraping value if it doesn't exist
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum
      WHERE enumtypid = 'integration_provider_type'::regtype
      AND enumlabel = 'web_scraping'
    ) THEN
      ALTER TYPE integration_provider_type ADD VALUE 'web_scraping';
    END IF;
  ELSE
    -- Create the enum type with all values
    CREATE TYPE integration_provider_type AS ENUM (
      'whatsapp',
      'ai_model',
      'tts',
      'storage',
      'web_scraping'
    );
  END IF;
END$$;

-- Add comment for documentation
COMMENT ON TYPE integration_provider_type IS 'Types of third-party integrations supported by Exodus';

-- Example of how to insert a web_scraping integration
-- Uncomment and customize when ready to add your Worker Server
/*
INSERT INTO integrations (
  business_id,
  provider_type,
  service,
  credentials,
  status,
  hash
) VALUES (
  'YOUR_BUSINESS_ID',  -- Replace with actual business_id
  'web_scraping',
  'exodus_worker',
  jsonb_build_object(
    'url', 'https://exodus-scraping-worker.up.railway.app',
    'api_key', 'YOUR_WORKER_API_KEY',  -- Replace with actual API key
    'timeout', 120000
  ),
  'active',
  md5(random()::text || clock_timestamp()::text)::uuid
);
*/
