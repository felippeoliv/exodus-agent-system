# Guia de Migração: n8n → LangChain Nativo

## 📋 Visão Geral

Este guia documenta a migração dos agents do n8n para LangChain nativo rodando em Supabase Edge Functions.

### O Que Mudou

#### ANTES (n8n):
```
WhatsApp → process-message → n8n webhook → LangChain Agent node → prepare-message
```

- ✅ Interface visual para prompts
- ✅ Tools visuais (Postgres, HTTP Request)
- ❌ Configuração duplicada (1 workflow por agent)
- ❌ Difícil versionamento (JSON export)
- ❌ Custo n8n ($10-20/mês Railway)

#### DEPOIS (LangChain Nativo):
```
WhatsApp → process-message → langchain-orchestrator → prepare-message
```

- ✅ Configuração em banco de dados (tabela `prompts`)
- ✅ Tools universais (Edge Functions reutilizáveis)
- ✅ Versionamento Git completo
- ✅ Zero custo infra (Supabase Edge Functions)
- ✅ A/B testing de prompts
- ❌ Sem interface visual (edita direto no banco ou via API)

---

## 🏗️ Arquitetura

### Componentes Criados

#### 1. **Tabela `prompts`** (expandida)
```sql
-- Armazena TODA a configuração do agent
CREATE TABLE prompts (
  id UUID PRIMARY KEY,
  business_id UUID REFERENCES businesses(id),
  agent_id UUID REFERENCES agents(id),

  -- LLM Config
  provider TEXT,  -- 'openai', 'anthropic', 'groq', 'google'
  model TEXT,
  temperature REAL,
  top_p REAL,
  max_tokens INTEGER,
  frequency_penalty REAL,
  presence_penalty REAL,

  -- Fallback
  provider_fallback TEXT,
  model_fallback TEXT,

  -- Prompt
  content TEXT,  -- System prompt (900+ linhas)

  -- Tools
  enabled_tools TEXT[],  -- ['save_contact_data', 'add_contact_tag', ...]
  tool_config JSONB,

  -- Output
  output_format JSONB,  -- JSON Schema

  -- Memory
  memory_type TEXT,  -- 'postgres', 'redis', 'buffer'
  memory_window INTEGER,  -- 20 mensagens

  -- Versioning
  version INTEGER,
  is_active BOOLEAN,

  -- Metadata
  status TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);
```

#### 2. **Edge Function: `langchain-orchestrator`**

Substitui o n8n. Recebe payload do `process-message`, executa LangChain agent, retorna para `prepare-message`.

**Responsabilidades:**
1. Carrega config da tabela `prompts`
2. Cria LLM (OpenAI/Groq/Anthropic/Google)
3. Cria Tools universais (injeta context automaticamente)
4. Carrega Memory (PostgreSQL chat_histories)
5. Invoca ReAct Agent
6. Salva resposta na memory
7. Envia para `prepare-message`

**Endpoint:** `POST /functions/v1/langchain-orchestrator`

#### 3. **Universal Tools** (já existiam!)

Edge Functions que qualquer agent pode chamar:
- `save-contact-data` - Salva dados no contact_data
- `add-contact-tag` - Adiciona tag
- `update-deal` - Atualiza deal/pipeline
- `end-session` - Encerra sessão (NOVO)
- `web-scraping` - Faz scraping de URLs
- `http-request` - HTTP genérico

**Diferença do n8n:**
- n8n: Cada agent tem suas próprias tools (código duplicado)
- Nativo: Tools universais que todos os agents compartilham

#### 4. **Script de Migração: `migrate-n8n-to-prompts.ts`**

Extrai configs dos workflows n8n e popula tabela `prompts`.

---

## 🚀 Passo a Passo

### Fase 1: Setup (CONCLUÍDO ✅)

- [x] Expandir tabela `prompts` com campos LangChain
- [x] Criar `langchain-orchestrator` edge function
- [x] Criar tool `end-session`
- [x] Criar script de migração

