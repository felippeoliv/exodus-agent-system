# Technology Stack: Meta Official APIs Integration

**Project:** Exodus Agent System - WhatsApp Cloud API + Instagram Messaging API
**Researched:** 2026-03-24
**Focus:** What to add to existing Deno/Supabase stack for Meta API integration

## Recommended Stack

### Meta API Integration (No SDK - Raw HTTP)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Native `fetch()` | Deno built-in | All Meta Graph API calls | Deno has first-class `fetch`. SDKs add Node.js dependencies, polyfill complexity, and version lock-in. The existing `httpRequest` util in `_shared/providers/utils/http.ts` already wraps fetch with timeout and retry. WhatsApp Cloud API is straightforward REST -- no SDK needed. |
| Graph API | v21.0 | Base API version for both WhatsApp + Instagram | Current stable version as of early 2026. Pin to v21.0 and upgrade explicitly. |
| `crypto.subtle` | Deno built-in (Web Crypto API) | HMAC-SHA256 webhook signature validation | Meta signs webhooks with `X-Hub-Signature-256` using app secret. Deno supports Web Crypto natively -- no external crypto lib needed. |
| Zod 3.23.8 | Already in stack | Validate incoming webhook payloads | Already used for validation. Use for strict typing of Meta webhook payloads. |

**Confidence: HIGH** -- Based on official Meta docs, existing Exodus patterns, and Deno runtime capabilities.

### Why NOT Use an SDK

| SDK | Why Rejected |
|-----|-------------|
| `@whatsapp/whatsapp-nodejs-sdk` (Meta official) | Node.js-only, uses `axios` internally, Express middleware assumptions. Does not work in Deno Edge Functions without polyfills. |
| `@great-detail/whatsapp` | Claims Deno support via `npm:` specifier, but adds unnecessary abstraction layer. The API surface is simple enough (3-4 endpoints) that raw fetch is cleaner and more maintainable. Risk of abandoned community package. |
| `whatsapp-cloud-api` (tawn33y) | Node.js + Express focused. No Deno support. |

**Decision: Use raw `fetch()` via existing `httpRequest` utility.** The WhatsApp Cloud API has 4 core endpoints (send message, get media URL, download media, upload media). Instagram Messaging has 2 (send message, typing indicator). SDKs add complexity for trivial REST calls.

**Confidence: HIGH** -- Exodus already uses raw fetch for 3 WhatsApp providers and Instagram. Same pattern.

### Authentication & Token Management

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| System User Access Tokens | Meta Business Manager | Long-lived (non-expiring) API tokens | Meta recommends System User tokens for server-to-server automation. They do not expire and do not require user interaction for renewal. Store in `integrations.credentials.accessToken`. |
| Page Access Tokens | Meta Graph API | Instagram messaging | Instagram uses Page Access Token (long-lived, obtained from System User). Same storage pattern. |
| App Secret | Meta App Dashboard | Webhook signature verification | Used for HMAC-SHA256 verification of webhook payloads. Store as environment variable or in `integrations.credentials`. |
| Verify Token | Custom random string | Webhook challenge-response | Simple string for GET webhook verification. Store in environment variables. |

**Confidence: HIGH** -- Matches Meta official documentation and existing Exodus credential storage pattern.

### Template Management

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Business Management API | Graph API v21.0 | CRUD operations on message templates | POST/GET/DELETE to `/{WABA_ID}/message_templates`. This is the only way to manage templates programmatically. |
| PostgreSQL (existing) | 17 | Local template cache + status tracking | Cache approved templates locally in a `message_templates` table. Avoids repeated API calls and enables broadcast queue management. |

**Confidence: HIGH** -- Template management API is well-documented and stable.

### Broadcast System

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| PostgreSQL (existing) | 17 | Broadcast queue, recipient lists, status tracking | Use database-backed queue for broadcasts. Edge Functions already have cron capability via `pg_cron` / scheduled Edge Functions. No need for external queue. |
| Existing cron pattern | Supabase Edge Functions | Process broadcast queue in batches | Same pattern as `process-scheduled-actions` -- cron triggers Edge Function that processes pending items. Respects 80 msg/sec rate limit. |

**Confidence: MEDIUM** -- Architecture pattern is proven (journey system uses it), but broadcast-specific batching and rate limiting need implementation.

