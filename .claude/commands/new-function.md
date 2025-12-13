---
description: Criar nova Edge Function seguindo padroes Exodus
argument-hint: <function-name>
allowed-tools: Write, Read, Bash(mkdir:*)
---

## Criar Nova Edge Function: $ARGUMENTS

### Estrutura

Criar em `supabase/functions/$ARGUMENTS/index.ts`

### Template

```typescript
// =============================================================================
// $ARGUMENTS - [DESCRICAO]
// =============================================================================

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import { handleCORS } from "../_shared/utils/cors.ts";
import { validateRequired } from "../_shared/utils/validation.ts";
import {
  createSuccessResponse,
  createErrorResponse,
} from "../_shared/utils/response.ts";
import { AppError, ErrorCode } from "../_shared/utils/error-handler.ts";

// Types
interface RequestPayload {
  business_id: string;
  contact_id: string;
  // TODO: Adicionar campos especificos
}

interface ResponseData {
  // TODO: Definir estrutura de resposta
}

Deno.serve(async (req) => {
  // 1. CORS
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

  const start = performance.now();

  try {
    // 2. Parse body
    const body: RequestPayload = await req.json();

    // 3. Validacao
    validateRequired(body, ["business_id", "contact_id"]);

    // 4. Log context
    const logCtx = {
      businessId: body.business_id,
      contactId: body.contact_id,
    };
    logger.info("$ARGUMENTS started", logCtx);

    // 5. Business logic
    // TODO: Implementar logica

    const result: ResponseData = {
      // TODO: Preencher resultado
    };

    // 6. Success response
    const elapsed = Math.round(performance.now() - start);
    logger.success("$ARGUMENTS completed", { ...logCtx, elapsed });

    return createSuccessResponse(result, elapsed);

  } catch (error) {
    // 7. Error handling
    if (error instanceof AppError) {
      logger.error("$ARGUMENTS failed", {
        code: error.code,
        message: error.message,
        context: error.context,
      });
      return createErrorResponse(error.code, error.statusCode, error.message);
    }

    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("$ARGUMENTS unexpected error", { error: errorMessage });

    return createErrorResponse(
      ErrorCode.PROCESSING_ERROR,
      500,
      errorMessage,
    );
  }
});
```

### Checklist

- [ ] Nome do diretorio em kebab-case
- [ ] Imports usando novos paths (_shared/utils/*)
- [ ] CORS usando handleCORS helper
- [ ] Validacao usando validateRequired
- [ ] Response usando createSuccessResponse
- [ ] Error handling usando AppError/ErrorCode
- [ ] Log context com businessId, contactId
- [ ] Types definidos (RequestPayload, ResponseData)

### Proximos Passos

1. Preencher interface `RequestPayload` com campos necessarios
2. Preencher interface `ResponseData` com estrutura de retorno
3. Implementar logica de negocio
4. Adicionar types em `_shared/types/` se reutilizaveis
5. Criar helper em `_shared/helpers/` se logica complexa
6. Testar localmente:
   ```bash
   supabase functions serve $ARGUMENTS
   ```
7. Verificar qualidade:
   ```bash
   deno check supabase/functions/$ARGUMENTS/index.ts
   deno lint supabase/functions/$ARGUMENTS/
   deno fmt supabase/functions/$ARGUMENTS/
   ```
8. Deploy:
   ```
   /deploy $ARGUMENTS
   ```

### Exemplos de Uso dos Helpers

```typescript
// Validacao de email/telefone
import { validateEmail, validatePhone } from "../_shared/utils/validation.ts";

if (body.email && !validateEmail(body.email)) {
  throw new AppError(ErrorCode.VALIDATION_ERROR, "Invalid email format", 400);
}

// Operacoes de CRM
import { getOrCreateDeal } from "../_shared/helpers/crm-helper.ts";

const deal = await getOrCreateDeal(body.business_id, body.contact_id);

// Operacoes de Journey
import { resolveVariables } from "../_shared/helpers/journey-helper.ts";

const message = await resolveVariables(template, { contact, deal });

// Operacoes de Tags
import { addTagToContact } from "../_shared/helpers/tags-helper.ts";

await addTagToContact(body.contact_id, "new-customer");
```

### Estrutura de Erros

```typescript
// Not Found
throw new AppError(ErrorCode.NOT_FOUND, "Contact not found", 404, { contactId });

// Validation Error
throw new AppError(ErrorCode.VALIDATION_ERROR, "Invalid phone format", 400, { phone });

// Database Error
throw new AppError(ErrorCode.DATABASE_ERROR, "Failed to save", 500, { error: dbError.message });

// Platform Error (APIs externas)
throw new AppError(ErrorCode.PLATFORM_ERROR, "WhatsApp send failed", 502, { platform: "uazapi" });
```
