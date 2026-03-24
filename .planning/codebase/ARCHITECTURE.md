# Architecture

**Analysis Date:** 2026-03-24

## Pattern Overview

**Overall:** Event-Driven Multi-Agent Orchestration with Adapter Pattern for Multi-Channel Messaging

**Key Characteristics:**
- Webhook-driven message ingestion from multiple WhatsApp providers
- LangChain ReAct agent execution with persistent checkpointing
- Journey automation via scheduled actions and cron-triggered processing
- Provider abstraction layer supporting uazapi, z-api, evolution, instagram
- Domain-driven services (CRM, memory, tags, journey) shared across functions

## Layers

**Ingestion Layer:**
- Purpose: Normalize incoming webhooks from diverse providers
- Location: `supabase/functions/receive-message/`, `supabase/functions/_shared/providers/`
- Contains: Provider detection, payload normalization, contact/session creation
- Depends on: Providers module, contact/session services
- Used by: Entry point for user-initiated conversations

**Processing Layer:**
- Purpose: Handle media transcription, buffer aggregation, and enrichment
- Location: `supabase/functions/process-message/`
- Contains: Audio transcription (Whisper), image analysis (GPT Vision/Gemini), Redis buffering, multimodal assembly
- Depends on: Media services, Redis cache, LLM integrations
- Used by: Async invocation after receive-message

**Orchestration Layer:**
- Purpose: Execute AI agents with tool access and state management
- Location: `supabase/functions/langchain-orchestrator/`
- Contains: LangChain ReAct agent creation, tool registry, context injection, PostgreSQL checkpointing
- Depends on: Tool implementations, context loaders, LLM providers, PostgreSQL
- Used by: process-message, process-scheduled-actions, invoke-agent (system_invoke)

**Delivery Layer:**
- Purpose: Send prepared messages to target platforms
- Location: `supabase/functions/send-message/`
- Contains: Provider-specific send logic, message persistence, delivery tracking
- Depends on: Providers module, database
- Used by: Orchestrator (via send_message tool), journey automation

**Automation Layer:**
- Purpose: Schedule and execute journey steps as planned actions
- Location: `supabase/functions/start-journey/`, `supabase/functions/process-scheduled-actions/`, cron triggers
- Contains: Journey step scheduling, variable resolution, action claiming (atomic), retry logic
- Depends on: Journey service, orchestrator, database
- Used by: Manual triggers (start-journey), cron scheduler (process-scheduled-actions)

**Domain Services Layer:**
- Purpose: Encapsulate business logic for each domain
- Location: `supabase/functions/_shared/services/`
- Contains: crm.service.ts, journey.service.ts, contact.service.ts, session.service.ts, memory.service.ts, tags.service.ts, integration.service.ts
- Depends on: Core (logger, supabase), types
- Used by: All Edge Functions

**Infrastructure Layer:**
- Purpose: Provide foundational utilities and abstractions
- Location: `supabase/functions/_shared/core/`, `supabase/functions/_shared/utils/`, `supabase/functions/_shared/types/`
- Contains: Logger with PII masking, Supabase client, type definitions, error handling, CORS, validation, response formatting
- Depends on: Supabase, Deno stdlib
- Used by: All other layers

## Data Flow

**User Message Flow:**