### Webhook Infrastructure

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `receive-message` Edge Function | Existing | Single webhook endpoint for all Meta products | WhatsApp Cloud and Instagram both use same Meta webhook infrastructure. Route by `object` field: `"whatsapp_business_account"` vs `"instagram"`. Existing provider detection pattern handles this. |
| HMAC-SHA256 via Web Crypto | Deno built-in | Payload signature validation | Meta sends `X-Hub-Signature-256` header. Validate using app secret + raw request body. Critical for production security. |

**Confidence: HIGH** -- Meta's shared webhook pattern is well-documented. Exodus already routes by provider detection.

### Media Handling

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Native `fetch()` | Deno built-in | Download media from Meta CDN (binary) | WhatsApp Cloud API media requires 2-step: GET media URL via ID, then GET binary. URLs expire in 5 minutes. Must download immediately. |
| Supabase Storage | Existing | Store downloaded media | Already used via `_shared/media/storage.ts`. Upload to `media-files` bucket after download. |

**Confidence: HIGH** -- Same media pipeline as existing providers, with Meta-specific 2-step download.

### BSUID Preparation (June 2026 Deadline)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `contact_identifiers` table | Existing | Store BSUID alongside phone number | Starting June 2026, WhatsApp users may hide phone numbers. BSUID (Business Scoped User ID) becomes the primary identifier. The existing `contact_identifiers` table (channel + value) already supports this -- store BSUID as a `whatsapp_bsuid` identifier type. |

**Confidence: MEDIUM** -- BSUID spec is documented by Meta/Twilio but rollout timeline could shift. Design for it now, implement when stable.

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| API Client | Raw `fetch()` | `@great-detail/whatsapp` SDK | Adds npm dependency, abstraction over simple REST, unknown Deno Edge Function compat |
| API Client | Raw `fetch()` | Meta official Node.js SDK | Express/Node.js only, no Deno support |
| Queue | PostgreSQL + cron | Redis (Upstash) queue | Over-engineering. Broadcast is not real-time. Batched processing via DB queue is simpler and already proven (journeys). Redis already in use for message buffering -- different concern. |
| Webhook signature | Web Crypto API | `node:crypto` | Web Crypto is the standard for Deno/Edge. `node:crypto` requires Node compat layer. |
| Template storage | PostgreSQL table | In-memory cache | Templates need persistence, audit trail, and approval status tracking. DB is correct. |

## Credentials Schema

### WhatsApp Cloud API (already defined in types.ts)

```typescript
interface WhatsAppCloudCredentials extends BaseCredentials {
  provider: "whatsapp-cloud";
  accessToken: string;      // System User Access Token (non-expiring)
  phoneNumberId: string;    // Meta Phone Number ID
  businessAccountId: string; // WhatsApp Business Account ID
}
```

### Instagram (already defined in instagram.adapter.ts)

```typescript
interface InstagramCredentials extends BaseCredentials {
  provider: "instagram";
  pageAccessToken: string;  // Long-lived Page Access Token
  pageId: string;           // Facebook Page ID linked to Instagram
}
```

### Shared Meta Config (new, environment variables)

```bash
# Webhook verification (shared across WhatsApp Cloud + Instagram)
META_WEBHOOK_VERIFY_TOKEN=random-secret-string

# App Secret for HMAC signature validation (per Meta App)
META_APP_SECRET=your-meta-app-secret
```

## New Database Tables

### `message_templates`

```sql
CREATE TABLE message_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID REFERENCES businesses(id) NOT NULL,
  waba_id TEXT NOT NULL,              -- WhatsApp Business Account ID
  meta_template_id TEXT,              -- Meta's template ID (after creation)
  name TEXT NOT NULL,                 -- Template name (lowercase, underscores)
  category TEXT NOT NULL,             -- 'MARKETING', 'UTILITY', 'AUTHENTICATION'
  language TEXT NOT NULL DEFAULT 'pt_BR',
  status TEXT NOT NULL DEFAULT 'draft', -- draft, pending, approved, rejected
  components JSONB NOT NULL,          -- Header, body, footer, buttons
  rejection_reason TEXT,              -- If rejected by Meta
  synced_at TIMESTAMPTZ,             -- Last sync with Meta
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(business_id, name, language)
);
```

### `broadcasts`

