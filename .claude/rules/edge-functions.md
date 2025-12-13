---
paths: supabase/functions/**/*.ts
---

# Edge Functions Standards

## Estrutura Obrigatoria

Toda Edge Function DEVE seguir este padrao:

```typescript
// =============================================================================
// FUNCTION-NAME - Descricao breve
// =============================================================================

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import { handleCORS, CORS_HEADERS } from "../_shared/utils/cors.ts";
import { validateRequired } from "../_shared/utils/validation.ts";
import {
  createSuccessResponse,
  createErrorResponse,
} from "../_shared/utils/response.ts";
import { AppError, ErrorCode } from "../_shared/utils/error-handler.ts";
import type { FunctionRequest, FunctionResponse } from "../_shared/types/index.ts";

Deno.serve(async (req) => {
  // 1. CORS - usar helper
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

  const start = performance.now();

  try {
    // 2. Parse e validacao
    const body: FunctionRequest = await req.json();

    // 3. Validacao com helper
    validateRequired(body, ["business_id", "contact_id"]);

    // 4. Log context
    const logCtx = {
      businessId: body.business_id,
      contactId: body.contact_id,
    };
    logger.info("Operation started", logCtx);

    // 5. Business logic
    const result = await doSomething(body);

    // 6. Success response com helper
    const elapsed = Math.round(performance.now() - start);
    logger.success("Operation completed", { ...logCtx, elapsed });

    return createSuccessResponse(result, elapsed);

  } catch (error) {
    // 7. Error handling com AppError
    if (error instanceof AppError) {
      logger.error("Operation failed", {
        code: error.code,
        message: error.message,
        context: error.context,
      });
      return createErrorResponse(error.code, error.statusCode, error.message);
    }

    // 8. Erro desconhecido
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Unexpected error", { error: errorMessage });

    return createErrorResponse(
      ErrorCode.PROCESSING_ERROR,
      500,
      errorMessage,
    );
  }
});
```

## Imports Padronizados

```typescript
// Runtime types (SEMPRE primeiro)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Core shared
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";

// Utils (funcoes puras)
import { handleCORS, CORS_HEADERS } from "../_shared/utils/cors.ts";
import { validateRequired, validateEmail } from "../_shared/utils/validation.ts";
import { createSuccessResponse, createErrorResponse } from "../_shared/utils/response.ts";
import { AppError, ErrorCode } from "../_shared/utils/error-handler.ts";

// Types (SEMPRE com "type")
import type {
  Contact,
  Message,
  AgentContext,
} from "../_shared/types/index.ts";

// Helpers (logica de negocio)
import { getOrCreateDeal, updateDealStage } from "../_shared/helpers/crm-helper.ts";
import { resolveVariables } from "../_shared/helpers/journey-helper.ts";
```

## Error Handling

### AppError e ErrorCode

```typescript
// Lancar erro tipado
throw new AppError(
  ErrorCode.VALIDATION_ERROR,
  "Contact not found",
  404,
  { contactId: body.contact_id }
);

// Lancar erro de banco
throw new AppError(
  ErrorCode.DATABASE_ERROR,
  "Failed to update deal",
  500,
  { dealId, error: dbError.message }
);

// Lancar erro de plataforma externa
throw new AppError(
  ErrorCode.PLATFORM_ERROR,
  "Failed to send WhatsApp message",
  502,
  { platform: "uazapi", instanceId }
);
```

### ErrorCodes Disponiveis

```typescript
ErrorCode.VALIDATION_ERROR  // 400 - Dados invalidos
ErrorCode.NOT_FOUND         // 404 - Recurso nao encontrado
ErrorCode.UNAUTHORIZED      // 401 - Nao autorizado
ErrorCode.DATABASE_ERROR    // 500 - Erro de banco
ErrorCode.PLATFORM_ERROR    // 502 - Erro de plataforma externa
ErrorCode.PROCESSING_ERROR  // 500 - Erro de processamento
ErrorCode.EXTERNAL_API_ERROR // 502 - Erro de API externa
ErrorCode.TIMEOUT           // 504 - Timeout
ErrorCode.RATE_LIMITED      // 429 - Rate limit
```

## Response Pattern

### Sucesso

