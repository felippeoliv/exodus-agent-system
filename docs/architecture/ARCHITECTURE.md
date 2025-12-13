# Arquitetura do Exodus Agent System

## Visao Geral

O Exodus e um sistema de agentes de IA para WhatsApp, construido com Supabase Edge Functions e LangChain. O sistema processa mensagens de multiplas plataformas WhatsApp, executa agentes inteligentes com tools, e gerencia automacoes via journeys.

**Status:** Producao
**Brain:** LangChain (migracao de n8n concluida em Jan/2025)
**Runtime:** Deno 2.x (Supabase Edge Functions)
**Database:** PostgreSQL 17 (Supabase)

## Estrutura do Monorepo

```
exodus-agent-system/
├── .github/
│   └── workflows/
│       └── lint.yml              # CI: Deno lint/format
├── supabase/
│   ├── functions/                # Edge Functions (core)
│   │   ├── _shared/              # Codigo compartilhado
│   │   │   ├── types/            # TypeScript types
│   │   │   ├── logger.ts         # Logger com PII masking
│   │   │   ├── supabase.ts       # Cliente Supabase
│   │   │   ├── journey-helper.ts # Helpers para journeys
│   │   │   ├── crm-helper.ts     # Helpers para deals/pipelines
│   │   │   ├── tags-helper.ts    # Helpers para tags
│   │   │   └── chat-history.ts   # Helpers para historico
│   │   ├── _tests/               # Testes
│   │   ├── receive-message/      # Webhook receiver
│   │   ├── process-message/      # Buffer + processamento
│   │   ├── langchain-orchestrator/ # Brain LangChain
│   │   ├── prepare-message/      # TTS + preparacao
│   │   ├── send-message/         # Envio WhatsApp
│   │   ├── start-journey/        # Inicia journey
│   │   ├── cancel-journey/       # Cancela journey
│   │   ├── process-scheduled-actions/ # Motor de journeys
│   │   ├── activate-scheduled-journeys/
│   │   ├── add-contact-tag/      # Tool: adiciona tag
│   │   ├── save-memory/          # Tool: salva memoria longo prazo
│   │   ├── get-contact-context/  # Tool: obtem contexto
│   │   ├── update-deal/          # Tool: atualiza deal
│   │   ├── http-request/         # Tool: HTTP generico
│   │   ├── end-session/          # Tool: encerra sessao
│   │   ├── transfer-agent/       # Transfere atendimento
│   │   ├── web-scraping/         # Tool: web scraping
│   │   ├── deno.json
│   │   └── deno.lock
│   └── migrations/               # Database migrations
├── worker-server/                # Worker Node.js para scraping
├── test-interface/               # Interface React de teste
├── docs/                         # Documentacao
├── .env.example                  # Variaveis de ambiente
├── deno.json                     # Config Deno global
└── README.md
```

## Fluxo de Mensagens

```
┌─────────────────────────────────────────────────────────────────┐
│                     PLATAFORMAS WHATSAPP                         │
│          UAZApi  |  Z-API  |  Evolution API                      │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      receive-message                             │
│  1. Detecta plataforma via headers/payload                       │
│  2. Normaliza payload para formato padrao                        │
│  3. Cria/busca contato                                           │
│  4. Detecta agente (keywords ou "any")                           │
│  5. Cria/atualiza sessao                                         │
│  6. Invoca process-message (async)                               │
│  7. Retorna 200 imediatamente                                    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      process-message                             │
│  1. Buffer inteligente (Upstash Redis)                           │
│  2. Download de midia (audio/imagem/video)                       │
│  3. Transcricao de audio (OpenAI Whisper)                        │
│  4. Analise de imagem/video (GPT Vision / Gemini)                │
│  5. Envia para brain (langchain-orchestrator)                    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                   langchain-orchestrator                         │
│  1. Carrega config do agent (tabela `prompts`)                   │
│  2. Cria LLM (OpenAI/Groq/Anthropic/Google)                      │
│  3. Carrega tools habilitadas                                    │
│  4. Executa ReAct Agent                                          │
│  5. Salva resposta na memoria (PostgreSQL)                       │
│  6. Retorna resposta para prepare-message                        │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      prepare-message                             │
│  1. Determina tipo de output (texto/audio)                       │
│  2. Gera audio TTS se necessario (ElevenLabs)                    │
│  3. Upload para Cloudinary                                       │
│  4. Split de mensagens longas                                    │
│  5. Invoca send-message (fire-and-forget)                        │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                       send-message                               │
│  1. Envia para plataforma correta                                │
│  2. Salva mensagem outgoing no banco                             │
│  3. Salva na memoria do agent                                    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     PLATAFORMAS WHATSAPP                         │
│          UAZApi  |  Z-API  |  Evolution API                      │
└─────────────────────────────────────────────────────────────────┘
```

## Sistema de Journeys

Journeys sao automacoes que executam acoes agendadas para contatos.

```
┌─────────────────────────────────────────────────────────────────┐
│                      start-journey                               │
│  Inicia contato em uma journey, cria scheduled_actions           │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    scheduled_actions                             │
│  Tabela com acoes agendadas (send_message, webhook, etc)         │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼ (Cron Job - 1 minuto)
┌─────────────────────────────────────────────────────────────────┐
│                 process-scheduled-actions                        │
│  1. Busca acoes pendentes (scheduled_for <= now)                 │
│  2. Resolve variaveis ({{contact.name}}, {{env.X}})              │
│  3. Executa acao (send_message, webhook, add_tag, etc)           │
│  4. Retry logic se falhar                                        │
│  5. Avanca para proximo step da journey                          │
└─────────────────────────────────────────────────────────────────┘
```

