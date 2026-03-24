# Feature Research

**Domain:** Multi-channel AI agent platform -- Official Meta APIs + broadcast/template messaging + codebase hardening
**Researched:** 2026-03-24
**Confidence:** HIGH (WhatsApp Cloud API, security patterns), MEDIUM (Instagram Messaging specifics, broadcast at scale)

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features that are non-negotiable for this milestone. Without them, the platform cannot credibly claim "official Meta API support" or "broadcast messaging."

#### A. WhatsApp Cloud API Adapter

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Cloud API webhook verification** (GET challenge/response) | Meta requires it to register webhooks; no verification = no webhooks | LOW | Separate from existing POST receive-message flow. Must respond to GET with `hub.challenge`. Needs valid TLS cert (Supabase provides this). |
| **Webhook signature validation** (HMAC-SHA256) | Meta signs all webhook payloads. Required for production security. Without it, anyone can POST fake messages. | LOW | Check `X-Hub-Signature-256` header against app secret using Web Crypto API. Same for WhatsApp + Instagram. |
| **Inbound message normalization** (text, image, audio, video, document, sticker, location, contacts, reactions) | Parity with existing providers; users expect all message types to work | MEDIUM | Cloud API uses media IDs (not URLs). Must call `GET /{media-id}` to get temporary download URL, then fetch binary. URLs expire in ~24-48h. |
| **Outbound text + media sending** | Core functionality -- agent must be able to reply | MEDIUM | POST to `/{phone-number-id}/messages`. Media must be uploaded first via `/{phone-number-id}/media` or sent by URL. |
| **Message status webhooks** (sent, delivered, read, failed) | Cloud API sends these by default; must handle without crashing. Status updates arrive on same webhook endpoint as messages. | LOW | `normalize()` should return null for status updates (existing pattern). Log delivery/read status for future analytics. |
| **Mark as read** (send read receipts) | Users see blue checkmarks; standard for official WhatsApp | LOW | POST `/{phone-number-id}/messages` with `messaging_product: "whatsapp"`, `status: "read"`, `message_id`. |
| **Template message sending** | Cannot initiate conversations without templates (24h rule). This is THE reason businesses want Cloud API. | MEDIUM | POST with `type: "template"`, template `name`, `language`, `components` (header params, body params, button params). |
| **24-hour service window enforcement** | Cloud API rejects freeform messages outside window. System must know when to use templates vs freeform. | MEDIUM | Track last inbound message timestamp per contact+channel. If >24h since last customer message, require template. Journey system must check this before sending. |

#### B. Instagram Messaging API (Production-Ready)

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Webhook verification** (GET challenge/response) | Same Meta pattern as WhatsApp Cloud API. Instagram adapter exists but verification not confirmed working. | LOW | Identical flow to WhatsApp Cloud API verification. Shared implementation. |
| **Story mention handling** | Users who mention the business in Stories trigger a webhook. Common automation entry point. | MEDIUM | Webhook event type `story_mention`. Contains story URL. Can auto-reply with DM. |
| **Story reply handling** | Users replying to business stories land in DMs. Must be handled. | LOW | Arrives as regular message with `reply_to` containing story reference. Partially handled by adapter already. |
| **Ice breakers** (predefined quick-start questions) | Standard Instagram DM feature. FAQ-style questions appear when user opens DM first time. | LOW | Configured via Graph API on the Instagram page. One-time setup, not runtime. Up to 4 questions. |
| **24-hour + 7-day window rules** | Instagram allows bots for 24h after user message. Human agents get 7-day extension with `HUMAN_AGENT` tag. Automated messages outside window are rejected. | MEDIUM | Must track window per conversation. Human agent tag extends to 7 days. System must differentiate bot vs human messages. |
| **Rate limit handling** (200 calls/hour in 2026) | Instagram slashed API limits from 5000 to 200/hour. Must queue and throttle. | HIGH | Critical constraint. Need queue-based sending with rate tracking. Affects all Instagram operations. |

