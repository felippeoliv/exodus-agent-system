# Arquitetura do Exodus Agent System

## 📋 Visão Geral

O Exodus é um sistema completo de agentes de IA para WhatsApp, focado em automação conversacional humanizada. O projeto está estruturado como um monorepo que comporta múltiplos subsistemas integrados.

## 🏗️ Estrutura do Monorepo

```
exodus-agent-system/
├── .github/                      # GitHub Actions & CI/CD
│   └── workflows/
│       ├── lint.yml             # Lint & format check
│       └── deploy-functions.yml # Deploy automático
├── supabase/                    # Backend & Edge Functions
│   ├── functions/               # Supabase Edge Functions
│   ├── migrations/              # Database migrations
│   ├── config.toml              # Configuração local
│   └── DATABASE_SCHEMA.sql      # Schema completo
├── frontend/                    # Dashboard Web (futuro)
│   └── README.md
├── agents/                      # Sistema de agents standalone (futuro)
│   └── README.md
├── docs/                        # Documentação adicional
├── deno.json                    # Config global Deno
├── .gitignore
├── README.md
├── SETUP.md
└── ARCHITECTURE.md
```

## 🔄 Arquitetura Atual

### Fluxo de Mensagens

```
┌─────────┐     ┌──────────────────┐     ┌────────────────┐     ┌──────┐
│WhatsApp │────▶│ receive-message  │────▶│ process-message│────▶│ n8n  │
└─────────┘     └──────────────────┘     └────────────────┘     └──────┘
                                                                     │
                                                                     ▼
┌─────────┐     ┌──────────────────┐     ┌────────────────┐     ┌──────┐
│WhatsApp │◀────│  send-message    │◀────│ prepare-message│◀────│ n8n  │
└─────────┘     └──────────────────┘     └────────────────┘     └──────┘
```

### Edge Functions (Supabase)

#### 1. **receive-message**

- **Responsabilidade**: Webhook receiver para plataformas WhatsApp
- **Plataformas suportadas**: UAZApi, Z-API, Evolution API
- **Fluxo**:
  1. Detecta plataforma via headers/payload
  2. Normaliza payload para formato padrão
  3. Cria/busca contato no CRM
  4. Detecta agente responsável (via keywords ou "any")
  5. Cria/atualiza sessão de chat
  6. Invoca `process-message` assincronamente
  7. Retorna 200 imediatamente

#### 2. **process-message**

- **Responsabilidade**: Buffer logic e processamento de mídia
- **Features**:
  - Buffer inteligente com Redis (Upstash)
  - Download de mídia (áudio, imagem, vídeo, docs)
  - Transcrição de áudio (OpenAI Whisper)
  - Análise de imagem/vídeo (GPT-4o Vision / Gemini 2.0)
  - Envia mensagem consolidada para o brain (n8n)

#### 3. **prepare-message**

- **Responsabilidade**: Preparação de respostas do brain
- **Features**:
  - Geração de áudio TTS (ElevenLabs)
  - Upload de mídia (Cloudinary)
  - Split de mensagens longas
  - Fire-and-forget para `send-message`

#### 4. **send-message**

- **Responsabilidade**: Envio de mensagens para WhatsApp
- **Suporta**: Texto, imagem, áudio, vídeo, documentos
- **Plataformas**: UAZApi, Z-API, Evolution API

#### 5. **transfer-agent**

- **Responsabilidade**: Transferência de atendimento entre agentes
- **Fluxo**:
  1. Atualiza `sessions.agent_id`
  2. Registra em `chat_assignments`
  3. Invoca webhook do novo agente (n8n)

#### 6. **process-scheduled-actions**

- **Responsabilidade**: Motor do sistema de journeys
- **Execução**: Cron job (1 minuto)
- **Features**:
  - Processa ações agendadas (envio de mensagens, webhooks, etc)
  - Retry logic automático
  - Resolução de variáveis dinâmicas (`{{contact.name}}`, etc)
  - Avança steps em journeys

#### 7. **Tools** (Functions auxiliares)

Localizadas em `supabase/functions/tools/`:

- `add-contact-tag`: Adiciona tags a contatos
- `save-contact-data`: Persiste dados customizados de contatos
- `get-contact-context`: Recupera contexto completo do contato
- `update-deal`: Atualiza deals no pipeline
- `http-request`: Faz requisições HTTP externas
- `start-journey`: Inicia contato em uma journey
- `cancel-journey`: Cancela journey de um contato

### Shared Modules (`_shared/`)

- **logger.ts**: Sistema de logs com emojis, mascaramento de PII
- **supabase.ts**: Cliente Supabase singleton
- **crm-helper.ts**: Helpers para deals e pipelines
- **journey-helper.ts**: Helpers para journeys (variáveis, scheduling)
- **tags-helper.ts**: Helpers para sistema de tags
- **types.ts**: TypeScript types compartilhados
- **database.types.ts**: Types gerados do schema Supabase

## 🗄️ Banco de Dados (Supabase PostgreSQL 17)

### Tabelas Principais

#### CRM & Contatos

- `contacts`: Dados dos contatos (nome, phone, whatsapp_id, etc)
- `contact_data`: Campos customizados key-value
- `tags`: Definição de tags
- `contact_tags`: Relacionamento many-to-many

#### Agentes & Sessões

- `agents`: Definição dos agentes de IA
  - `trigger_type`: "keyword" | "any"
  - `keywords`: Array de palavras-chave para ativação
  - `n8n_webhook_url`: URL do brain no n8n