### Fase 2: Migração de Dados

#### 2.1. Aplicar Migrations

```bash
cd exodus-agent-system

# Aplicar migration da tabela prompts
npx supabase db push

# Ou se quiser rodar localmente primeiro:
npx supabase db reset
```

#### 2.2. Configurar Env Vars

```bash
# .env (para o script de migração)
SUPABASE_URL=https://gooksjffofqzxjpzdicb.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<your-key>
N8N_API_URL=https://design32.up.railway.app
N8N_API_KEY=<your-n8n-api-key>
```

#### 2.3. Rodar Script de Migração

```bash
deno run --allow-net --allow-env scripts/migrate-n8n-to-prompts.ts
```

**O que o script faz:**
1. Lista todos os workflows ativos do n8n
2. Mapeia workflows → agents (via nome ou brain_webhook_url)
3. Para cada workflow:
   - Extrai system prompt do AI Agent node
   - Extrai config do OpenAI Chat Model node
   - Extrai tools (Postgres Tool, HTTP Request, etc)
   - Extrai memory config
   - Insere na tabela `prompts`

**Output esperado:**
```
🚀 Starting n8n → prompts migration
===========================================================
📡 Fetching workflows from n8n...
✅ Found 45 workflows

🔍 Mapping n8n workflows to Supabase agents...
   Found 10 active agent workflows
   Found 10 active agents in database
   ✓ Agent Exodus Qualifier → Exodus Qualifier
   ✓ Agent Nurse → Nurse
   ...

📦 Will migrate 10 workflows
===========================================================

🔄 Processing: Agent Exodus Qualifier
   Provider: openai
   Model: gpt-4o-mini
   Tools: save_contact_data, end_session, web_scraper
   Prompt length: 2847 chars

📝 Inserting config for Exodus Qualifier...
   ✅ Config inserted (ID: ...)

...

===========================================================
✅ Migration complete! Migrated 10 agents

📋 Next steps:
   1. Review configs in Supabase prompts table
   2. Test langchain-orchestrator with one agent
   3. Update process-message to call orchestrator
   4. Deploy all functions
   5. Gradually deprecate n8n workflows
```

#### 2.4. Validar Dados Migrados

```sql
-- Ver configs migradas
SELECT
  p.id,
  a.name as agent_name,
  p.provider,
  p.model,
  p.enabled_tools,
  LENGTH(p.content) as prompt_length,
  p.version,
  p.is_active
FROM prompts p
JOIN agents a ON a.id = p.agent_id
ORDER BY a.name;

-- Ver prompt completo de um agent específico
SELECT content
FROM prompts
WHERE agent_id = (SELECT id FROM agents WHERE name = 'Exodus Qualifier')
AND is_active = true;
```

### Fase 3: Deploy

#### 3.1. Deploy Edge Functions

```bash
# Deploy todas as functions novas
npx supabase functions deploy langchain-orchestrator
npx supabase functions deploy end-session

# Ou deploy tudo de uma vez
npx supabase functions deploy
```

#### 3.2. Configurar Secrets

```bash
# OpenAI (se ainda usar)
npx supabase secrets set OPENAI_API_KEY=sk-...

# Groq (FREE! Recomendado)
npx supabase secrets set GROQ_API_KEY=gsk_...

# Anthropic (se quiser Claude)
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...

# Google (se quiser Gemini)
npx supabase secrets set GOOGLE_API_KEY=...

# PostgreSQL connection (para LangChain memory)
npx supabase secrets set POSTGRES_CONNECTION_STRING=postgresql://...
```

### Fase 4: Testes

#### 4.1. Teste Manual do Orchestrator

