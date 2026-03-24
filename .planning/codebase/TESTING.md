# Testing Patterns

**Analysis Date:** 2026-03-24

## Test Framework

**Runner:**
- Deno built-in test runner (no external framework)
- Configuration: `deno test` with `--allow-all` or specific permissions

**Assertion Library:**
- `std/assert` from Deno standard library (`std-assert` alias in deno.json)
- Functions: `assertEquals`, `assertThrows`, `assertExists`, `assertStrictEquals`, etc.

**Run Commands:**
```bash
deno test --allow-all supabase/functions/    # Run all tests
deno test --watch --allow-all supabase/functions/  # Watch mode
deno test --allow-net --allow-env supabase/functions/_tests/  # Specific permissions
```

**Task Runner (deno.json):**
```bash
deno task test                # Run all tests
deno task test:prod           # Production integration tests
deno task test:prod:verbose   # Production tests with details
```

## Test File Organization

**Location:**
- Co-located with code: Rarely used (only for small isolated utils)
- Dedicated test directory: Preferred approach

**Structure:**
```
supabase/functions/
├── _tests/
│   ├── README.md                    # Testing guide
│   ├── run-tests.ts                 # Custom test runner for integration tests
│   ├── utils.test.ts                # Unit tests for validation, response, error-handler
│   ├── receive-message.test.ts      # Integration tests for receive-message function
│   ├── langchain-orchestrator.test.ts # Integration tests for orchestrator
│   └── fixtures/                    # Test data files (if needed)
```

**Naming:**
- Pattern: `{module}.test.ts`
- Examples: `utils.test.ts`, `receive-message.test.ts`, `validation.test.ts`
- Test files ONLY in `_tests/` directory, never scattered in source

## Test Structure

**Unit Test Pattern:**

```typescript
import { assertEquals, assertThrows } from "std-assert";
import {
  validatePhone,
  AppError,
  ErrorCode,
} from "../_shared/utils/index.ts";

Deno.test("validatePhone: accepts valid international format", () => {
  assertEquals(validatePhone("+5511999999999"), true);
  assertEquals(validatePhone("5511999999999"), true);
  assertEquals(validatePhone("+1234567890123"), true);
});

Deno.test("validatePhone: rejects invalid format", () => {
  assertEquals(validatePhone("123"), false);
  assertEquals(validatePhone(""), false);
});

Deno.test("AppError: throws with correct properties", () => {
  const error = new AppError(
    ErrorCode.VALIDATION_ERROR,
    "Invalid input",
    400,
    { field: "email" }
  );

  assertEquals(error.code, ErrorCode.VALIDATION_ERROR);
  assertEquals(error.statusCode, 400);
  assertExists(error.context);
});

Deno.test("validate: throws AppError for invalid data", () => {
  const schema = z.object({ email: z.string().email() });

  assertThrows(
    () => validate({ email: "invalid" }, schema),
    AppError,
    /Validation failed/
  );
});
```

**Integration Test Pattern:**

```typescript
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "https://project.supabase.co";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "key";
const TEST_BUSINESS_ID = Deno.env.get("TEST_BUSINESS_ID") || "uuid";

async function callReceiveMessage(payload: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/receive-message`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  return {
    status: response.status,
    data: await response.json(),
  };
}

Deno.test("receive-message: processes text message", async () => {
  const payload = {
    message: {
      messageType: "TextMessage",
      text: "Hello",
      fromMe: false,
      timestamp: Date.now(),
      chatid: "+5511999999999@s.whatsapp.net",
    },
    contact: { id: "contact@whatsapp.net", name: "Test" },
    instanceId: TEST_BUSINESS_ID,
    token: "token123",
  };

  const result = await callReceiveMessage(payload);

  assertEquals(result.status, 200);
  assertExists(result.data.success);
  assertEquals(result.data.success, true);
});
```

**Test Suite with Subtests:**

```typescript
Deno.test("Validation suite", async (t) => {
  await t.step("validateEmail accepts valid emails", () => {
    assertEquals(validateEmail("test@example.com"), true);
  });

  await t.step("validateEmail rejects invalid emails", () => {
    assertEquals(validateEmail("invalid"), false);
  });

  await t.step("normalizePhone handles Brazilian format", () => {
    assertEquals(normalizePhone("11999999999"), "+5511999999999");
  });
});
```

## Mocking

**Framework:** Manual mocking (Deno doesn't have built-in mocking)

**Patterns:**

1. **Dependency Injection for testability:**
```typescript
// Pass dependencies as parameters rather than importing directly
async function processMessage(
  message: Message,
  supabaseClient: SupabaseClient, // Injected
  logger: Logger                    // Injected
): Promise<void> {
  // Use injected dependencies
}

