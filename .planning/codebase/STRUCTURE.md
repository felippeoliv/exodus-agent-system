# Codebase Structure

**Analysis Date:** 2026-03-24

## Directory Layout

```
exodus-agent-system/
├── .github/
│   └── workflows/
│       └── lint.yml                    # CI: Deno fmt/lint
│
├── supabase/
│   ├── functions/                      # Edge Functions (core runtime)
│   │   ├── _shared/                    # Shared code (types, services, utils, providers)
│   │   │   ├── core/                   # Infrastructure: logger, supabase client, database types
│   │   │   ├── services/               # Business logic by domain: crm, journey, contact, session, memory, tags, integration
│   │   │   ├── types/                  # Centralized TypeScript types
│   │   │   ├── utils/                  # Pure utility functions: error handling, validation, response, cors, retry
│   │   │   ├── media/                  # Media processing: transcription, vision, storage
│   │   │   └── providers/              # Multi-channel messaging adapters: uazapi, z-api, evolution, instagram
│   │   │
│   │   ├── _tests/                     # Test files (unit & integration)
│   │   │
│   │   ├── receive-message/            # Webhook receiver for incoming messages
│   │   ├── process-message/            # Media processing & buffer aggregation
│   │   ├── langchain-orchestrator/     # AI agent orchestration (LangChain ReAct)
│   │   │   ├── index.ts                # Main agent executor
│   │   │   ├── types.ts                # Local orchestrator types
│   │   │   ├── context-loader.ts       # Load agent config, contact context, pipeline stages
│   │   │   ├── model-resolver.ts       # Create LLM instances (OpenAI, Anthropic, Groq, Google)
│   │   │   ├── tool-registry.ts        # Define all tools available to agents
│   │   │   ├── checkpoint.ts           # PostgreSQL checkpoint management
│   │   │   ├── multimodal.ts           # Build multimodal content (text + images + audio transcripts)
│   │   │   ├── audio.ts                # TTS generation (ElevenLabs)
│   │   │   └── tools/                  # Direct tool implementations
│   │   │       ├── send-message.ts     # Send WhatsApp message directly
│   │   │       ├── transfer.ts         # Transfer to another agent
│   │   │       └── deal-stage.ts       # Move deal to stage
│   │   │
│   │   ├── send-message/               # Send prepared messages to platforms
│   │   ├── start-journey/              # Initialize journey for contact
│   │   ├── process-scheduled-actions/  # Cron job: execute journey steps
│   │   ├── pause-journey/              # Pause active journey
│   │   ├── resume-journey/             # Resume paused journey
│   │   ├── cancel-journey/             # Cancel journey entirely
│   │   │
│   │   ├── add-contact-tag/            # Tool: Add tag to contact
│   │   ├── save-memory/                # Tool: Save long-term contact memory
│   │   ├── get-contact-context/        # Tool: Query full contact context
│   │   ├── update-deal/                # Tool: Update deal (status, qualification, custom_fields)
│   │   ├── end-session/                # Tool: End chat session
│   │   ├── invoke-agent/               # Manual: Invoke agent outside message context
│   │   ├── http-request/               # Tool: Generic HTTP requests
│   │   │
│   │   ├── session-timeout-cron/       # Cron job: End idle sessions
│   │   ├── activate-scheduled-journeys/ # Cron job: Activate journeys on schedule
│   │   │
│   │   ├── web-scraping/               # Tool: Web scraping
│   │   ├── list-products/              # Catalog: List products (integration example)
│   │   ├── generate-product-preview/   # Generate AI preview of products
│   │   ├── dashboard-relatos/          # Dashboard: Generate reports
│   │   │
│   │   ├── deno.json                   # Deno config (dependencies, imports, tasks)
│   │   └── deno.lock                   # Dependency lock file
│   │
│   └── migrations/                     # SQL migrations (Supabase)
│       ├── 20240101000000_base.sql     # Base schema (contacts, sessions, messages, agents)
│       ├── 20240115000000_crm.sql      # CRM (deals, pipelines, stages)
│       ├── 20240201000000_journey.sql  # Journey automation (journeys, steps, scheduled_actions)
│       ├── 20250101000000_memory.sql   # Contact memory (long-term, scoped)
│       └── ...                         # Additional migrations
│
├── docs/
│   ├── architecture/
│   │   ├── ARCHITECTURE.md             # Overall system design
│   │   ├── DISCOVERY_OPERATORS_CONTEXTS.md # Multi-agent, teams, operators design
│   │   └── ADR/                        # Architecture Decision Records
│   └── business/                       # Business documentation
│
├── prompts/                            # Agent prompts (referenced from `prompts` table)
│
├── .claude/
│   ├── agents/                         # Claude Code subagents
│   ├── skills/                         # Reusable skills
│   ├── rules/                          # Contextual rules (edge-functions.md, shared-code.md, testing.md, typescript.md)
│   ├── commands/                       # Slash commands
│   └── settings.json                   # Claude Code configuration
│
├── .env.example                        # Environment variable template
├── CLAUDE.md                           # Project instructions (master reference)
├── README.md                           # Project overview
└── deno.json                           # Root deno config

```