```sql
CREATE TABLE broadcasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID REFERENCES businesses(id) NOT NULL,
  template_id UUID REFERENCES message_templates(id) NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft', -- draft, queued, processing, completed, failed
  total_recipients INT DEFAULT 0,
  sent_count INT DEFAULT 0,
  failed_count INT DEFAULT 0,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE broadcast_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id UUID REFERENCES broadcasts(id) NOT NULL,
  contact_id UUID REFERENCES contacts(id) NOT NULL,
  phone TEXT NOT NULL,                 -- E.164 phone number
  status TEXT NOT NULL DEFAULT 'pending', -- pending, sent, delivered, read, failed
  error TEXT,
  sent_at TIMESTAMPTZ,
  wamid TEXT,                          -- WhatsApp message ID for tracking
  created_at TIMESTAMPTZ DEFAULT now()
);
```

## Installation

No new packages needed. Everything uses existing stack:

```bash
# Nothing to install. Meta API integration uses:
# - Native fetch() (Deno built-in)
# - Web Crypto API (Deno built-in)
# - Zod (already in deno.json)
# - Supabase client (already in deno.json)

# Only new environment variables:
# META_WEBHOOK_VERIFY_TOKEN
# META_APP_SECRET
```

## API Endpoint Reference

### WhatsApp Cloud API

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `POST /{phone_number_id}/messages` | POST | Send text, media, template, interactive messages |
| `GET /{media_id}` | GET | Get media download URL (expires in 5 min) |
| `GET {media_url}` | GET | Download binary media content |
| `POST /{phone_number_id}/media` | POST | Upload media for sending |
| `GET /{waba_id}/message_templates` | GET | List message templates |
| `POST /{waba_id}/message_templates` | POST | Create message template |
| `DELETE /{waba_id}/message_templates` | DELETE | Delete message template |

Base URL: `https://graph.facebook.com/v21.0`
Auth: `Authorization: Bearer {access_token}`

### Instagram Messaging API

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `POST /me/messages` | POST | Send text, image, video messages |
| `POST /me/messages` | POST | Set typing indicator (sender_action) |

Base URL: `https://graph.facebook.com/v21.0`
Auth: `Authorization: Bearer {page_access_token}`

### Webhook (Shared)

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `GET /receive-message` | GET | Webhook verification (hub.challenge) |
| `POST /receive-message` | POST | Receive messages/status updates |

Differentiated by `object` field:
- `"whatsapp_business_account"` --> WhatsApp Cloud adapter
- `"instagram"` --> Instagram adapter

## Rate Limits

| Platform | Limit | Scope |
|----------|-------|-------|
| WhatsApp Cloud API | 80 messages/second | Per phone number |
| WhatsApp Cloud API | 1,000 unique contacts/24h (starting tier) | Per WABA, scales up |
| Instagram Messaging | 200 DMs/hour | Per Instagram account |
| Graph API general | 200 calls/hour per user token | Per access token |

## Sources

- [WhatsApp Cloud API Documentation](https://developers.facebook.com/docs/whatsapp/cloud-api/) -- Official Meta docs
- [WhatsApp Business Management API - Templates](https://developers.facebook.com/docs/whatsapp/business-management-api/message-templates/) -- Template CRUD
- [Instagram Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api/) -- Official Meta docs
- [Meta Webhook Signature Validation](https://communityforums.atmeta.com/discussions/dev-general/how-to-verify-a-webhook-request-sign/1171086) -- HMAC-SHA256
- [BSUID Documentation](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids/) -- Business Scoped User IDs
- [Twilio BSUID Announcement](https://www.twilio.com/en-us/changelog/whatsapp-usernames--new-business-scoped-user-id--bsuid--field-re) -- June 2026 deadline
- [WhatsApp 2026 Updates](https://sanuker.com/whatsapp-api-2026_updates-pacing-limits-usernames/) -- Pacing, limits, usernames
- [@great-detail/whatsapp SDK](https://github.com/great-detail/WhatsApp-JS-SDK) -- Evaluated and rejected
- [Meta Official Node.js SDK](https://github.com/WhatsApp/WhatsApp-Nodejs-SDK) -- Evaluated and rejected
- [Access Tokens Guide](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens/) -- Token management
- [WhatsApp Cloud API Send Messages](https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-messages/) -- Message sending reference

---

*Stack analysis: 2026-03-24*
