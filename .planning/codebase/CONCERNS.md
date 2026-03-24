# Codebase Concerns

**Analysis Date:** 2026-03-24

## Tech Debt

### Type Safety - Unresolved `any` Casts in LangChain Orchestrator

**Issue:** Suppressed linting rules and widespread type casting to `any`/`unknown` in critical paths

**Files:**
- `supabase/functions/langchain-orchestrator/index.ts` (deno-lint-ignore-file no-explicit-any, no-import-prefix)
- `supabase/functions/langchain-orchestrator/context-loader.ts` (line 132: `(ct: any) => ct.tag?.name`, lines 174-175: stage/pipeline unsafe casts)
- `supabase/functions/langchain-orchestrator/tool-registry.ts` (line 29: `z.ZodObject<any>`, line 80: `z.record(z.any())`, line 205: `const tools: any[]`)
- `supabase/functions/langchain-orchestrator/tools/send-message.ts` (line 60: `let result: any`)

**Impact:**
- Zero compile-time type safety in orchestrator (core execution path)
- Silent failures if DB schema changes
- Memory context tags and pipeline stages are unsafe at runtime
- Tool registry tools lose all type checking

**Fix approach:**
1. Extract LangChain integration types from `npm:@langchain/*` into proper TypeScript interfaces
2. Replace `any` with `Record<string, unknown>` + type guards
3. Create `ToolDefinition` interface with proper schema typing
4. Validate database shapes with Zod schemas before casting
5. Remove blanket `deno-lint-ignore-file` directives

---

### Fragile Error Recovery in orchestrator + process-scheduled-actions

**Issue:** Checkpoint corruption handling relies on string matching for API errors

**Files:**
- `supabase/functions/langchain-orchestrator/checkpoint.ts` (lines 20-24: string-based error detection)
- `supabase/functions/process-scheduled-actions/index.ts` (lines 25-29: `isCorruptedCheckpointError` function)

