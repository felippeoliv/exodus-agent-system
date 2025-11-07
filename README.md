# Exodus Agent System

Sistema completo de agentes de IA para WhatsApp com suporte a journeys, pipelines e integrações multi-plataforma.

## 📚 Documentação

- **[Setup Guide](docs/SETUP.md)** - Como configurar o ambiente de desenvolvimento
- **[Architecture](docs/ARCHITECTURE.md)** - Arquitetura completa do sistema

## 🏗️ Estrutura do Projeto

```
exodus-agent-system/
├── .github/workflows/        # CI/CD com GitHub Actions
├── docs/                     # Documentação
│   ├── ARCHITECTURE.md       # Arquitetura completa
│   └── SETUP.md             # Guia de setup
├── supabase/                # Backend & Edge Functions
│   ├── functions/
│   │   ├── receive-message/      # Webhook receiver para WhatsApp
│   │   ├── process-message/      # Processamento e buffer de mensagens
│   │   ├── prepare-message/      # Preparação e geração de áudio
│   │   ├── send-message/         # Envio para WhatsApp
│   │   ├── transfer-agent/       # Transferência entre agentes
│   │   ├── process-scheduled-actions/  # Motor de journeys
│   │   ├── tools/               # Funções auxiliares (tags, CRM, journeys)
│   │   └── _shared/             # Utilitários compartilhados
│   └── config.toml              # Configuração local
├── frontend/                # Dashboard Web (futuro)
├── agents/                  # Sistema de agents standalone (futuro)
└── README.md
```

## Edge Functions

### 1. receive-message

- **Descrição**: Recebe webhooks das plataformas WhatsApp (UAZApi, Z-API, Evolution)
- **Fluxo**:
  1. Detecta plataforma
  2. Normaliza payload
  3. Cria/busca contato
  4. Detecta agente (keywords ou "any")
  5. Cria/busca sessão
  6. Invoca process-message assincronamente

### 2. process-message

- **Descrição**: Processa mensagens com buffer logic e transcrição/análise de mídia
- **Features**:
  - Download de mídia (UAZApi)
  - Transcrição de áudio (Whisper)
  - Análise de imagem/vídeo/doc (GPT Vision/Gemini)
  - Buffer com Redis
  - Envia para brain (n8n)

### 3. prepare-message

- **Descrição**: Prepara resposta do brain para envio
- **Features**:
  - Geração de áudio (ElevenLabs)
  - Upload para Cloudinary
  - Split de mensagens longas
  - Fire-and-forget para send-message

### 4. send-message

- **Descrição**: Envia mensagens para WhatsApp
- **Suporta**:
  - UAZApi
  - Z-API
  - Evolution API
  - Texto, imagem, vídeo, áudio, documento

### 5. transfer-agent

- **Descrição**: Transfere atendimento entre agentes
- **Fluxo**:
  1. Atualiza session.agent_id
  2. Registra em chat_assignments
  3. Chama brain do novo agente

### 6. process-scheduled-actions

- **Descrição**: Motor do sistema de journeys
- **Features**:
  - Executado via Cron Job (1 minuto)
  - Processa scheduled_actions
  - Retry logic
  - Resolução de variáveis dinâmicas

## Configuração

### Linkar com projeto remoto

```bash
cd exodus-dev
npx supabase link --project-ref gooksjffofqzxjpzdicb
```

### Variáveis de ambiente

As seguintes variáveis são necessárias:

```bash
SUPABASE_URL=https://gooksjffofqzxjpzdicb.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<your-key>
UPSTASH_REDIS_URL=<your-redis-url>
UPSTASH_REDIS_TOKEN=<your-redis-token>
```

### Servir localmente

```bash
npx supabase functions serve
```

### Deploy de uma function

```bash
npx supabase functions deploy receive-message
```

### Deploy de todas as functions

```bash
npx supabase functions deploy
```

## 🔄 Arquitetura

Para detalhes completos sobre a arquitetura, consulte [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Fluxo de Mensagens

```
WhatsApp → receive-message → process-message → Brain (n8n) → prepare-message → send-message → WhatsApp
```

### Fluxo de Journeys

```
Trigger → scheduled_actions (DB) → process-scheduled-actions (Cron) → Tools → send-message → WhatsApp
```

## Desenvolvimento

### Testar localmente

```bash
# Serve todas as functions
npx supabase functions serve

# Testar receive-message
curl -X POST http://localhost:54321/functions/v1/receive-message \
  -H "Content-Type: application/json" \
  -d '{"test": true}'
```

### Ver logs

```bash
npx supabase functions logs receive-message --follow
```

### Rodar testes

```bash
deno test --allow-all supabase/functions/
```

## Integrações

- **WhatsApp**: UAZApi, Z-API, Evolution API
- **IA**: OpenAI (GPT-4o, Whisper), Google (Gemini 2.0)
- **TTS**: ElevenLabs
- **Storage**: Cloudinary
- **Cache**: Upstash Redis
- **Brain**: n8n webhooks

## Projeto Remoto

- **URL**: https://gooksjffofqzxjpzdicb.supabase.co
- **Region**: us-east-2
- **Status**: ACTIVE_HEALTHY
- **Database**: PostgreSQL 17