```bash
# Payload de exemplo (copiar de um log do process-message)
curl -X POST https://gooksjffofqzxjpzdicb.supabase.co/functions/v1/langchain-orchestrator \
  -H "Authorization: Bearer <SERVICE_ROLE_KEY>" \
  -H "Content-Type: application/json" \
  -d '{
    "message": {
      "type": "text",
      "text": "Olá, preciso de ajuda com automação"
    },
    "contact": {
      "id": "<contact-uuid>",
      "name": "Teste User",
      "phone": "+5511999999999"
    },
    "agent": {
      "id": "<agent-uuid>",
      "name": "Exodus Qualifier"
    },
    "session": {
      "id": "<session-uuid>",
      "status": "active"
    },
    "business_id": "<business-uuid>",
    "integration_id": "<integration-uuid>"
  }'
```

**Output esperado:**
```json
{
  "success": true,
  "elapsed_ms": 2500,
  "response_preview": "Olá! Sou a Ana, consultora de automação do Exodus. É um prazer te conhecer! Me conta, qual é..."
}
```

#### 4.2. Verificar Logs

```bash
npx supabase functions logs langchain-orchestrator --follow
```

**Logs esperados:**
```
LangChain orchestrator invoked
Agent config loaded - provider: openai, model: gpt-4o-mini, tools: [save_contact_data, end_session, web_scraper]
Tools created - count: 3
Invoking agent - messageCount: 21
Agent execution complete - responseLength: 342
Message prepared and sent - elapsed_ms: 2487
```

### Fase 5: Rollout Gradual

#### 5.1. Criar Feature Flag

Adicionar campo na tabela `agents`:

```sql
ALTER TABLE agents
  ADD COLUMN use_langchain BOOLEAN DEFAULT false;

-- Ativar apenas para 1 agent (teste)
UPDATE agents
SET use_langchain = true
WHERE name = 'Exodus Qualifier';
```

#### 5.2. Atualizar `process-message`

Modificar `process-message/index.ts` para verificar feature flag:

```typescript
// Dentro de process-message/index.ts

// Buscar agent config
const { data: agent } = await supabase
  .from("agents")
  .select("*, use_langchain")
  .eq("id", agentId)
  .single();

// Escolher brain
const brainUrl = agent.use_langchain
  ? `${supabaseUrl}/functions/v1/langchain-orchestrator`  // NOVO
  : agent.brain_webhook_url;  // n8n (legado)

// Invocar brain
await fetch(brainUrl, {
  method: "POST",
  headers: {
    "Authorization": `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(payload),
});
```

#### 5.3. Monitorar e Expandir

1. **Semana 1**: Apenas "Exodus Qualifier" usa LangChain
   - Monitora erros
   - Compara respostas com n8n (A/B test manual)
   - Ajusta prompt se necessário

2. **Semana 2**: Migra mais 2-3 agents
   ```sql
   UPDATE agents
   SET use_langchain = true
   WHERE name IN ('Agent Nurse', 'Agent Vivaz');
   ```

3. **Semana 3-4**: Migra todos os agents
   ```sql
   UPDATE agents SET use_langchain = true;
   ```

4. **Semana 5**: Depreca n8n
   - Desativa workflows no n8n
   - Para Railway instance (economiza $10-20/mês)

---

## 🎯 Trocar para Groq (FREE!)

Depois de migrar, trocar OpenAI por Groq economiza ~$30/mês:

```sql
-- Trocar TODOS os agents para Groq
UPDATE prompts
SET
  provider = 'groq',
  model = 'llama-3.1-70b-versatile',
  provider_fallback = 'openai',
  model_fallback = 'gpt-4o-mini'
WHERE is_active = true;
```

Groq é **FREE** até 14,400 requests/dia (= 0.16 req/s).

---

## 🔄 Workflow de Edição de Prompts

### Opção A: Direto no Banco (SQL)

```sql
-- Ver prompt atual
SELECT content FROM prompts
WHERE agent_id = (SELECT id FROM agents WHERE name = 'Exodus Qualifier')
AND is_active = true;

-- Criar nova versão (A/B test)
INSERT INTO prompts (
  business_id, agent_id, name, type, content,
  provider, model, temperature, enabled_tools,
  version, is_active
)
SELECT
  business_id, agent_id, name, type,
  'NOVO PROMPT AQUI...' as content,  -- ← EDITAR
  provider, model, temperature, enabled_tools,
  version + 1,  -- Incrementa versão
  false  -- Fica inativo até testar