## Tools Universais

Tools sao Edge Functions que o agent pode chamar durante a execucao.

| Tool | Tabela | Descricao |
|------|--------|-----------|
| `save-memory` | contact_memory | Salva memoria de longo prazo (key/value, cross-session) |
| `add-contact-tag` | contact_tags | Adiciona tag ao contato |
| `update-deal` | deals | Atualiza deal no pipeline |
| `end-session` | sessions | Encerra sessao de chat |
| `get-contact-context` | (multiplas) | Obtem contexto completo |
| `start-journey` | contact_journeys | Inicia contato em journey |
| `cancel-journey` | contact_journeys | Cancela journey |
| `http-request` | - | Requisicao HTTP externa |
| `web-scraping` | - | Scraping de paginas web |

## Banco de Dados

### Tabelas Principais

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   businesses    │────<│     agents      │────<│    prompts      │
│                 │     │                 │     │ (config LLM)    │
└─────────────────┘     └─────────────────┘     └─────────────────┘
        │                       │
        │                       │
        ▼                       ▼
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   contacts      │────<│    sessions     │────<│    messages     │
│                 │     │                 │     │                 │
└─────────────────┘     └─────────────────┘     └─────────────────┘
        │                       │
        │                       ▼
        │               ┌─────────────────┐
        │               │ chat_histories  │
        │               │ (LangChain mem) │
        │               └─────────────────┘
        │
        ▼
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│ contact_memory  │     │  contact_tags   │────>│      tags       │
│  (long-term)    │     │                 │     │                 │
└─────────────────┘     └─────────────────┘     └─────────────────┘
        │
        ▼
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│     deals       │────>│pipeline_stages  │────>│   pipelines     │
│                 │     │                 │     │                 │
└─────────────────┘     └─────────────────┘     └─────────────────┘
```

### Tabelas de Journeys

```
┌─────────────────┐     ┌─────────────────┐
│ agent_journeys  │────<│agent_journey_   │
│                 │     │     steps       │
└─────────────────┘     └─────────────────┘
        │
        ▼
┌─────────────────┐     ┌─────────────────┐
│contact_journeys │────<│scheduled_actions│
│                 │     │                 │
└─────────────────┘     └─────────────────┘
```

### Tabelas LangChain

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  checkpoints    │     │checkpoint_blobs │     │checkpoint_writes│
│                 │     │                 │     │                 │
└─────────────────┘     └─────────────────┘     └─────────────────┘
```

## Configuracao de Agents

A configuracao dos agents fica na tabela `prompts` (expandida para LangChain):

```sql
SELECT
  id,
  agent_id,
  provider,           -- 'openai', 'groq', 'anthropic', 'google'
  model,              -- 'gpt-4o', 'llama-3.1-70b-versatile', etc
  temperature,
  max_tokens,
  system_prompt,      -- Prompt do agent
  enabled_tools,      -- ['save_memory', 'end_session', ...]
  memory_type,        -- 'postgres'
  memory_window,      -- Quantas mensagens de contexto
  output_format,      -- JSON schema do output
  status,             -- 'active', 'testing'
  prompt_version
FROM prompts
WHERE agent_id = $1 AND status = 'active';
```

## Stack Tecnologica

### Backend
- **Runtime:** Deno 2.x
- **Database:** Supabase PostgreSQL 17
- **Edge Functions:** Supabase Edge Functions
- **Cache:** Upstash Redis

### IA & Integrations
- **LLM:** OpenAI, Groq (free), Anthropic, Google
- **STT:** OpenAI Whisper
- **TTS:** ElevenLabs
- **Vision:** GPT-4o Vision, Gemini 2.0
- **Framework:** LangChain/LangGraph

### WhatsApp
- UAZApi
- Z-API
- Evolution API

### Storage
- Cloudinary (audios, imagens)

## Decisoes Arquiteturais

### Por que LangChain ao inves de n8n?

- Prompts versionados no banco (nao em UI visual)
- Facil A/B testing de configuracoes
- Tools universais (DRY - nao duplicadas por agent)
- Melhor debugging com logs estruturados
- Custo zero com Groq (free tier)
- Performance otimizada

### Por que Supabase Edge Functions?

- Deploy serverless global
- Integracao nativa com PostgreSQL
- Deno runtime (TypeScript first-class)
- Baixa latencia
- Escalabilidade automatica
- Free tier generoso

### Por que Redis (Upstash)?

- Buffer de mensagens (deduplicacao)
- Serverless (pay-per-request)
- Baixa latencia global

## Variaveis de Ambiente

Veja `.env.example` na raiz do projeto para lista completa.

Principais:
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` - Supabase
- `POSTGRES_CONNECTION_STRING` - LangChain memory
- `GROQ_API_KEY` ou `OPENAI_API_KEY` - LLM provider
- `UPSTASH_REDIS_URL`, `UPSTASH_REDIS_TOKEN` - Cache

## CI/CD

GitHub Actions (`.github/workflows/lint.yml`):
- Deno fmt check
- Deno lint
- Type check

Deploy via `supabase functions deploy` (manual ou automatizado).

## Proximos Passos

Veja `docs/ANALISE_REESTRUTURACAO_EXODUS.md` para:
- Gaps identificados
- Refatoracoes recomendadas (SOLID, Clean Code)
- Roadmap de melhorias
- Problemas de seguranca (RLS)

---

**Ultima atualizacao:** 2025-11-29
**Mantido por:** Claude Code
