---
paths: "{tests,test,_tests}/**/*.{ts,sh}", "supabase/functions/**/*.test.ts"
---

# Padroes de Testes - Exodus

## Estrategia de Testes

### Camadas

```
1. Unit Tests (funcoes puras)
   └─ Helpers em _shared/
   └─ Validacao, utils

2. Integration Tests (Edge Functions)
   └─ Funcao + banco + externos
   └─ curl commands, test data

3. E2E Tests (workflows completos)
   └─ receive-message → langchain → send-message
```

## Unit Tests (Deno)

### Setup

```typescript
import { assertEquals, assertThrows } from "std/assert/mod.ts";
import { validateRequired } from "../_shared/utils/validation.ts";
import { AppError } from "../_shared/utils/error-handler.ts";

Deno.test("validateRequired throws on missing field", () => {
  const data = { name: "Test" };

  assertThrows(
    () => validateRequired(data, ["name", "email"]),
    AppError,
    "Missing required fields",
  );
});
```

### Pattern para Helpers

```typescript
Deno.test("Journey variables", async (t) => {
  await t.step("resolveVariables replaces {{contact.name}}", async () => {
    const contact = { id: "1", name: "Alice" };
    const template = "Hello {{contact.name}}!";

    const result = await resolveVariables(template, { contact });
    assertEquals(result, "Hello Alice!");
  });

  await t.step("resolveVariables handles missing vars", async () => {
    const template = "Hello {{contact.name}}!";

    const result = await resolveVariables(template, {});
    assertEquals(result.includes("{{"), true);
  });
});
```

## Integration Tests (Curl)

### Test Script

```bash
#!/bin/bash
# tests/integration/test-send-message.sh

FUNCTION_URL="http://localhost:54321/functions/v1/send-message"

# Test: Send message
RESPONSE=$(curl -s -X POST "$FUNCTION_URL" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $SUPABASE_ANON_KEY" \
  -d '{
    "business_id": "550e8400-e29b-41d4-a716-446655440000",
    "contact_id": "550e8400-e29b-41d4-a716-446655440001",
    "message": "Hello!"
  }')

# Validate response
if echo "$RESPONSE" | jq -e '.success == true' > /dev/null; then
  echo "PASS: send-message"
else
  echo "FAIL: send-message"
  echo "$RESPONSE"
  exit 1
fi
```

### Validation Query

```sql
-- tests/queries/validate-send-message.sql

SELECT
  id,
  contact_id,
  message_text,
  status
FROM messages
WHERE contact_id = '550e8400-e29b-41d4-a716-446655440001'
ORDER BY created_at DESC
LIMIT 1;
```

## Test Data

### Seeds

```sql
-- tests/seeds/contacts.sql

INSERT INTO contacts (id, business_id, name, phone, status)
VALUES
  ('550e8400-e29b-41d4-a716-446655440001',
   '550e8400-e29b-41d4-a716-446655440000',
   'Alice',
   '+5511999999999',
   'active')
ON CONFLICT DO NOTHING;
```

### Reset Script

```bash
#!/bin/bash
# tests/reset-db.sh

psql -d supabase -c "TRUNCATE contacts, messages CASCADE;"
psql -d supabase < tests/seeds/contacts.sql
echo "Database reset"
```

## Estrutura de Testes

```
supabase/functions/
├── _tests/
│   ├── unit/
│   │   ├── validation.test.ts
│   │   ├── response.test.ts
│   │   └── helpers/
│   │       ├── crm.test.ts
│   │       └── journey.test.ts
│   │
│   ├── integration/
│   │   ├── setup.sh
│   │   ├── test-send-message.sh
│   │   └── test-receive-message.sh
│   │
│   ├── fixtures/
│   │   ├── webhooks.ts
│   │   └── contacts.ts
│   │
│   └── mocks/
│       ├── supabase.ts
│       └── platforms.ts
```

## Checklist Pre-Push

```bash
# 1. Type check
deno check supabase/functions/**/*.ts

# 2. Lint
deno lint supabase/functions/

# 3. Format
deno fmt --check supabase/functions/

# 4. Unit tests
deno test supabase/functions/_tests/unit/

# 5. Integration tests (se local running)
./tests/integration/setup.sh
```

## deno.json Tasks

```json
{
  "tasks": {
    "test": "deno test --allow-env --allow-net supabase/functions/_tests",
    "test:unit": "deno test --allow-env supabase/functions/_tests/unit",
    "test:watch": "deno test --watch --allow-env supabase/functions/_tests"
  }
}
```

## Regras

1. SEMPRE testar helpers antes de usar em funcoes
2. SEMPRE ter pelo menos 1 teste por helper publico
3. SEMPRE usar fixtures para dados de teste
4. NUNCA hardcode IDs em testes (usar fixtures)
5. NUNCA depender de estado externo em unit tests