**Problem:**
```typescript
// Fragile: depends on error message format from API
function isCorruptedCheckpointError(msg: string): boolean {
  return (
    (msg.includes("tool_use") && msg.includes("tool_result")) ||
    msg.includes("INVALID_TOOL_RESULTS") ||
    msg.includes("tool_use` ids were found without")  // Typo risk
  );
}
```

**Impact:**
- If Anthropic/LangChain API changes error message format, detection breaks silently
- Corrupted checkpoints won't be cleaned, conversation thread becomes permanently broken
- User sees "tool_use error" without recovery

**Fix approach:**
1. Catch Anthropic API errors by error type/code instead of message text
2. Add structured logging of checkpoint state before/after cleanup
3. Implement checkpoint validation hook that prevents corruption at write time
4. Test error detection with realistic Anthropic error responses

---

### Widespread Use of `return null` for Error Cases

**Issue:** Silent failures by returning null instead of propagating errors

**Files (sample):**
- `supabase/functions/langchain-orchestrator/audio.ts` (lines 21, 61, 75, 89: return null on TTS failure)
- `supabase/functions/langchain-orchestrator/context-loader.ts` (line 31, 127, 235: return null on contact/deal/message load)
- `supabase/functions/langchain-orchestrator/multimodal.ts` (lines 26, 36, 61, 79, 116, 129, 154, 311: return null on media processing)
- `supabase/functions/process-message/index.ts` (line 141: downloadMediaFromUAZApi returns null)

**Pattern:**
```typescript
// Orchestrator never knows media processing failed
const audioUrl = await generateAudio(transcript, ...);
if (!audioUrl) {
  // Already silently logged, but agent sees NO media
  return null;
}
```

**Impact:**
- Agent receives incomplete context (missing media analysis, missing deal data)
- No fallback behavior—agent must handle missing fields defensively
- Debugging is hard: orchestrator sees null without knowing why
- Users see incomplete responses without understanding the root cause

**Fix approach:**
1. Create `AppError` subclasses for different failure modes (MediaError, ContextLoadError)
2. Return Result<T, Error> type for all fallible operations
3. Let orchestrator handle failures explicitly (retry, fallback, error message)
4. Log failures with full context (URL, error type, retry attempt)

---

## Security Considerations

### No Row-Level Security (RLS) on Core Tables

**Issue:** All Edge Functions use `SUPABASE_SERVICE_ROLE_KEY`, bypassing RLS policies

**Files:**
- `supabase/functions/_shared/core/supabase.ts` (line 31: always uses SERVICE_ROLE_KEY)
- All Edge Functions: `const supabase = getSupabase();` → automatic service role

**Problem:**
- RLS policies exist in database but are never enforced (service role ignores them)
- No multi-tenant isolation at DB layer
- If credentials leak, attacker has full database access
- No per-user authorization boundaries

**Current state:**
- `contacts`, `messages`, `deals`, `sessions` tables have RLS policies defined
- But Edge Functions never trigger them (service role bypass)
- Boundary enforcement is only in business logic (checking `business_id` in code)

**Impact:**
- Authorization is code-based, not enforced at DB layer
- Single point of failure: if business_id check is missed, entire tenant exposed
- No audit trail of who accessed what

**Recommendations:**
1. Create anon/user key client for non-privileged operations
2. Use RLS for: contact queries, session queries, message history
3. Reserve SERVICE_ROLE_KEY for: admin operations, batch migrations
4. Implement audit logging for sensitive operations
5. Add business_id check in all direct .select()/.update()/.delete() calls

---

### Media Download Without URL Validation

**Issue:** Downloaded media URLs not validated before processing

**Files:**
- `supabase/functions/process-message/index.ts` (lines 86-141: downloadMediaFromUAZApi)
- `supabase/functions/langchain-orchestrator/multimodal.ts` (lines 84-100: uploadToGemini)

**Pattern:**
```typescript
// No URL validation — could be SSRF target
const fileResponse = await fetch(fileUrl);
if (!fileResponse.ok) {
  throw new Error(`Failed to fetch file: ${fileResponse.status}`);
}
const fileBlob = await fileResponse.blob();
```

**Risks:**
- Server-Side Request Forgery (SSRF): attackers could direct fetch to internal services
- Open redirect: no URL scheme validation
- No size limits before download (memory exhaustion)

**Fix approach:**
1. Validate URLs against whitelist of provider domains (media.uazapi.com, etc.)
2. Enforce HTTPS only
3. Implement max file size check before download
4. Add timeout on fetch operations
5. Sanitize error responses (don't leak internal URLs)

---

### Credentials Handling - Snake Case in DB vs Camel Case in Code

**Issue:** Inconsistent naming between database (snake_case) and code (camelCase) for credentials

**Files:**
- `supabase/functions/_shared/services/integration.service.ts` - loads `credentials` JSONB
- All adapter files use camelCase: `apiKey`, `apiSecret`
- DB stores: `api_key`, `api_secret`

**Problem:**
```typescript
// Risk: typo in credential field name silently returns undefined
const creds = integration.credentials as { apiKey: string };
if (!creds.apiKey) {
  // Silently fails to authenticate — no error thrown
  throw new Error("Missing API key");
}
```

**Impact:**
- Missing error if credential schema changes
- Migrating provider credentials requires careful field mapping
- Test data must match exact DB schema

**Fix approach:**
1. Create `ProviderCredentials` Zod schema for each provider
2. Validate all credentials on load with `.parse()` (throws on mismatch)
3. Use constant maps for DB field names (avoid magic strings)
4. Test credential loading with missing/invalid fields

---

## Performance Bottlenecks

### N+1 Query Pattern in Context Loading

**Issue:** Contact context loads related data inefficiently

**Files:**
- `supabase/functions/langchain-orchestrator/context-loader.ts` (lines 100-210)

**Current pattern:**
1. Load contact
2. Load session (separate query, filtered by contact_id)
3. Load deal (separate query)
4. Load memory (separate query)
5. Load messages (separate query)
6. Load tags (separate query) - note: may need join to tags table

**Impact:**
- 6+ database round trips per orchestrator invocation
- Latency added: 100-500ms per query × 6 = 600-3000ms overhead
- Scales poorly with concurrent agents

**Current optimization attempt:**
- Using `.select('*, relations!inner(*)')` for some joins
- But still separate queries for memory, messages

**Fix approach:**
1. Consolidate into 2-3 queries with proper joins
2. Use `select()` JOINs instead of separate queries:
   ```typescript
   .select(`
     *,
     sessions(*),
     deals(*),
     contact_memory(*),
     messages(*),
     contact_tags(tags(*))
   `)
   ```
3. Add query-level caching (Redis) for repeated context loads
4. Add performance metric: log query execution time

---

### Inefficient Message History Pagination

**Issue:** Chat history loaded without pagination or limits

**Files:**
- `supabase/functions/langchain-orchestrator/context-loader.ts` (lines 130-149: message loading)

**Problem:**
```typescript
// Loads last N messages — but no limit, no pagination
const { data: messages } = await supabase
  .from("messages")
  .select("id, created_at, message_text, sender_type")
  .eq("session_id", sessionId)
  .eq("deleted", false)
  .order("created_at", { ascending: false })
  // NO LIMIT CLAUSE
