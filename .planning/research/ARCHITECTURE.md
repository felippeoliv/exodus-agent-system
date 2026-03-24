# Architecture Patterns

**Domain:** Meta Official APIs + Broadcast System integrated into existing multi-provider messaging platform
**Researched:** 2026-03-24

## Recommended Architecture

The architecture extends the existing Provider Adapter Pattern with three new subsystems: (1) WhatsApp Cloud API adapter + shared Meta webhook verification, (2) template lifecycle management, and (3) broadcast execution engine. The existing Ingestion, Processing, Orchestration, and Delivery layers remain unchanged for conversational messaging. New components sit alongside them, not inside them.

### High-Level Component Map

```
EXISTING (unchanged)                      NEW
===========================              ===========================

receive-message --------+                meta-webhook-verify (GET handler)
  |                     |                   |
  v                     |                   v
Provider Detection      |              Webhook Verification
  |                     |              (challenge/response for
  v                     |               WhatsApp Cloud + Instagram)
normalizeIncoming       |
  |                     |
  v                     |
process-message         |
  |                     |              manage-templates (CRUD Edge Function)
  v                     |                   |
langchain-orchestrator  |                   v
  |                     |              Meta Template API (Graph API)
  v                     |                   |
send-message -----------+                   v
  |                                    template_messages table
  v                                    (local mirror of Meta state)
Provider sendText/sendMedia
  |                                    sync-template-status (cron)
  v                                        |
WhatsApp/Instagram APIs                    v
                                       Meta Graph API (polling approval)

                                       send-broadcast (Edge Function)
                                           |
                                           v
                                       broadcast_jobs + broadcast_recipients
                                           |
                                           v
                                       process-broadcast-batch (cron)
                                           |
                                           v
                                       send-message (reuses Delivery Layer)
```

### Component Boundaries

