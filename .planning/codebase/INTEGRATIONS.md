# External Integrations

**Analysis Date:** 2026-03-24

## APIs & External Services

### LLM Providers

**OpenAI:**
- Chat model: GPT-4o, GPT-4-turbo, GPT-3.5-turbo
- Speech-to-text: Whisper API (audio transcription, Portuguese language)
- Vision: GPT-4o Vision (image analysis with base64 encoding)
- SDK/Client: `@langchain/openai` 0.3.14
- Auth: API key via environment or database integrations table
- Endpoint: `https://api.openai.com/v1/`
- Configuration: Temperature, max_tokens, top_p, frequency_penalty, presence_penalty

**Anthropic Claude:**
- Chat models: Claude 3 Opus, Claude 3 Sonnet, Claude 3 Haiku
- SDK/Client: `@langchain/anthropic` 0.3.12
- Auth: API key via environment or database integrations table
- Note: Requires special handling - omit topP/topK (defaults to -1, invalid for API)
- Configuration: Temperature, maxTokens (not maxCompletionTokens)

**Groq:**
- Free-tier LLM provider
- Chat models: Llama 3.1 70B, Llama 3.1 8B
- SDK/Client: `@langchain/groq` 0.1.2
- Auth: API key via environment or database integrations table
- Advantage: Free tier with high rate limits
- Configuration: Temperature, max_tokens, top_p, frequency_penalty, presence_penalty

**Google Generative AI (Gemini):**
- Vision models: Gemini 2.0, Gemini 1.5
- File API: Resumable upload for large files
- SDK/Client: `@langchain/google-genai` 0.1.5
- Auth: API key via environment or database integrations table
- Endpoint: `https://generativelanguage.googleapis.com/upload/v1beta/files`
- Configuration: Temperature, max_tokens (via LangChain adapter)

### Messaging Platforms (WhatsApp & Instagram)

**UAZApi:**
- WhatsApp provider with media download support
- Webhook receiver for incoming messages
- Auth: Token-based authentication (stored in integrations.credentials)
- Endpoint: Configured per integration (credentials.url)
- Features: Media transcription request, file downloads, message delivery
- Integration type: `whatsapp`
- Provider type: `messaging_platform`
- File: `supabase/functions/_shared/providers/adapters/uazapi.adapter.ts`

**Z-API:**
- WhatsApp provider alternative
- Webhook receiver for incoming messages
- Auth: Webhook secret + message signature validation
- Integration type: `whatsapp`
- Provider type: `messaging_platform`
- File: `supabase/functions/_shared/providers/adapters/z-api.adapter.ts`

**Evolution API:**
- WhatsApp provider alternative with instance-based architecture
- Multi-instance support per business
- Auth: API token (stored in credentials)
- Integration type: `whatsapp`
- Provider type: `messaging_platform`
- File: `supabase/functions/_shared/providers/adapters/evolution.adapter.ts`

**Instagram Graph API:**
- Instagram messaging via Meta Graph API
- Webhook receiver for Instagram DMs
- Auth: Meta app credentials + webhook token verification
- Integration type: `instagram`
- Provider type: `messaging_platform`
- File: `supabase/functions/_shared/providers/adapters/instagram.adapter.ts`

### Media Processing

**OpenAI Whisper (Audio Transcription):**
- Speech-to-text conversion
- Supports: OGG, MP3, MP4, WAV, WEBM, M4A
- Language: Portuguese (pt) configured by default
- Endpoint: `https://api.openai.com/v1/audio/transcriptions`
- Response format: JSON with text field
- Implementation: `supabase/functions/_shared/media/transcription.ts`

**GPT-4o Vision (Image Analysis):**
- Image content analysis and description
- Vision models: GPT-4o with detail="high" setting
- Max tokens: 1000 per request
- Supports: JPEG, PNG, WebP, GIF
- Base64 encoding required for data URLs
- Implementation: `supabase/functions/_shared/media/vision.ts`

**Gemini File API (Document Processing):**
- Resumable upload protocol for large files
- Supports: PDF, Word documents, images, video, audio
- Endpoint: `https://generativelanguage.googleapis.com/upload/v1beta/files`
- Headers: X-Goog-Upload-Protocol, X-Goog-Upload-Command
- Implementation: `supabase/functions/_shared/media/vision.ts`

### File Storage

**Supabase Storage (Primary):**
- Bucket: `media-files` (public access)
- Path structure: `{business_id}/{contact_id}/{timestamp}_{filename}`
- Supported formats: JPEG, PNG, WebP, GIF, OGG, MP3, MP4, WAV, WEBM, M4A, PDF, DOC, DOCX
- Public URL generation for media references
- Implementation: `supabase/functions/_shared/media/storage.ts`

## Data Storage

**Databases:**
- PostgreSQL 17 (Supabase-hosted)
- Connection: Managed via Supabase client with service role key
- Client: `@supabase/supabase-js` v2
- Features: RLS (Row-Level Security), real-time subscriptions, native JSON support

