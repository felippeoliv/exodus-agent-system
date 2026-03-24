# Requirements: Exodus Official APIs & Hardening

**Defined:** 2026-03-24
**Core Value:** Businesses can reach customers through official Meta APIs with proactive broadcast capability

## v1 Requirements

### WhatsApp Cloud API Adapter

- [ ] **WAPI-01**: System handles Meta webhook verification (GET challenge/response) for WhatsApp Cloud API
- [ ] **WAPI-02**: System validates webhook signatures (HMAC-SHA256) on all incoming Cloud API payloads
- [ ] **WAPI-03**: System normalizes inbound Cloud API messages (text, image, audio, video, document, location, contacts, reactions) to standard internal format
- [ ] **WAPI-04**: System sends outbound text and media messages via Cloud API (POST /{phone-number-id}/messages)
- [ ] **WAPI-05**: System handles Cloud API media download (2-step: media ID → temporary URL → binary fetch within 5-min expiry)
- [ ] **WAPI-06**: System processes message status webhooks (sent, delivered, read, failed) without errors
- [ ] **WAPI-07**: System sends read receipts (mark as read) via Cloud API
- [ ] **WAPI-08**: System tracks 24-hour service window per contact+channel (last inbound message timestamp)
- [ ] **WAPI-09**: System enforces 24h window: freeform inside window, template-only outside window
- [ ] **WAPI-10**: Cloud API adapter registered in provider registry, selectable per business integration

### Instagram Messaging API (Production-Ready)

- [ ] **IGDM-01**: Instagram adapter handles Meta webhook verification (shared pattern with Cloud API)
- [ ] **IGDM-02**: Instagram adapter validates webhook signatures (HMAC-SHA256)
- [ ] **IGDM-03**: Instagram adapter handles story mention webhooks (auto-capture as conversation trigger)
- [ ] **IGDM-04**: Instagram adapter handles story reply messages
- [ ] **IGDM-05**: Instagram adapter enforces 24h bot window + 7-day HUMAN_AGENT extension
- [ ] **IGDM-06**: Instagram adapter implements rate limiting (200 calls/hour cap with queue)
- [ ] **IGDM-07**: Instagram adapter is tested end-to-end and deployed to production

### Template Management

- [ ] **TMPL-01**: System stores templates locally (message_templates table: business_id, waba_id, name, language, category, components, status, meta_id)
- [ ] **TMPL-02**: System creates templates via Meta Business Management API (POST /{waba-id}/message_templates)
- [ ] **TMPL-03**: System supports template components: HEADER (text/image/video/doc), BODY (text with {{N}} variables), FOOTER, BUTTONS (quick_reply, url, phone)
- [ ] **TMPL-04**: System enforces correct template category selection (UTILITY, MARKETING, AUTHENTICATION)
- [ ] **TMPL-05**: System supports template language variants (same template, multiple languages)
- [ ] **TMPL-06**: System tracks template approval status via Meta webhooks (PENDING → APPROVED/REJECTED/PAUSED/DISABLED)
- [ ] **TMPL-07**: System can delete templates via Meta API
- [ ] **TMPL-08**: System maps template variables to contact/deal/memory fields ({{1}} → contact.name, etc.)
- [ ] **TMPL-09**: System sends template messages through Cloud API with resolved variables

### Broadcast System

- [ ] **BCST-01**: System selects broadcast recipients by filters (tags, lifecycle_stage, pipeline stage, custom queries)
- [ ] **BCST-02**: System creates broadcast jobs with selected template + recipient list
- [ ] **BCST-03**: System batch-sends broadcasts with rate control (respecting 80 msg/sec and messaging tier limits)
- [ ] **BCST-04**: System tracks broadcast status per recipient (queued, sent, delivered, read, failed)
- [ ] **BCST-05**: System tracks broadcast aggregate metrics (total, sent, delivered, read, failed counts)
- [ ] **BCST-06**: System respects opt-out contacts (exclude from broadcasts, process "stop" keyword)
- [ ] **BCST-07**: System uses cron-based batch processor (process-broadcast-batch) — NOT through LangChain orchestrator

### Security Hardening

- [ ] **SECR-01**: Rate limiting on all API endpoints (per-IP: 100/min, per-business: 1000/min) via Upstash Redis
- [ ] **SECR-02**: Media URL validation with domain allowlist, HTTPS-only, max file size, timeout (SSRF prevention)
- [ ] **SECR-03**: Credential validation with Zod schemas per provider (parse on load, clear error on missing fields)
- [ ] **SECR-04**: Provider detection confidence scoring (detect() returns { matched, confidence }, registry picks highest)

### Quality Hardening