```typescript
// Simples
return createSuccessResponse({ id: "123", status: "created" });

// Com elapsed time
return createSuccessResponse(data, elapsed);

// Output:
// { success: true, data: { id: "123", status: "created" }, elapsed_ms: 42 }
```

### Erro

```typescript
// Com AppError
return createErrorResponse(error.code, error.statusCode, error.message);

// Output:
// { success: false, error: "VALIDATION_ERROR", message: "Contact not found" }
```

## Validacao

### Campos Obrigatorios

```typescript
// Valida e lanca AppError se faltar
validateRequired(body, ["business_id", "contact_id", "message"]);

// Se body = { business_id: "123" }, lanca:
// AppError(VALIDATION_ERROR, "Missing required fields: contact_id, message", 400)
```

### Validacao Customizada

```typescript
// Email
import { validateEmail } from "../_shared/utils/validation.ts";

if (body.email && !validateEmail(body.email)) {
  throw new AppError(
    ErrorCode.VALIDATION_ERROR,
    "Invalid email format",
    400,
    { email: body.email }
  );
}

// Phone
import { validatePhone } from "../_shared/utils/validation.ts";

if (!validatePhone(body.phone)) {
  throw new AppError(
    ErrorCode.VALIDATION_ERROR,
    "Invalid phone format",
    400,
    { phone: body.phone }
  );
}
```

## CORS

### Usando Helper

```typescript
// No inicio da funcao
const corsResponse = handleCORS(req);
if (corsResponse) return corsResponse;

// Se precisar headers CORS em outras respostas
import { CORS_HEADERS } from "../_shared/utils/cors.ts";

return new Response(body, {
  headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
});
```

## Logging

### Context Obrigatorio

```typescript
// CORRETO: Sempre incluir context rastreavel
const logCtx = {
  businessId: body.business_id,
  contactId: body.contact_id,
  sessionId: session?.id,
};

logger.info("Processing message", logCtx);
logger.success("Message sent", { ...logCtx, messageId: result.id });
logger.error("Failed to send", { ...logCtx, error: err.message });

// ERRADO: Log sem context
logger.info("Processing"); // Impossivel rastrear
console.log(error); // NUNCA usar console
```

### Niveis de Log

```typescript
logger.debug()   // Debugging detalhado
logger.info()    // Informacao geral
logger.success() // Operacao bem sucedida
logger.warn()    // Aviso
logger.error()   // Erro
```

## Regras

1. SEMPRE usar helpers de _shared/utils/ para CORS, validation, response
2. SEMPRE usar AppError com ErrorCode para erros
3. SEMPRE incluir logCtx com businessId, contactId
4. SEMPRE medir performance com `performance.now()`
5. SEMPRE importar types com `type` keyword
6. NUNCA usar `any` - use tipos especificos
7. NUNCA hardcode URLs ou credentials
8. NUNCA usar console.log - use logger
9. NUNCA expor stack traces em producao

## Naming

| Tipo | Convencao | Exemplo |
|------|-----------|---------|
| Funcao (diretorio) | kebab-case | `send-message` |
| Arquivo | kebab-case | `crm-helper.ts` |
| Interface | PascalCase | `ContactData` |
| Constante | SCREAMING_SNAKE | `MAX_RETRIES` |
| Funcao publica | camelCase | `getOrCreateDeal` |
| Funcao privada | _camelCase | `_validateData` |

## Anti-Patterns

```typescript
// ERRADO: CORS inline
if (req.method === "OPTIONS") {
  return new Response("ok", { headers: { ... } });
}

// CORRETO: Usar helper
const corsResponse = handleCORS(req);
if (corsResponse) return corsResponse;

// ERRADO: Validacao manual
if (!body.business_id) {
  return new Response(JSON.stringify({ error: "Missing business_id" }), ...);
}

// CORRETO: Usar helper
validateRequired(body, ["business_id"]);

// ERRADO: Response manual
return new Response(JSON.stringify({ success: true, data }), { status: 200 });

// CORRETO: Usar helper
return createSuccessResponse(data);

// ERRADO: Error handling generico
catch (error) {
  return new Response(JSON.stringify({ error: error.message }), { status: 500 });
}

// CORRETO: Error handling tipado
catch (error) {
  if (error instanceof AppError) {
    return createErrorResponse(error.code, error.statusCode, error.message);
  }
  return createErrorResponse(ErrorCode.PROCESSING_ERROR, 500, error.message);
}
```
