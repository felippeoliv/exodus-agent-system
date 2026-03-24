# Pitfalls Research

**Domain:** Meta Official APIs (WhatsApp Cloud API + Instagram Messaging API) integration + Broadcast system
**Researched:** 2026-03-24
**Confidence:** HIGH (official docs + multiple verified sources + 2026-current ecosystem data)

> Note: Codebase-level concerns (type safety, RLS, N+1 queries, checkpoint corruption, etc.) are documented in `.planning/codebase/CONCERNS.md` and not repeated here. This document focuses exclusively on **Meta API-specific** and **broadcast-specific** pitfalls.

## Critical Pitfalls

### Pitfall 1: Temporary Access Token in Production

**What goes wrong:**
The WhatsApp Cloud API test token from the Meta Developer Console expires in 23-24 hours. Teams wire it into credentials, it works in dev, then silently stops sending messages in production within a day. The system continues processing incoming messages (webhooks still arrive) but all outbound messages fail with auth errors. Because the existing provider pattern returns `SendResult { success: false }`, this can be logged but easily missed without alerting.

**Why it happens:**
The Meta Developer Console makes it trivially easy to copy the temporary token. The "Generate" button is front and center. Creating a System User permanent token requires navigating Business Manager > Business Settings > System Users, which is a separate, non-obvious flow. Teams grab the easy token first "to get it working" and forget to switch.

**How to avoid:**
1. The WhatsApp Cloud adapter's `parseCredentials()` method must validate that the token is a System User permanent token, not a temporary test token. Temporary tokens have a known format (start with `EAA` and are shorter).
2. Add a `token_type` field to the `WhatsAppCloudCredentials` interface: `"system_user" | "temporary"`.
3. Reject `temporary` tokens in production environment.
4. Document the System User token creation flow in the integration setup guide.

**Warning signs:**
- All sends fail ~24 hours after credential setup
- Error code 190 (OAuthException: "Invalid OAuth access token") from Graph API
- Webhook reception still works but sends fail

**Phase to address:**
WhatsApp Cloud API adapter phase (credential validation in `parseCredentials()`).

---

### Pitfall 2: Missing Webhook Signature Validation (X-Hub-Signature-256)

**What goes wrong:**
The WhatsApp Cloud API and Instagram Messaging API sign all webhook payloads with HMAC-SHA256 using the app's App Secret, sent in the `X-Hub-Signature-256` header. Without verifying this signature, the webhook endpoint accepts forged payloads. An attacker can inject fake messages, trigger the AI orchestrator, and potentially cause the system to send messages to real contacts based on fabricated input.

**Why it happens:**
The existing third-party providers (uazapi, z-api, evolution) do not use standardized signature verification -- they rely on obscure URLs and token-based auth. Teams carry this pattern forward when building the Cloud API adapter. Meta's webhook docs say "You don't have to validate the payload, but you should" -- the permissive language makes it feel optional.

**How to avoid:**
1. Implement signature validation as a **mandatory** step in the Cloud API and Instagram adapter `normalize()` method, before any payload processing.
2. The validation must use the **raw request body** (not re-serialized JSON). In Deno, this means reading `req.text()` first, validating, then parsing. If you parse JSON first and re-stringify, whitespace/ordering changes break the HMAC.
3. Store the App Secret in the `integrations` table credentials alongside the access token.
4. Return HTTP 403 on signature mismatch (not 200 -- returning 200 tells Meta the event was processed).

**Warning signs:**
- No `X-Hub-Signature-256` check in adapter code
- Using `req.json()` before signature check
- Signature validation that compares against re-serialized JSON instead of raw body

**Phase to address:**
WhatsApp Cloud API adapter phase and Instagram adapter hardening phase. Must be in the initial adapter implementation, not bolted on later.

---

### Pitfall 3: Webhook Verification Endpoint Conflicts with Message Processing

**What goes wrong:**
Meta's webhook setup requires a GET endpoint that responds with `hub.challenge`. But the existing `receive-message` Edge Function only handles POST. Adding GET support for verification introduces a permanent code path that must coexist with POST message processing. Teams often implement verification as a one-time thing, then remove it or break it during refactoring, which causes Meta to un-subscribe the webhook silently.