#### C. Template Management System

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Template CRUD via Meta Business Management API** | Businesses need to create templates without going to Meta Business Manager | MEDIUM | POST/GET/DELETE to `/{waba-id}/message_templates`. Requires `whatsapp_business_management` permission on system user token. |
| **Template component builder** (header, body, footer, buttons) | Templates have structured components: HEADER (text/image/video/document), BODY (text with `{{1}}` variables), FOOTER (text), BUTTONS (quick_reply, url, phone_number) | MEDIUM | Store component structure in DB. Map to Meta API format on submission. Validate before sending to Meta to prevent rejection. |
| **Template category selection** (utility, marketing, authentication) | Required by Meta. Wrong category = rejection or reclassification penalty (since April 2025). | LOW | Expose in API. Validate category matches content guidelines. Warn if marketing template lacks opt-in context. |
| **Template language support** | Templates are per-language. Same template can exist in multiple languages. | LOW | Store language code. Meta API requires `language` on create and on send. |
| **Template approval status tracking** | After submission, Meta reviews (minutes to 48h). Must track status changes. | MEDIUM | Meta sends `message_template_status_update` webhook. Statuses: PENDING, APPROVED, REJECTED, PAUSED, DISABLED. Store in DB, update on webhook. |
| **Template variable mapping** (contact fields to `{{1}}`, `{{2}}`) | When sending, variables must be filled with actual data. Map placeholders to contact/deal/memory fields. | MEDIUM | Similar to existing journey variable resolution (`{{contact.name}}`). Create mapping layer: template variable index -> data source field. |
| **Local template storage** (cache approved templates) | Avoid hitting Meta API for every send. Store approved templates locally with sync. | LOW | Table: `message_templates` with business_id, waba_id, name, language, category, components, status, meta_id. Sync on status webhook. |

#### D. Broadcast System

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Contact list/segment selection** | Must select who receives the broadcast. Filter by tags, pipeline stage, custom fields. | MEDIUM | Query contacts by business_id + filters (tags, lifecycle_stage, last_activity). Return count before sending. |
| **Approved template selection for broadcast** | Can only broadcast with APPROVED templates. | LOW | Filter local template cache for status=APPROVED. |
| **Batch sending with rate control** | WhatsApp Cloud API: 80 msg/sec (but messaging tier limits unique contacts/24h). Must respect both. | HIGH | Queue-based architecture. Track unique contacts messaged in rolling 24h window against tier limit (starts at 1000). Batch sends with configurable concurrency. |
| **Broadcast status tracking** (queued, sending, sent, delivered, failed) | Business needs to know broadcast progress and results. | MEDIUM | Broadcast record with: total, sent, delivered, read, failed counts. Update via status webhooks. |
| **Opt-out / unsubscribe handling** | Meta requires businesses to respect opt-out. Users who block = negative quality signal. | MEDIUM | Track opt-out per contact+channel. Exclude from future broadcasts. Process "stop" keyword messages. |

#### E. Security Hardening (P1 Concerns from CONCERNS.md)

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Rate limiting on API endpoints** | No rate limiting = DDoS vector, cost explosion from loop bugs, abuse | MEDIUM | Upstash Redis-based. Supabase has official example pattern. Limits: per-IP (100/min), per-business (1000/min). Return 429. Note: Supabase bills per invocation even if rate-limited, but stops expensive downstream work (LLM calls). |
| **Media URL validation (SSRF prevention)** | Fetching arbitrary URLs from webhook payloads is a known SSRF risk. Serverless functions with broad permissions are prime targets. SSRF attacks up 452% per industry reports. | LOW | Allowlist provider media domains. Enforce HTTPS only. Validate URL scheme/host before fetch. Add max file size check (Content-Length header) and timeout (AbortController, 30s). |
| **Type safety cleanup** (remove `any` casts in orchestrator) | Production reliability. Silent failures when DB schema changes. Core execution path has zero compile-time safety. | HIGH | 15+ `any` casts across orchestrator files. Extract LangChain types into proper interfaces. Replace with `Record<string, unknown>` + type guards. Remove blanket `deno-lint-ignore-file`. |
| **Credential validation with Zod schemas** | Typo in credential field name silently returns undefined, causing auth failures with no clear error. Adding Cloud API credentials adds another failure mode. | LOW | Create Zod schema per provider. Validate on load with `.parse()`. Already have Zod in the project (tool-registry uses it). |

