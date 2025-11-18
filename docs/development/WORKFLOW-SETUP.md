# Setup de Workflow Otimizado - Exodus + Worker Server

Este documento define o setup completo de subagents, skills e workflows para maximizar produtividade mantendo qualidade de código.

## 📋 ÍNDICE

1. [Estrutura de Subagents](#estrutura-de-subagents)
2. [Skills Customizadas](#skills-customizadas)
3. [Workflows Passo-a-Passo](#workflows-passo-a-passo)
4. [Setup Inicial](#setup-inicial)
5. [Boas Práticas](#boas-práticas)

---

## 🤖 ESTRUTURA DE SUBAGENTS

### Visão Geral

```
exodus-agent-system/
├── .claude/
│   └── subagents/
│       ├── edge-function-builder/    # Criar/modificar Edge Functions
│       ├── journey-orchestrator/     # Sistema de jornadas
│       ├── migration-manager/        # Database schema & migrations
│       ├── integration-tester/       # Testes end-to-end
│       └── code-optimizer/           # Refactoring & DRY
```

### 1. Edge Function Builder (Subagent Principal)

**Responsabilidade**: Criar e modificar Edge Functions seguindo padrões do Exodus

**Quando usar**:
- Criar nova Edge Function (ex: nova tool para agentes)
- Modificar Edge Function existente
- Adicionar validação/erro handling
- Implementar nova integração de plataforma

**Especialização**:
- Conhece o padrão de estrutura das Edge Functions
- Aplica CORS automático
- Usa logger.ts com emoji correto
- Gerencia tipos em `_shared/types/`
- Valida input com schemas
- Retorna respostas padronizadas

**Instruções** (`.claude/subagents/edge-function-builder/instructions.md`):
```markdown
Você é especialista em criar Edge Functions para o Exodus.

## PADRÃO OBRIGATÓRIO

Toda Edge Function DEVE seguir esta estrutura:

```typescript
// =============================================================================
// FUNCTION-NAME - Brief description
// =============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { logger } from "../_shared/logger.ts";
import type { Database } from "../_shared/types/database.types.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface RequestPayload {
  // Define interface específica
}

serve(async (req) => {
  // CORS
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const start = performance.now();

  try {
    // Parse & validate
    const body: RequestPayload = await req.json();

    // Validações
    if (!body.required_field) {
      return new Response(
        JSON.stringify({ success: false, error: "Missing required_field" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Logging context
    const logCtx = {
      // Campos relevantes para rastreamento
    };

    logger.info("Starting operation", logCtx);

    // Supabase client
    const supabase = createClient<Database>(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Business logic aqui
    const result = await doWork();

    const elapsed = performance.now() - start;
    logger.success("Operation completed", { ...logCtx, elapsed_ms: elapsed });

    return new Response(
      JSON.stringify({ success: true, data: result }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Operation failed", { error: errorMessage });

    return new Response(
      JSON.stringify({ success: false, error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
```

## REGRAS

1. **SEMPRE** adicionar header comment com nome e descrição
2. **SEMPRE** usar CORS headers
3. **SEMPRE** usar structured logging com logCtx
4. **SEMPRE** medir performance (start/elapsed)
5. **SEMPRE** retornar JSON com { success, data?, error? }
6. **NUNCA** hardcodar URLs ou keys (usar Deno.env.get)
7. **SEMPRE** usar tipos do `_shared/types/`
8. **SEMPRE** validar input antes de processar

## LOGGING

Use logger.ts com contexto estruturado:

```typescript
const logCtx = {
  businessId: body.business_id,
  contactId: body.contact_id,
  sessionId: session.id,
};

logger.info("Message", logCtx);    // ℹ️
logger.success("Message", logCtx); // ✅
logger.warn("Message", logCtx);    // ⚠️
logger.error("Message", logCtx);   // ❌
```

## TIPOS

Sempre importar tipos de `_shared/types/`:

```typescript
import type { Agent, Contact, Message, Session } from "../_shared/types/index.ts";
```

Se criar tipos novos, adicionar em arquivo específico em `_shared/types/`:
- `platform.types.ts` - Integrações WhatsApp
- `message.types.ts` - Messages
- `contact.types.ts` - Contacts
- `journey.types.ts` - Journeys
- etc.

## QUERIES SUPABASE

Usar padrão:

```typescript
const { data, error } = await supabase
  .from("table_name")
  .select("*")
  .eq("field", value)
  .single();

if (error) {
  throw new Error(`Database error: ${error.message}`);
}
```

## TOOLS (PARA JOURNEYS)

Se a função é uma tool (usada em journeys), ela DEVE:

1. Aceitar `action_config` no body
2. Resolver variáveis com `resolveVariables()` (import de journey-helper.ts)
3. Retornar { success: true/false, error?: string }

Exemplo:

```typescript
import { resolveVariables } from "../_shared/journey-helper.ts";

// No handler
const resolvedConfig = resolveVariables(
  JSON.stringify(body.action_config),
  context
);
```
```

---

### 2. Journey Orchestrator

**Responsabilidade**: Sistema de jornadas (enrollment, scheduling, execution)

**Quando usar**:
- Criar nova journey
- Modificar lógica de agendamento
- Adicionar novo action_type
- Debug de journey execution
- Resolver variáveis em templates

**Especialização**:
- Entende timezone handling
- Conhece variável resolution ({{contact.name}}, {{deal.metadata.budget}})
- Gerencia scheduled_actions
- Implementa retry logic
- Coordena tools via process-scheduled-actions

**Instruções** (`.claude/subagents/journey-orchestrator/instructions.md`):
```markdown
Você é especialista no sistema de Journeys do Exodus.

## ARQUITETURA DE JOURNEYS

```
journeys (template)
    ↓
contact_journeys (enrollment)
    ↓
scheduled_actions (execuções agendadas)
    ↓
process-scheduled-actions (cron executor)
```

## TABELAS

### journeys
- Define template da journey (nome, steps, trigger)
- `trigger_type`: "manual", "scheduled", "event"
- `steps`: array de objetos com action_type e action_config

### contact_journeys
- Enrollment de um contato em uma journey
- `status`: "active", "paused", "completed", "cancelled"
- `current_step_index`: qual step está executando

### scheduled_actions
- Ações agendadas para executar
- `scheduled_for`: timestamp de execução
- `action_type`: nome da Edge Function (ex: "send-message", "add-contact-tag")
- `action_config`: JSON com parâmetros
- `status`: "pending", "in_progress", "completed", "failed"
- `retry_count`: número de tentativas

## VARIABLE RESOLUTION

Use `resolveVariables()` de journey-helper.ts:

```typescript
import { resolveVariables, type JourneyVariableContext } from "../_shared/journey-helper.ts";

const context: JourneyVariableContext = {
  contact: contactData,
  deal: dealData,
  agent: agentData,
  business: businessData,
};

const resolved = resolveVariables(template, context);
// "Hello {{contact.name}}" → "Hello John"
// "Deal value: {{deal.metadata.budget}}" → "Deal value: 50000"
```

## SCHEDULING

Para calcular `scheduled_for`:

```typescript
import { calculateScheduledTime } from "../_shared/journey-helper.ts";

const scheduledFor = calculateScheduledTime({
  startDate: new Date(),
  delayDays: step.delay_days || 0,
  timeOfDay: step.time_of_day || "09:00",
  timezone: business.timezone || "America/Sao_Paulo",
});
```

## RETRY LOGIC

Constantes em process-scheduled-actions:

```typescript
const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [5000, 15000, 60000]; // 5s, 15s, 1min

// Se falhar
if (action.retry_count < MAX_RETRIES) {
  await rescheduleAction(action.id, RETRY_DELAYS_MS[action.retry_count]);
}
```

## CRIAR NOVA JOURNEY

```typescript
const { data: journey } = await supabase
  .from("journeys")
  .insert({
    business_id: "...",
    name: "Cotação Automática",
    description: "...",
    trigger_type: "scheduled",
    trigger_config: {
      schedule: "0 9 * * *", // Cron
      timezone: "America/Sao_Paulo",
    },
    steps: [
      {
        action_type: "send-message",
        action_config: {
          message: "Olá {{contact.name}}, vamos iniciar sua cotação!",
        },
        delay_days: 0,
        time_of_day: "09:00",
      },
      {
        action_type: "web_scraping",
        action_config: {
          task: "Buscar preços de {{deal.metadata.item_name}}",
        },
        delay_days: 1,
        time_of_day: "10:00",
      },
    ],
    status: "active",
  })
  .select()
  .single();
```

## ENROLLAR CONTATO

Use start-journey Edge Function:

```typescript
const response = await supabase.functions.invoke("start-journey", {
  body: {
    contact_id: "...",
    journey_id: "...",
    business_id: "...",
  },
});
```

## CANCELAR JOURNEY

Use cancel-journey Edge Function:

```typescript
const response = await supabase.functions.invoke("cancel-journey", {
  body: {
    contact_journey_id: "...",
  },
});
```

## TOOLS DISPONÍVEIS

Toda Edge Function pode ser usada como action_type:

- `send-message` - Enviar mensagem WhatsApp
- `add-contact-tag` - Adicionar tag ao contato
- `save-contact-data` - Salvar metadata do contato
- `update-deal` - Atualizar deal no pipeline
- `http-request` - HTTP request genérico
- `web_scraping` - Web scraping (Worker Server)
- `transfer-agent` - Transferir para outro agente

## DEBUGGING

Ver logs de scheduled_actions:

```sql
SELECT
  id,
  action_type,
  status,
  retry_count,
  error_message,
  scheduled_for
FROM scheduled_actions
WHERE contact_id = 'xxx'
ORDER BY scheduled_for DESC;
```
```

---

### 3. Migration Manager

**Responsabilidade**: Database schema e migrations

**Quando usar**:
- Criar nova tabela
- Adicionar coluna em tabela existente
- Criar index ou constraint
- Modificar enum type
- Fazer rollback de schema

**Especialização**:
- Cria migrations incrementais
- Aplica naming conventions (snake_case)
- Adiciona indexes apropriados
- Gerencia foreign keys
- Documenta schema changes

**Instruções** (`.claude/subagents/migration-manager/instructions.md`):
```markdown
Você é especialista em migrations do Supabase/PostgreSQL.

## REGRAS DE MIGRATIONS

1. **SEMPRE** criar migration antes de mudar schema
2. **NUNCA** editar migrations já aplicadas
3. **SEMPRE** usar snake_case para tabelas/colunas
4. **SEMPRE** adicionar indexes em foreign keys
5. **SEMPRE** documentar mudanças com comentários SQL

## CRIAR MIGRATION

```bash
# Criar arquivo
supabase migration new add_xyz_table

# Editar: supabase/migrations/TIMESTAMP_add_xyz_table.sql
```

## PADRÃO DE MIGRATION

```sql
-- Add XYZ table for feature ABC
-- Created: 2024-01-15
-- Author: Developer Name

-- Create table
CREATE TABLE IF NOT EXISTS xyz (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_xyz_business_id ON xyz(business_id);
CREATE INDEX idx_xyz_status ON xyz(status);
CREATE INDEX idx_xyz_created_at ON xyz(created_at DESC);

-- RLS Policies
ALTER TABLE xyz ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own business xyz"
  ON xyz FOR SELECT
  USING (business_id IN (
    SELECT id FROM businesses WHERE owner_id = auth.uid()
  ));

-- Comments
COMMENT ON TABLE xyz IS 'Stores XYZ data for feature ABC';
COMMENT ON COLUMN xyz.metadata IS 'Additional JSON data';

-- Updated_at trigger
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON xyz
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
```

## MODIFICAR ENUM

```sql
-- Add new value to enum
ALTER TYPE integration_provider_type ADD VALUE IF NOT EXISTS 'new_value';

-- Safe way (if might already exist)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'integration_provider_type'::regtype
    AND enumlabel = 'new_value'
  ) THEN
    ALTER TYPE integration_provider_type ADD VALUE 'new_value';
  END IF;
END$$;
```

## ADICIONAR COLUNA

```sql
-- Add column with default
ALTER TABLE table_name
  ADD COLUMN IF NOT EXISTS new_column TEXT DEFAULT 'default_value';

-- Add NOT NULL constraint after populating data
UPDATE table_name SET new_column = 'value' WHERE new_column IS NULL;
ALTER TABLE table_name
  ALTER COLUMN new_column SET NOT NULL;

-- Add index if needed
CREATE INDEX IF NOT EXISTS idx_table_name_new_column
  ON table_name(new_column);
```

## NAMING CONVENTIONS

- **Tabelas**: plural, snake_case (ex: `contact_tags`, `scheduled_actions`)
- **Colunas**: snake_case (ex: `created_at`, `business_id`)
- **Indexes**: `idx_table_column` (ex: `idx_contacts_phone`)
- **Foreign keys**: `fk_table_reference` (ex: `fk_messages_contact`)
- **Enum types**: `category_name_type` (ex: `integration_provider_type`)

## APLICAR MIGRATION

```bash
# Aplicar localmente
supabase db push

# Ver diff
supabase db diff

# Resetar (CUIDADO: perde dados locais)
supabase db reset
```

## ROLLBACK

Criar migration reversa:

```sql
-- Original: supabase/migrations/001_add_xyz.sql
CREATE TABLE xyz (...);

-- Rollback: supabase/migrations/002_rollback_xyz.sql
DROP TABLE IF EXISTS xyz CASCADE;
```

## POPULAR TABELA (DATA MIGRATION)

```sql
-- Insert seed data
INSERT INTO table_name (col1, col2)
VALUES
  ('value1', 'value2'),
  ('value3', 'value4')
ON CONFLICT (unique_col) DO NOTHING;
```

## PERFORMANCE

Sempre adicionar indexes em:

- Foreign keys
- Colunas usadas em WHERE
- Colunas usadas em ORDER BY
- Colunas usadas em JOIN

```sql
-- Composite index para queries comuns
CREATE INDEX idx_messages_contact_created
  ON messages(contact_id, created_at DESC);
```
```

---

### 4. Integration Tester

**Responsabilidade**: Testes end-to-end e integration tests

**Quando usar**:
- Testar fluxo completo (receive → process → send)
- Validar journey execution
- Testar integrações com platforms
- Debug de erros em produção
- Performance testing

**Especialização**:
- Cria payloads de teste para todas as platforms
- Testa workflows completos
- Valida respostas de APIs externas
- Simula cenários de erro
- Mede performance

**Instruções** (`.claude/subagents/integration-tester/instructions.md`):
```markdown
Você é especialista em testes de integração do Exodus.

## TESTES LOCAIS

```bash
# Iniciar Supabase local
supabase start

# Serve functions
supabase functions serve

# Aplicar migrations
supabase db push
```

## ESTRUTURA DE TESTE

Criar em `supabase/functions/tests/`:

```typescript
// workflows.test.ts
import { assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";

Deno.test("Message workflow: receive → process → send", async () => {
  // 1. Mock webhook payload
  const payload = {
    platform: "uazapi",
    phone: "5511999999999",
    message: { text: "Hello" },
  };

  // 2. Call receive-message
  const receiveResp = await fetch("http://localhost:54321/functions/v1/receive-message", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const receiveData = await receiveResp.json();
  assertEquals(receiveData.success, true);

  // 3. Verify message stored
  const { data: message } = await supabase
    .from("messages")
    .select("*")
    .eq("contact_phone", "5511999999999")
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  assertEquals(message.direction, "inbound");
  assertEquals(message.text, "Hello");
});
```

## PAYLOADS DE TESTE

### UAZApi Webhook
```typescript
const uazapiPayload = {
  platform: "uazapi",
  phone: "5511999999999",
  pushname: "Test User",
  message: {
    text: "Test message",
  },
  instanceId: "test-instance",
  type: "text",
};
```

### Z-API Webhook
```typescript
const zapiPayload = {
  platform: "z-api",
  phone: "5511999999999",
  senderName: "Test User",
  text: {
    message: "Test message",
  },
  messageId: "test-msg-id",
  instanceId: "test-instance",
};
```

### Evolution API Webhook
```typescript
const evolutionPayload = {
  platform: "evolution",
  key: "test-remote-jid",
  pushName: "Test User",
  message: {
    conversation: "Test message",
  },
  messageType: "conversation",
  instance: "test-instance",
};
```

## TESTAR JOURNEY

```typescript
Deno.test("Journey execution with scheduled actions", async () => {
  // 1. Create journey
  const { data: journey } = await supabase
    .from("journeys")
    .insert({
      business_id: testBusinessId,
      name: "Test Journey",
      steps: [
        {
          action_type: "send-message",
          action_config: { message: "Step 1" },
          delay_days: 0,
        },
      ],
      trigger_type: "manual",
      status: "active",
    })
    .select()
    .single();

  // 2. Enroll contact
  const enrollResp = await supabase.functions.invoke("start-journey", {
    body: {
      contact_id: testContactId,
      journey_id: journey.id,
      business_id: testBusinessId,
    },
  });

  assertEquals(enrollResp.data.success, true);

  // 3. Verify scheduled_actions created
  const { data: actions } = await supabase
    .from("scheduled_actions")
    .select("*")
    .eq("contact_id", testContactId);

  assertEquals(actions.length, 1);
  assertEquals(actions[0].action_type, "send-message");
});
```

## TESTAR WEB SCRAPING

```typescript
Deno.test("Web scraping via worker server", async () => {
  const scrapingResp = await supabase.functions.invoke("web_scraping", {
    body: {
      task: "Get the title of example.com",
      url: "https://example.com",
    },
  });

  assertEquals(scrapingResp.data.success, true);
  assertEquals(typeof scrapingResp.data.data.title, "string");
});
```

## PERFORMANCE TESTING

```typescript
Deno.test("Process 100 messages in parallel", async () => {
  const start = performance.now();

  const promises = Array.from({ length: 100 }, (_, i) =>
    fetch("http://localhost:54321/functions/v1/receive-message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: "uazapi",
        phone: `5511${String(i).padStart(9, "0")}`,
        message: { text: `Test ${i}` },
      }),
    })
  );

  await Promise.all(promises);

  const elapsed = performance.now() - start;
  console.log(`Processed 100 messages in ${elapsed}ms`);

  // Should complete in < 10 seconds
  assertEquals(elapsed < 10000, true);
});
```

## DEBUGGING EM PRODUÇÃO

```bash
# Ver logs de função específica
supabase functions logs receive-message --follow

# Filtrar por erro
supabase functions logs receive-message | grep "❌"

# Ver últimos 100 logs
supabase functions logs receive-message --limit 100
```

## VERIFICAR DATABASE

```sql
-- Ver mensagens recentes
SELECT
  id,
  contact_phone,
  direction,
  text,
  created_at
FROM messages
ORDER BY created_at DESC
LIMIT 10;

-- Ver scheduled_actions pendentes
SELECT
  action_type,
  status,
  retry_count,
  scheduled_for,
  error_message
FROM scheduled_actions
WHERE status = 'pending'
ORDER BY scheduled_for ASC;

-- Ver contact_journeys ativos
SELECT
  cj.id,
  c.name as contact_name,
  j.name as journey_name,
  cj.current_step_index,
  cj.status
FROM contact_journeys cj
JOIN contacts c ON c.id = cj.contact_id
JOIN journeys j ON j.id = cj.journey_id
WHERE cj.status = 'active';
```
```

---

### 5. Code Optimizer

**Responsabilidade**: Refactoring, DRY, performance, code quality

**Quando usar**:
- Encontrar código duplicado
- Extrair helpers reutilizáveis
- Melhorar performance de queries
- Adicionar type safety
- Aplicar patterns do projeto

**Especialização**:
- Identifica código duplicado
- Cria abstrações apropriadas
- Refatora sem quebrar funcionalidade
- Melhora legibilidade
- Aplica TypeScript strict mode

**Instruções** (`.claude/subagents/code-optimizer/instructions.md`):
```markdown
Você é especialista em refactoring e otimização de código TypeScript/Deno.

## PRINCÍPIOS

1. **DRY (Don't Repeat Yourself)**: Se aparece 3+ vezes, extrair
2. **Single Responsibility**: Cada função faz uma coisa
3. **Type Safety**: Usar tipos em tudo, evitar `any`
4. **Performance**: Queries eficientes, evitar N+1
5. **Readability**: Código deve ser auto-explicativo

## PADRÕES DE REFACTORING

### 1. Extrair CORS Handler

**Antes** (repetido em 15 funções):
```typescript
if (req.method === "OPTIONS") {
  return new Response("ok", {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    },
  });
}
```

**Depois** (criar em `_shared/http-utils.ts`):
```typescript
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export function handleCors(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  return null;
}

// Nas funções:
import { handleCors, corsHeaders } from "../_shared/http-utils.ts";

const corsResp = handleCors(req);
if (corsResp) return corsResp;
```

### 2. Extrair Error Response

**Antes**:
```typescript
return new Response(
  JSON.stringify({ success: false, error: "Missing field" }),
  { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
);
```

**Depois** (em `_shared/http-utils.ts`):
```typescript
export function jsonResponse(
  data: unknown,
  status = 200
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function errorResponse(error: string, status = 500): Response {
  return jsonResponse({ success: false, error }, status);
}

export function successResponse(data: unknown): Response {
  return jsonResponse({ success: true, data }, 200);
}

// Nas funções:
return errorResponse("Missing field", 400);
return successResponse({ id: "123", name: "Test" });
```

### 3. Runtime Validation com Zod

**Antes**:
```typescript
if (!body.contact_id || !body.tag_name) {
  return errorResponse("Missing required fields", 400);
}
```

**Depois**:
```typescript
import { z } from "https://deno.land/x/zod/mod.ts";

const RequestSchema = z.object({
  contact_id: z.string().uuid("Invalid contact_id"),
  tag_name: z.string().min(1).max(100),
  business_id: z.string().uuid(),
});

try {
  const validated = RequestSchema.parse(body);
  // validated é type-safe: { contact_id: string, tag_name: string, business_id: string }
} catch (error) {
  if (error instanceof z.ZodError) {
    return errorResponse(error.errors.map(e => e.message).join(", "), 400);
  }
}
```

### 4. Extrair Query Builders

**Antes** (queries complexas repetidas):
```typescript
const { data: contact } = await supabase
  .from("contacts")
  .select(`
    *,
    contact_tags(tag_id, tags(name)),
    deals(*)
  `)
  .eq("id", contactId)
  .single();
```

**Depois** (criar em `_shared/queries.ts`):
```typescript
export async function getContactWithRelations(contactId: string) {
  return await supabase
    .from("contacts")
    .select(`
      *,
      contact_tags(tag_id, tags(name)),
      deals(*)
    `)
    .eq("id", contactId)
    .single();
}

// Nas funções:
const { data: contact, error } = await getContactWithRelations(contactId);
```

### 5. Type Guards

**Antes**:
```typescript
if (platform === "uazapi" || platform === "z-api" || platform === "evolution") {
  // ...
}
```

**Depois**:
```typescript
// Em _shared/types/platform.types.ts
export const SUPPORTED_PLATFORMS = ["uazapi", "z-api", "evolution"] as const;
export type SupportedPlatform = typeof SUPPORTED_PLATFORMS[number];

export function isSupportedPlatform(value: unknown): value is SupportedPlatform {
  return typeof value === "string" && SUPPORTED_PLATFORMS.includes(value as any);
}

// Nas funções:
if (!isSupportedPlatform(platform)) {
  return errorResponse(`Unsupported platform: ${platform}`, 400);
}
// Agora TypeScript sabe que platform é SupportedPlatform
```

## PERFORMANCE OPTIMIZATION

### N+1 Queries

**Antes**:
```typescript
const contacts = await supabase.from("contacts").select("*");

for (const contact of contacts) {
  const tags = await supabase
    .from("contact_tags")
    .select("*")
    .eq("contact_id", contact.id);
  // N+1 problem!
}
```

**Depois**:
```typescript
const contacts = await supabase
  .from("contacts")
  .select(`
    *,
    contact_tags(tag_id, tags(name))
  `);
// Uma query única
```

### Indexes Missing

Se query está lenta, adicionar index:

```sql
-- Verificar slow queries
EXPLAIN ANALYZE
SELECT * FROM messages WHERE contact_id = 'xxx' ORDER BY created_at DESC;

-- Se sequential scan, adicionar index
CREATE INDEX idx_messages_contact_created
  ON messages(contact_id, created_at DESC);
```

### Batch Operations

**Antes**:
```typescript
for (const tag of tags) {
  await supabase.from("contact_tags").insert({ contact_id, tag_id: tag.id });
}
```

**Depois**:
```typescript
await supabase.from("contact_tags").insert(
  tags.map(tag => ({ contact_id, tag_id: tag.id }))
);
```

## CODE SMELLS

### 1. Magic Numbers

**Antes**:
```typescript
if (retryCount < 3) {
  await scheduleRetry(5000);
}
```

**Depois**:
```typescript
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 5000;

if (retryCount < MAX_RETRIES) {
  await scheduleRetry(RETRY_DELAY_MS);
}
```

### 2. Deep Nesting

**Antes**:
```typescript
if (contact) {
  if (contact.agent_id) {
    const agent = await getAgent(contact.agent_id);
    if (agent) {
      if (agent.status === "active") {
        // ...
      }
    }
  }
}
```

**Depois** (early returns):
```typescript
if (!contact) return;
if (!contact.agent_id) return;

const agent = await getAgent(contact.agent_id);
if (!agent || agent.status !== "active") return;

// Business logic here
```

### 3. Long Functions

Se função tem >50 linhas, dividir em subfunções:

```typescript
async function handleMessage(req: Request) {
  const body = await validateRequest(req);
  const contact = await findOrCreateContact(body);
  const session = await getOrCreateSession(contact);
  const response = await processWithBrain(body.message, session);
  await sendResponse(contact, response);
}
```

## CHECKLIST DE REFACTORING

- [ ] Remove código duplicado
- [ ] Extrai constantes magic numbers
- [ ] Adiciona type guards
- [ ] Valida input com schemas
- [ ] Usa early returns
- [ ] Quebra funções grandes
- [ ] Adiciona JSDoc se lógica complexa
- [ ] Remove `any` types
- [ ] Otimiza queries (evita N+1)
- [ ] Testa após refactoring
```

---

## 🎯 SKILLS CUSTOMIZADAS

### Skill 1: Exodus Edge Function Generator

**Localização**: `.claude/skills/exodus-edge-function-generator/`

**Quando usar**: Toda vez que criar uma nova Edge Function

**O que faz**:
- Gera boilerplate completo seguindo padrão
- Adiciona CORS, logging, error handling
- Cria interface TypeScript
- Sugere nome de arquivo e localização

**Implementação** (`skill.md`):
```markdown
# Exodus Edge Function Generator

Gera uma nova Edge Function completa para o Exodus seguindo todos os padrões.

## Input esperado

```json
{
  "function_name": "add-contact-tag",
  "description": "Adds a tag to a contact",
  "is_tool": true,
  "required_fields": ["contact_id", "tag_name", "business_id"],
  "optional_fields": ["added_by"]
}
```

## Output

Cria arquivo `supabase/functions/{function_name}/index.ts` com:

1. Header comment
2. Imports necessários
3. CORS headers
4. Interface TypeScript para request
5. Handler com validação
6. Logging estruturado
7. Error handling
8. Success/error responses

## Template

[Ver instruções do subagent edge-function-builder]
```

### Skill 2: Migration Generator

**Localização**: `.claude/skills/migration-generator/`

**Quando usar**: Criar nova tabela ou modificar schema

**O que faz**:
- Gera arquivo de migration com timestamp
- Adiciona table creation + indexes + RLS
- Inclui rollback script
- Sugere naming conventions

### Skill 3: Journey Step Creator

**Localização**: `.claude/skills/journey-step-creator/`

**Quando usar**: Adicionar step em uma journey

**O que faz**:
- Valida action_type disponível
- Sugere action_config baseado no tipo
- Calcula scheduling correto
- Adiciona variable resolution examples

### Skill 4: Integration Test Generator

**Localização**: `.claude/skills/integration-test-generator/`

**Quando usar**: Criar testes para workflows

**O que faz**:
- Gera test file com Deno.test
- Cria mock payloads
- Adiciona assertions apropriadas
- Testa end-to-end

---

## 📝 WORKFLOWS PASSO-A-PASSO

### Workflow 1: Criar Nova Edge Function (Tool para Journeys)

```bash
# 1. Planejamento
@edge-function-builder plan
  - Nome: add-contact-tag
  - Descrição: Adiciona tag a um contato
  - É tool: sim
  - Inputs: contact_id, tag_name, business_id

# 2. Gerar código
@edge-function-builder create add-contact-tag

# 3. Testar localmente
supabase functions serve
curl -X POST http://localhost:54321/functions/v1/add-contact-tag \
  -H "Content-Type: application/json" \
  -d '{"contact_id":"xxx","tag_name":"vip","business_id":"yyy"}'

# 4. Criar testes
@integration-tester create-test add-contact-tag

# 5. Deploy
git add supabase/functions/add-contact-tag/
git commit -m "feat: add contact tag tool"
git push origin main
```

### Workflow 2: Implementar Sistema de Jornadas

```bash
# 1. Design do schema
@migration-manager design
  - Tabelas: journeys, contact_journeys, scheduled_actions
  - Relationships: contact_journeys -> journeys, scheduled_actions -> contact_journeys

# 2. Criar migration
@migration-manager create journey_system

# 3. Aplicar localmente
supabase db push

# 4. Criar Edge Functions necessárias
@edge-function-builder create start-journey
@edge-function-builder create process-scheduled-actions
@edge-function-builder create cancel-journey

# 5. Implementar helpers
@journey-orchestrator create-helpers
  - journey-helper.ts: resolveVariables, calculateScheduledTime
  - Retry logic
  - Scheduling logic

# 6. Testes end-to-end
@integration-tester test-journey-workflow

# 7. Documentar
@journey-orchestrator document-api

# 8. Deploy
git add supabase/migrations/ supabase/functions/
git commit -m "feat: implement journey system"
git push origin main
```

### Workflow 3: Deploy Worker Server

```bash
# 1. Verificar código
@code-optimizer review worker-server/

# 2. Testar localmente
cd worker-server
npm run dev
curl http://localhost:3000/health

# 3. Deploy Railway
railway init
railway variables set ANTHROPIC_API_KEY=xxx
railway variables set API_KEY=xxx
railway up

# 4. Criar Edge Function web_scraping
@edge-function-builder create web_scraping
  - Tipo: proxy para Worker Server
  - Inputs: task, url, timeout

# 5. Registrar integração no Supabase
@migration-manager add-integration-type web_scraping

# 6. Testar integração
@integration-tester test-worker-integration

# 7. Documentar
- Atualizar docs/architecture/web-scraping-integration-guide.md

# 8. Deploy
git add supabase/functions/web_scraping/
git commit -m "feat: integrate worker server"
git push origin main
```

### Workflow 4: Refatorar Código Existente

```bash
# 1. Identificar duplicação
@code-optimizer scan-duplicates

# 2. Planejar refactoring
@code-optimizer plan-refactor
  - CORS handler
  - Error responses
  - Validation schemas

# 3. Criar helpers
@code-optimizer extract-helpers
  - _shared/http-utils.ts
  - _shared/validation.ts

# 4. Aplicar em uma função (teste)
@code-optimizer refactor-function receive-message

# 5. Testar
@integration-tester test-function receive-message

# 6. Aplicar em todas as funções
@code-optimizer refactor-all-functions

# 7. Commit
git add supabase/functions/
git commit -m "refactor: extract common utilities"
git push origin main
```

---

## ⚙️ SETUP INICIAL

### 1. Criar Estrutura de Subagents

```bash
# Criar diretórios
mkdir -p .claude/subagents/{edge-function-builder,journey-orchestrator,migration-manager,integration-tester,code-optimizer}

# Criar arquivos de instruções (já documentados acima)
```

### 2. Criar Skills

```bash
mkdir -p .claude/skills/{exodus-edge-function-generator,migration-generator,journey-step-creator,integration-test-generator}

# Criar skill.md em cada pasta
```

### 3. Configurar Git Hooks

```bash
# .husky/pre-commit
#!/bin/sh
deno fmt --check
deno lint
deno task type-check
```

### 4. Configurar VS Code

```json
// .vscode/settings.json
{
  "deno.enable": true,
  "deno.lint": true,
  "deno.unstable": false,
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "denoland.vscode-deno",
  "[typescript]": {
    "editor.defaultFormatter": "denoland.vscode-deno"
  }
}
```

---

## ✅ BOAS PRÁTICAS

### Organização de Arquivos

```
supabase/functions/
├── _shared/              # Código compartilhado
│   ├── logger.ts         # Logging
│   ├── supabase.ts       # Client singleton
│   ├── http-utils.ts     # CORS, responses
│   ├── validation.ts     # Zod schemas
│   ├── queries.ts        # Common queries
│   ├── journey-helper.ts # Journey utilities
│   ├── crm-helper.ts     # CRM utilities
│   └── types/            # Type definitions
│       ├── index.ts      # Export all types
│       ├── platform.types.ts
│       ├── message.types.ts
│       └── ...
├── receive-message/
├── process-message/
└── ...
```

### Naming Conventions

| Tipo | Convenção | Exemplo |
|------|-----------|---------|
| Edge Function | kebab-case | `receive-message` |
| Arquivo TypeScript | kebab-case | `journey-helper.ts` |
| Função | camelCase | `resolveVariables` |
| Tipo/Interface | PascalCase | `Message`, `ContactData` |
| Constante | SCREAMING_SNAKE | `MAX_RETRIES` |
| Tabela SQL | snake_case plural | `contact_tags` |
| Coluna SQL | snake_case | `created_at` |

### Commits

```bash
# Formato: <type>: <description>

# Types:
feat:     Nova feature
fix:      Bug fix
refactor: Refactoring (sem mudar comportamento)
docs:     Documentação
test:     Adicionar/modificar testes
chore:    Manutenção (deps, config)
perf:     Performance improvement

# Exemplos:
git commit -m "feat: add web scraping tool"
git commit -m "fix: handle missing contact_id in receive-message"
git commit -m "refactor: extract CORS handler to shared utils"
```

### Documentação

**Inline (JSDoc)**:
```typescript
/**
 * Resolves variables in template string using context.
 *
 * @param template - String with {{variable}} placeholders
 * @param context - Object with variable values
 * @returns Resolved string
 *
 * @example
 * resolveVariables("Hello {{contact.name}}", { contact: { name: "John" } })
 * // Returns: "Hello John"
 */
export function resolveVariables(template: string, context: Record<string, any>): string {
  // ...
}
```

**Separada (Markdown)**:
- `docs/architecture/` - Arquitetura e design decisions
- `docs/api/` - API documentation
- `README.md` - Setup e visão geral

---

## 🚀 EXEMPLO DE USO DIÁRIO

### Cenário: Criar Tool de "Update Deal"

```bash
# 1. Pedir ao subagent para criar
@edge-function-builder create update-deal
  Descrição: Update deal stage in pipeline
  É tool: yes
  Inputs: deal_id, new_stage_id
  Outputs: success, updated_deal

# 2. Revisar código gerado
# 3. Adicionar lógica de validação customizada

# 4. Criar teste
@integration-tester create-test update-deal

# 5. Rodar teste localmente
deno test supabase/functions/tests/update-deal.test.ts

# 6. Commit
git add supabase/functions/update-deal/
git add supabase/functions/tests/update-deal.test.ts
git commit -m "feat: add update deal tool"

# 7. Push (CI roda testes automaticamente)
git push origin main

# 8. Usar na journey
@journey-orchestrator add-step cotacao_automatica
  action_type: update-deal
  action_config:
    deal_id: "{{deal.id}}"
    new_stage_id: "{{pipeline.stages.em_cotacao}}"
```

---

## 📊 MÉTRICAS DE SUCESSO

Após implementar este setup, você deve ver:

✅ **Velocidade**:
- Criar nova Edge Function: 5 min (antes: 30 min)
- Adicionar journey step: 2 min (antes: 15 min)
- Deploy com testes: 10 min (antes: 45 min)

✅ **Qualidade**:
- 0 duplicação de código CORS/error handling
- 100% das funções com validação de input
- 90%+ test coverage em workflows críticos

✅ **Consistência**:
- Todas as funções seguem mesmo padrão
- Logging estruturado em tudo
- Naming conventions aplicadas

---

## 🎓 PRÓXIMOS PASSOS

1. **Implementar subagents** (começar por edge-function-builder)
2. **Criar 1-2 skills** (exodus-edge-function-generator)
3. **Testar workflow** (criar uma nova tool)
4. **Iterar e refinar** (ajustar prompts baseado em uso real)
5. **Documentar learnings** (atualizar este guia)

---

**Última atualização**: 2024-01-15
**Versão**: 1.0
