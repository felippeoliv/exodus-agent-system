# Exodus Agent System

Sistema de orquestração de agentes de IA para automação de vendas SaaS via WhatsApp.

## Stack

- **Runtime**: Supabase Edge Functions (Deno + TypeScript)
- **Database**: PostgreSQL (Supabase)
- **AI**: LangChain.js + OpenAI/Anthropic
- **Messaging**: Multi-channel via Provider Plugins (WhatsApp: uazapi/z-api/evolution; Instagram: Graph API)
- **Automation**: n8n workflows

## Estrutura do Projeto

```
exodus-agent-system/
├── supabase/
│   ├── functions/           # Edge Functions (API)
│   │   ├── _shared/         # Codigo compartilhado (ver abaixo)
│   │   ├── receive-message/ # Webhook WhatsApp
│   │   ├── process-message/ # Processamento AI
│   │   ├── send-message/    # Envio de mensagens
│   │   ├── langchain-orchestrator/ # Core AI
│   │   ├── invoke-agent/    # Invocacao proativa
│   │   └── [tools]/         # Journey tools
│   └── migrations/          # SQL migrations
├── prompts/                 # Prompts de agentes
├── docs/                    # Documentacao
│   ├── architecture/        # ADRs e arquitetura
│   └── business/            # Documentacao de negocio
└── .claude/                 # Claude Code config
    ├── agents/              # Subagents especializados
    ├── skills/              # Skills reutilizaveis
    ├── rules/               # Regras contextuais
    └── commands/            # Slash commands
```

## Estrutura de _shared/

```
supabase/functions/_shared/
├── types/                   # TODOS os tipos centralizados
│   ├── index.ts            # Export central - SEMPRE importar daqui
│   ├── api.types.ts        # Request/Response types
│   ├── contact.types.ts    # Contact, ContactData
│   ├── message.types.ts    # Message, MessagePayload
│   ├── agent.types.ts      # Agent, AgentConfig
│   ├── journey.types.ts    # Journey, JourneyStep
│   ├── session.types.ts    # Session, ConversationContext
│   ├── platform.types.ts   # Platform, WebhookPayload
│   ├── crm.types.ts        # Deal, Pipeline
│   ├── tag.types.ts        # Tag operations
│   └── context.types.ts    # LogContext, PerformanceContext
│
├── utils/                   # Utilitarios puros (CRIAR)
│   ├── validation.ts       # validateRequired, validateEmail
│   ├── response.ts         # createSuccessResponse, createErrorResponse
│   ├── error-handler.ts    # AppError, ErrorCode
│   ├── cors.ts             # CORS_HEADERS, handleCORS
│   ├── retry.ts            # withRetry
│   └── constants.ts        # Magic numbers centralizados
│
├── crm-helper.ts            # getOrCreateDeal, updateDealStage
├── journey-helper.ts        # resolveVariables, scheduleActions
├── tags-helper.ts           # applyTags, removeTags
├── memory-helper.ts         # saveMemory, getMemory
│
├── helpers/                 # Business logic (novos helpers)
│   ├── session-helper.ts   # getOrCreateSession
│   ├── integration-helper.ts # getIntegration
│   └── contact-helper.ts   # contact operations
│
├── providers/               # Provider Adapter Pattern (multi-canal)
│   ├── types.ts            # ProviderName, SenderIdentity, MessagingProvider interface
│   ├── registry.ts         # ProviderRegistry singleton
│   ├── index.ts            # Public API: getProvider, normalizeIncoming, sendText, etc
│   ├── adapters/           # One file per provider
│   │   ├── uazapi.adapter.ts
│   │   ├── z-api.adapter.ts
│   │   ├── evolution.adapter.ts
│   │   └── instagram.adapter.ts
│   └── utils/              # http.ts, hash.ts
│
├── media/                   # Media processing (CRIAR)
│   ├── transcription.ts    # transcribeAudio
│   ├── vision.ts           # analyzeImage
│   └── storage.ts          # uploadToStorage
│
├── logger.ts               # Logging estruturado
├── supabase.ts             # Cliente autenticado
└── database.types.ts       # Tipos do schema
```

## Comandos Principais

```bash
# Desenvolvimento local
supabase start              # Inicia Supabase local
supabase functions serve    # Serve Edge Functions

# Quality
deno fmt                    # Formata codigo
deno lint                   # Lint
deno check                  # Type check

# Testes
deno task test:prod         # Testes em producao

# Deploy
supabase functions deploy <name>  # Deploy funcao especifica

# Database
supabase migration new <name>     # Nova migration
supabase db push                  # Aplica migrations
```

## Padroes Criticos

### Response Pattern (OBRIGATORIO)

```typescript
// Sucesso
{ success: true, data: { ... }, elapsed_ms?: number }

// Erro
{ success: false, error: "CODIGO_ERRO", message: "descricao" }
```