**Why it happens:**
Meta re-verifies webhooks periodically (not just at setup). If the GET handler is removed or broken after initial setup, the webhook subscription eventually fails. The existing `receive-message` function uses `Deno.serve()` with a single handler and checks `req.method === "OPTIONS"` for CORS but has no GET handling.

**How to avoid:**
1. The `receive-message` function must permanently handle both:
   - `GET` with `hub.mode=subscribe` query params -> return `hub.challenge` as **plain text** (not JSON)
   - `POST` with message payload -> existing message processing flow
2. The `hub.verify_token` must be a per-integration secret stored in credentials, not a global env var.
3. Return HTTP 200 with plain text body (the challenge value) for GET. Returning JSON or wrong content type causes verification failure.
4. Add an integration test that simulates the verification handshake.

**Warning signs:**
- `receive-message` only handles POST
- Verification returns JSON instead of plain text
- Verification token is hardcoded instead of per-integration
- Meta Developer Console shows webhook as "not verified" after some time

**Phase to address:**
WhatsApp Cloud API adapter phase. Must be part of the initial webhook implementation.

---

### Pitfall 4: 24-Hour Messaging Window Violations Causing Silent Send Failures

**What goes wrong:**
Outside the 24-hour customer service window (from last customer message), WhatsApp Cloud API only allows pre-approved template messages. The existing system's journey engine (`process-scheduled-actions`) sends free-form text via `send-message`. When a journey sends a follow-up message 48 hours after last contact, the Cloud API rejects it with error 131047 ("Re-engagement message outside the allowed window"), but the journey engine may not distinguish this from a transient error and keeps retrying.

**Why it happens:**
Third-party providers (uazapi, z-api, evolution) don't enforce the 24-hour window the same way -- they either handle it silently or have their own workarounds. The Exodus system was built for these providers, so the concept of "you can't send free text after 24 hours" doesn't exist in the current architecture. The journey system, invoke-agent, and any proactive messaging all assume they can send text at any time.

**How to avoid:**
1. Track the `last_customer_message_at` timestamp per contact per channel. Add this to the `contact_identifiers` or `sessions` table.
2. Before sending via Cloud API adapter, check if within 24h window:
   - If YES: send free-form text normally
   - If NO: require a template message. If the message is not a template, return a specific error (not a generic failure).
3. The journey system must be aware of message type requirements:
   - Journey steps that are `send_message` type need a `fallback_template_id` for when outside the window.
   - Or: journey steps must specify `message_type: "template" | "text" | "auto"`.
4. The `SendResult` type should include a `window_expired` flag so callers can react appropriately.

**Warning signs:**
- Journey messages silently failing for Cloud API contacts after initial engagement
- Error 131047 in logs without specific handling
- Contacts on Cloud API receiving no follow-ups while contacts on third-party providers do

**Phase to address:**
Broadcast/template system phase. The 24-hour window concept must be designed into the template + broadcast system, not retrofitted.

---

### Pitfall 5: Template Quality Degradation Leading to Account Restriction

**What goes wrong:**
Meta assigns quality ratings to templates (High, Medium, Low) based on user feedback signals (blocks, reports, spam). A template that drops to Low quality gets paused automatically. If enough templates degrade, the entire phone number/business portfolio quality drops to "Flagged" status, which prevents messaging limit tier upgrades and can lead to "Restricted" status where outbound messaging is blocked entirely.

**Why it happens:**
Broadcast systems are built to send messages at scale, but without quality monitoring, teams blast poorly-targeted or overly-aggressive marketing templates. Meta's pacing system (new in 2026) slows delivery and checks feedback mid-campaign, but if the system doesn't track or surface pacing events, operators have no visibility. Quality degradation happens over 7 days (rolling window), so by the time someone notices, the damage is done.

**How to avoid:**
1. **Monitor template quality via the Management API**: Poll `GET /{whatsapp-business-account-id}/message_templates` and track the `quality_score` field for each template. Store historical quality in a `template_quality_log` table.
2. **Auto-pause broadcasting** when a template drops to Medium quality. Don't wait for Low.
3. **Track delivery status webhooks**: Process `status` callbacks (sent, delivered, read, failed) per template. Calculate block/report rates.
4. **Implement gradual send**: For broadcasts, send to 10% first, wait for quality signals, then send the rest. Never blast 100% at once.
5. **Surface quality metrics** in the API response when querying templates.