#### F. Quality Hardening (P2 Concerns from CONCERNS.md)

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Result pattern for error recovery** (replace null returns) | 30+ `return null` in critical paths. Orchestrator never knows WHY media processing or context loading failed. | HIGH | Create `Result<T, E>` type. Return structured errors from all fallible operations. Let orchestrator decide: retry, fallback, or error message. Can be incremental. |
| **N+1 query optimization in context loading** | 6+ DB round trips per orchestrator invocation. 600-3000ms overhead. Scales poorly with concurrent agents. | MEDIUM | Consolidate into 2-3 queries with JOINs. Supabase `select()` supports nested relations. Some queries can use `Promise.all()`. |
| **Provider detection confidence scoring** | Two providers with similar payloads = wrong adapter = wrong channel ID = data corruption. Adding 5th provider increases collision risk. | MEDIUM | Change `detect()` from `boolean` to `{ matched: boolean; confidence: number }`. Registry picks highest. Add collision tests. |
| **Checkpoint cleanup transactional** | 3 sequential DELETEs without transaction guarantee. Partial cleanup = broken state. | LOW | Single RPC function wrapping all 3 DELETEs in a PostgreSQL transaction. |
| **Message history pagination** | No LIMIT on message query. 1000+ message sessions load everything into memory. Token cost explodes. | LOW | Add `.limit(memory_window || 20)`. Hard cap at 50. |

---

### Differentiators (Competitive Advantage)

Features that go beyond table stakes and create real value over competitors.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Unified multi-provider orchestration** | Same AI agent works across WhatsApp (3 unofficial + 1 official) + Instagram. No other platform lets you mix official and unofficial providers per-business. Businesses can migrate gradually from unofficial to official. | LOW (already built) | Existing adapter pattern. Cloud API is just one more adapter. Business chooses provider per integration row. |
| **Template-aware journey system** | Journey steps auto-detect if contact is inside 24h window. Inside window = freeform. Outside window = picks matching approved template. No manual intervention needed from business. | HIGH | Requires: window tracking + template matching + variable resolution integration. Massively reduces operational burden for businesses. |
| **Quality rating monitoring + auto-throttle** | Track WhatsApp quality rating per number. Auto-pause broadcasts if rating drops to Yellow. Prevent account suspension proactively. | MEDIUM | Poll quality rating via Business Management API. Store per phone number. Alert business on degradation. Auto-reduce send rate. |
| **Broadcast analytics with delivery funnel** | Show: sent -> delivered -> read -> clicked (for URL buttons) -> replied. Most platforms only show sent/delivered. | MEDIUM | Aggregate status webhooks per broadcast. Track button click callbacks. Build funnel metrics per broadcast. |
| **Cross-channel contact unification** | Same contact on WhatsApp and Instagram unified via `contact_identifiers`. Agent has full context regardless of which channel customer uses. | LOW (already built) | Existing `contact_identifiers` table handles multi-channel lookup. Cloud API and Instagram both feed into same contact record. |
| **LLM graceful degradation** | If primary LLM provider is down, fall back to Groq free tier or canned responses. Users never see raw errors. Preserves SLA. | MEDIUM | Catch LLM errors in orchestrator. Fallback chain: primary -> secondary -> canned "I'm having issues" message. Queue for retry when provider recovers. |

---

