# Exodus Agent System — Official APIs & Hardening

## What This Is

Exodus is an AI agent orchestration platform for WhatsApp/Instagram sales automation. Businesses configure AI agents that handle conversations, manage deals, run automated journeys, and process multimedia — all through Supabase Edge Functions with LangChain. This milestone adds official Meta API support (WhatsApp Cloud API + Instagram) with broadcast/template messaging, and hardens the existing codebase against known concerns.

## Core Value

Businesses can reach customers through official Meta APIs (WhatsApp Cloud + Instagram) with proactive broadcast capability — enabling marketing at scale without depending solely on third-party WhatsApp providers.

## Requirements

### Validated

- ✓ Multi-provider WhatsApp messaging (uazapi, z-api, evolution) — existing
- ✓ Provider Adapter Pattern with registry — existing
- ✓ LangChain ReAct agent orchestration with tool system — existing
- ✓ Journey automation with scheduled actions — existing
- ✓ Contact memory (business/agent scope) — existing
- ✓ CRM pipeline with deals and stages — existing
- ✓ Media processing (audio transcription, image analysis) — existing
- ✓ Multi-channel contact identification (contact_identifiers) — existing
- ✓ Structured logging with PII masking — existing
- ✓ Session management with timeout — existing

### Active

- [ ] WhatsApp Cloud API adapter (receive + send messages + media)
- [ ] Instagram adapter production-ready (finish partial, test, deploy)
- [ ] Template message CRUD (create, store, manage templates)
- [ ] Template Meta approval flow (submit to Meta, track approval status)
- [ ] Broadcast system (send approved templates to contact lists)
- [ ] Type safety cleanup (remove `any` casts from orchestrator core)
- [ ] RLS enforcement on core tables (not just service role bypass)
- [ ] Rate limiting on API endpoints (per-IP, per-business)
- [ ] Media URL validation (SSRF prevention)
- [ ] N+1 query optimization in context loading
- [ ] Error handling improvement (Result pattern instead of null returns)
- [ ] Provider detection confidence scoring (prevent collision)

### Out of Scope

- Replacing third-party providers (uazapi, z-api, evolution stay) — they serve existing clients
- Click-to-WhatsApp/Instagram ads integration — future milestone
- Operator/team system (users, teams, routing) — future milestone
- Ticket system — future milestone
- Real-time chat UI for operators — future milestone
- LangChain version upgrade (0.2 → 0.3) — separate effort, high risk
- Audit logging system — future milestone, requires design

## Context

### Current State
- Production system serving businesses via 3 WhatsApp providers + partial Instagram
- Instagram adapter exists (299 lines) but not fully tested or deployed
- No WhatsApp Cloud API adapter — provider system ready for it (1 file + registry line)
- No broadcast/template messaging capability
- Codebase has known tech debt: `any` casts in orchestrator, silent null returns, N+1 queries
- Security gaps: RLS bypassed via service role, no rate limiting, no media URL validation

### Codebase Map
Full analysis in `.planning/codebase/`:
- ARCHITECTURE.md — layer overview and data flows
- CONCERNS.md — 16 concerns with priority matrix (P1-P3)
- CONVENTIONS.md — code patterns and standards
- INTEGRATIONS.md — all external service integrations
- STRUCTURE.md — file structure and organization
- TESTING.md — test coverage analysis

### Meta API Context
- WhatsApp Cloud API requires Meta Business verification
- Template messages require pre-approval by Meta (24h review)
- Instagram Messaging API uses same Graph API infrastructure
- Both require webhook verification (challenge/response)
- Rate limits: WhatsApp Cloud 80 msg/sec, Instagram varies by app tier

## Constraints

- **Tech stack**: Supabase Edge Functions (Deno + TypeScript) — no changes
- **Provider pattern**: Must follow existing Adapter Pattern (MessagingProvider interface)
- **Backwards compatible**: Existing providers must continue working unchanged
- **Meta compliance**: Template messages must follow Meta's commerce and messaging policies
- **No frontend**: This is backend/API only — no dashboard UI in this milestone

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Add Cloud API alongside third-party providers | Clients choose their provider; some want official, some prefer third-party | — Pending |
| Full template management in-system | Clients need to create/approve/send templates without Meta Business Manager | — Pending |
| Mix APIs + hardening in one milestone | Client demand for APIs is urgent, but security/reliability gaps block confidence | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd:transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd:complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-03-24 after initialization*