**Warning signs:**
- Template status changes from "APPROVED" to "PAUSED" (via webhook or API polling)
- Increasing `failed` status callbacks with error 131026 (template paused)
- Phone number status changes to "Flagged" (visible in Business Manager)
- Delivery rates dropping below 90%

**Phase to address:**
Broadcast system phase. Quality monitoring must be built alongside broadcast sending, not after.

---

### Pitfall 6: BSUID Migration Breaking Contact Identity Resolution

**What goes wrong:**
Starting June 2026, WhatsApp is rolling out Business-Scoped User IDs (BSUIDs) as part of the username feature. When a user adopts a username, their phone number may no longer appear in webhook payloads. Instead, a BSUID (unique per business) replaces it. The existing `contact_identifiers` table maps contacts via `(business_id, channel, value)` where `value` is a phone number for WhatsApp. When BSUIDs arrive, the same contact sends messages with a different identifier, creating duplicate contacts and splitting conversation history.

**Why it happens:**
The BSUID rollout is gradual (test countries first in June 2026, then expanding). The existing system was designed around phone numbers as the canonical WhatsApp identifier. The `contact_identifiers` table and the `SenderIdentity.channelId` field assume phone numbers. WhatsApp will still return phone numbers for 30 days after an interaction with that phone number, but after 30 days of no activity, only the BSUID is returned.

**How to avoid:**
1. **Design contact resolution to support dual identifiers**: A WhatsApp contact can have both a phone number and a BSUID. The `contact_identifiers` table should allow multiple identifiers per contact per channel.
2. **When a webhook contains both phone and BSUID**: Link them to the same contact. Create a `bsuid` column or use a separate `contact_identifiers` row with `identifier_type: "bsuid"`.
3. **Prioritize BSUID for new contact creation** when phone is absent.
4. **Never assume phone number is always present** in Cloud API webhooks. Build the adapter to handle `from: { bsuid: "..." }` without phone.
5. **Monitor for the ExternalUserId field** in webhook payloads -- this is the BSUID.

**Warning signs:**
- Webhook payloads with no phone number field (only happens when user has username enabled)
- Duplicate contacts appearing for the same person
- Messages not linking to existing conversation history
- Contact lookup failures in `receive-message`

**Phase to address:**
WhatsApp Cloud API adapter phase (design), but full BSUID support can be a follow-up. The critical thing is **not hardcoding phone-only resolution** in the adapter.

---

### Pitfall 7: Template Category Misclassification Causing Cost Surprises and Rejections

**What goes wrong:**
Meta auto-categorizes templates into Marketing, Utility, or Authentication. Since April 2025, the `allow_category_change` property is no longer supported -- Meta decides the final category. Templates submitted as Utility that contain any promotional language (offers, upsells, "congratulations!", generic surveys) are silently recategorized to Marketing. Marketing messages cost more (per delivered message since July 2025 pricing) and count toward marketing frequency caps (2 marketing templates per user per day across all brands).

**Why it happens:**
The boundary between Utility and Marketing is subjective. A message like "Your order is ready! Check out our new arrivals too" is Utility for the first sentence and Marketing for the second. Developers build template CRUD without validating content against Meta's categorization rules. The system stores the submitted category, not the actual approved category, causing data mismatches.

**How to avoid:**
1. **Always sync the approved template data from Meta after submission**, not just the submitted data. The Management API returns the actual approved category, which may differ from what was submitted.
2. **Store both `submitted_category` and `approved_category`** in the template table. Alert when they differ.
3. **Implement content guidelines in the template creation flow**:
   - Utility: Must relate to a specific user action/transaction. No promotional content.
   - Marketing: Anything promotional, surveys, recommendations.
   - Authentication: Only OTP/verification codes.
4. **Track per-template costs** based on actual category (Marketing is more expensive).
5. **Never mix promotional content into Utility templates** -- Meta enforces this with no advance notice for repeat offenders (as of April 2025).

**Warning signs:**
- Templates approved under a different category than submitted
- Cost per message higher than expected
- Templates paused with no apparent quality issue (likely recategorized and now hitting marketing limits)
- Webhook notification `message_template_quality_update` with category change

**Phase to address:**
Template management phase. Category awareness must be in the template CRUD system from day one.

