---
paths: "**/*.ts"
---

# TypeScript Standards (Deno)

## Type Safety

```typescript
// CORRETO: Tipos explícitos
interface RequestPayload {
  contact_id: string;
  message: string;
  options?: MessageOptions;
}

const body: RequestPayload = await req.json();

// ERRADO: any
const body: any = await req.json(); // NUNCA

// CORRETO: unknown quando tipo não é conhecido
const data: unknown = await fetchData();
if (isContactData(data)) {
  // type guard
}
```

## Error Handling

```typescript
// CORRETO: Type-safe error handling
try {
  const result = await operation();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  logger.error("Operation failed", { error: message });
}

// ERRADO: catch sem tratamento
try {
  await operation();
} catch (e) {
  console.log(e); // NUNCA
}
```

## Async/Await

```typescript
// CORRETO: Parallel quando possível
const [contacts, agents] = await Promise.all([
  fetchContacts(),
  fetchAgents(),
]);

// ERRADO: Sequential desnecessário
const contacts = await fetchContacts();
const agents = await fetchAgents(); // Poderia ser paralelo
```

## Imports

```typescript
// CORRETO: Type imports separados
import type { Contact, Agent } from "../_shared/types/index.ts";
import { logger } from "../_shared/logger.ts";

// CORRETO: Deno imports com versão
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";

// Alias para stdlib
import { serve } from "std/http/server.ts";
```

## Nullish Handling

```typescript
// CORRETO: Optional chaining e nullish coalescing
const name = contact?.name ?? "Unknown";
const phone = data.phone || throw new Error("Phone required");

// CORRETO: Early return para null checks
if (!contact) {
  return new Response(
    JSON.stringify({ success: false, error: "Contact not found" }),
    { status: 404 }
  );
}
// Daqui em diante, contact é garantido
```

## Naming

| Tipo | Convenção | Exemplo |
|------|-----------|---------|
| Variáveis | camelCase | `contactId`, `messageCount` |
| Funções | camelCase | `sendMessage`, `getContact` |
| Interfaces | PascalCase | `ContactData`, `MessageOptions` |
| Types | PascalCase | `Status`, `TriggerType` |
| Constantes | SCREAMING_SNAKE | `MAX_RETRIES`, `DEFAULT_TIMEOUT` |
| Enums | PascalCase + SCREAMING_SNAKE | `Status.ACTIVE` |

## Formatting

Usar `deno fmt` automaticamente via hook. Configuração:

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