### Error Codes (usar sempre)

```typescript
enum ErrorCode {
  VALIDATION_ERROR = "VALIDATION_ERROR",
  NOT_FOUND = "NOT_FOUND",
  UNAUTHORIZED = "UNAUTHORIZED",
  DATABASE_ERROR = "DATABASE_ERROR",
  PLATFORM_ERROR = "PLATFORM_ERROR",
  PROCESSING_ERROR = "PROCESSING_ERROR",
  EXTERNAL_API_ERROR = "EXTERNAL_API_ERROR",
}
```

### Estrutura de Edge Function

```typescript
// 1. CORS
if (req.method === "OPTIONS") return handleCORS(req);

// 2. Performance
const start = performance.now();

try {
  // 3. Parse e validacao
  const body: RequestPayload = await req.json();
  validateRequired(body, ["field1", "field2"]);

  // 4. Log context
  const logCtx = createLogContext({ businessId: body.business_id });
  logger.info("Operation started", logCtx);

  // 5. Business logic
  const result = await doSomething();

  // 6. Success response
  const elapsed = Math.round(performance.now() - start);
  logger.success("Operation completed", { ...logCtx, elapsed });
  return createSuccessResponse(result, elapsed);

} catch (error) {
  // 7. Error handling com AppError
  return handleError(error, logCtx);
}
```

### Imports (padrao)

```typescript
// Types - SEMPRE de @/types
import type { Contact, Message } from "../_shared/types/index.ts";

// Utils
import { validateRequired } from "../_shared/utils/validation.ts";
import { createSuccessResponse } from "../_shared/utils/response.ts";
import { handleCORS } from "../_shared/utils/cors.ts";
import { AppError, ErrorCode } from "../_shared/utils/error-handler.ts";

// Helpers (raiz do _shared/)
import { getOrCreateDeal } from "../_shared/crm-helper.ts";

// Helpers (subpasta helpers/)
import { getOrCreateSession } from "../_shared/helpers/session-helper.ts";

// Core
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
```

## Conceitos Chave

### Journey System

Fluxos automatizados de multiplos steps:
- **Journey**: Sequencia de acoes agendadas
- **Step**: Acao individual (send_message, add_tag, etc)
- **Variable Resolution**: `{{contact.name}}`, `{{deal.stage}}`

### Agent Invocation Flow

```
receive-message → langchain-orchestrator → [tools] → send-message
     ↑                                                    │
     └────────────── resposta ao usuario ─────────────────┘
```

### Trigger Types

- `incoming_message`: Mensagem do usuario
- `system_invoke`: Invocacao proativa via API
- `journey_action`: Step de journey automatizado

### Provider Plugin System (Multi-Canal)

Adicionar canal novo = 1 arquivo + 2 linhas:
1. Criar `_shared/providers/adapters/meu-canal.adapter.ts` (implementa `MessagingProvider`)
2. Import + `registry.register()` em `_shared/providers/index.ts`
3. Row na tabela `integrations` com credentials do canal

Key types: `SenderIdentity` (channel, channelId, phone?), `parseCredentials()` no adapter
Contact lookup: `contact_identifiers` (business_id, channel, value) → multi-canal unificado

## Documentacao

@docs/architecture/ARCHITECTURE.md
@docs/architecture/DISCOVERY_OPERATORS_CONTEXTS.md
@docs/architecture/ADR/

## Glossario

| Termo | Definicao |
|-------|-----------|
| **Agent** | Agente de IA com personalidade e objetivo |
| **Contact** | Lead/cliente no sistema |
| **Deal** | Oportunidade no pipeline |
| **Journey** | Fluxo automatizado de steps |
| **Integration** | Conexao com servico externo (WhatsApp, etc) |
| **Session** | Conversa ativa com timeout |
| **Tool** | Funcao que o agent pode executar |
| **Provider** | Adapter para canal de mensageria (WhatsApp, Instagram, etc) |
| **Channel** | Tipo de canal: whatsapp, instagram, webchat, email |
| **SenderIdentity** | Identificacao multi-canal do remetente (channel + channelId) |

## Refatoracao em Andamento

### Prioridades (do relatorio code-optimizer)

1. **CRITICAL**: Centralizar tipos duplicados em _shared/types/
2. **CRITICAL**: Criar helpers de validacao, response, error handling
3. **HIGH**: Extrair platform logic para _shared/platforms/
4. **HIGH**: Extrair webhook normalization para _shared/webhooks/
5. **MEDIUM**: Criar helper de session management
6. **MEDIUM**: Adicionar testes unitarios e de integracao

### Metricas Alvo

- Reducao de 30% em linhas de codigo
- Zero tipos `any`
- Cobertura de testes > 70%
- Um padrao de error handling
