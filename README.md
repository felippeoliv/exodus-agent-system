# Exodus Agent System

Sistema de agentes de IA para WhatsApp com suporte a journeys, pipelines de vendas e integracao multi-plataforma.

## Status do Projeto

**Brain:** LangChain (migracao de n8n concluida)
**Database:** Supabase PostgreSQL 17
**Runtime:** Deno 2.x (Supabase Edge Functions)
**Producao:** Ativo

## Arquitetura

```
WhatsApp (UAZApi/Z-API/Evolution)
         |
         v
+------------------+
| receive-message  |  <- Webhook receiver, normaliza payloads
+------------------+
         |
         v
+------------------+
| process-message  |  <- Buffer, transcricao, analise de midia
+------------------+
         |
         v
+------------------------+
| langchain-orchestrator |  <- Brain: ReAct Agent com tools
+------------------------+
         |
         v
+------------------+
| prepare-message  |  <- TTS (ElevenLabs), split de mensagens
+------------------+
         |
         v
+------------------+
|  send-message    |  <- Envia para WhatsApp
+------------------+
```

## Estrutura do Projeto

```
exodus-agent-system/
├── supabase/
│   ├── functions/           # Edge Functions (core do sistema)
│   │   ├── _shared/         # Codigo compartilhado
│   │   │   ├── types/       # TypeScript types
│   │   │   ├── logger.ts    # Logger com PII masking
│   │   │   ├── supabase.ts  # Cliente Supabase
│   │   │   └── ...
│   │   ├── receive-message/
│   │   ├── process-message/
│   │   ├── langchain-orchestrator/
│   │   ├── prepare-message/
│   │   ├── send-message/
│   │   ├── start-journey/
│   │   ├── cancel-journey/
│   │   ├── process-scheduled-actions/
│   │   ├── add-contact-tag/
│   │   ├── save-contact-data/
│   │   ├── update-deal/
│   │   ├── end-session/
│   │   ├── http-request/
│   │   ├── web-scraping/
│   │   └── ...
│   └── migrations/
├── worker-server/           # Worker Node.js para scraping
├── test-interface/          # Interface React de teste
├── docs/                    # Documentacao
├── .env.example             # Variaveis de ambiente
└── deno.json
```

## Edge Functions

### Pipeline de Mensagens

| Function | Descricao |
|----------|-----------|
| `receive-message` | Webhook receiver multi-plataforma (UAZApi, Z-API, Evolution) |
| `process-message` | Buffer com Redis, transcricao de audio, analise de imagem/video |
| `langchain-orchestrator` | Brain LangChain com ReAct agent e tools universais |
| `prepare-message` | Geracao de audio TTS, split de mensagens longas |
| `send-message` | Envio para WhatsApp |

### Sistema de Journeys

| Function | Descricao |
|----------|-----------|
| `start-journey` | Inicia contato em uma journey |
| `cancel-journey` | Cancela journey de um contato |
| `process-scheduled-actions` | Motor de journeys (cron job) |
| `activate-scheduled-journeys` | Ativa journeys agendadas |

### Tools Universais

| Function | Descricao |
|----------|-----------|
| `add-contact-tag` | Adiciona tag ao contato |
| `save-contact-data` | Salva dados customizados do contato |
| `update-deal` | Atualiza deal no pipeline |
| `end-session` | Encerra sessao de chat |
| `http-request` | Requisicao HTTP generica |
| `web-scraping` | Scraping de paginas web |
| `get-contact-context` | Obtem contexto completo do contato |
| `transfer-agent` | Transfere atendimento entre agents |

## Configuracao

### 1. Variaveis de Ambiente

Copie `.env.example` para `.env` e configure:

```bash
# Supabase (obrigatorio)
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=xxx
POSTGRES_CONNECTION_STRING=postgres://...

# LLM (pelo menos um)
GROQ_API_KEY=gsk_...      # Recomendado (gratuito)
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_API_KEY=AIza...

# Cache (obrigatorio)
UPSTASH_REDIS_URL=https://xxx.upstash.io
UPSTASH_REDIS_TOKEN=xxx
```

### 2. Deploy

```bash
# Deploy de todas as functions
supabase functions deploy

# Deploy de uma function especifica
supabase functions deploy langchain-orchestrator
```

### 3. Desenvolvimento Local

```bash
# Serve todas as functions localmente
supabase functions serve

# Testar endpoint
curl -X POST http://localhost:54321/functions/v1/receive-message \
  -H "Content-Type: application/json" \
  -d '{"test": true}'
```

## Banco de Dados

### Tabelas Principais

| Tabela | Descricao |
|--------|-----------|
| `businesses` | Empresas/tenants |
| `agents` | Agentes de IA |
| `contacts` | Contatos/leads |
| `sessions` | Sessoes de conversa |
| `messages` | Mensagens trocadas |
| `prompts` | Configuracao dos agents (provider, model, tools, system prompt) |
| `integrations` | Integracoes (WhatsApp, ElevenLabs, Cloudinary) |
| `agent_journeys` | Definicao de journeys |
| `agent_journey_steps` | Steps das journeys |
| `contact_journeys` | Contatos em journeys |
| `scheduled_actions` | Acoes agendadas |
| `deals` | Oportunidades de venda |
| `pipelines` | Pipelines de vendas |
| `checkpoints` | Memory do LangChain |

## Integrações

- **WhatsApp:** UAZApi, Z-API, Evolution API
- **LLM:** OpenAI, Groq, Anthropic, Google
- **STT:** OpenAI Whisper
- **TTS:** ElevenLabs
- **Vision:** GPT-4o Vision, Gemini 2.0
- **Storage:** Cloudinary
- **Cache:** Upstash Redis

## Documentacao

- [Arquitetura](docs/architecture/ARCHITECTURE.md) - Visao geral da arquitetura
- [Tools Reference](docs/architecture/UNIVERSAL_TOOLS_REFERENCE.md) - Referencia das tools
- [Migration Guide](docs/migration/LANGCHAIN_MIGRATION_GUIDE.md) - Guia de migracao LangChain
- [Development](docs/development/CLAUDE_CODE_BEST_PRACTICES.md) - Boas praticas

## CI/CD

O projeto usa GitHub Actions para:
- Lint e format check (Deno)
- Type check
- Deploy automatico das Edge Functions

## Proximos Passos

Veja [docs/ANALISE_REESTRUTURACAO_EXODUS.md](docs/ANALISE_REESTRUTURACAO_EXODUS.md) para analise completa e roadmap de melhorias.

---

**Projeto:** Exodus Agent System
**Stack:** Supabase + Deno + LangChain
**Status:** Producao
