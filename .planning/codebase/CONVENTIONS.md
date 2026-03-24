# Coding Conventions

**Analysis Date:** 2026-03-24

## Naming Patterns

**Files:**
- Edge Functions: kebab-case (e.g., `send-message/index.ts`, `receive-message/index.ts`)
- Services: kebab-case with `.service.ts` suffix (e.g., `crm.service.ts`, `journey.service.ts`)
- Types: kebab-case with `.types.ts` suffix (e.g., `contact.types.ts`, `message.types.ts`)
- Utilities: kebab-case with descriptive name (e.g., `error-handler.ts`, `validation.ts`)
- Adapters: kebab-case with `.adapter.ts` suffix (e.g., `uazapi.adapter.ts`, `z-api.adapter.ts`)

**Functions:**
- camelCase for all function names
- Prefix helper functions with action verb: `get`, `create`, `update`, `delete`, `validate`, `normalize`, `resolve`
- Example patterns: `getOrCreateDeal()`, `updateDealStage()`, `resolveVariables()`, `normalizePhone()`
- Async functions follow same camelCase: `fetchContacts()`, `sendMessage()`, `saveMemory()`

**Variables:**
- camelCase for local variables: `contactId`, `messageCount`, `businessData`
- Use snake_case ONLY for database column names when matching database schema: `contact_id`, `message_text`, `platform_message_id`
- Constants: SCREAMING_SNAKE_CASE (e.g., `MAX_RETRIES`, `DEFAULT_TIMEOUT`, `SESSION_LOCK_EXPIRY_SECONDS`)
- Booleans: prefix with `is`, `has`, `should`, `can` (e.g., `isActive`, `hasError`, `shouldRetry`)

**Types:**
- Interfaces/Types: PascalCase (e.g., `Contact`, `Message`, `LogContext`)
- Enums: PascalCase with SCREAMING_SNAKE_CASE values (e.g., `ErrorCode.VALIDATION_ERROR`)
- Generic parameters: single capital letter or PascalCase (e.g., `T`, `TResponse`)

## Code Style

**Formatting:**
- Tool: `deno fmt` (automatic via Git hooks)
- Line width: 100 characters
- Indentation: 2 spaces (no tabs)
- Quotes: double quotes (enforced by deno fmt)
- Semicolons: required

**Deno.json Configuration:**
```json
{
  "fmt": {
    "useTabs": false,
    "lineWidth": 100,
    "indentWidth": 2,
    "singleQuote": false,
    "proseWrap": "preserve"
  }
}
```

**Linting:**
- Tool: `deno lint` (with recommended rules)
- Runs on all TypeScript files in `supabase/functions/`
- Configuration: `.lint` in `deno.json` with "recommended" rules

**Type Safety:**
- `"strict": true` in `tsconfig.compilerOptions`
- Never use `any` type — use `unknown` when type is unavailable and narrow with type guards
- Always declare explicit types for function parameters and returns
- Use `type` keyword for type imports: `import type { Contact } from "../types"`

## Import Organization

**Order (strictly enforced):**
1. Runtime declaration (if Edge Function): `import "@supabase/functions-js/edge-runtime.d.ts";`
2. Core infrastructure (logger, supabase, database types)
3. Utility functions and helpers (error handling, validation, response)
4. Service layer (business logic by domain)
5. Providers (multi-channel adapters)
6. Type imports (always with `type` keyword)
7. Local/relative imports last

**Example from send-message/index.ts:**
```typescript
import "@supabase/functions-js/edge-runtime.d.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";
import {
  AppError,
  createErrorResponse,
  createSuccessResponse,
  ErrorCode,
  handleCORS,
} from "../_shared/utils/index.ts";
import type { IntegrationCredentials, Message } from "@/types";
import { getProvider, sendMedia, sendText } from "../_shared/providers/index.ts";
```

**Path Aliases:**
- `@/types` → `./supabase/functions/_shared/types/index.ts` (configured in `supabase/functions/deno.json`)
- `@/shared/` → `./_shared/` (for imports within functions directory)
- Prefer explicit paths over alias when clarity improves readability

**Central Exports:**
- All types: import via `"@/types"` or `"../types/index.ts"`
- All utils: import via `"../_shared/utils/index.ts"` (single source)
- Core (logger, supabase): import directly: `"../_shared/core/logger.ts"`
- Services: import by domain: `"../_shared/services/crm.service.ts"`

## Error Handling

