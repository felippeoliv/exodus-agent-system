---
description: Criar novo helper em _shared/helpers/
argument-hint: <helper-name>
allowed-tools: Write, Read, Bash(mkdir:*)
---

## Criar Novo Helper: $ARGUMENTS

### Quando Criar Helper

```
CRIAR quando:
- Logica usada em 2+ functions
- Complexa o suficiente para merecer isolamento
- Dominio bem definido (CRM, Journey, Tags, etc)

NAO CRIAR quando:
- Logica usada em apenas 1 function
- Muito simples (1-2 linhas)
- Especifico de uma unica funcao
```

### Estrutura

Criar em `supabase/functions/_shared/helpers/$ARGUMENTS-helper.ts`

### Template

```typescript
// =============================================================================
// $ARGUMENTS Helper
// Responsabilidade: [DESCREVER DOMINIO]
// =============================================================================

import type { /* Types necessarios */ } from "../types/index.ts";
import { logger } from "../logger.ts";
import { supabase } from "../supabase.ts";
import { AppError, ErrorCode } from "../utils/error-handler.ts";

// =============================================================================
// FUNCOES PUBLICAS
// =============================================================================

/**
 * [Descricao da funcao]
 * @param businessId - ID do negocio
 * @param contactId - ID do contato
 * @returns [Tipo de retorno]
 * @throws AppError se [condicao de erro]
 */
export async function getOrCreate$ARGUMENTS(
  businessId: string,
  contactId: string,
): Promise<ReturnType> {
  // Validacao
  if (!businessId || !contactId) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      "businessId and contactId are required",
      400,
    );
  }

  // Buscar existente
  const existing = await _findExisting(businessId, contactId);
  if (existing) {
    return existing;
  }

  // Criar novo
  return await _createNew(businessId, contactId);
}

/**
 * [Descricao da funcao]
 */
export async function update$ARGUMENTS(
  id: string,
  data: UpdateData,
): Promise<ReturnType> {
  const { data: result, error } = await supabase
    .from("table_name")
    .update(data)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    throw new AppError(
      ErrorCode.DATABASE_ERROR,
      `Failed to update: ${error.message}`,
      500,
      { id, error: error.message },
    );
  }

  return result;
}

// =============================================================================
// FUNCOES PRIVADAS
// =============================================================================

async function _findExisting(
  businessId: string,
  contactId: string,
): Promise<ReturnType | null> {
  const { data, error } = await supabase
    .from("table_name")
    .select("*")
    .eq("business_id", businessId)
    .eq("contact_id", contactId)
    .maybeSingle();

  if (error) {
    logger.warn("Error finding existing", { error: error.message });
    return null;
  }

  return data;
}

async function _createNew(
  businessId: string,
  contactId: string,
): Promise<ReturnType> {
  const { data, error } = await supabase
    .from("table_name")
    .insert({
      business_id: businessId,
      contact_id: contactId,
    })
    .select()
    .single();

  if (error) {
    throw new AppError(
      ErrorCode.DATABASE_ERROR,
      `Failed to create: ${error.message}`,
      500,
      { businessId, contactId, error: error.message },
    );
  }

  return data;
}

// =============================================================================
// TYPES (se especificos deste helper)
// =============================================================================

interface UpdateData {
  // Campos atualizaveis
}

type ReturnType = {
  id: string;
  business_id: string;
  contact_id: string;
  // Outros campos
};
```

### Checklist

- [ ] Nome do arquivo segue padrao `<dominio>-helper.ts`
- [ ] Funcoes publicas documentadas com JSDoc
- [ ] Funcoes privadas com prefixo `_`
- [ ] Usa AppError para erros
- [ ] Usa types de `../types/index.ts` quando possivel
- [ ] Imports organizados (types, logger, supabase, utils)
- [ ] Logica de negocio isolada
- [ ] Nao depende de Request/Response (puro)

### Proximos Passos

1. Implementar funcoes especificas do dominio
2. Adicionar types em `_shared/types/` se necessario
3. Criar testes em `_tests/unit/helpers/$ARGUMENTS.test.ts`
4. Usar nas Edge Functions:
   ```typescript
   import { getOrCreate$ARGUMENTS } from "../_shared/helpers/$ARGUMENTS-helper.ts";
   ```

### Exemplos de Helpers Existentes

```
_shared/helpers/
├── crm-helper.ts      # getOrCreateDeal, updateDealStage, moveDealToPipeline
├── journey-helper.ts  # resolveVariables, scheduleAction, enrollContact
├── tags-helper.ts     # addTagToContact, removeTag, syncTags
├── session-helper.ts  # getOrCreateSession, updateSessionState
└── contact-helper.ts  # updateContactStatus, mergeContacts
```