---

## Technical Debt Patterns

Shortcuts that seem reasonable but create long-term problems.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Skip webhook signature validation | Faster adapter development | Security vulnerability, forged messages | Never in production |
| Use temporary Meta token | Works immediately | Breaks in 24h, hard to debug | Only in local dev/testing |
| Ignore template quality webhooks | Less webhook processing | Accounts get restricted with no warning | Never |
| Store templates locally without syncing from Meta | Simpler CRUD | Category/status/quality drift from reality | Never |
| Send free-text in journeys without window check | Journeys work same as before | Silent failures for Cloud API contacts | Only for third-party providers |
| Single webhook URL for all Meta apps | Simpler infrastructure | Can't distinguish which app/number webhook came from | Only if single WABA |
| Hardcode phone as WhatsApp identifier | Works for all current users | Breaks when BSUID rollout hits in June 2026 | Only if accepting rework later |

## Integration Gotchas

Common mistakes when connecting to Meta APIs specifically.

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| WhatsApp Cloud API | Returning HTTP 200 from webhook before processing, then failing silently | Return 200 immediately, process async. But if signature validation fails, return 403 (not 200). |
| WhatsApp Cloud API | Sending media via URL that requires authentication | Cloud API servers fetch the URL themselves. Media URLs must be publicly accessible or use the media upload endpoint to get a `media_id`. |
| WhatsApp Cloud API | Using Graph API v18 when v21+ is current | Pin to a specific version (e.g., `v21.0`) and update proactively. Old versions are deprecated on a 2-year cycle. |
| WhatsApp Cloud API | Not handling `statuses` webhook events (only `messages`) | Status events (sent, delivered, read, failed) are essential for delivery tracking, template quality monitoring, and broadcast analytics. |
| Instagram Messaging API | Assuming same rate limits as WhatsApp | Instagram is 200 automated DMs/hour (down from 5,000 in 2025). This is a 96% reduction. Implement strict rate limiting per account. |
| Instagram Messaging API | Not handling `story_mentions` and `story_replies` | These are common entry points for conversations. The 24-hour window starts from these events too. |
| Meta Template API | Submitting templates with `{{1}}` at start or end of body | Automatic rejection. Variables cannot be the first or last element of the template body. |
| Meta Template API | Using shortened URLs (bit.ly, etc.) | Automatic rejection. URLs must be full domain and owned by the business. |
| Meta Webhooks | Subscribing to all webhook fields | Only subscribe to `messages`, `message_template_quality_update`, `message_template_status_update`. Subscribing to all fields generates massive webhook volume including non-actionable events. |

## Performance Traps

Patterns that work at small scale but fail as usage grows.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Synchronous broadcast sending (sequential API calls) | Broadcast to 10k contacts takes hours | Implement queue-based sending with parallel workers (respecting 80 msg/sec throughput) | >500 contacts per broadcast |
| Downloading Cloud API media on every webhook | Media URLs expire in 5 minutes but system retries after expiration | Download media immediately on webhook receipt, store in Cloudinary/Supabase Storage, use stored URL for processing | When media processing is async and takes >5min |
| Polling template status instead of webhooks | API rate limits hit, stale data | Subscribe to `message_template_status_update` and `message_template_quality_update` webhooks | >20 templates or frequent updates |
| No broadcast send rate limiting | Error 131056 (pair rate limit) floods logs, Meta throttles account | Client-side rate limiter at 80 msg/sec, with exponential backoff on 429s | >80 messages per second |
| Single webhook endpoint for all businesses | Signature validation requires App Secret, but multi-app setup needs different secrets | Route webhooks by Meta App ID, validate signature per-app | >1 Meta App (multi-business) |

## Security Mistakes

Domain-specific security issues beyond general web security.

| Mistake | Risk | Prevention |
|---------|------|------------|
| Storing Meta App Secret in env var alongside access token | If env leaks, attacker can forge webhooks AND send messages | Store App Secret in encrypted credentials, separate from access token. Different access patterns. |
| Not validating `phone_number_id` in webhook payload | Attacker with valid signature could route messages to wrong integration | After signature validation, verify `phone_number_id` matches the registered integration |
| Template message with user-controlled variables containing links | User input in `{{1}}` could contain phishing URLs that look like they come from the business | Sanitize template variable content -- strip URLs from user input before template rendering |
| Broadcasting without opt-in verification | Meta can restrict the entire WABA. LGPD/GDPR violations carry fines. | Require `opt_in_at` timestamp and `opt_in_source` on contacts before allowing broadcast enrollment |
| Using personal Facebook account token for API calls | Token tied to personal account, revoked if person leaves company | Always use System User tokens. Create a dedicated System User per business. |