1. **Webhook Ingestion** (`receive-message`)
   - Provider sends webhook → normalized via adapter → detect platform/agent
   - Look up/create contact via channel identifiers (phone, instagram id, etc.)
   - Look up/create session (auto-assign agent via keywords or "any" fallback)
   - Look up/create deal if agent has pipeline
   - Fire process-message async (don't wait)
   - Return 200 immediately

2. **Message Processing** (`process-message`)
   - Receive async message context from receive-message
   - Download media if needed (UAZApi only)
   - Transcribe audio (Whisper) or analyze image/video/document (GPT Vision/Gemini)
   - Save incoming message to database
   - Apply Redis buffer logic (dedup, rate limit)
   - Aggregate buffered messages
   - Invoke langchain-orchestrator with payload (trigger_type: "user_message")

3. **AI Orchestration** (`langchain-orchestrator`)
   - Load agent configuration from `prompts` table (LLM provider, model, system_prompt, enabled_tools)
   - Create LLM instance via model-resolver (OpenAI, Anthropic, Groq, Google)
   - Load agent's business agents list (for transfer tool)
   - Load pipeline stages if agent has pipeline
   - Build context injection (contact data, message history, memory, deal, tags)
   - Create LangChain ReAct agent with tool registry
   - Execute agent with multimodal content support (text + transcriptions + image analyses)
   - Agent controls tool invocation (save_memory, update_deal, send_message, start_journey, etc.)
   - Save agent response to memory
   - Store checkpoint for later resumption

4. **Message Delivery** (`send-message` tool or direct send)
   - Orchestrator calls send_message tool → invokes Edge Function
   - Validate payload and recipient
   - Look up integration credentials via provider name
   - Call provider adapter (sendText, sendMedia)
   - Save outgoing message to database
   - Log delivery result

**Journey Automation Flow:**

1. **Journey Initiation** (`start-journey`)
   - Receive request to start journey for contact
   - Fetch journey definition and all steps
   - Calculate schedule for each step (delay_minutes, day/time, schedule_mode)
   - Create contact_journey record (status: "active")
   - Insert scheduled_actions for each step (status: "pending")
   - Return scheduled action IDs

2. **Scheduled Action Processing** (`process-scheduled-actions` cron)
   - Runs every 1 minute
   - Atomically claim pending actions → set status "processing" (prevents duplicates)
   - Fetch full action data including contact, agent, context
   - For each action, invoke langchain-orchestrator with trigger_type: "system_invoke"
   - Orchestrator auto-creates session if needed (reuse existing active session if available)
   - Orchestrator executes tools based on action.objective
   - Mark action as "completed" or update retry_count and next_retry_at on failure
   - Handle rate limits with exponential backoff

3. **Checkpoint Recovery**
   - Each orchestrator invocation saves checkpoint to PostgreSQL (LangChain saver)
   - If checkpoint is corrupted, orchestrator self-heals (cleans and retries)
   - Each session maintains thread_id = session_id + agent_id (for multi-agent support)

**State Management:**

- **Session State:** Stored in `sessions` table (id, contact_id, agent_id, status, started_at, last_message_at)
- **Chat History:** Stored in `messages` table (incoming/outgoing) + `chat_histories` table (LangChain memory)
- **Long-term Memory:** Stored in `contact_memory` with scope (business-wide or agent-specific)
- **Deal State:** Stored in `deals` table (status, stage, qualification, custom_fields)
- **Checkpoint State:** Stored in PostgreSQL via `checkpoints`, `checkpoint_blobs`, `checkpoint_writes` tables (LangChain)

## Key Abstractions

**Provider Adapter Pattern:**
- Purpose: Abstraction layer for different WhatsApp APIs
- Examples: `supabase/functions/_shared/providers/adapters/uazapi.adapter.ts`, `z-api.adapter.ts`, `evolution.adapter.ts`, `instagram.adapter.ts`
- Pattern: Each adapter implements MessagingProvider interface with normalizeIncoming(), send(), sendMedia()
- Registry pattern: All adapters registered at module startup via `registry.register()`

**Domain Service Pattern:**
- Purpose: Encapsulate business logic per domain
- Examples: `crm.service.ts`, `journey.service.ts`, `contact.service.ts`, `session.service.ts`
- Pattern: Pure functions with no side effects (except database I/O), single responsibility
- Usage: Import and call from Edge Functions, no circular dependencies

**Tool Registry Pattern:**
- Purpose: Dynamic tool discovery and invocation for LangChain agents
- Examples: `supabase/functions/langchain-orchestrator/tool-registry.ts` defines REMOTE_TOOL_DEFINITIONS
- Pattern: Remote tools call Edge Functions via HTTP; local tools (send_message, transfer) inline
- Usage: createTools() reads enabled_tools from agent config, creates LangChain tool objects

**Context Loader Pattern:**
- Purpose: Lazy-load and inject context at orchestration time
- Examples: `loadContactContext()`, `loadAgentConfig()`, `loadBusinessAgents()`, `buildContextInjection()`
- Pattern: Each loader queries database for specific entity, formats for injection into prompt
- Usage: Orchestrator calls loaders once at start, injects result into system_prompt

## Entry Points

**receive-message** (`supabase/functions/receive-message/index.ts`)
- Triggers: Webhook from WhatsApp provider (uazapi, z-api, evolution, instagram)
- Responsibilities: Detect provider, normalize payload, create/fetch contact+session+deal, async invoke process-message, return 200
- Request signature: Depends on provider (varies by adapter)
- Response: `{ success: true, data: { contact_id, session_id, message_id } }`

**process-message** (`supabase/functions/process-message/index.ts`)
- Triggers: Async invocation from receive-message
- Responsibilities: Media download, transcription, image analysis, buffer logic, orchestrator invocation
- Request signature: `{ business_id, contact_id, session_id, agent_id, message: { text, type, media_url }, mediaParts: [] }`
- Response: `{ success: true, data: { message_id, orchestrated: true } }`

**langchain-orchestrator** (`supabase/functions/langchain-orchestrator/index.ts`)
- Triggers: Invoked from process-message (user_message trigger) or process-scheduled-actions (system_invoke trigger)
- Responsibilities: Load agent config, create LLM, create tools, execute ReAct agent, persist checkpoint, save memory
- Request signature: `{ agent: {id}, contact: {id}, session: {id}, trigger: {type, message/objective}, mediaParts?: [] }`
- Response: `{ success: true, data: { response, tool_calls: [] } }`

**send-message** (`supabase/functions/send-message/index.ts`)
- Triggers: Tool call from orchestrator OR direct invocation
- Responsibilities: Validate payload, resolve credentials, send via provider, persist message, log delivery
- Request signature: `{ message, platform: {service, credentials}, contact, agent, session }`
- Response: `{ success: true, data: { id, provider_message_id } }`

**start-journey** (`supabase/functions/start-journey/index.ts`)
- Triggers: Manual API call or tool call from orchestrator
- Responsibilities: Fetch journey definition, calculate schedules, create contact_journey, insert scheduled_actions
- Request signature: `{ contact_id, journey_id, agent_id, business_id, scheduled_start_date? }`
- Response: `{ success: true, data: { contact_journey_id, scheduled_action_ids: [] } }`

**process-scheduled-actions** (cron at `/functions/v1/process-scheduled-actions`)
- Triggers: Supabase cron job (every 1 minute)
- Responsibilities: Claim pending actions atomically, fetch data, invoke orchestrator, update status/retry
- Request signature: Auto-invoked, no external input
- Response: `{ success: true, data: { processed: N, failed: M } }`

## Error Handling

**Strategy:** Typed error hierarchy with standard codes, context capture, and graceful degradation

**Patterns:**

- **AppError Class** (`supabase/functions/_shared/utils/error-handler.ts`): Custom error with code, message, statusCode, context
  - Example: `throw new AppError(ErrorCode.NOT_FOUND, "Contact not found", 404, { contactId })`
  - Maps to HTTP status codes: VALIDATION_ERROR→400, NOT_FOUND→404, UNAUTHORIZED→401, DATABASE_ERROR→500, etc.

- **Try-Catch Wrapping**: All Edge Function entry points catch errors and return standardized response
  - Pattern: `catch (error) { return createErrorResponse(error.code, error.statusCode, error.message) }`
  - Fallback for non-AppError: `ErrorCode.PROCESSING_ERROR` with 500 status

- **Tool Execution Errors**: Tools in orchestrator are wrapped with try-catch; failures update scheduled_action retry_count
  - Pattern: Retry with exponential backoff (5s, 15s, 1min) up to MAX_RETRIES
  - Special handling: Rate limit errors (429) get 2min backoff; corrupted checkpoint errors skip retry

- **Checkpoint Recovery**: If PostgreSQL checkpoint is corrupted, orchestrator calls `cleanCorruptedCheckpoint()` and retries
  - Detects: tool_use/tool_result mismatch, INVALID_TOOL_RESULTS errors
  - Action: Deletes checkpoint, logs warning, retries orchestrator invocation

## Cross-Cutting Concerns

**Logging:** Structured logging via `logger` module with PII masking
- All IDs shortened to last 8 chars; phone numbers masked to ****XXXX (last 4 digits)
- Context object injected: `{ businessId, sessionId, contactPhone, agentId, platform, durationMs }`
- Levels: INFO, SUCCESS, WARN, ERROR, DEBUG (with emoji prefixes)
- Import: `import { logger } from "../_shared/core/logger.ts"`

**Validation:** Helper function `validateRequired()` for input validation
- Checks presence of required fields; throws AppError(VALIDATION_ERROR) if missing
- Usage: `validateRequired(body, ["business_id", "contact_id"])`
- Import: `import { validateRequired } from "../_shared/utils/validation.ts"`

**Authentication:** All Edge Functions have `verify_jwt: false` in Supabase config
- Relies on Supabase API key (anon or service_role) passed in headers
- CORS enabled globally via `handleCORS()` helper

**Response Format:** Standardized JSON response shape
- Success: `{ success: true, data: {...}, elapsed_ms?: number }`
- Error: `{ success: false, error: "CODE", message: "..." }`
- Usage: `return createSuccessResponse(data, elapsed)` or `return createErrorResponse(code, status, msg)`

**Performance Tracking:** `performance.now()` captures elapsed time
- Included in response as `elapsed_ms`
- Logged in context: emoji indicators 🐌 (>1s), ⏱️ (>500ms), ⚡ (<500ms)

---

*Architecture analysis: 2026-03-24*