FROM prompts
WHERE agent_id = (SELECT id FROM agents WHERE name = 'Exodus Qualifier')
AND is_active = true;

-- Ativar nova versão (desativa antiga)
BEGIN;
  UPDATE prompts SET is_active = false
  WHERE agent_id = (SELECT id FROM agents WHERE name = 'Exodus Qualifier');

  UPDATE prompts SET is_active = true
  WHERE id = '<novo-prompt-id>';
COMMIT;
```

### Opção B: Via API (Futuro)

Criar endpoint REST para CRUD de prompts:
- `GET /api/prompts/:agent_id` - Ver prompt ativo
- `POST /api/prompts` - Criar nova versão
- `PUT /api/prompts/:id/activate` - Ativar versão
- `GET /api/prompts/:agent_id/versions` - Histórico

---

## 📊 Comparação Final

| Aspecto | n8n | LangChain Nativo |
|---------|-----|------------------|
| **Edição de Prompt** | ✅ UI visual | ❌ SQL/API |
| **Versionamento** | ❌ JSON export manual | ✅ Git + DB versions |
| **Tools** | ❌ Duplicadas por agent | ✅ Universais |
| **Custos LLM** | 💰 OpenAI $30/mês | ✅ Groq FREE |
| **Custos Infra** | 💰 Railway $10-20/mês | ✅ $0 (Supabase) |
| **Testes** | ❌ Pin data manual | ✅ A/B test com versions |
| **Flexibilidade** | ⚠️ Limitado aos nodes | ✅ Total (código) |
| **Setup Inicial** | ✅ 5 min | ⚠️ 2-3h (já feito!) |

**Economia Total:** ~$40-50/mês

---

## 🐛 Troubleshooting

### Erro: "No active config found for agent"

**Causa:** Agent não tem registro na tabela `prompts`

**Fix:**
```sql
-- Verificar
SELECT * FROM prompts WHERE agent_id = '<agent-id>';

-- Rodar migration script novamente
deno run --allow-net --allow-env scripts/migrate-n8n-to-prompts.ts
```

### Erro: "Tool X not found"

**Causa:** Tool listada em `enabled_tools` não existe em `TOOL_DEFINITIONS`

**Fix:** Adicionar tool em `langchain-orchestrator/index.ts`:
```typescript
const TOOL_DEFINITIONS = {
  // ...
  minha_nova_tool: {
    description: "...",
    schema: z.object({ ... }),
    endpoint: "/functions/v1/minha-nova-tool",
  },
};
```

### Resposta muito lenta (>10s)

**Causas:**
1. LLM lento (GPT-4)
2. Muitas tools ativas
3. Prompt muito grande

**Fixes:**
```sql
-- Trocar para Groq (MUITO mais rápido)
UPDATE prompts SET provider = 'groq', model = 'llama-3.1-70b-versatile';

-- Reduzir tools
UPDATE prompts SET enabled_tools = ARRAY['save_contact_data', 'end_session'];

-- Reduzir max_tokens
UPDATE prompts SET max_tokens = 2048;
```

---

## ✅ Checklist de Migração

- [ ] Aplicar migrations (prompts table)
- [ ] Deploy edge functions (orchestrator, end-session)
- [ ] Configurar secrets (API keys)
- [ ] Rodar script de migração
- [ ] Validar dados no banco
- [ ] Teste manual do orchestrator
- [ ] Adicionar feature flag `use_langchain`
- [ ] Atualizar `process-message`
- [ ] Migrar 1 agent (teste)
- [ ] Monitorar por 1 semana
- [ ] Migrar demais agents gradualmente
- [ ] Trocar para Groq (economia)
- [ ] Deprecar n8n
- [ ] Documentar processo

---

**Autor:** Claude Code
**Data:** 2025-11-11
**Versão:** 1.0