```

**Impact:**
- Sessions with 1000+ messages load all into memory
- LangChain context gets bloated (redundant old messages)
- Token cost explodes (unnecessary context for LLM)

**Fix approach:**
1. Add `.limit(memory_window || 20)` to message query
2. Make memory_window configurable in prompts table
3. Load only recent messages; use summary for older ones
4. Add prompt token counting before sending to LLM

---

### Checkpoint Cleanup O(N) Instead of Single Query

**Issue:** Checkpoint corruption cleanup does 3 sequential DELETE operations

**Files:**
- `supabase/functions/langchain-orchestrator/checkpoint.ts` (lines 34-68)

**Current:**
```typescript
// 3 separate deletes, one per table
await supabase.from("checkpoint_writes").delete().eq("thread_id", threadId);
await supabase.from("checkpoint_blobs").delete().eq("thread_id", threadId);
await supabase.from("checkpoints").delete().eq("thread_id", threadId);
```

**Impact:**
- 3 round trips to database instead of 1
- If database fails mid-cleanup, state is partial
- No transactional guarantee

**Fix approach:**
1. Use SQL function (RPC) that deletes all 3 tables in transaction:
   ```sql
   CREATE FUNCTION clean_checkpoint(p_thread_id TEXT) AS $$
   BEGIN
     DELETE FROM checkpoint_writes WHERE thread_id = p_thread_id;
     DELETE FROM checkpoint_blobs WHERE thread_id = p_thread_id;
     DELETE FROM checkpoints WHERE thread_id = p_thread_id;
   END;
   $$ LANGUAGE plpgsql;
   ```
2. Call via `.rpc("clean_checkpoint", { p_thread_id: threadId })`

---

## Fragile Areas

### Multimodal Content Building - Brittle Type Casting

**Issue:** Media processing in orchestrator uses multiple fallible conversions

**Files:**
- `supabase/functions/langchain-orchestrator/multimodal.ts` (lines 1-400+)

**Concerns:**
1. Line 26: `return null` if no media (silent failure)
2. Line 60-90: Gemini file upload with resumable protocol—complex state machine
3. Line 157-180: Media part construction assumes specific response formats
4. No timeout on upload operations
5. No retry on Gemini API transient failures

**Pattern that's fragile:**
```typescript
// If uploadResponse status is success but body parse fails, media is lost
const uploadResponse = await fetch(...);
if (!uploadResponse.ok) return null;
const uploadData = await uploadResponse.json();
// If JSON parse fails, returns null (no error thrown)
```

**Fix approach:**
1. Add explicit error handling for JSON parsing failures
2. Wrap Gemini upload in retry logic with exponential backoff
3. Validate media part structure with Zod before passing to LLM
4. Add timeout: `const abortController = new AbortController(); setTimeout(() => abortController.abort(), 30000)`

---

### Provider Detection in receive-message - Order Dependent

**Issue:** Provider detection order matters but isn't documented

**Files:**
- `supabase/functions/_shared/providers/registry.ts` (lines 54-58: registration order)
- `supabase/functions/receive-message/index.ts` (line 61: normalizeIncoming)

**Problem:**
```typescript
// If two providers match the same payload format, first one wins
registry.detect(payload, headers);
```

**Scenario:**
- UAZApi and Evolution both have similar webhook structures
- If UAZApi registered first, Evolution payloads might be misdetected
- Hard to debug: works in dev (provider A first), fails in prod (provider B first)

**Current detection:**
- Each adapter implements `detect()` method (checks headers/payload format)
- No collision handling or conflict resolution

**Fix approach:**
1. Add **confidence score** to detection: `detect() -> { matched: boolean; confidence: 0-1 }`
2. Registry picks highest confidence match
3. Document expected payload signatures for each provider
4. Add tests for collision scenarios

---

### Tool Execution Context - Mutable State Shared Between Tools

**Issue:** `ToolExecutionContext` passed to tools contains mutable state

**Files:**
- `supabase/functions/langchain-orchestrator/types.ts` (lines 22-100: ToolExecutionContext definition)
- `supabase/functions/langchain-orchestrator/index.ts` (line 54: ctx used by all tools)

**Risk:**
```typescript
// Context object is REUSED across all tool calls
let ctx: ToolExecutionContext = { ... };