### Anti-Features (Deliberately NOT Building)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| **Full Meta Business Manager clone UI** | "Manage everything in one place" | Massive scope (hundreds of screens). Meta already has Business Manager. Maintaining parity is impossible and unnecessary. | Expose template CRUD via API. Businesses use Meta Business Manager for advanced features (analytics, insights, ad integration). |
| **WhatsApp Flows** (in-chat forms) | "We want interactive forms inside WhatsApp" | Complex Meta-specific feature with its own SDK, encryption requirements, and data handling. Separate product domain entirely. | Use agent conversation flow (LangChain) to collect data step-by-step via natural language. More flexible than rigid forms, and already built. |
| **Marketing Messages Lite API (MM Lite)** | "Meta's AI-optimized marketing delivery" | Separate API from Cloud API with different auth, billing, rate limits. Launched April 2025 but adoption is early. Adds significant complexity for uncertain benefit. | Use standard Cloud API template broadcasts. Evaluate MM Lite in a future milestone when the API matures and adoption data is available. |
| **Click-to-WhatsApp/Instagram ad integration** | "Start conversations from ads" | Requires Meta Ads Manager integration, ad account linking, attribution tracking. Different product domain. | Support the 72h extended window when user arrives via ad (detect via referral parameter in webhook). Full ad integration is a separate milestone. |
| **Instagram broadcast messaging** | "Send broadcasts to Instagram followers" | Instagram API caps at 200 calls/hour (down from 5000 in 2026). Cannot meaningfully broadcast at any scale. Also no template system like WhatsApp. | Instagram is for reactive conversations (user initiates). Use WhatsApp for proactive broadcasts. |
| **Real-time webhook retry queue** | "Guarantee zero message loss from Meta webhooks" | Meta already retries webhooks for up to 7 days with decreasing frequency. Building a parallel retry system adds complexity for zero added reliability. | Return 200 quickly from webhook handler. Process async. Trust Meta's built-in retry mechanism. Add idempotency key (message ID) to prevent duplicate processing. |
| **Audit logging system** | "Track who accessed what for compliance" | HIGH effort: new table, write-path changes across all services, viewer UI, retention policy. Important but doesn't block this milestone. | Mark as future milestone. Existing structured logging with business_id context covers debugging needs. |
| **Full RLS enforcement** | "Database-level multi-tenant isolation" | Requires significant migration: create user-scoped Supabase clients, test ALL queries with RLS enabled, handle edge cases where service role is required. Risk of breaking production for all existing clients. | Strengthen business_id checks in application code (add to every query). Plan full RLS migration as dedicated future milestone with thorough testing AFTER operator/team system is built (which introduces Supabase Auth users). |
| **WhatsApp Business API on-premises** | "Some clients want on-prem" | Officially deprecated and sunset by Meta in October 2025. Dead technology. | Cloud API is the only supported architecture going forward. |
| **Token refresh automation** | "Auto-refresh Meta API tokens" | System User tokens are non-expiring. Adding refresh logic adds complexity for zero benefit. | Use System User Access Tokens exclusively. Document this as a setup requirement. |

---

## Feature Dependencies

```
[Meta Webhook Verification Endpoint (GET)]
    |-- required by --> [WhatsApp Cloud API Adapter]
    |-- required by --> [Instagram Adapter Production-Ready]

[Webhook Signature Validation (HMAC-SHA256)]
    |-- required by --> [Production deployment of either Meta API]

[SSRF Prevention (URL validation)]
    |-- should precede --> [Cloud API Media Download (media ID -> URL -> binary)]
    |-- should precede --> [Instagram Media Processing]

[Credential Validation (Zod)]
    |-- should precede --> [Cloud API Adapter] (prevent silent auth failures with new credential type)

[Provider Detection Confidence]
    |-- should precede --> [Cloud API Adapter registration] (5th provider increases collision risk)

[WhatsApp Cloud API Adapter]
    |-- enables --> [Template Message Sending]
    |                   |-- requires --> [Template Storage (DB table)]
    |                   |-- requires --> [Template CRUD via Business Management API]
    |                   |                   |-- requires --> [Meta System User Token with permissions]
    |                   |-- requires --> [Template Approval Status Tracking]
    |                   |-- enables --> [Broadcast System]
    |                   |                   |-- requires --> [Contact Segment Selection]
    |                   |                   |-- requires --> [Batch Queue with Rate Control]
    |                   |                   |-- requires --> [24h Window Tracking]
    |                   |                   |-- requires --> [Messaging Tier Tracking]
    |                   |-- enables --> [Template-Aware Journey System]
    |                                       |-- requires --> [24h Window Tracking]
    |                                       |-- requires --> [Template Variable Mapping]

[Rate Limiting]
    |-- requires --> [Upstash Redis] (already in use for message buffer)
    |-- independent of other features, should be EARLY

[Type Safety Cleanup]
    |-- independent, but best done BEFORE adding new orchestrator features

[Result Pattern Migration]
    |-- independent, but BEFORE adding new error-prone paths (media download, API calls)

[N+1 Query Fix]
    |-- independent, reduces latency for all features
```

### Dependency Notes

- **Meta Webhook Verification is shared**: Both WhatsApp Cloud API and Instagram use identical GET challenge/response verification. Build once, use for both channels.
- **SSRF prevention before Cloud API Media**: Cloud API introduces a new media download path (media ID -> temporary URL -> fetch binary). URL validation must be in place first because these URLs come from Meta's CDN but are still external fetches.
- **Credential Validation before 5th provider**: Adding WhatsApp Cloud API credentials (accessToken, phoneNumberId, businessAccountId) is a new credential shape. Zod validation prevents silent failures on field name typos.
- **Provider Detection before 5th provider**: Adding WhatsApp Cloud API as the 5th provider increases collision risk. Confidence scoring prevents misdetection.
- **Type Safety before new features**: Adding new code on top of `any`-typed foundations compounds the problem. Clean up incrementally.
- **24h Window Tracking is reused**: Both template sending (must use template outside window) and journey system (must pick template vs freeform) need this same data.
- **Rate Limiting is independent and high-value**: Can be implemented at any point. Should be early because it protects against cost issues during development and testing.
- **Template Storage before Template Sending**: Cannot send templates without knowing which are approved. Must have local cache synced with Meta.
- **Template CRUD before Broadcast**: Broadcast requires pre-approved templates. Need the full lifecycle (create -> submit -> approve -> send) working first.