// In tests
const mockSupabase = {
  from: () => ({ select: () => ({}) }),
};
const mockLogger = {
  info: () => {},
  error: () => {},
};

await processMessage(message, mockSupabase, mockLogger);
```

2. **For services (in `_shared/`), create test doubles:**
```typescript
// service.test.ts
class MockSupabase {
  from(table: string) {
    return {
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({
            data: { id: "test-123" },
            error: null,
          }),
        }),
      }),
    };
  }
}

Deno.test("getOrCreateDeal returns existing deal", async () => {
  const mockDb = new MockSupabase();
  const result = await getOrCreateDeal("contact-1", "agent-1", mockDb);

  assertExists(result);
  assertEquals(result.id, "test-123");
});
```

3. **Environment variable mocking:**
```typescript
// Override env vars for test
const originalEnv = Deno.env.get("TEST_VAR");
Deno.env.set("TEST_VAR", "test-value");

try {
  // Test code that uses TEST_VAR
} finally {
  // Restore original
  if (originalEnv) Deno.env.set("TEST_VAR", originalEnv);
}
```

**What to Mock:**
- External API calls (WhatsApp, OpenAI, etc.) — use HTTP mocking with `fetch`
- Database calls in unit tests — use dependency injection with mock objects
- Environment variables for configuration

**What NOT to Mock:**
- Pure utility functions (validation, formatting, error handling)
- Zod schemas (test with real data)
- Local services when testing integration (only mock external APIs)
- Deno standard library functions

## Fixtures and Factories

**Test Data:**

Location: `supabase/functions/_tests/` (co-located with tests)

```typescript
// utils.test.ts - inline fixtures
const validPayload = {
  business_id: "123e4567-e89b-12d3-a456-426614174000",
  contact_id: "550e8400-e29b-41d4-a716-446655440001",
  message: "Hello",
};

const invalidPayload = {
  business_id: "not-a-uuid",
  contact_id: "",
  message: "",
};

// receive-message.test.ts - payload factory
function createUAZApiPayload(overrides?: Record<string, unknown>) {
  return {
    message: {
      messageType: "TextMessage",
      text: "Test message",
      fromMe: false,
      timestamp: Date.now(),
      chatid: "+5511999999999@s.whatsapp.net",
    },
    contact: { id: "contact@whatsapp.net", name: "Test User" },
    instanceId: "instance-123",
    token: "token-123",
    ...overrides,
  };
}

Deno.test("receive-message: handles custom payloads", async () => {
  const payload = createUAZApiPayload({
    message: { ...createUAZApiPayload().message, text: "Custom text" }
  });

  const result = await callReceiveMessage(payload);
  assertEquals(result.status, 200);
});
```

**Fixtures are:**
- Created inline in test files when simple
- Reusable factory functions when complex
- Never in separate fixture files (keep tests self-contained)

## Coverage

**Requirements:** No explicit target enforced, but aim for > 70%

**View Coverage:**
```bash
# Deno provides basic coverage
deno test --coverage=./coverage supabase/functions/