// If tool A modifies ctx.sessionData, tool B sees it
// Not isolated per tool execution
```

**Impact:**
- Tool side effects affect other tools unexpectedly
- Hard to debug: tool B fails because tool A mutated shared state
- No rollback if tool execution fails

**Fix approach:**
1. Make context immutable: `ctx as Readonly<ToolExecutionContext>`
2. Create child context per tool: `createToolContext(parentCtx, toolName)`
3. Log context mutations for debugging
4. Add test for tool isolation

---

## Known Bugs / Unresolved Issues

### TODO: Z-API & Evolution Media Support

**Issue:** Media download only implemented for UAZApi

**Files:**
- `supabase/functions/langchain-orchestrator/tools/send-message.ts` (line 97: `// TODO: Suporte para Z-API e Evolution`)

**Current state:**
- UAZApi media downloads work (process-message.ts lines 86-141)
- Z-API and Evolution media not downloaded
- Users on Z-API/Evolution get text-only agent responses

**Workaround:** Agent doesn't process images/audio from Z-API users

**Fix timeline:** Depends on Z-API/Evolution API documentation availability

---

### Checkpoint Corruption Still Possible Despite Recovery

**Issue:** Corrupted checkpoint detection + cleanup works, but underlying cause not fixed

**Files:**
- `supabase/functions/langchain-orchestrator/checkpoint.ts` (cleanup logic)
- `supabase/functions/process-scheduled-actions/index.ts` (retry logic)

**Root cause:**
- If tool execution times out mid-way, checkpoint has `tool_use` without `tool_result`
- Cleanup + retry helps, but underlying timeout issue persists
- Same contact can get stuck in corruption loop

**Evidence:**
- Code has special case for `isCorruptedCheckpointError`
- Cleanup is automatic but conversation history lost
- No timeout tuning or prevention

**Fix approach:**
1. Implement tool execution timeout with context cleanup
2. Add max execution time per tool (5s default)
3. Save checkpoint BEFORE tool execution, not after
4. Implement tool cancellation/abort pattern

---

### Session Timeout Cron - Timezone Issue

**Issue:** Session timeout comparison doesn't account for timezone

**Files:**
- `supabase/functions/session-timeout-cron/index.ts` (lines 50-80: timeout logic)

**Pattern:**
```typescript
const lastActivity = new Date(session.last_activity);
const timeout = session.agents.session_timeout_minutes;
const isExpired = Date.now() - lastActivity.getTime() > timeout * 60_000;
```

**Potential issue:**
- If Supabase timestamps are in UTC and Edge Function runs in different TZ, comparison drifts
- More likely: `session_timeout_minutes` is NULL for never-expiring sessions
- If NULL and comparison doesn't handle it, error is silent

**Fix approach:**
1. Ensure all timestamps in UTC (use `created_at AT TIME ZONE 'UTC'` in queries)
2. Add explicit null check: `if (!timeout || timeout === 0) return false;` (never expire)
3. Add test case for NULL timeout

---

## Test Coverage Gaps

### No Integration Tests for Multimodal Flow

**Issue:** Audio transcription + image analysis + LLM composition untested end-to-end