- `sessions`: Sessões de conversa
  - `contact_id`, `agent_id`
  - `is_active`, `last_interaction_at`
- `chat_assignments`: Histórico de transferências

#### Mensagens

- `messages`: Todas as mensagens trocadas
  - `direction`: "inbound" | "outbound"
  - `content_type`: "text" | "audio" | "image" | "video" | "document"
  - `status`: "pending" | "sent" | "delivered" | "read" | "failed"

#### Journeys (Automação)

- `journeys`: Definição de jornadas
  - `journey_type`: "onboarding" | "nurture" | "re-engagement" | etc
  - `is_active`
- `journey_steps`: Steps de cada journey
  - `step_order`, `step_type`
  - `delay_days`, `send_time`
- `contact_journeys`: Vínculo contato ↔ journey
  - `current_step_index`
  - `status`: "active" | "completed" | "paused" | "exited"
- `scheduled_actions`: Fila de ações agendadas
  - `action_type`: "send_message" | "webhook" | "update_contact" | etc
  - `scheduled_for`: timestamp de execução
  - `retry_count`, `max_retries`

#### CRM Pipeline

- `pipelines`: Definição de pipelines de venda
- `pipeline_stages`: Etapas dos pipelines
- `deals`: Oportunidades de venda
  - `contact_id`, `pipeline_id`, `stage_id`
  - `value`, `status`

## 🚀 CI/CD

### GitHub Actions

#### Lint & Format (`.github/workflows/lint.yml`)

- **Trigger**: Push/PR em `main` ou `develop`
- **Jobs**:
  1. Deno fmt check
  2. Deno lint
  3. Type check (`deno check`)

#### Deploy Functions (`.github/workflows/deploy-functions.yml`)

- **Trigger**:
  - Push na `main` com mudanças em `supabase/functions/**`
  - Manual via `workflow_dispatch`
- **Jobs**:
  1. Setup Deno + Supabase CLI
  2. Deploy todas as functions
  3. Notificação de sucesso/falha

### Secrets Necessários

- `SUPABASE_PROJECT_REF`: ID do projeto Supabase
- `SUPABASE_ACCESS_TOKEN`: Token de acesso para CLI

## 🔮 Roadmap de Arquitetura

### Sprint 1 - Infraestrutura (Atual)

- [x] Configurar GitHub com CI/CD
- [ ] Frontend para gestão de journeys
- [ ] Vincular contatos às jornadas

### Sprint 2 - Agents & Automação

- [ ] Refinar agent de qualificação de leads
- [ ] Implementar arquitetura de agents standalone (fora do n8n)
  - Migrar prompts e tools do n8n para código
  - Sistema de orchestração de agents
  - Hot-reload de configurações

### Sprint 3 - Frontend Dashboard

- [ ] Interface para criar/editar journeys
- [ ] Painel de monitoramento de sessões
- [ ] Analytics e métricas
- [ ] Gestão de contatos e deals

### Futuro

- [ ] Multi-tenancy (suporte a múltiplos clientes)
- [ ] Webhooks configuráveis
- [ ] Marketplace de agents
- [ ] Integração com mais plataformas (Telegram, Instagram)

## 🛠️ Stack Tecnológica

### Backend

- **Runtime**: Deno 2.x
- **Database**: Supabase (PostgreSQL 17)
- **Edge Functions**: Supabase Edge Functions
- **Cache**: Upstash Redis

### IA & Integrations

- **LLM**: OpenAI GPT-4o, Google Gemini 2.0
- **Speech**: OpenAI Whisper (STT), ElevenLabs (TTS)
- **Vision**: GPT-4o Vision, Gemini 2.0
- **Brain (atual)**: n8n workflows
- **Storage**: Cloudinary

### WhatsApp

- UAZApi
- Z-API
- Evolution API

### Frontend (planejado)

- Framework: TBD (React/Next.js/Svelte)
- Hosting: TBD (Vercel/Cloudflare Pages)

## 📊 Decisões Arquiteturais

### Por que Supabase Edge Functions?

- ✅ Deploy serverless global
- ✅ Integração nativa com PostgreSQL
- ✅ Deno runtime (TypeScript first-class)
- ✅ Baixa latência
- ✅ Escalabilidade automática

### Por que Monorepo?

- ✅ Compartilhamento de tipos
- ✅ CI/CD unificado
- ✅ Versionamento sincronizado
- ✅ Facilita refactoring cross-module

### Por que Redis (Upstash)?

- ✅ Buffer de mensagens (deduplicação)
- ✅ Serverless (pay-per-request)
- ✅ Baixa latência global

### Migração do Brain (n8n → Code)

**Motivação**:

- Maior controle sobre lógica de agents
- Versionamento de prompts e tools
- Testing automatizado
- Performance e custos

**Estratégia**:

- Manter n8n como opção (backward compatibility)
- Novo sistema de agents em `agents/`
- Migração gradual agent por agent

## 🔐 Segurança

- Secrets gerenciados via Supabase Vault / GitHub Secrets
- Row Level Security (RLS) no PostgreSQL
- Mascaramento de PII nos logs
- Rate limiting via Upstash
- Validação de webhooks (signatures quando disponível)

## 📝 Convenções

### Commits

- Usar Conventional Commits
- Exemplos: `feat:`, `fix:`, `docs:`, `chore:`

### Branches

- `main`: produção
- `develop`: staging
- `feature/*`: novas features
- `fix/*`: correções

### Code Style

- Deno fmt (2 espaços, single quotes)
- Deno lint (recommended rules)
- Strict TypeScript

---

_Última atualização: 2025-10-25_