# Generate coverage report
deno coverage --exclude=node_modules ./coverage
```

**Areas with Highest Priority:**
1. Error handling (all ErrorCode paths)
2. Validation functions (valid and invalid inputs)
3. Response creation (success and error responses)
4. Service layer public functions (getOrCreateDeal, updateDealStage, etc.)

## Test Types

**Unit Tests (in `_tests/`):**
- Scope: Single function or utility in isolation
- Setup: Minimal, no external dependencies
- Speed: < 100ms per test
- Files: `utils.test.ts`, `validation.test.ts`
- Example: Testing `validatePhone()`, `normalizePhone()`, `createSuccessResponse()`

```typescript
Deno.test("normalizePhone: converts Brazilian formats", () => {
  assertEquals(normalizePhone("(11) 99999-9999"), "+5511999999999");
  assertEquals(normalizePhone("11 99999-9999"), "+5511999999999");
  assertEquals(normalizePhone("+55 11 99999-9999"), "+5511999999999");
});
```

**Integration Tests (in `_tests/`):**
- Scope: Full Edge Function with database and external services
- Setup: Real Supabase instance (production or local), real credentials
- Speed: 1-10 seconds per test
- Files: `{function-name}.test.ts` (e.g., `receive-message.test.ts`)
- Requires: Environment variables configured in `.env.test`

```typescript
Deno.test("receive-message: end-to-end text message flow", async () => {
  const payload = createUAZApiPayload({
    message: { text: "What is the price?" }
  });

  const result = await callReceiveMessage(payload);

  assertEquals(result.status, 200);
  assertEquals(result.data.success, true);

  // Can verify database state if needed:
  // const { data: message } = await supabase
  //   .from("messages")
  //   .select("*")
  //   .eq("contact_id", TEST_CONTACT_ID)
  //   .order("created_at", { ascending: false })
  //   .limit(1)
  //   .single();
});
```

**E2E Tests:**
- Status: Not automated (manual testing via test interface)
- Scope: Full user journey (message → agent → response)
- Covered by: Integration tests + manual verification
- No separate E2E test files (integration tests serve this purpose)

## Common Patterns

**Async Testing with Deno:**

```typescript
// Simple async test
Deno.test("async operation completes", async () => {
  const result = await someAsyncOperation();
  assertEquals(result.success, true);
});

// With timeout
Deno.test("operation respects timeout", async () => {
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Timeout")), 5000)
  );

  assertThrows(async () => {
    await Promise.race([someSlowOperation(), timeoutPromise]);
  });
});
```

**Error Testing:**

```typescript
// Testing that errors are thrown
Deno.test("validate throws on invalid schema", () => {
  const schema = z.object({ email: z.string().email() });

  assertThrows(
    () => validate({ email: "not-an-email" }, schema),
    AppError,
    "Validation failed"
  );
});

// Testing error properties
Deno.test("AppError includes context", () => {
  const error = new AppError(
    ErrorCode.NOT_FOUND,
    "Contact not found",
    404,
    { contactId: "123" }
  );

  assertEquals(error.context?.contactId, "123");
  assertEquals(error.statusCode, 404);
});

// Testing error handling in try-catch
Deno.test("error handler processes AppError", async () => {
  try {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Invalid data", 400);
  } catch (error) {
    if (error instanceof AppError) {
      const response = createErrorResponse(
        error.code,
        error.statusCode,
        error.message
      );
      assertEquals(response.status, 400);

      const body = await response.json();
      assertEquals(body.error, ErrorCode.VALIDATION_ERROR);
    }
  }
});
```

**Response Testing:**

```typescript
Deno.test("createSuccessResponse includes elapsed time", async () => {
  const response = createSuccessResponse({ id: "123" }, 42);

  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");

  const body = await response.json();
  assertEquals(body.success, true);
  assertEquals(body.data.id, "123");
  assertEquals(body.elapsed_ms, 42);
});

Deno.test("createErrorResponse sets correct status", async () => {
  const response = createErrorResponse(
    ErrorCode.NOT_FOUND,
    404,
    "Resource not found"
  );

  assertEquals(response.status, 404);

  const body = await response.json();
  assertEquals(body.success, false);
  assertEquals(body.error, ErrorCode.NOT_FOUND);
  assertEquals(body.message, "Resource not found");
});
```

## Running Tests

**Before Pushing Code:**

```bash
# 1. Type check
deno check supabase/functions/**/*.ts

# 2. Format check
deno fmt --check supabase/functions/

# 3. Lint
deno lint supabase/functions/

# 4. Run unit tests
deno test --allow-env supabase/functions/_tests/utils.test.ts

# 5. Run integration tests (requires .env.test)
deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts

# Or one combined command
deno task test:prod
```

**GitHub Actions CI (in `.github/workflows/lint.yml`):**
```bash
deno fmt --check supabase/functions/
deno lint supabase/functions/
deno check supabase/functions/**/*.ts
```

## Checklist for Writing Tests

- [ ] Test file named `{module}.test.ts` in `_tests/`
- [ ] Tests follow Deno test syntax with `Deno.test()`
- [ ] Assertions import from `std-assert`
- [ ] Test names are descriptive and use consistent format
- [ ] At least one happy path test
- [ ] At least one error path test (if applicable)
- [ ] Tests don't depend on external state (self-contained)
- [ ] Test data uses realistic values (UUIDs, phone numbers, etc.)
- [ ] No hardcoded credentials in tests
- [ ] Integration tests use environment variables
- [ ] Type safety checked with `deno check`

---

*Testing analysis: 2026-03-24*