**Missing test:**
- Receive image/audio message → process-message → multimodal build → orchestrator → response

**Impact:**
- Changes to media processing break silently
- Multimodal composition bugs only caught in production
- Provider-specific media handling variations untested

**Priority:** HIGH (critical user-facing feature)

---

### Provider Detection Collision Not Tested

**Issue:** No tests for webhook payload misidentification

**Missing test:**
- Z-API payload → should detect as Z-API, not UAZApi
- Evolution payload → should detect correctly
- Malformed payload → should reject safely

**Impact:**
- Providers could be swapped (uses wrong adapter)
- Users on wrong provider see incorrect channel ID

**Priority:** HIGH (data integrity risk)

---

### Checkpoint Cleanup Recovery Not Tested

**Issue:** `cleanCorruptedCheckpoint()` tested in isolation, not in orchestrator flow

**Missing test:**
- Tool timeout → corrupted checkpoint → cleanup + retry → success

**Current:** Unit test exists but orchestrator error handling not validated end-to-end

**Priority:** MEDIUM (corner case, but critical when it happens)

---

### Credential Validation Not Tested

**Issue:** Invalid credentials (missing fields) silently cause auth failures

**Missing test:**
- Load integration with missing API key → should throw
- Load integration with wrong credential schema → should throw
- Providers should explicitly validate credentials on load

**Priority:** MEDIUM (helps with debugging)

---

## Scaling Limits

### Checkpoint Database Growth (Unbounded)

**Issue:** `checkpoints`, `checkpoint_blobs`, `checkpoint_writes` grow indefinitely

**Current state:**
- PostgresSaver writes full conversation history + tool states to checkpoints
- No cleanup policy for old conversations
- Each long conversation adds MB of checkpoint data

**Calculation:**
- Average session: ~50 messages = ~5MB checkpoint data (with tool states)
- 10,000 active sessions = 50GB checkpoint tables
- Query time on cleanup operations increases

**Timeline to problem:**
- 100 businesses × 100 contacts = 10,000 potential sessions
- At 1MB/session avg = 10GB within 6 months

**Fix approach:**
1. Implement checkpoint archival policy: move sessions older than 90 days to archive table
2. Delete checkpoint_writes/blobs after session ends
3. Add index on `thread_id, created_at` for faster cleanup
4. Monitor checkpoint table size with alert at 50GB

---

### LangChain Memory Window Unbounded

**Issue:** `memory_window` in prompts table limits context messages, but no hard limit

**Current:** Config says "last N messages" but if N=1000, loads 1000 messages into context

**Impact:**
- LLM context token cost explodes
- Latency increases (more tokens = slower API)
- Cost scales O(N) per invocation

**Fix approach:**
1. Add `max_memory_window = 50` hard limit in code
2. Add cost estimation: warn if memory_window > 30
3. Implement sliding window with summarization for old messages

---

### Redis Buffer Storage - No Eviction Policy

**Issue:** Upstash Redis used for message buffering has no eviction configured

**Files:**
- `supabase/functions/process-message/index.ts` (uses Redis for buffer)

**Problem:**
- If buffer keys aren't deleted, Redis fills up
- Upstash free tier: 10,000 commands/day
- Each buffer operation = 2-3 commands (set, get, delete)
- No automatic TTL on buffer keys

**Fix approach:**
1. Set TTL on all buffer keys: `.set(key, value, { ex: 3600 })` (1 hour)
2. Monitor Redis key count + memory usage
3. Add alert if approaching Upstash rate limits

---

## Dependencies at Risk

### LangChain Version Lock - No Upgrade Path

**Issue:** Tightly coupled to LangChain 0.2.45 (pinned in deno.json)

**Files:**
- `supabase/functions/deno.json` (line 5: `@langchain/langgraph@0.2.45`)
- Multiple providers locked to specific versions

**Risk:**
- LangChain releases breaking changes frequently (0.2 → 0.3 → 1.0 planned)
- Checkpoint format changes between versions (migration required)
- No upgrade tested

**Current state:**
- Stuck on 0.2.45 indefinitely
- Security vulnerabilities in deps not patched
- New LLM provider support in newer versions unavailable