---

## MVP Definition

### Launch With (v1 -- This Milestone Core)

- [ ] **Rate limiting on endpoints** -- protects against cost during development, security baseline
- [ ] **SSRF prevention** (URL allowlist + validation) -- must precede new media download paths
- [ ] **Credential validation** (Zod schemas per provider) -- prevents silent auth failures
- [ ] **Provider detection confidence scoring** -- prevents collision with 5th provider
- [ ] **Meta webhook verification endpoint** (shared WhatsApp + Instagram) -- required for both official APIs
- [ ] **Webhook signature validation** (HMAC-SHA256) -- required for production security
- [ ] **WhatsApp Cloud API adapter** (send/receive text + media) -- core value proposition of this milestone
- [ ] **Template local storage + Meta sync** (DB table + status webhook) -- required for template sending
- [ ] **Template CRUD via Business Management API** (create, list, delete) -- businesses need self-service
- [ ] **Template message sending** (fill variables, send to contact) -- THE feature businesses want
- [ ] **24-hour service window tracking** (per contact+channel) -- required by Meta policy, enforced by API
- [ ] **Basic broadcast** (select contacts by tag, send approved template, track status) -- primary business use case

### Add After Validation (v1.x)

- [ ] **Instagram production hardening** -- when a paying client needs Instagram DM automation
- [ ] **Template-aware journey system** -- when businesses start using journeys with Cloud API
- [ ] **Quality rating monitoring + auto-throttle** -- when broadcast volume is high enough to risk quality drops
- [ ] **Broadcast delivery funnel analytics** -- when businesses ask "how did my broadcast perform?"
- [ ] **Type safety cleanup** (orchestrator `any` removal) -- ongoing, incremental file-by-file
- [ ] **Result pattern migration** (replace null returns) -- ongoing, incremental function-by-function
- [ ] **N+1 query optimization** -- when latency becomes a reported issue or concurrent agents increase
- [ ] **LLM graceful degradation** -- when uptime SLA is formalized with clients

### Future Consideration (v2+)

- [ ] **Message history pagination + summarization** -- when long sessions cause token cost issues
- [ ] **Checkpoint cleanup transactional** (RPC) -- low effort but also low urgency
- [ ] **Checkpoint archival policy** -- when checkpoint tables approach 10GB+
- [ ] **Marketing Messages Lite API (MM Lite)** -- when Meta's optimization API matures
- [ ] **WhatsApp Flows** -- when there is a specific client use case requiring in-chat forms
- [ ] **Full RLS enforcement** -- when operator/team system is built (requires Supabase Auth users)
- [ ] **Audit logging system** -- when compliance requirements are formalized

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Rate limiting | HIGH | MEDIUM | P1 |
| SSRF prevention | HIGH | LOW | P1 |
| Credential validation (Zod) | MEDIUM | LOW | P1 |
| Provider detection confidence | MEDIUM | MEDIUM | P1 |
| Meta webhook verification | HIGH | LOW | P1 |
| Webhook signature validation | HIGH | LOW | P1 |
| WhatsApp Cloud API adapter | HIGH | MEDIUM | P1 |
| Template local storage + sync | HIGH | LOW | P1 |
| Template CRUD (Business Mgmt API) | HIGH | MEDIUM | P1 |
| Template message sending | HIGH | MEDIUM | P1 |
| 24h window tracking | HIGH | MEDIUM | P1 |
| Basic broadcast system | HIGH | HIGH | P1 |
| Instagram production-ready | MEDIUM | MEDIUM | P2 |
| Template-aware journeys | HIGH | HIGH | P2 |
| Quality rating monitoring | MEDIUM | MEDIUM | P2 |
| Broadcast analytics | MEDIUM | MEDIUM | P2 |
| Type safety cleanup | MEDIUM | HIGH | P2 |
| Result pattern migration | MEDIUM | HIGH | P2 |
| N+1 query optimization | MEDIUM | MEDIUM | P2 |
| LLM graceful degradation | MEDIUM | MEDIUM | P2 |
| Message history pagination | LOW | LOW | P3 |
| Checkpoint transactional cleanup | LOW | LOW | P3 |