## UX Pitfalls

Common user experience mistakes in this domain.

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Sending template messages with unfilled variables | Contact receives "Hello {{1}}, your order {{2}} is ready" literally | Validate all template variables are filled before sending. Reject sends with missing variables. |
| Not tracking which contacts received which broadcast | Can't debug "I didn't get the message" complaints | Store `broadcast_sends` table linking broadcast_id, contact_id, template_id, status, sent_at |
| Treating Cloud API and third-party provider errors the same | Cloud API errors are more structured and actionable; generic error handling loses information | Map Cloud API error codes to specific user-facing messages and recovery actions |
| Sending broadcast at wrong time (recipient timezone) | 3 AM marketing messages get blocked/reported, quality degrades | Store contact timezone, schedule broadcasts per-timezone cohort |
| Journey messages failing silently for Cloud API contacts while working for third-party contacts | Operator thinks everything is fine; Cloud API contacts get no follow-up | Surface per-provider delivery stats. Alert when Cloud API failure rate exceeds threshold. |

## "Looks Done But Isn't" Checklist

Things that appear complete but are missing critical pieces.

- [ ] **WhatsApp Cloud API adapter**: Often missing webhook signature validation -- verify `X-Hub-Signature-256` is checked against raw body before JSON parsing
- [ ] **Webhook verification**: Often returns JSON instead of plain text -- verify GET handler returns `hub.challenge` as `text/plain`, not `application/json`
- [ ] **Template CRUD**: Often stores submitted category but not approved category -- verify template sync pulls actual approved state from Meta after submission
- [ ] **Broadcast system**: Often sends all at once -- verify gradual/paced sending with quality signal monitoring between batches
- [ ] **24-hour window tracking**: Often tracks "last message" but not per-channel -- verify `last_customer_message_at` is tracked per `contact_identifier` (phone + channel), not just per contact
- [ ] **Media handling**: Often downloads media URL on access -- verify media is downloaded immediately on webhook receipt (URLs expire in 5 minutes)
- [ ] **Token management**: Often uses temporary test token -- verify production credentials use System User permanent token with `token_type` validation
- [ ] **Instagram rate limiting**: Often uses WhatsApp assumptions -- verify Instagram adapter has its own 200 DM/hour rate limiter
- [ ] **Template variable validation**: Often allows empty variables -- verify all `{{N}}` placeholders have non-empty values before sending
- [ ] **Status webhook processing**: Often only handles `messages` events -- verify `statuses` events are processed for delivery tracking and quality monitoring
- [ ] **BSUID readiness**: Often hardcodes phone lookup -- verify contact resolution can handle identifier without phone number

## Recovery Strategies

When pitfalls occur despite prevention, how to recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Temporary token expired | LOW | Generate System User permanent token, update credentials in DB. No data loss, just missed sends during downtime. Replay failed journey actions. |
| Template quality degraded to Low | MEDIUM | Pause all broadcasts using that template. Create new template with improved content. Wait 7 days for quality reset. Cannot recover the paused template. |
| Account restricted (quality too low) | HIGH | Stop all outbound messaging. Contact Meta support. Review all templates. May need new WABA. Historical quality damage takes weeks to recover. |
| Duplicate contacts from BSUID | MEDIUM | Build contact merge tool. Match by conversation history overlap. Link BSUID to phone where both are known. Deduplicate and merge memory/deals. |
| Webhook signature bypass exploited | HIGH | Rotate App Secret immediately. Audit all messages received during vulnerable window. Implement signature validation. Check for unauthorized sends triggered by forged webhooks. |
| Broadcasting without opt-in | HIGH | Stop all broadcasts immediately. Audit contact list for consent records. Purge contacts without verified opt-in. Document remediation for LGPD compliance. |
| Template category mismatch (Utility billed as Marketing) | LOW | Sync template data from Meta. Update local records. Adjust cost tracking. No message impact, only billing. |