**LangChain Checkpoint Storage:**
- Database: PostgreSQL (same Supabase instance)
- Library: `@langchain/langgraph-checkpoint-postgres` 0.0.1
- Tables: checkpoints, checkpoint_blobs, checkpoint_writes (auto-created)
- Purpose: Agent memory persistence and state restoration across invocations
- Scope: Per thread_id (session_id)

**Redis Cache:**
- Provider: Upstash Redis (serverless)
- Client: `@upstash/redis` 1.31.6
- Purpose: Message buffering for deduplication and smart aggregation
- Keys: Business/contact/message scoped
- No persistence required (ephemeral cache)

## Authentication & Identity

**Supabase Auth (Planned):**
- PostgreSQL native authentication via Supabase
- User management via `users` table (future)
- JWT tokens for user sessions
- Currently: Service role key for backend operations (no frontend auth)

**API Key Management (Current):**
- LLM provider keys: Stored in `integrations.credentials.api_key` table
- WhatsApp provider tokens: Stored in `integrations.credentials` with provider-specific fields
- Database credentials: Environment variables for checkpoint connection (fallback)
- Precedence: Database integration > Environment variables

## Monitoring & Observability

**Error Tracking:**
- Not detected - manual error handling via AppError class
- Error logging: Structured logs with context masking (PII protection)
- Implementation: `supabase/functions/_shared/core/logger.ts`

**Logs:**
- Console logging (Edge Function native)
- Structured JSON-compatible format
- Log levels: INFO, SUCCESS, WARN, ERROR, DEBUG
- PII masking: Phone numbers truncated to last 4 digits
- Context injection: Business ID, session ID, platform, contact phone, duration

## CI/CD & Deployment

**Hosting:**
- Supabase Edge Functions (global serverless platform)
- Deno 2.x runtime
- Cold start optimization via singleton clients
- Auto-scaling, no capacity planning

**CI Pipeline:**
- GitHub Actions (`.github/workflows/lint.yml`)
- Checks: deno fmt, deno lint, deno check
- Deploy: Manual via `supabase functions deploy` (can be automated)

## Webhooks & Callbacks

**Incoming:**
- `receive-message` function: Accepts POST from WhatsApp providers (UAZApi, Z-API, Evolution)
- `receive-message` function: Accepts POST from Instagram Graph API
- All webhooks normalized to internal message format
- Webhook signature validation per provider (stored in integration credentials)

**Outgoing:**
- `send-message` function: Sends messages back to WhatsApp/Instagram platforms
- HTTP webhook tool: Generic HTTP requests from agent tools
- Journey actions: Can trigger external webhooks (via action_type: "webhook")
- Implementation: `supabase/functions/langchain-orchestrator/tools/send-message.ts`

## Environment Configuration

**Critical Environment Variables:**
- `SUPABASE_URL` - Required for all database operations
- `SUPABASE_SERVICE_ROLE_KEY` - Required for privileged operations
- `UPSTASH_REDIS_URL` - Required for message buffering
- `UPSTASH_REDIS_TOKEN` - Required for Redis authentication
- Optional (with database fallback):
  - `OPENAI_API_KEY`
  - `ANTHROPIC_API_KEY`
  - `GROQ_API_KEY`
  - `GOOGLE_API_KEY`
  - `POSTGRES_CONNECTION_STRING` (for standalone checkpoint connection)

**Secrets Location:**
- Environment variables: `.env` file (not committed, see `.env.example`)
- Integrations credentials: PostgreSQL `integrations` table with encrypted storage
- Messaging provider tokens: `integrations.credentials` JSONB column

## Multi-Channel Provider System

**Provider Architecture:**
- Adapter Pattern in `supabase/functions/_shared/providers/`
- Each provider: Single TypeScript file implementing `MessagingProvider` interface
- Registry: Dynamic provider registration and lookup
- Multi-identifier support: `contact_identifiers` table for cross-channel contact unification

**Supported Channels:**
- WhatsApp (3 providers: UAZApi, Z-API, Evolution)
- Instagram (via Meta Graph API)
- Extensible: Add new provider = 1 file + 2 lines in registry

**Provider Integration Flow:**
1. Webhook received at `receive-message` → Detect platform via headers/signature
2. Normalize payload to internal Message format
3. Lookup or create Contact via `contact_identifiers` table
4. Invoke `process-message` async
5. Send response via same provider to `send-message`

## Integration Credential Storage

**Database Schema:**
```sql
integrations (
  id uuid PRIMARY KEY,
  business_id uuid,
  service varchar,        -- 'openai', 'uazapi', 'evolution', etc.
  provider_type varchar,  -- 'ai_model', 'messaging_platform', etc.
  credentials jsonb,      -- Provider-specific config (api_key, token, url, etc.)
  status varchar,         -- 'active', 'inactive'
  hash varchar,          -- For webhook signature validation
  created_at timestamptz
)
```

**Credential Lookup:**
- LLM keys: Query by service + provider_type='ai_model'
- Messaging: Query by provider_type='messaging_platform' + business_id
- Per-provider fields: api_key, token, url, webhook_secret, etc.

---

*Integration audit: 2026-03-24*