**Priority key:**
- P1: Must have for this milestone launch
- P2: Should have, add when possible within milestone or immediately after
- P3: Nice to have, future consideration

---

## Key Platform Constraints to Design Around

### WhatsApp Cloud API Pricing (July 2025 change)
- **Per-template-message billing** (replaced conversation-based pricing)
- Utility templates within 24h service window: FREE
- Marketing templates: charged per delivery, varies by country
- Authentication templates: charged per delivery
- Service/freeform messages within 24h window: FREE
- Implication: businesses should prefer utility templates within window (free) over marketing templates (paid)

### WhatsApp Messaging Tiers (October 2025 change)
- Tier 1: 1,000 unique contacts/24h (default for all new businesses)
- Tier 2: 10,000 unique contacts/24h
- Tier 3: 100,000 unique contacts/24h
- Tier 4: Unlimited
- Limits now per business portfolio (not per phone number)
- Auto-upgrade: if you message >50% of tier limit in 7 days with Medium+ quality
- Auto-downgrade: if quality rating is Flagged for 7+ days
- Implication: broadcast system MUST track unique contacts in rolling 24h window

### WhatsApp Quality Rating
- Green (High): No restrictions
- Yellow (Medium): Watch zone, may downgrade tier
- Red (Low): Severe limits, possible account suspension
- Based on: user blocks, reports, message engagement over 7 days
- Template-level: individual templates can be PAUSED by Meta if they receive negative feedback
- Implication: monitor quality proactively, auto-throttle broadcasts on degradation

### Instagram API Rate Limits (2026)
- 200 API calls/hour (reduced from 5,000 -- 96% reduction)
- 200 automated DMs/hour
- Makes Instagram broadcasts impractical at any scale
- Implication: Instagram is reactive-only (user initiates), queue all sends with rate awareness

### Meta Template Approval
- Categories: UTILITY, MARKETING, AUTHENTICATION
- Review: automated, usually minutes, up to 48h for complex templates
- Statuses: PENDING -> APPROVED / REJECTED, then potentially PAUSED / DISABLED post-approval
- Meta actively reclassifies miscategorized templates since June 2024
- Penalties for template misuse since April 2025
- Implication: validate category before submission, warn businesses about miscategorization risk

### 24-Hour Messaging Windows
- WhatsApp: 24h from last customer message. Outside = templates only.
- Instagram: 24h for bots. 7 days with HUMAN_AGENT tag (human-only, no automation).
- WhatsApp Click-to-Ad: 72h extended window when user arrives via Facebook/Instagram ad.
- Implication: system must track last_inbound_at per contact+channel to enforce windows

---

## Competitor Feature Analysis

| Feature | Twilio (WhatsApp BSP) | Respond.io | WATI | Our Approach |
|---------|----------------------|------------|------|--------------|
| Template CRUD | Full via API | UI + API | UI only | API-first, no UI this milestone |
| Broadcast | Built-in with segments | Visual builder | Visual builder | API-driven, tag-based segments |
| Multi-provider support | WhatsApp only (official) | Multi-channel | WhatsApp only | 4 WhatsApp providers + Instagram (unique differentiator) |
| AI agents | No built-in AI | Basic chatbot builder | Basic chatbot builder | Full LangChain ReAct agents with tools, memory, journeys (strong differentiator) |
| Template approval tracking | Via API callbacks | UI dashboard | UI dashboard | Webhook + DB sync, API queryable |
| 24h window handling | Manual / implicit | Auto-detect | Auto-detect | Auto-detect + journey integration (unique) |
| Quality monitoring | Via Meta dashboard only | Basic alerts | Basic alerts | API-queryable + auto-throttle (planned, unique) |
| Pricing model | Per-message markup | Monthly SaaS | Monthly SaaS | Platform fee (no per-message markup) |

---

## Sources

