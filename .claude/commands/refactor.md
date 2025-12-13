---
description: Guia para refatorar Edge Functions existentes para novos padroes
argument-hint: <function-name>
allowed-tools: Read, Edit, Glob, Grep
---

## Refatorar Edge Function: $ARGUMENTS

### Checklist de Refatoracao

Use este guia para atualizar funcoes existentes para os novos padroes.

### 1. Imports

```typescript
// ANTES (antigo)
import { serve } from "std/http/server.ts";

// DEPOIS (novo)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
```

### 2. CORS

```typescript
// ANTES (inline)
if (req.method === "OPTIONS") {
  return new Response("ok", {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "...",
    },
  });
}

// DEPOIS (helper)
import { handleCORS } from "../_shared/utils/cors.ts";

const corsResponse = handleCORS(req);
if (corsResponse) return corsResponse;
```

### 3. Validacao

```typescript
// ANTES (manual)
if (!body.business_id) {
  return new Response(
    JSON.stringify({ success: false, error: "Missing business_id" }),
    { status: 400, headers: { "Content-Type": "application/json" } }
  );
}

// DEPOIS (helper)
import { validateRequired } from "../_shared/utils/validation.ts";

validateRequired(body, ["business_id", "contact_id"]);
```

### 4. Response

```typescript
// ANTES (manual)
return new Response(
  JSON.stringify({ success: true, data: result }),
  { status: 200, headers: { "Content-Type": "application/json" } }
);

// DEPOIS (helper)
import { createSuccessResponse } from "../_shared/utils/response.ts";

return createSuccessResponse(result, elapsed);
```

### 5. Error Handling

```typescript
// ANTES (generico)
catch (error) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  return new Response(
    JSON.stringify({ success: false, error: errorMessage }),
    { status: 500, headers: { "Content-Type": "application/json" } }
  );
}

// DEPOIS (tipado)
import { AppError, ErrorCode } from "../_shared/utils/error-handler.ts";
import { createErrorResponse } from "../_shared/utils/response.ts";

catch (error) {
  if (error instanceof AppError) {
    logger.error("Operation failed", {
      code: error.code,
      message: error.message,
      context: error.context,
    });
    return createErrorResponse(error.code, error.statusCode, error.message);
  }

  const errorMessage = error instanceof Error ? error.message : String(error);
  logger.error("Unexpected error", { error: errorMessage });
  return createErrorResponse(ErrorCode.PROCESSING_ERROR, 500, errorMessage);
}
```

### 6. Lancar Erros

```typescript
// ANTES
throw new Error("Contact not found");

// DEPOIS
throw new AppError(
  ErrorCode.NOT_FOUND,
  "Contact not found",
  404,
  { contactId: body.contact_id }
);
```

### Passos para Refatorar

1. **Ler funcao existente**
   ```
   Read supabase/functions/$ARGUMENTS/index.ts
   ```

2. **Identificar patterns antigos**
   - CORS inline?
   - Validacao manual?
   - Response manual?
   - Error handling generico?

3. **Adicionar imports necessarios**
   ```typescript
   import { handleCORS } from "../_shared/utils/cors.ts";
   import { validateRequired } from "../_shared/utils/validation.ts";
   import { createSuccessResponse, createErrorResponse } from "../_shared/utils/response.ts";
   import { AppError, ErrorCode } from "../_shared/utils/error-handler.ts";
   ```

4. **Substituir patterns antigos**
   - Seguir checklist acima

5. **Verificar types**
   ```bash
   deno check supabase/functions/$ARGUMENTS/index.ts
   ```

6. **Formatar**
   ```bash
   deno fmt supabase/functions/$ARGUMENTS/index.ts
   ```

7. **Testar**
   ```bash
   supabase functions serve $ARGUMENTS
   ```

### Ordem de Prioridade para Refatoracao

```
1. receive-message (1020 lines) - CRITICO
2. send-message (775 lines) - CRITICO
3. process-message (420 lines) - ALTO
4. invoke-agent - MEDIO
5. Demais funcoes - BAIXO
```

### Metricas de Sucesso

- [ ] Todos os imports usando novos paths
- [ ] CORS usando handleCORS helper
- [ ] Validacao usando validateRequired
- [ ] Responses usando createSuccessResponse/createErrorResponse
- [ ] Errors usando AppError com ErrorCode
- [ ] deno check passa sem erros
- [ ] deno lint passa sem warnings
- [ ] Funcao testada e funcionando