| Component | Responsibility | Communicates With | Layer |
|-----------|---------------|-------------------|-------|
| **whatsapp-cloud.adapter.ts** | Normalize Cloud API webhooks, send text/media/template messages via Graph API | Provider registry, receive-message, send-message | Providers |
| **meta-webhook-verify/** | Handle GET webhook verification (challenge/response) for both WhatsApp Cloud and Instagram | Meta Graph API (external) | Ingestion |
| **template.service.ts** | Template CRUD, Meta API submission, status tracking, variable validation | manage-templates Edge Function, Meta Graph API | Domain Services |
| **broadcast.service.ts** | Broadcast job creation, recipient list management, batch execution coordination | send-broadcast Edge Function, process-broadcast-batch cron | Domain Services |
| **manage-templates/** | Edge Function: CRUD for templates + submit to Meta for approval | template.service.ts, Meta Graph API | API |
| **send-broadcast/** | Edge Function: Create broadcast job targeting an approved template to a contact list | broadcast.service.ts | API |
| **process-broadcast-batch/** | Cron: Pick pending broadcast batches, send via send-message with template payload | broadcast.service.ts, send-message | Automation |
| **sync-template-status/** | Cron: Poll Meta for template approval status changes | template.service.ts, Meta Graph API | Automation |

## New Database Tables

### template_messages

Stores templates locally, mirrors Meta's template state. This is the source of truth for what templates exist for a business, their approval status, and their content structure.

```sql
CREATE TABLE template_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id),
  integration_id UUID NOT NULL REFERENCES integrations(id),  -- which WA Cloud API integration

  -- Template identity (from Meta)
  meta_template_id TEXT,           -- NULL until submitted; set by Meta response
  name TEXT NOT NULL,              -- Template name (lowercase, underscores, 512 chars max)
  language TEXT NOT NULL,          -- BCP 47 (e.g., 'pt_BR', 'en_US')
  category TEXT NOT NULL,          -- 'MARKETING', 'UTILITY', 'AUTHENTICATION'

  -- Template content (components)
  components JSONB NOT NULL,       -- Full Meta components structure:
  -- [
  --   { "type": "HEADER", "format": "TEXT", "text": "Hello {{1}}" },
  --   { "type": "BODY", "text": "Hi {{1}}, your order {{2}} is ready" },
  --   { "type": "FOOTER", "text": "Reply STOP to opt out" },
  --   { "type": "BUTTONS", "buttons": [...] }
  -- ]

  -- Variable mapping (for broadcasts)
  variable_mapping JSONB,          -- { "body.1": "contact.name", "body.2": "deal.custom_fields.order_id" }

  -- Meta approval state
  status TEXT NOT NULL DEFAULT 'DRAFT',
  -- 'DRAFT'     → local only, not submitted
  -- 'PENDING'   → submitted to Meta, awaiting review
  -- 'APPROVED'  → approved by Meta, ready to send
  -- 'REJECTED'  → rejected by Meta (see rejection_reason)
  -- 'PAUSED'    → paused by Meta (quality issues)
  -- 'DISABLED'  → disabled by Meta
  rejection_reason TEXT,
  quality_score TEXT,              -- 'GREEN', 'YELLOW', 'RED', 'UNKNOWN'

  -- Metadata
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  last_synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(business_id, name, language)
);

CREATE INDEX idx_template_messages_business ON template_messages(business_id);
CREATE INDEX idx_template_messages_status ON template_messages(status);
CREATE INDEX idx_template_messages_name ON template_messages(name, language);
```

### broadcast_jobs

A broadcast job = one approved template sent to a list of contacts. Jobs are processed in batches by the cron to respect rate limits.

```sql
CREATE TABLE broadcast_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id),
  template_id UUID NOT NULL REFERENCES template_messages(id),
  integration_id UUID NOT NULL REFERENCES integrations(id),

  -- Job config
  name TEXT NOT NULL,              -- Human-readable name ("Black Friday 2026")
  scheduled_for TIMESTAMPTZ,       -- NULL = send immediately, else schedule

  -- Execution state
  status TEXT NOT NULL DEFAULT 'DRAFT',
  -- 'DRAFT'      → recipients being added
  -- 'SCHEDULED'  → ready, waiting for scheduled_for
  -- 'SENDING'    → actively processing batches
  -- 'PAUSED'     → manually paused mid-send
  -- 'COMPLETED'  → all recipients processed
  -- 'CANCELLED'  → cancelled before completion
  -- 'FAILED'     → unrecoverable error

  -- Stats (updated as batches complete)
  total_recipients INT NOT NULL DEFAULT 0,
  sent_count INT NOT NULL DEFAULT 0,
  delivered_count INT NOT NULL DEFAULT 0,
  read_count INT NOT NULL DEFAULT 0,
  failed_count INT NOT NULL DEFAULT 0,
  error_summary JSONB,             -- { "131026": 5, "131047": 2 } (error code → count)

  -- Variable overrides (template-level defaults)
  default_variables JSONB,         -- { "body.2": "20% OFF" } — shared across all recipients

  -- Rate limiting
  batch_size INT NOT NULL DEFAULT 50,     -- recipients per batch
  batch_delay_ms INT NOT NULL DEFAULT 1000, -- delay between batches

  -- Metadata
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_by TEXT,                 -- user/system identifier
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_broadcast_jobs_business ON broadcast_jobs(business_id);
CREATE INDEX idx_broadcast_jobs_status ON broadcast_jobs(status);
CREATE INDEX idx_broadcast_jobs_scheduled ON broadcast_jobs(scheduled_for) WHERE status = 'SCHEDULED';
```

### broadcast_recipients

Each row = one contact in a broadcast job. Tracks per-recipient status and delivery.

```sql
CREATE TABLE broadcast_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_job_id UUID NOT NULL REFERENCES broadcast_jobs(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id),

  -- Recipient-specific variable overrides
  variables JSONB,                 -- { "body.1": "Alice" } — overrides default_variables

  -- Phone/channel info (denormalized for send performance)
  phone TEXT NOT NULL,             -- E.164 format

  -- Delivery state
  status TEXT NOT NULL DEFAULT 'PENDING',
  -- 'PENDING'    → not yet sent
  -- 'SENT'       → API call succeeded
  -- 'DELIVERED'  → delivery confirmed by Meta webhook
  -- 'READ'       → read receipt received
  -- 'FAILED'     → send failed
  -- 'SKIPPED'    → skipped (opted out, invalid phone, etc.)

  -- Meta tracking
  meta_message_id TEXT,            -- wamid from Meta response
  error_code TEXT,                 -- Meta error code if failed
  error_message TEXT,

  -- Timestamps
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE(broadcast_job_id, contact_id)
);

CREATE INDEX idx_broadcast_recipients_job_status ON broadcast_recipients(broadcast_job_id, status);
CREATE INDEX idx_broadcast_recipients_meta_msg ON broadcast_recipients(meta_message_id) WHERE meta_message_id IS NOT NULL;
```

### contact_channel_preferences (optional, for opt-out tracking)

```sql
-- Track opt-out status per contact per channel
-- Broadcasts MUST check this before sending
ALTER TABLE contact_identifiers ADD COLUMN opted_out BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE contact_identifiers ADD COLUMN opted_out_at TIMESTAMPTZ;
```

## Data Flows

### Flow 1: WhatsApp Cloud API Message Reception

```
Meta sends POST to receive-message webhook
  |
  v
receive-message (existing Edge Function)
  |
  v
normalizeIncoming(body, headers)
  |
  v
registry.detect() → whatsapp-cloud adapter matches
  (detect: body.object === "whatsapp_business_account")
  |
  v
adapter.normalize()
  - Extract: entry[0].changes[0].value.messages[0]
  - from.channel = "whatsapp"
  - from.channelId = message.from (phone E.164)
  - from.phone = message.from
  - message types: text, image, video, audio, document, location, contacts, sticker
  - credentialsHash = hash(metadata.phone_number_id)
  |
  v
getIntegrationByHash(credentialsHash)
  → finds WhatsApp Cloud integration
  |
  v
getOrCreateContactByChannel("whatsapp", phone)
  → existing contact flow (contact_identifiers lookup)
  |
  v
process-message → langchain-orchestrator → send-message
  (entirely existing flow, no changes)
```

**Key difference from third-party providers:** WhatsApp Cloud API webhooks use `entry[].changes[].value.messages[]` structure (not `entry[].messaging[]` like Instagram). The adapter normalizes this into the same `IncomingMessage` interface.

### Flow 2: Meta Webhook Verification (GET)

Both WhatsApp Cloud API and Instagram require a GET-based challenge/response verification before Meta will deliver webhooks. The existing `receive-message` handler only processes POST. A new handler is needed for GET.

```
Meta sends GET to webhook URL with:
  ?hub.mode=subscribe
  &hub.verify_token=MY_SECRET
  &hub.challenge=RANDOM_STRING
  |
  v
meta-webhook-verify/ (new Edge Function)
  OR
receive-message/ (extended to handle GET)
  |
  v
Validate hub.verify_token matches stored secret
  |
  v
Return hub.challenge as plain text (200 OK)
```

**Recommendation:** Extend `receive-message` to handle GET requests rather than creating a separate function. This keeps the webhook URL the same for both verification and message delivery. The logic is ~10 lines:

```typescript
// At top of receive-message handler, before body parsing:
if (req.method === "GET") {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === Deno.env.get("META_VERIFY_TOKEN")) {
    return new Response(challenge, { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}
```

### Flow 3: Template Lifecycle (Create -> Submit -> Approve -> Use)

```
Business creates template via API
  |
  v
manage-templates/ (POST - create)
  |
  v
template.service.ts → INSERT into template_messages (status: DRAFT)
  |
  v
Business submits template for approval
  |
  v
manage-templates/ (POST - submit)
  |
  v
template.service.ts → POST to Meta Graph API:
  POST https://graph.facebook.com/v21.0/{waba_id}/message_templates
  {
    "name": "order_update",
    "language": "pt_BR",
    "category": "UTILITY",
    "components": [...]
  }
  |
  v
Meta returns { "id": "123456789" }
  → UPDATE template_messages SET meta_template_id = '123456789', status = 'PENDING'
  |
  v
sync-template-status/ (cron, every 5 minutes)
  |
  v
For each PENDING template:
  GET https://graph.facebook.com/v21.0/{waba_id}/message_templates?name={name}
  |
  v
Parse response → UPDATE status to APPROVED / REJECTED / PAUSED
  |
  v
Template now available for broadcasts and journey steps
```

**Template variable mapping:** When creating a template, the business defines how template placeholders ({{1}}, {{2}}) map to Exodus data:

```json
{
  "variable_mapping": {
    "header.1": "contact.name",
    "body.1": "contact.name",
    "body.2": "deal.custom_fields.order_id"
  }
}
```

This mapping is used at send time to auto-populate template parameters from contact/deal context.

### Flow 4: Broadcast Execution

```
Business creates broadcast via API
  |
  v
send-broadcast/ (POST - create job)
  |
  v
broadcast.service.ts:
  1. Validate template is APPROVED
  2. CREATE broadcast_jobs (status: DRAFT)
  3. INSERT broadcast_recipients from contact list
     (filter: opted_out = false, has valid phone)
  4. UPDATE broadcast_jobs SET total_recipients = count, status = SCHEDULED
  |
  v
process-broadcast-batch/ (cron, every 1 minute)
  |
  v
For each active broadcast job:
  1. Atomically claim next batch (PENDING recipients, LIMIT batch_size)
  2. For each recipient in batch:
     a. Resolve template variables (variable_mapping + recipient.variables + default_variables)
     b. Build Meta template message payload:
        {
          "messaging_product": "whatsapp",
          "to": recipient.phone,
          "type": "template",
          "template": {
            "name": template.name,
            "language": { "code": template.language },
            "components": [resolved components with parameters]
          }
        }
     c. Call send-message Edge Function (or direct provider.sendTemplate)
     d. UPDATE broadcast_recipients SET status = 'SENT', meta_message_id = response.wamid
     e. On error: SET status = 'FAILED', error_code, error_message
  3. UPDATE broadcast_jobs SET sent_count += batch_sent, failed_count += batch_failed
  4. If all recipients processed: SET status = 'COMPLETED'
  |
  v
Delivery/read tracking (via existing webhook flow):
  Meta sends status webhooks → receive-message → adapter detects status update
  → UPDATE broadcast_recipients SET delivered_at/read_at
  → UPDATE broadcast_jobs SET delivered_count/read_count
```

### Flow 5: Sending Template Messages (via Provider Adapter)

The `MessagingProvider` interface needs a new method: `sendTemplate()`. This is specific to WhatsApp Cloud API (third-party providers and Instagram don't support templates).

```typescript
// Addition to MessagingProvider interface:
sendTemplate?(
  credentials: TCredentials,
  to: string,
  templateName: string,
  languageCode: string,
  components: TemplateComponent[],
): Promise<SendResult>;
```

The method is optional (`?`) because only whatsapp-cloud adapter implements it. The broadcast processor calls it directly, bypassing the orchestrator (broadcasts are not AI-driven -- they're batch sends of pre-approved content).

### Flow 6: Status Webhook Processing for Delivery Tracking

WhatsApp Cloud API sends status updates (sent, delivered, read, failed) as webhooks to the same endpoint as messages. These must be intercepted before the conversational flow.

```
Meta sends status webhook:
  entry[0].changes[0].value.statuses[0]
  {
    "id": "wamid.xxx",
    "status": "delivered",  // sent | delivered | read | failed
    "timestamp": "1234567890",
    "recipient_id": "5521999999999",
    "errors": [{ "code": 131047, "title": "..." }]
  }
  |
  v
whatsapp-cloud adapter.normalize()
  → Detects this is a status update (no messages array, has statuses array)
  → Returns null (no IncomingMessage to process)
  → BUT: side-effect updates broadcast_recipients table if meta_message_id matches
  |
  v
No further processing (receive-message sees null, returns "Message skipped")
```

**Implementation note:** Status tracking is a side-effect of normalization. The adapter's `normalize()` should handle status updates internally before returning null. Alternatively, add a `handleStatusUpdate()` method to the adapter interface so this concern is explicit.

## Patterns to Follow

### Pattern 1: Extend MessagingProvider Interface for Templates

Templates are a WhatsApp Cloud API-specific capability. The interface extension uses an optional method, matching how `markAsRead` and `react` are already optional.

```typescript
// In providers/types.ts:
export interface TemplateComponent {
  type: "header" | "body" | "button";
  parameters: TemplateParameter[];
  sub_type?: string;     // for buttons: "url" | "quick_reply"
  index?: number;        // button index
}

export interface TemplateParameter {
  type: "text" | "currency" | "date_time" | "image" | "video" | "document";
  text?: string;
  currency?: { fallback_value: string; code: string; amount_1000: number };
  date_time?: { fallback_value: string };
  image?: { link: string };
  video?: { link: string };
  document?: { link: string; filename?: string };
}

// Addition to MessagingProvider interface:
sendTemplate?(
  credentials: TCredentials,
  to: string,
  templateName: string,
  languageCode: string,
  components: TemplateComponent[],
): Promise<SendResult>;
```

### Pattern 2: Broadcast Batch Processing (Atomic Claim)

Mirror the existing `claim_scheduled_actions` RPC pattern used by `process-scheduled-actions`. This prevents duplicate sends when multiple cron instances run.

```sql
CREATE OR REPLACE FUNCTION claim_broadcast_batch(
  p_job_id UUID,
  p_batch_size INT DEFAULT 50
) RETURNS SETOF UUID AS $$
  UPDATE broadcast_recipients
  SET status = 'SENDING'
  WHERE id IN (
    SELECT id FROM broadcast_recipients
    WHERE broadcast_job_id = p_job_id
      AND status = 'PENDING'
    ORDER BY created_at
    LIMIT p_batch_size
    FOR UPDATE SKIP LOCKED
  )
  RETURNING id;
$$ LANGUAGE sql;
```

### Pattern 3: Template Variable Resolution

Reuse the existing `resolveVariables()` from `journey.service.ts` but map template placeholders to Exodus variable paths:

```typescript
// template.service.ts
export function resolveTemplateVariables(
  variableMapping: Record<string, string>,  // { "body.1": "contact.name" }
  recipientOverrides: Record<string, string> | null,
  defaultVariables: Record<string, string> | null,
  context: JourneyVariableContext,
): TemplateComponent[] {
  // 1. Start with variable_mapping from template
  // 2. Override with default_variables from broadcast job
  // 3. Override with recipient-specific variables
  // 4. Resolve remaining {{variable.path}} patterns using existing resolveVariables()
}
```

### Pattern 4: Service Layer for New Domains

Follow existing service pattern (pure functions, database I/O only, no HTTP handlers):

```
_shared/services/template.service.ts    → Template CRUD + Meta API calls
_shared/services/broadcast.service.ts   → Broadcast job + batch management
```

## Anti-Patterns to Avoid

### Anti-Pattern 1: Template Sending Through the Orchestrator

**What:** Routing broadcast template sends through `langchain-orchestrator`
**Why bad:** Broadcasts are deterministic (pre-approved content to a list). Using the LLM adds latency, cost, and unpredictability for no benefit. The orchestrator is designed for conversational, tool-using AI -- not batch delivery.
**Instead:** Broadcast batches call `send-message` directly (or the provider adapter's `sendTemplate`) bypassing the orchestrator entirely.

### Anti-Pattern 2: Storing Template Content Only in Meta

**What:** Not mirroring template content locally, relying on Meta API to fetch template details at send time.
**Why bad:** Adds external API dependency to the hot path (broadcast send). Meta API rate limits would throttle broadcast execution. Template content should be available locally for variable resolution.
**Instead:** Store full template components in `template_messages.components`. Sync status from Meta periodically.

### Anti-Pattern 3: One-Row-Per-Send for Broadcast Tracking

**What:** Not using a separate `broadcast_recipients` table; instead tracking each send as a message in the existing `messages` table.
**Why bad:** The `messages` table is optimized for conversational history (indexed by session_id, contact_id). Broadcast tracking needs job-level aggregation (batch stats, error summaries). Mixing concerns bloats the messages table and complicates queries.
**Instead:** Use `broadcast_recipients` for delivery tracking. Optionally insert into `messages` only when a recipient replies (creating a conversation).

### Anti-Pattern 4: Polling Meta for Every Template Status Check

**What:** Querying Meta API for template status on every broadcast send attempt.
**Why bad:** Rate limiting, latency, and unnecessary API calls. Template approval is a one-time event.
**Instead:** Cron-based sync (`sync-template-status`) polls Meta periodically. Broadcast processor reads local `template_messages.status` column.

## Integration Points with Existing System

### Provider Registration (1 file + 2 lines)

```typescript
// In _shared/providers/index.ts — add after existing imports:
import { whatsappCloudAdapter } from "./adapters/whatsapp-cloud.adapter.ts";

// Add after existing registrations:
registry.register(whatsappCloudAdapter);
```

### Credentials in integrations table

The WhatsApp Cloud API credentials type already exists in `providers/types.ts` as `WhatsAppCloudCredentials`:

```typescript
export interface WhatsAppCloudCredentials extends BaseCredentials {
  provider: "whatsapp-cloud";
  accessToken: string;
  phoneNumberId: string;
  businessAccountId: string;  // WABA ID — needed for template management
}
```

The `url` field from `BaseCredentials` defaults to `https://graph.facebook.com/v21.0`.

### Journey System Integration

Templates can be used as journey step actions. The existing `scheduled_actions` table already supports this through the `objective` field. A journey step with a template send would have:

```json
{
  "objective": "Send template 'order_follow_up' to the contact",
  "context": {
    "template_id": "uuid-of-template",
    "template_name": "order_follow_up"
  }
}
```

The orchestrator handles this via a new `send_template` tool registered in `tool-registry.ts`.

### Status Webhook Updates for Broadcast Tracking

When the WhatsApp Cloud adapter receives a status webhook, it needs to update `broadcast_recipients` if the `meta_message_id` matches. This is a new responsibility for the adapter that doesn't exist in third-party providers.

**Implementation approach:** Create a `handleStatusWebhook()` function in `_shared/services/broadcast.service.ts` that is called from the adapter's normalize flow when a status update is detected. This keeps the adapter thin and the business logic in the service layer.

## New Edge Functions Summary

| Function | Type | Purpose | Depends On |
|----------|------|---------|------------|
| **manage-templates/** | API | CRUD + submit templates to Meta | template.service.ts |
| **send-broadcast/** | API | Create broadcast job with recipients | broadcast.service.ts, template.service.ts |
| **process-broadcast-batch/** | Cron (1 min) | Execute pending broadcast batches | broadcast.service.ts, send-message |
| **sync-template-status/** | Cron (5 min) | Poll Meta for template approval updates | template.service.ts |

**No separate meta-webhook-verify function** -- extend receive-message to handle GET requests.

## New Service Files

| File | Purpose |
|------|---------|
| `_shared/services/template.service.ts` | Template CRUD, Meta API submission, variable resolution |
| `_shared/services/broadcast.service.ts` | Broadcast job management, batch claiming, stats aggregation |

## New Type Files

| File | Purpose |
|------|---------|
| `_shared/types/template.types.ts` | TemplateMessage, TemplateComponent, TemplateParameter, TemplateStatus |
| `_shared/types/broadcast.types.ts` | BroadcastJob, BroadcastRecipient, BroadcastStatus |

## New Provider Files

| File | Purpose |
|------|---------|
| `_shared/providers/adapters/whatsapp-cloud.adapter.ts` | Full WhatsApp Cloud API adapter (detect, normalize, send, sendTemplate) |

## Database Migrations

| Migration | Tables/Changes |
|-----------|---------------|
| `YYYYMMDD_template_messages.sql` | template_messages table + indexes |
| `YYYYMMDD_broadcast_tables.sql` | broadcast_jobs + broadcast_recipients tables + indexes + claim_broadcast_batch RPC |
| `YYYYMMDD_contact_opt_out.sql` | Add opted_out column to contact_identifiers |

## Suggested Build Order (Dependencies)

The build order is driven by component dependencies. Each level requires the previous to be complete.

```
Level 1: Foundation (no dependencies on new code)
  1a. WhatsApp Cloud API adapter (sendText, sendMedia, detect, normalize)
  1b. Template types + broadcast types
  1c. GET webhook verification in receive-message
  1d. Hardening: type safety cleanup, media URL validation

Level 2: Template Management (depends on 1a, 1b)
  2a. template_messages migration
  2b. template.service.ts (CRUD, Meta API submission)
  2c. manage-templates/ Edge Function
  2d. sync-template-status/ cron
  2e. sendTemplate() method on WhatsApp Cloud adapter
  2f. Hardening: RLS enforcement, rate limiting

Level 3: Broadcast System (depends on 2a-2e)
  3a. broadcast_tables migration + contact_opt_out migration
  3b. broadcast.service.ts (job management, batch claiming)
  3c. send-broadcast/ Edge Function
  3d. process-broadcast-batch/ cron
  3e. Status webhook tracking (delivery/read updates to broadcast_recipients)
  3f. Hardening: N+1 query optimization, error handling improvement

Level 4: Integration + Polish (depends on all above)
  4a. send_template tool in orchestrator tool-registry (for journey use)
  4b. Instagram adapter hardening + production testing
  4c. Provider detection confidence scoring
  4d. Comprehensive integration tests
```

**Level 1** can be split into parallel tracks: the adapter work (1a, 1c) and the hardening work (1d) are independent. This is important -- hardening can happen alongside feature development without blocking it.

**Level 2 depends on Level 1** because template submission requires the WhatsApp Cloud API adapter's HTTP layer and credentials structure to be in place.

**Level 3 depends on Level 2** because broadcasts require approved templates. Building the broadcast system before template management is complete means you can't test end-to-end.

**Level 4** is integration work that ties everything together. The `send_template` orchestrator tool depends on both the adapter's `sendTemplate()` method and the template service.

## Hardening Integration

Hardening items from the concerns list fit alongside feature development:

| Hardening Item | When to Do It | Rationale |
|----------------|---------------|-----------|
| Type safety cleanup (`any` casts) | Level 1 | Low risk, high value; do before adding more code |
| Media URL validation (SSRF) | Level 1 | Security fix, small scope, no feature dependency |
| RLS enforcement | Level 2 | Aligns with template tables needing proper RLS from day one |
| Rate limiting | Level 2 | Templates + broadcasts introduce new abuse vectors |
| N+1 query optimization | Level 3 | Broadcast status tracking adds more queries; optimize before load |
| Error handling (Result pattern) | Level 3 | Apply to new services; retrofit to existing gradually |
| Provider detection confidence | Level 4 | Adding Cloud API increases collision risk; fix after adapter is stable |

## Scalability Considerations

| Concern | At 100 contacts | At 10K contacts | At 100K contacts |
|---------|-----------------|-----------------|-------------------|
| Broadcast send time | <1 min (2 batches) | ~4 min (200 batches at 50/batch, 1s delay) | ~35 min (2000 batches) |
| broadcast_recipients table | Trivial | Manageable (10K rows/job) | Needs partition by job_id or archive policy |
| Meta rate limit (80 msg/sec) | No concern | ~125 sec to send all | ~20 min at max rate; batch_delay_ms handles this |
| Template sync cron load | Negligible | ~50 templates to check | ~500 templates; paginate Meta API response |
| Status webhook volume | Low | 10K status updates/broadcast | 100K+ webhooks; need efficient meta_message_id lookup |

**Scaling recommendation:** For 100K+ broadcasts, implement:
1. Partitioned broadcast_recipients by broadcast_job_id (or monthly partition)
2. Dedicated status webhook handler (separate from conversational messages)
3. Redis-based send rate tracking to stay under Meta's 80 msg/sec limit

## Sources

- WhatsApp Cloud API Messages Reference: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages/
- WhatsApp Cloud API Webhook Setup: https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks/
- WhatsApp Template Sending Guide: https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-message-templates/
- WhatsApp Messaging Limits: https://developers.facebook.com/docs/whatsapp/messaging-limits/
- Meta Graph API v21.0 (current stable version)
- Existing codebase analysis: providers/types.ts, providers/registry.ts, providers/index.ts, providers/adapters/instagram.adapter.ts
- Existing memory files: whatsapp-cloud-api.md, instagram-api.md (verified against current codebase 2026-03-24)

---

*Architecture analysis: 2026-03-24*