- [ ] **QUAL-01**: Remove `any` casts from orchestrator core (replace with proper interfaces + type guards)
- [ ] **QUAL-02**: N+1 query optimization in context loading (consolidate 6+ queries to 2-3 with JOINs / Promise.all)
- [ ] **QUAL-03**: Result pattern for error recovery (replace null returns with Result<T, E> in critical paths)
- [ ] **QUAL-04**: Checkpoint cleanup in single PostgreSQL transaction (replace 3 sequential DELETEs)
- [ ] **QUAL-05**: Message history pagination (LIMIT with memory_window, hard cap at 50)

## v2 Requirements

### Journey-Template Integration

- **JRNY-01**: Journey steps auto-detect 24h window status and choose freeform vs template
- **JRNY-02**: Journey template variable mapping integrated with existing {{contact.name}} resolution
- **JRNY-03**: Journey system warns when scheduled action will fall outside 24h window

### Broadcast Analytics

- **ANLT-01**: Delivery funnel per broadcast (sent → delivered → read → clicked → replied)
- **ANLT-02**: Quality rating monitoring per WhatsApp number (auto-throttle on Yellow)
- **ANLT-03**: Template performance analytics (delivery rate, read rate per template)

### Interactive Messages

- **INTM-01**: WhatsApp interactive messages (buttons, lists, product cards)
- **INTM-02**: WhatsApp Flows (in-chat forms) — evaluate complexity first

### BSUID Migration

- **BSUID-01**: Store Business Scoped User IDs when present in webhooks
- **BSUID-02**: Support BSUID as primary identifier when phone numbers deprecated (June 2026)

## Out of Scope

| Feature | Reason |
|---------|--------|
| Replace third-party providers | Existing clients depend on them; Cloud API is an additional option |
| Meta Business Manager clone UI | Massive scope; Meta already has one; expose API only |
| WhatsApp Flows (in-chat forms) | Separate SDK, encryption requirements; use agent conversation instead |
| Marketing Messages Lite API | Too new (April 2025), uncertain benefit; evaluate later |
| Click-to-WhatsApp ad integration | Different product domain; separate milestone |
| Instagram broadcast messaging | 200 calls/hour cap makes it impractical at any scale |
| Real-time webhook retry queue | Meta retries for 7 days automatically; add idempotency instead |
| Full RLS enforcement | Requires Supabase Auth users (operator/team system first) |
| Audit logging system | Important but doesn't block this milestone; future |
| Token refresh automation | System User tokens don't expire; zero benefit |
| On-premises WhatsApp API | Deprecated Oct 2025 by Meta |
| Frontend/dashboard UI | Backend/API only this milestone |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| WAPI-01 | TBD | Pending |
| WAPI-02 | TBD | Pending |
| WAPI-03 | TBD | Pending |
| WAPI-04 | TBD | Pending |
| WAPI-05 | TBD | Pending |
| WAPI-06 | TBD | Pending |
| WAPI-07 | TBD | Pending |
| WAPI-08 | TBD | Pending |
| WAPI-09 | TBD | Pending |
| WAPI-10 | TBD | Pending |
| IGDM-01 | TBD | Pending |
| IGDM-02 | TBD | Pending |
| IGDM-03 | TBD | Pending |
| IGDM-04 | TBD | Pending |
| IGDM-05 | TBD | Pending |
| IGDM-06 | TBD | Pending |
| IGDM-07 | TBD | Pending |
| TMPL-01 | TBD | Pending |
| TMPL-02 | TBD | Pending |
| TMPL-03 | TBD | Pending |
| TMPL-04 | TBD | Pending |
| TMPL-05 | TBD | Pending |
| TMPL-06 | TBD | Pending |
| TMPL-07 | TBD | Pending |
| TMPL-08 | TBD | Pending |
| TMPL-09 | TBD | Pending |
| BCST-01 | TBD | Pending |
| BCST-02 | TBD | Pending |
| BCST-03 | TBD | Pending |
| BCST-04 | TBD | Pending |
| BCST-05 | TBD | Pending |
| BCST-06 | TBD | Pending |
| BCST-07 | TBD | Pending |
| SECR-01 | TBD | Pending |
| SECR-02 | TBD | Pending |
| SECR-03 | TBD | Pending |
| SECR-04 | TBD | Pending |
| QUAL-01 | TBD | Pending |
| QUAL-02 | TBD | Pending |
| QUAL-03 | TBD | Pending |
| QUAL-04 | TBD | Pending |
| QUAL-05 | TBD | Pending |

**Coverage:**
- v1 requirements: 43 total
- Mapped to phases: 0
- Unmapped: 43 ⚠️ (pending roadmap creation)

---
*Requirements defined: 2026-03-24*
*Last updated: 2026-03-24 after initial definition*
