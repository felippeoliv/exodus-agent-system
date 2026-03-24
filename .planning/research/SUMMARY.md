# Research Summary: Meta Official APIs Integration

**Domain:** WhatsApp Cloud API + Instagram Messaging API for AI agent platform
**Researched:** 2026-03-24
**Overall confidence:** HIGH

## Executive Summary

Integrating WhatsApp Cloud API and Instagram Messaging API into Exodus requires zero new dependencies. The existing Deno/Supabase stack with native `fetch()` and Web Crypto API covers all needs. Both Meta APIs use the same Graph API v21.0 infrastructure with shared webhook patterns, meaning a single `receive-message` endpoint can handle both platforms by routing on the `object` field in webhook payloads.

The most significant finding is that no SDK is needed or recommended. Meta's official Node.js SDK is Express-only (incompatible with Deno Edge Functions), and community alternatives add risk for what is ultimately 6-7 REST endpoints. The existing `httpRequest` utility in `_shared/providers/utils/http.ts` -- already used by all 4 current providers -- handles all Meta API calls.

Template messaging and broadcast are the highest-complexity features. Templates require a separate management API (Business Management API) and a local cache in PostgreSQL for approval status tracking. Broadcast requires a database-backed queue with batched processing to respect Meta's 80 msg/sec rate limit -- the same pattern already proven by the journey system's `process-scheduled-actions`.

A critical timeline finding: Meta is rolling out Business Scoped User IDs (BSUID) starting June 2026, which may replace phone numbers as the primary user identifier in webhooks. The existing `contact_identifiers` table already supports this architecture, but the adapter must store BSUIDs when present.

## Key Findings

**Stack:** No new packages. Raw `fetch()` via existing httpRequest util, Web Crypto for HMAC-SHA256 signature validation, PostgreSQL for template/broadcast state.

**Architecture:** Adapter Pattern (existing) + 2 new adapters + 3 new services (meta-webhook, template, broadcast). Single webhook endpoint for all Meta products.

**Critical pitfall:** WhatsApp Cloud media URLs expire in 5 minutes. Must download immediately during webhook processing -- cannot store URLs for later. Instagram has same issue.

## Implications for Roadmap

Based on research, suggested phase structure:

1. **Meta API Foundation** - Webhook verification, signature validation, WhatsApp Cloud adapter (send/receive text)
   - Addresses: Core messaging, webhook infrastructure
   - Avoids: Trying to do templates before basic messaging works
   - Rationale: Must have working webhooks before anything else. Meta webhook verification is a prerequisite.

2. **Media + Instagram Production** - WhatsApp Cloud media handling (2-step download), finish Instagram adapter, message status tracking
   - Addresses: Complete messaging capability, media pipeline integration
   - Avoids: Shipping Cloud API without media support (users send audio/images constantly)
   - Rationale: Media handling is the main complexity difference from other providers.

3. **Template Management** - Template CRUD API, local cache, approval status sync, template sending
   - Addresses: Proactive messaging outside 24h window
   - Avoids: Building broadcast before templates are manageable
   - Rationale: Templates are a prerequisite for broadcast and have their own approval lifecycle.

4. **Broadcast System** - Queue, batching, rate limiting, delivery tracking
   - Addresses: Marketing at scale
   - Avoids: Sending without queue (rate limit violations)
   - Rationale: Highest complexity feature, depends on template management being solid.

5. **Hardening** - BSUID preparation, interactive messages, type safety cleanup, RLS enforcement
   - Addresses: Future-proofing, security, code quality
   - Avoids: Shipping without security hardening
   - Rationale: Can run in parallel with earlier phases for non-Meta items.

**Phase ordering rationale:**
- Webhook verification must come first (Meta requires it before delivering any webhooks)
- Text messaging before media (validates the adapter pattern works)
- Templates before broadcast (broadcast sends templates, not free-form messages)
- Hardening can overlap with any phase

**Research flags for phases:**
- Phase 1: Standard patterns, well-documented. LOW research risk.
- Phase 2: Media 2-step download needs careful implementation (5-min URL expiry). MEDIUM research risk.
- Phase 3: Template approval lifecycle may need phase-specific research on Meta's review process timing. MEDIUM research risk.
- Phase 4: Broadcast rate limiting / pacing strategy may need phase-specific research. Meta's pacing changes in 2026 could affect design. HIGH research risk.
- Phase 5: BSUID spec is still evolving. Monitor Meta's documentation. MEDIUM research risk.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | No new deps. All Deno built-in or existing. Verified against Meta docs + existing codebase. |
| Features | HIGH | Table stakes and differentiators well-mapped from Meta docs and competitor analysis. |
| Architecture | HIGH | Provider Adapter Pattern is proven (4 adapters working). Meta APIs fit cleanly. |
| Pitfalls | MEDIUM | Most pitfalls from official docs. BSUID timeline and Meta 2026 pricing changes are less certain. |
| Broadcast system | MEDIUM | Pattern proven (journey cron), but broadcast-scale batching is new for this codebase. |

## Gaps to Address

- **BSUID implementation details**: Exact field names and webhook payload structure for BSUID are not fully finalized by Meta. Monitor official docs closer to June 2026.
- **Template rejection handling**: What specific reasons Meta provides and how to surface them to users needs phase-specific research.
- **Meta App Review process**: Customer onboarding may require documentation of Meta's business verification and app review process. Out of scope for technical research, but needed for product.
- **WhatsApp pricing model (2026)**: Per-template-message billing started July 2025. Exact costs for broadcast at scale need commercial research, not technical.
- **Interactive messages spec**: Button and list message JSON schema is documented but complex. Defer detailed research to implementation phase.

## Sources

- [WhatsApp Cloud API Documentation](https://developers.facebook.com/docs/whatsapp/cloud-api/)
- [Instagram Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api/)
- [WhatsApp Business Management API - Templates](https://developers.facebook.com/docs/whatsapp/business-management-api/message-templates/)
- [BSUID Documentation](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids/)
- [Twilio BSUID Announcement](https://www.twilio.com/en-us/changelog/whatsapp-usernames--new-business-scoped-user-id--bsuid--field-re)
- [WhatsApp 2026 Updates](https://sanuker.com/whatsapp-api-2026_updates-pacing-limits-usernames/)
- [Meta Access Tokens Guide](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens/)

---

*Research summary: 2026-03-24*
