---
paths: supabase/functions/_shared/**/*.ts
---

# Padroes para Codigo Compartilhado (_shared/)

## Organizacao de Tipos

### Export Central (types/index.ts)

```typescript
// SEMPRE exportar tudo de types/ aqui
export * from "./api.types.ts";
export * from "./contact.types.ts";
export * from "./message.types.ts";
export * from "./agent.types.ts";
export * from "./journey.types.ts";
export * from "./session.types.ts";
export * from "./platform.types.ts";
export * from "./crm.types.ts";
export * from "./tag.types.ts";
export * from "./context.types.ts";
```

### Estrutura de Tipo

```typescript
// CORRETO: Tipos bem documentados
/** Request payload para criar contato */
export interface CreateContactRequest {
  /** UUID do negocio */
  businessId: string;
  /** Nome completo */
  name: string;
  /** Email (opcional) */
  email?: string;
}

// ERRADO: Tipos genericos
export interface GenericResponse {
  data: any; // NUNCA usar any
}
```

### Imports de Tipos

```typescript
// CORRETO: Type imports separados
import type { Contact, Message, JourneyStep } from "./types/index.ts";

// CORRETO: Value imports agrupados
import { logger } from "./logger.ts";
import { supabase } from "./supabase.ts";

// ERRADO: Misturar types com values
import { Contact, logger } from "./index.ts";
```

## Padroes de Helpers

### Estrutura de Helper

```typescript
// Arquivo: helpers/crm-helper.ts
// Responsabilidade: TODAS as operacoes de CRM

import type { Contact, Deal } from "../types/index.ts";
import { logger } from "../logger.ts";
import { supabase } from "../supabase.ts";
import { AppError, ErrorCode } from "../utils/error-handler.ts";

/** Busca ou cria um deal para um contact */
export async function getOrCreateDeal(
  businessId: string,
  contactId: string,
  stageId?: string,
): Promise<Deal> {
  // Implementacao
}

/** Atualiza o stage de um deal */
export async function updateDealStage(
  dealId: string,
  newStage: string,
): Promise<Deal> {
  // Implementacao
}
```

### Responsabilidade Unica

```typescript
// CORRETO: Um arquivo = um dominio
// helpers/crm-helper.ts    → Tudo sobre CRM
// helpers/journey-helper.ts → Tudo sobre journeys
// helpers/tags-helper.ts    → Tudo sobre tags

// ERRADO: Helpers mistos
// utils.ts → Multiplos dominios misturados
```

### Exports Explicitos

```typescript
// PUBLICO - Exportado para outras funcoes
export async function getOrCreateDeal(...) {}
export async function updateDealStage(...) {}

// PRIVADO - Interno ao helper (prefixo _)
function _validateDealData(...) {}
async function _checkDealConflicts(...) {}
```

## Utils (Funcoes Puras)

### validation.ts

```typescript
import { AppError, ErrorCode } from "./error-handler.ts";

/** Valida campos obrigatorios */
export function validateRequired<T extends Record<string, unknown>>(
  data: T,
  fields: (keyof T)[],
): void {
  const missing = fields.filter((f) => !data[f]);
  if (missing.length > 0) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Missing required fields: ${missing.join(", ")}`,
      400,
    );
  }
}

/** Valida formato de email */
export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Valida formato de telefone */
export function validatePhone(phone: string): boolean {
  return /^\+?[1-9]\d{10,14}$/.test(phone.replace(/\D/g, ""));
}
```

### response.ts

```typescript
import { CORS_HEADERS } from "./cors.ts";

interface SuccessResponse<T> {
  success: true;
  data: T;
  elapsed_ms?: number;
}

interface ErrorResponse {
  success: false;
  error: string;
  message?: string;
}

/** Cria response de sucesso padronizada */
export function createSuccessResponse<T>(
  data: T,
  elapsed?: number,
): Response {
  const body: SuccessResponse<T> = {
    success: true,
    data,
    ...(elapsed && { elapsed_ms: elapsed }),
  };

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

/** Cria response de erro padronizada */
export function createErrorResponse(
  error: string,
  status = 500,
  message?: string,
): Response {
  const body: ErrorResponse = {
    success: false,
    error,
    ...(message && { message }),
  };

  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}
```

### error-handler.ts

```typescript
/** Codigos de erro padronizados */
export enum ErrorCode {
  VALIDATION_ERROR = "VALIDATION_ERROR",
  NOT_FOUND = "NOT_FOUND",
  UNAUTHORIZED = "UNAUTHORIZED",
  DATABASE_ERROR = "DATABASE_ERROR",
  PLATFORM_ERROR = "PLATFORM_ERROR",
  PROCESSING_ERROR = "PROCESSING_ERROR",
  EXTERNAL_API_ERROR = "EXTERNAL_API_ERROR",
  TIMEOUT = "TIMEOUT",
  RATE_LIMITED = "RATE_LIMITED",
}

/** Erro tipado da aplicacao */
export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public statusCode: number = 500,
    public context?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** Cria AppError de forma conveniente */
export function createAppError(
  code: ErrorCode,
  message: string,
  statusCode = 500,
  context?: Record<string, unknown>,
): AppError {
  return new AppError(code, message, statusCode, context);
}
```

### cors.ts

```typescript
/** Headers CORS padrao */
export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
} as const;

/** Handle request OPTIONS */
export function handleCORS(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  return null;
}
```

## Logger Estruturado

### createLogContext

```typescript
// CORRETO: Extrair contexto da requisicao
const logCtx = {
  businessId: body.business_id,
  contactId: body.contact_id,
  sessionId: session?.id,
};

logger.info("Operation started", logCtx);

// ERRADO: Log sem contexto
logger.info("Doing stuff"); // Impossivel rastrear
```

### Niveis de Log

```typescript
// CORRETO: Nivel apropriado
logger.debug("Processing step", context);  // Debugging
logger.info("Action started", context);    // Informacao geral
logger.success("Complete", context);       // Sucesso
logger.warn("Deprecated API", context);    // Aviso
logger.error("Failed", { error, ...ctx }); // Erro

// ERRADO
console.log(error); // NUNCA usar console
logger.info("ERROR: failed"); // Usar level correto
```

## Quando Criar Helper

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

## Evolucao de Codigo

```
Fase 1: Logica inline na function
    ↓
Fase 2: Funcao privada _ dentro do arquivo
    ↓
Fase 3: Helper em _shared/ quando usada em 2+ functions
    ↓
Fase 4: Helper + tipos + documentacao + testes
```

## Naming

| Tipo | Convencao | Exemplo |
|------|-----------|---------|
| Helper file | kebab-case | `crm-helper.ts` |
| Util file | kebab-case | `error-handler.ts` |
| Funcao publica | camelCase | `getOrCreateDeal` |
| Funcao privada | _camelCase | `_validateData` |
| Interface | PascalCase | `DealData` |
| Enum | PascalCase | `ErrorCode` |
| Constante | SCREAMING_SNAKE | `CORS_HEADERS` |