## Directory Purposes

**_shared/ (Shared Code)**
- Contains reusable code imported by all Edge Functions
- Organized by concern: core infra, services, types, utils, media, providers
- All imports centralized via index.ts files for clean contracts

**_shared/core/**
- Purpose: Infrastructure and foundational utilities
- Key files:
  - `logger.ts`: Structured logging with PII masking, context injection
  - `supabase.ts`: Authenticated Supabase client (via SUPABASE_SERVICE_ROLE_KEY)
  - `database.types.ts`: Auto-generated types from PostgreSQL schema
  - `index.ts`: Re-exports logger, supabase, database types

**_shared/services/**
- Purpose: Business logic organized by domain (DDD pattern)
- Files: crm.service.ts, journey.service.ts, contact.service.ts, session.service.ts, memory.service.ts, tags.service.ts, integration.service.ts
- Pattern: Pure functions returning typed data; no side effects except database I/O
- Usage: Import and call from Edge Functions

**_shared/types/**
- Purpose: Centralized TypeScript type definitions (single source of truth)
- Files: agent.types.ts, message.types.ts, contact.types.ts, crm.types.ts, journey.types.ts, session.types.ts, contact-memory.types.ts, tag.types.ts, platform.types.ts, api.types.ts, context.types.ts
- Pattern: One file per domain; index.ts re-exports all; use `@/types` alias OR `../types/index.ts`

**_shared/utils/**
- Purpose: Pure utility functions (no database, no side effects)
- Files: error-handler.ts, validation.ts, response.ts, cors.ts, retry.ts, constants.ts, phone.ts, hash.ts
- Pattern: Stateless functions, single responsibility
- Usage: `import { validateRequired, createSuccessResponse } from "../_shared/utils/index.ts"`

**_shared/media/**
- Purpose: Media processing pipelines
- Files: transcription.ts (Whisper), vision.ts (GPT Vision/Gemini), storage.ts (Cloudinary)
- Pattern: Async functions that call external APIs

**_shared/providers/**
- Purpose: Multi-channel messaging abstraction (Adapter pattern)
- Structure:
  - `index.ts`: Public API (getProvider, normalizeIncoming, sendText, sendMedia, etc.)
  - `types.ts`: Common types (MessagingProvider, SenderIdentity, ProviderName, etc.)
  - `registry.ts`: ProviderRegistry singleton for dynamic lookup
  - `adapters/`: One file per provider (uazapi.adapter.ts, z-api.adapter.ts, evolution.adapter.ts, instagram.adapter.ts)
  - `utils/`: http.ts (HTTP helpers), hash.ts (credentials hashing), typing.ts (typing indicator)
- Pattern: Each adapter implements MessagingProvider interface; registry auto-discovers at startup

**receive-message/**
- Purpose: Webhook entry point for incoming messages
- Responsibilities: Detect provider, normalize payload, create/fetch contact/session, invoke process-message
- Key exports: Deno.serve handler; expects provider-specific webhook body

**process-message/**
- Purpose: Enrich and prepare message for orchestration
- Responsibilities: Download media, transcribe audio, analyze images, buffer, invoke orchestrator
- Input: Message context from receive-message
- Output: Invokes langchain-orchestrator with populated payload

**langchain-orchestrator/**
- Purpose: Core AI agent execution
- Structure:
  - `index.ts`: Main handler, session auto-creation, error recovery
  - `types.ts`: OrchestratorRequest, ToolExecutionContext, TriggerInfo
  - `context-loader.ts`: Lazy-load agent config, contact context, business agents, pipeline stages
  - `model-resolver.ts`: Factory for LLM instances (OpenAI, Anthropic, Groq, Google)
  - `tool-registry.ts`: Define all tools (remote HTTP calls and local implementations)
  - `checkpoint.ts`: PostgreSQL saver integration, checkpoint cleanup on corruption
  - `multimodal.ts`: Assemble text + images + transcripts into LangChain content
  - `audio.ts`: TTS generation
  - `tools/`: send-message.ts (direct WhatsApp send), transfer.ts (agent transfer), deal-stage.ts (move deal)

**send-message/**
- Purpose: Deliver prepared messages to platforms
- Responsibilities: Resolve integration credentials, call provider, persist message, track delivery

**Journey Functions**
- `start-journey/`: Initialize journey, calculate schedules, create scheduled_actions
- `process-scheduled-actions/`: Cron job (1 min interval); claim pending actions, invoke orchestrator
- `pause-journey/`: Pause active journey (for manual intervention)
- `resume-journey/`: Resume paused journey
- `cancel-journey/`: Cancel journey and all pending actions
- `activate-scheduled-journeys/`: Cron job; activate journeys scheduled for now

**Tool Functions (called by orchestrator via HTTP)**
- `add-contact-tag/`: Add tag to contact (idempotent)
- `save-memory/`: Save contact memory (business or agent scoped)
- `get-contact-context/`: Query contact's full context (history, memory, tags, deal)
- `update-deal/`: Update deal status, qualification, custom_fields
- `end-session/`: End chat session
- `http-request/`: Generic HTTP request (webhook, external API)

**Utility Functions**
- `invoke-agent/`: Manual API to invoke agent for system_invoke trigger (outside message flow)
- `session-timeout-cron/`: Cron job; end idle sessions
- `web-scraping/`: Web scraping tool for agents
- `list-products/`: List product catalog (integration example)
- `generate-product-preview/`: AI-powered product preview generation
- `dashboard-relatos/`: Dashboard reports endpoint

## Key File Locations

**Entry Points:**
- `supabase/functions/receive-message/index.ts`: Webhook receiver for all providers
- `supabase/functions/langchain-orchestrator/index.ts`: Main orchestration engine
- `supabase/functions/process-scheduled-actions/index.ts`: Journey automation cron job

**Configuration:**
- `CLAUDE.md`: Master project instructions
- `deno.json`: Deno configuration, dependencies, import aliases (e.g., `@/types`)
- `supabase/functions/deno.json`: Edge Functions specific config

**Core Logic:**
- `supabase/functions/_shared/services/crm.service.ts`: Deal and pipeline operations
- `supabase/functions/_shared/services/journey.service.ts`: Variable resolution, scheduling
- `supabase/functions/_shared/services/session.service.ts`: Session management
- `supabase/functions/_shared/services/contact.service.ts`: Contact lookup and creation
- `supabase/functions/_shared/services/memory.service.ts`: Long-term memory (scoped)
- `supabase/functions/_shared/providers/index.ts`: Provider API (send, normalize, detect)

**Testing:**
- `supabase/functions/_tests/`: Unit and integration tests
- `.claude/rules/testing.md`: Testing patterns and guidelines

**Infrastructure:**
- `supabase/functions/_shared/core/logger.ts`: Structured logging
- `supabase/functions/_shared/utils/error-handler.ts`: Error codes and AppError class
- `supabase/functions/_shared/utils/response.ts`: Response formatting (success/error)

## Naming Conventions

**Files:**
- Edge Functions: `kebab-case` directory, `index.ts` handler (e.g., `receive-message/index.ts`)
- Services: `kebab-case.service.ts` (e.g., `crm.service.ts`, `journey.service.ts`)
- Adapters: `kebab-case.adapter.ts` (e.g., `uazapi.adapter.ts`)
- Utils/Helpers: `kebab-case.ts` (e.g., `error-handler.ts`)
- Types: `kebab-case.types.ts` (e.g., `contact.types.ts`, `message.types.ts`)
- Tests: `kebab-case.test.ts` or `kebab-case.spec.ts`

**Directories:**
- Plural nouns: `functions`, `services`, `types`, `migrations`, `adapters`
- Descriptive names: `langchain-orchestrator`, `contact-memory`, `scheduled-actions`
- Single letter: `_shared` (underscore prefix for private/shared)

**TypeScript:**
- Interfaces/Types: PascalCase (Contact, Message, Agent)
- Functions: camelCase (sendMessage, getOrCreateDeal)
- Constants: SCREAMING_SNAKE_CASE (MAX_RETRIES, DEFAULT_TIMEOUT)
- Variables: camelCase (contactId, messageText)
- Enum values: SCREAMING_SNAKE_CASE (Status.ACTIVE, MessageType.TEXT)

## Where to Add New Code

**New Feature (e.g., new tool):**
1. Create Edge Function: `supabase/functions/new-tool/index.ts`
2. Follow template in `.claude/rules/edge-functions.md`
3. Import shared services from `_shared/services/`
4. Import types from `..//_shared/types/index.ts` or `@/types`
5. Add tool to `langchain-orchestrator/tool-registry.ts` if callable by agents
6. Write tests in `supabase/functions/_tests/`

**New Service (cross-function logic):**
1. Create file: `supabase/functions/_shared/services/domain.service.ts`
2. Export functions as pure, typed utilities
3. Add re-export to `services/index.ts`
4. Write tests alongside (or in `_tests/`)

**New Type (multi-function used):**
1. Create file: `supabase/functions/_shared/types/domain.types.ts`
2. Add re-export to `types/index.ts`
3. Use alias `@/types` or relative `../types/index.ts` when importing

**New Utility (pure function):**
1. Create file: `supabase/functions/_shared/utils/function-name.ts`
2. Add re-export to `utils/index.ts`
3. Document with JSDoc comments

**New Provider (messaging channel):**
1. Create adapter: `supabase/functions/_shared/providers/adapters/channel-name.adapter.ts`
2. Implement MessagingProvider interface
3. Register in `providers/index.ts`: `registry.register(new ChannelAdapter())`
4. Add types to `providers/types.ts`

**Database Changes:**
1. Create migration: `supabase/migrations/YYYYMMDDHHMMSS_description.sql`
2. Push to remote: `supabase db push`
3. Update `_shared/core/database.types.ts` (auto-generated)

**Tests:**
- Colocate unit tests with source (e.g., `service.test.ts` next to `service.ts`)
- Integration tests in `supabase/functions/_tests/integration/`
- Fixtures in `supabase/functions/_tests/fixtures/`

## Special Directories

**_tests/:**
- Purpose: Test files (unit, integration, fixtures)
- Generated: No
- Committed: Yes (must include test suite in git)
- Structure: Mirrors source structure (unit/, integration/, fixtures/, mocks/)

**_shared/:**
- Purpose: Shared code across all Edge Functions
- Generated: No
- Committed: Yes
- Access: Import from any function via relative paths or `@/` alias

**migrations/:**
- Purpose: SQL schema migrations (managed by Supabase)
- Generated: No (manually written)
- Committed: Yes (critical for database state)
- Access: Applied via `supabase db push` or dashboard

**deno.lock:**
- Purpose: Dependency lock file (version pinning)
- Generated: Yes (by Deno on `deno add` or `deno lock`)
- Committed: Yes (ensures reproducible builds)

**database.types.ts:**
- Purpose: Auto-generated TypeScript types from PostgreSQL schema
- Generated: Yes (via Supabase CLI: `supabase gen types typescript > database.types.ts`)
- Committed: Yes (must sync with migrations)

---

*Structure analysis: 2026-03-24*