- [WhatsApp Cloud API Setup & Cost Guide 2026 - Chatarmin](https://chatarmin.com/en/blog/whatsapp-cloudapi)
- [WhatsApp Template Compliance & Approvals - MessageBlink](https://www.messageblink.com/whatsapp-template-compliance-waba-approvals/)
- [WhatsApp Template Categories Guide 2025 - Sanuker](https://sanuker.com/guideline-to-whatsapp-template-message-categories/)
- [WhatsApp API Message Template Category Update July 2025 - YCloud](https://www.ycloud.com/blog/whatsapp-api-message-template-category-guidelines-update/)
- [WhatsApp Messaging Limits - Meta for Developers](https://developers.facebook.com/docs/whatsapp/messaging-limits/)
- [WhatsApp API Rate Limits Scaling Guide 2025 - WASenderApi](https://wasenderapi.com/blog/whatsapp-api-rate-limits-explained-how-to-scale-messaging-safely-in-2025)
- [WhatsApp Messaging Limits & Quality Ratings 2025 - PickyAssist](https://pickyassist.com/blog/whatsapps-messaging-limits-quality-ratings-on-2025/)
- [WhatsApp Messaging Limit Updates Oct 2025 - Wati](https://support.wati.io/en/articles/12458014-messaging-limit-updates-effective-oct-7-2025)
- [WhatsApp Template Compliance - Infobip](https://www.infobip.com/docs/whatsapp/compliance/template-compliance)
- [WhatsApp Business API Pricing Update July 2025 - YCloud](https://www.ycloud.com/blog/whatsapp-api-pricing-update)
- [WhatsApp Broadcast Guide 2025 - Interakt](https://www.interakt.shop/interakt-academy/whatsapp-broadcasts-everything-you-need-to-know/)
- [WhatsApp Broadcast Without Getting Blocked - AiSensy](https://m.aisensy.com/blog/whatsapp-broadcasting-official-guide/)
- [WhatsApp Cloud API Webhooks Setup - Meta for Developers](https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks/)
- [WhatsApp Business Management API Templates - Meta for Developers](https://developers.facebook.com/docs/whatsapp/business-management-api/message-templates/)
- [Sending Template Messages - Meta for Developers](https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-message-templates/)
- [Instagram Graph API Developer Guide 2026 - Elfsight](https://elfsight.com/blog/instagram-graph-api-complete-developer-guide-for-2026/)
- [Instagram DM API Automation Guide - Bot.Space](https://www.bot.space/blog/the-instagram-dm-api-your-ultimate-guide-to-automation-sales-and-customer-loyalty-svpt5)
- [Instagram API Rate Limits 200 DMs/Hour 2026 - CreatorFlow](https://creatorflow.so/blog/instagram-api-rate-limits-explained/)
- [Instagram DM Automation Rules 2026 - SpurNow](https://www.spurnow.com/en/blogs/instagram-dm-automation-rules)
- [Instagram Ice Breakers - Meta for Developers](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api/ice-breakers/)
- [Human Agent Tag Instagram/Messenger - Chatwoot](https://www.chatwoot.com/hc/user-guide/articles/1745225158-what-is-human-agent-tag-in-instagram-messenger-channel)
- [Supabase Rate Limiting Edge Functions - Supabase Docs](https://supabase.com/docs/guides/functions/examples/rate-limiting)
- [Upstash Redis Rate Limit Example - GitHub](https://github.com/supabase/supabase/tree/master/examples/edge-functions/supabase/functions/upstash-redis-ratelimit)
- [Multi-Tenant Security Cheat Sheet - OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
- [PostgreSQL RLS for Multi-Tenant SaaS 2026 - TechBuddies](https://www.techbuddies.io/2026/02/04/how-to-implement-postgresql-row-level-security-for-multi-tenant-saas-2/)
- [SSRF Prevention 2025 - Ghost Security](https://ghostsecurity.com/blog/how-to-prevent-ssrf-attacks-in-2025)
- [Serverless Security Risks SSRF 2026 - Qualys](https://blog.qualys.com/product-tech/2026/01/15/serverless-security-risks-identity-ssrf-rce)
- [24h Messaging Window Rules - SMSMode](https://www.smsmode.com/en/whatsapp-business-api-customer-care-window-ou-templates-comment-les-utiliser/)
- [Messaging Windows Outside 24h/7d - Manychat](https://help.manychat.com/hc/en-us/articles/14281199732892-How-to-send-messages-outside-the-24-hour-and-7-day-windows-in-Messenger-and-Instagram)

---
*Feature research for: Exodus Agent System -- Official Meta APIs + Broadcast + Hardening*
*Researched: 2026-03-24*