**Patterns:**
- Use `AppError` class (defined in `error-handler.ts`) for all application errors
- Always specify `ErrorCode` enum value, message, HTTP status code, and optional context
- Never throw plain `Error` — wrap with `AppError` or use `wrapError()`

**Error Codes (must use these):**
```typescript
enum ErrorCode {
  VALIDATION_ERROR = "VALIDATION_ERROR",      // 400
  NOT_FOUND = "NOT_FOUND",                    // 404
  UNAUTHORIZED = "UNAUTHORIZED",              // 401
  FORBIDDEN = "FORBIDDEN",                    // 403
  DATABASE_ERROR = "DATABASE_ERROR",          // 500
  PLATFORM_ERROR = "PLATFORM_ERROR",          // 502
  PROCESSING_ERROR = "PROCESSING_ERROR",      // 500
  EXTERNAL_API_ERROR = "EXTERNAL_API_ERROR",  // 502
  TIMEOUT = "TIMEOUT",                        // 504
  RATE_LIMITED = "RATE_LIMITED",              // 429
  CONFLICT = "CONFLICT",                      // 409
  PAYLOAD_TOO_LARGE = "PAYLOAD_TOO_LARGE",    // 413
}
```

**Usage Examples:**
```typescript
// Throwing errors
throw new AppError(
  ErrorCode.VALIDATION_ERROR,
  "Missing required field: email",
  400,
  { field: "email" }
);

// Type-safe error handling
try {
  const result = await operation();
} catch (error) {
  if (error instanceof AppError) {
    logger.error("Operation failed", { code: error.code, message: error.message });
    return createErrorResponse(error.code, error.statusCode, error.message);
  }
  const msg = error instanceof Error ? error.message : String(error);
  logger.error("Unexpected error", { error: msg });
  return createErrorResponse(ErrorCode.PROCESSING_ERROR, 500, msg);
}
```

**Never:**
- Use `console.log()`, `console.error()` — use `logger` instead
- Throw untyped errors
- Ignore caught errors without logging
- Return errors in success responses

## Logging

**Framework:** Custom logger in `core/logger.ts` (console-based)

**Logger Object:**
```typescript
export const logger = {
  info: (msg: string, ctx?: LogContext) => log("INFO", msg, ctx),
  success: (msg: string, ctx?: LogContext) => log("SUCCESS", msg, ctx),
  warn: (msg: string, ctx?: LogContext) => log("WARN", msg, ctx),
  error: (msg: string, ctx?: LogContext) => log("ERROR", msg, ctx),
  debug: (msg: string, ctx?: LogContext) => log("DEBUG", msg, ctx),
};
```

**Log Context Interface:**
```typescript
interface LogContext {
  businessId?: string;      // Last 8 chars of UUID
  sessionId?: string;       // Last 8 chars of UUID
  contactPhone?: string;    // Auto-masked to ****XXXX
  agentId?: string;         // Last 8 chars of UUID
  platform?: string;        // Service name (uazapi, z-api, etc)
  data?: Record<string, unknown>;  // Additional structured data
  error?: unknown;          // Error object for error logs
  durationMs?: number;      // Elapsed time (shows emoji: ⚡ <500ms, ⏱️ <1s, 🐌 >1s)
}
```

**Patterns:**
```typescript
// Start of operation
const start = performance.now();
const logCtx = { businessId: body.business_id, contactId: body.contact_id };
logger.info("Operation started", logCtx);

// During operation with structured data
logger.info("Processing message", {
  ...logCtx,
  data: { type: "image", hasCaption: true },
});

// Success with timing
const elapsed = Math.round(performance.now() - start);
logger.success("Operation completed", { ...logCtx, durationMs: elapsed });

// Error with context
logger.error("Operation failed", {
  ...logCtx,
  error: err,
  data: { reason: "invalid_input" },
});
```

**When to Log:**
- **info**: Start of operation, key state changes, entering decision points
- **success**: Operation completed, important milestones reached
- **warn**: Recoverable issues, unexpected but handled conditions
- **error**: Failures that require attention, exceptions caught
- **debug**: Low-level detail, only in development (rarely used in production code)

**PII Protection:**
- Phone numbers auto-masked to `****XXXX` (last 4 digits only)
- IDs shortened to last 8 characters for brevity
- Never log raw credentials, API keys, or sensitive data

## Comments

**When to Comment:**
- Explain WHY, not WHAT (code shows what, comments explain reasoning)
- Document non-obvious algorithms or business logic
- Mark workarounds, hacks, or temporary solutions with `TODO`, `FIXME`, `HACK`, `XXX`
- Add comments before complex conditional logic