**Fix approach:**
1. Create upgrade roadmap: 0.2 → 0.3 → 1.0
2. Test checkpoint compatibility across versions
3. Pin by major version, allow minor patches: `0.2.x`
4. Set up automated dependency update checks

---

### Zod Schema Drift

**Issue:** Tool input schemas in tool-registry.ts may diverge from Edge Function implementations

**Files:**
- `supabase/functions/langchain-orchestrator/tool-registry.ts` (lines 30-150: schemas)
- Individual tool implementations (save-memory, update-deal, etc.)

**Example:**
```typescript
// Schema says "business" or "agent"
scope: z.enum(["business", "agent"]),

// But save-memory tool might accept other values
// Divergence causes validation failures at runtime
```

**Risk:**
- LLM calls tool with valid schema, but tool rejects
- Hard to sync schema and implementation

**Fix approach:**
1. Share schemas between registry and tool implementations (import, don't duplicate)
2. Add integration test: tool-registry schema validates against actual tool
3. Use Zod schema as single source of truth

---

## Missing Critical Features

### No Audit Logging for Sensitive Operations

**Issue:** No record of who called what, when, and with what result

**Missing:**
- Contact memory access log (who viewed PII?)
- Deal modifications (who changed status?)
- Message send/receive (audit trail for compliance?)

**Impact:**
- Cannot answer "who accessed this contact?"
- Cannot debug "when did this change happen?"
- Regulatory risk (GDPR, CCPA require audit logs)

**Fix approach:**
1. Create `audit_logs` table
2. Log on: contact_memory read/write, deal modifications, message send
3. Include: user_id, resource_id, action, timestamp, old_value, new_value
4. Implement audit log viewer in dashboard

---

### No Rate Limiting on API Endpoints

**Issue:** Edge Functions have no rate limiting (DDOS risk)

**Problem:**
- Any endpoint (receive-message, invoke-agent, etc.) can be called unlimited times
- No per-IP, per-business, per-contact limits

**Impact:**
- Malicious actor calls orchestrator 1000x/sec, costs explode
- Legitimate spikes (bug creates loop) has no backpressure

**Fix approach:**
1. Add Upstash Redis-based rate limiter
2. Limits: 100/min per IP, 1000/min per business_id
3. Return 429 Too Many Requests when exceeded
4. Monitor rate limit hit rate

---

### No Graceful Degradation for LLM Failures

**Issue:** If LLM provider (OpenAI, Anthropic) is down, entire orchestrator fails

**Current:**
- orchestrator calls LLM
- LLM down → error thrown
- No fallback to rule-based response

**Impact:**
- Users see error instead of helpful message
- No business continuity
- SLA breakage (100% dependent on LLM uptime)

**Fix approach:**
1. Catch LLM errors and return canned response: "I'm experiencing issues, try again in a moment"
2. Queue missed message for retry when LLM recovers
3. Implement fallback to simpler LLM (e.g., Groq free tier) if primary fails
4. Log all LLM failures for monitoring

---

## Summary - Priority Matrix

| Concern | Severity | Effort | Priority | Owner |
|---------|----------|--------|----------|-------|
| Type Safety (`any` casts) | HIGH | MEDIUM | P1 | refactor |
| RLS Not Enforced | HIGH | HIGH | P1 | security |
| Checkpoint Cleanup Transactional | MEDIUM | LOW | P2 | optimize |
| Provider Detection Collision | MEDIUM | MEDIUM | P2 | testing |
| N+1 Query in Context Loading | MEDIUM | MEDIUM | P2 | optimize |
| Error Recovery (null returns) | MEDIUM | HIGH | P2 | refactor |
| Media URL Validation | HIGH | LOW | P1 | security |
| Z-API/Evolution Media Download | MEDIUM | MEDIUM | P2 | feature |
| Credential Validation | MEDIUM | LOW | P2 | quality |
| Checkpoint Unbounded Growth | LOW | MEDIUM | P3 | maintain |
| Rate Limiting Missing | HIGH | MEDIUM | P1 | security |
| Audit Logging Missing | MEDIUM | HIGH | P2 | compliance |

---

*Concerns audit: 2026-03-24*