## Pitfall-to-Phase Mapping

How roadmap phases should address these pitfalls.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Temporary token in production | Cloud API adapter | `parseCredentials()` rejects non-System-User tokens in production |
| Missing webhook signature validation | Cloud API adapter + Instagram hardening | Integration test sends payload with wrong signature, expects 403 |
| Webhook verification endpoint | Cloud API adapter | Integration test sends GET with `hub.mode=subscribe`, expects plain text challenge back |
| 24-hour window violations | Template/Broadcast system | Journey step for Cloud API contact outside window returns `window_expired` error, not generic failure |
| Template quality degradation | Broadcast system | Template quality webhook events are processed and stored; broadcast auto-pauses on Medium quality |
| BSUID identity issues | Cloud API adapter (design) | Contact resolution test with BSUID-only payload (no phone) creates/finds correct contact |
| Template category drift | Template management | After template submission, system polls Meta for approved state and stores `approved_category` |
| Instagram rate limit (200/hr) | Instagram adapter hardening | Load test sending >200 messages in 1 hour, verify rate limiter kicks in |
| Media URL expiration (5 min) | Cloud API adapter | Test: receive media webhook, delay 6 minutes, verify media was already downloaded and stored |
| Opt-in compliance | Broadcast system | Broadcast send rejects contacts without `opt_in_at` timestamp |
| Broadcast throughput | Broadcast system | Load test: 10k recipient broadcast completes within SLA with 80 msg/sec client-side limit |

## Sources

- [WhatsApp Cloud API Webhooks - Meta Developer Docs](https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks/)
- [WhatsApp Messaging Limits - Meta Developer Docs](https://developers.facebook.com/docs/whatsapp/messaging-limits/)
- [WhatsApp Template Categorization - Meta Developer Docs](https://developers.facebook.com/docs/whatsapp/updates-to-pricing/new-template-guidelines/)
- [WhatsApp Error Codes - Meta Developer Docs](https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes)
- [BSUID Migration Preparation - Twilio Changelog](https://www.twilio.com/en-us/changelog/whatsapp-usernames--new-business-scoped-user-id--bsuid--field-re)
- [WhatsApp 2026 Updates: Pacing, Limits, Usernames - Sanuker](https://sanuker.com/whatsapp-api-2026_updates-pacing-limits-usernames/)
- [WhatsApp Messaging Limits 2026 - Chatarmin](https://chatarmin.com/en/blog/whats-app-messaging-limits)
- [Template Approval Checklist: 27 Rejection Reasons - WUSeller](https://www.wuseller.com/blog/whatsapp-template-approval-checklist-27-reasons-meta-rejects-messages/)
- [WhatsApp API Compliance 2026 - GMCSco](https://gmcsco.com/your-simple-guide-to-whatsapp-api-compliance-2026/)
- [Instagram API Rate Limits: 200 DMs/Hour - CreatorFlow](https://creatorflow.so/blog/instagram-api-rate-limits-explained/)
- [Scale WhatsApp Cloud API: Throughput Limits - WUSeller](https://www.wuseller.com/whatsapp-business-knowledge-hub/scale-whatsapp-cloud-api-master-throughput-limits-upgrades-2026/)
- [WhatsApp Permanent Access Token Guide - Anjok Technologies](https://anjoktechnologies.in/blog/-whatsapp-cloud-api-permanent-access-token-step-by-step-system-user-2026-complete-correct-guide-by-anjok-technologies)
- [Chatwoot Issue: Media Error 131053 Rate Limiting](https://github.com/chatwoot/chatwoot/issues/13540)
- [WhatsApp Error 131056 Pair Rate Limit - DoubleTick](https://learn.doubletick.io/understanding-whatsapp-error-code-131056-pair-rate-limit)
- [Hookdeck: Guide to WhatsApp Webhooks](https://hookdeck.com/webhooks/platforms/guide-to-whatsapp-webhooks-features-and-best-practices)
- [BSUID CRM Migration - WhatsApp Business APIs](https://whatsappbusinessapis.in/whatsapp-bsuid-crm-migration-2026/)

---
*Pitfalls research for: Meta Official APIs + Broadcast integration into Exodus Agent System*
*Researched: 2026-03-24*