**JSDoc/TSDoc:**
- Use for all exported functions and services
- Use for public interfaces and types
- Format: `/** Description... */` (single-line preferred for simple cases)
- Include `@example` for complex functions

**Example from validation.ts:**
```typescript
/**
 * Valida dados contra um schema Zod e retorna dados tipados
 * Lanca AppError com VALIDATION_ERROR se falhar
 *
 * @example
 * const schema = z.object({
 *   business_id: uuidSchema,
 *   message: z.string().min(1),
 * });
 *
 * const data = validate(body, schema);
 * // data e tipado como { business_id: string, message: string }
 *
 * @throws AppError com VALIDATION_ERROR se validacao falhar
 */
export function validate<T>(data: unknown, schema: ZodSchema<T>): T {
  // ...
}
```

**File Headers:**
- All Edge Functions start with section header:
```typescript
// =============================================================================
// FUNCTION-NAME - Descricao breve
// =============================================================================
// Fluxo:
// 1. Passo 1
// 2. Passo 2
// 3. Passo 3
// =============================================================================
```

## Function Design

**Size:**
- Keep functions < 50 lines when possible
- Extract complex logic into separate functions
- Services can be longer (100+ lines acceptable for cohesive domain logic)

**Parameters:**
- Max 3 positional parameters; use object for more
- Use destructuring in parameters when beneficial
- Make optional parameters the last ones, or use object with `?` marker

**Return Values:**
- Always declare explicit return type (no implicit `any`)
- Return `null` or optional type when value may not exist (not throwing errors)
- Use union types for multiple possible return types
- Async functions always return `Promise<T>`

**Example from crm.service.ts:**
```typescript
/**
 * Busca o pipeline default ativo do agent
 * Retorna null se agent não tiver pipelines (não usa CRM)
 */
export async function getAgentDefaultPipeline(
  agentId: string
): Promise<PipelineData | null> {
  // ...
}
```

## Module Design

**Exports:**
- One primary responsibility per file
- Export functions that are meant for external use (public API)
- Use `export function` not `export const functionName = () => {}`
- Services export only public functions (no implementation details)

**Barrel Files:**
- `_shared/types/index.ts` — exports ALL types
- `_shared/utils/index.ts` — exports ALL utility functions
- `_shared/services/index.ts` — exports ALL service functions
- `_shared/core/index.ts` — exports logger and supabase
- Always use barrel files for imports to avoid deep imports

**No barrel files for:**
- Individual service files (import directly: `crm.service.ts` not through barrel)
- Provider adapters (import specific adapter)
- Media processing (import specific module)

## Edge Function Specific

**Mandatory Structure:**

All Edge Functions follow this exact pattern:

```typescript
// 1. Runtime declaration
import "@supabase/functions-js/edge-runtime.d.ts";

// 2. Core imports
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";

// 3. Utils
import {
  handleCORS,
  validateRequired,
  createSuccessResponse,
  createErrorResponse,
  AppError,
  ErrorCode,
} from "../_shared/utils/index.ts";

// 4. Types
import type { Contact } from "@/types";

// 5. Main handler
Deno.serve(async (req) => {
  // Step 1: CORS
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

  // Step 2: Performance timing
  const start = performance.now();

  try {
    // Step 3: Parse and validate request
    const body = await req.json();
    validateRequired(body, ["field1", "field2"]);

    // Step 4: Create log context
    const logCtx = { businessId: body.business_id };
    logger.info("Operation started", logCtx);

    // Step 5: Business logic
    const result = await doWork(body);

    // Step 6: Success response
    const elapsed = Math.round(performance.now() - start);
    logger.success("Operation completed", { ...logCtx, durationMs: elapsed });
    return createSuccessResponse(result, elapsed);

  } catch (error) {
    // Step 7: Error handling
    if (error instanceof AppError) {
      logger.error("Operation failed", { code: error.code });
      return createErrorResponse(error.code, error.statusCode, error.message);
    }
    const msg = error instanceof Error ? error.message : String(error);
    logger.error("Unexpected error", { error: msg });
    return createErrorResponse(ErrorCode.PROCESSING_ERROR, 500, msg);
  }
});
```

**Never in Edge Functions:**
- Use `any` type
- Use `console.log` (use `logger`)
- Hardcode credentials, URLs, or configuration
- Make blocking calls without timeout
- Ignore TypeScript errors with `@ts-ignore`

---

*Convention analysis: 2026-03-24*
