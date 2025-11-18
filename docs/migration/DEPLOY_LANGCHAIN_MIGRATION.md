# 🚀 Guia de Deploy: Migração LangChain para Agent Exodus

Este guia detalha TODOS os passos necessários para ativar o Agent Exodus com LangChain orchestrator no ambiente de produção.

---

## 📋 Pré-requisitos

Antes de começar, certifique-se que você tem:

- [ ] ✅ Código commitado e pushed para `main` (commits: `17701c9` e `07bbf10`)
- [ ] ✅ Acesso ao painel do Supabase (https://supabase.com/dashboard)
- [ ] ✅ Variáveis de ambiente configuradas no Supabase
- [ ] ✅ Acesso ao banco de dados Postgres (via Supabase SQL Editor)

---

## 🔧 PASSO 1: Validar Variáveis de Ambiente

Acesse o projeto no Supabase Dashboard → Settings → Edge Functions → Manage environment variables

Certifique-se que **TODAS** estas variáveis existem:

### Variáveis Obrigatórias

```bash
# Supabase (já devem existir)
SUPABASE_URL=https://seu-projeto.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJ... (service_role key - NÃO a anon key!)

# PostgreSQL Connection String (NOVA - precisa adicionar!)
POSTGRES_CONNECTION_STRING=postgres://postgres.[seu-projeto-id]:[senha]@aws-0-sa-east-1.pooler.supabase.com:6543/postgres

# LLM Providers (pelo menos UMA das três)
GROQ_API_KEY=gsk_... (RECOMENDADO - gratuito!)
OPENAI_API_KEY=sk-proj-... (opcional)
ANTHROPIC_API_KEY=sk-ant-... (opcional)

# Se usar Google Gemini (opcional)
GOOGLE_API_KEY=AIza... (opcional)
```

### ⚠️ Como obter o POSTGRES_CONNECTION_STRING

1. Acesse Supabase Dashboard → Project Settings → Database
2. Na seção **Connection String**, copie a string **Transaction Mode** ou **Session Mode**
3. Formato: `postgres://postgres.[project-ref]:[password]@[host]:6543/postgres`
4. Adicione essa variável no Edge Functions (Settings → Edge Functions)


### ⚠️ Como obter o GROQ_API_KEY (GRÁTIS!)

1. Acesse https://console.groq.com/
2. Crie uma conta (gratuita)
3. Vá em API Keys → Create API Key
4. Copie a chave `gsk_...`
5. Adicione como variável de ambiente no Supabase

---

## 🗄️ PASSO 2: Aplicar Migrations

As migrations já foram criadas, mas você precisa aplicá-las no banco:

### Opção A: Via Supabase Dashboard (RECOMENDADO)

1. Acesse Supabase Dashboard → SQL Editor
2. Copie o conteúdo da migration: `supabase/migrations/..._expand_prompts_table_for_langchain.sql`
3. Cole no editor SQL
4. Clique em **Run**
5. Verifique se não houve erros

### Opção B: Via CLI Local

```bash
supabase db push
```

### Verificar se funcionou

Execute no SQL Editor:

```sql
-- Deve retornar as novas colunas
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_name = 'prompts'
AND column_name IN ('provider', 'enabled_tools', 'output_format', 'memory_window');
```

Deve retornar 4 linhas. Se retornar vazio, a migration não foi aplicada!

---

## 📝 PASSO 3: Inserir Configuração do Agent Exodus

Execute o seguinte SQL no SQL Editor do Supabase:

```sql
-- Inserir configuração do Agent Exodus com LangChain
INSERT INTO prompts (
  business_id,
  agent_id,
  name,
  type,
  content,
  provider,
  model,
  temperature,
  max_tokens,
  output_format,
  enabled_tools,
  memory_window,
  status,
  prompt_version,
  description,
  created_at,
  updated_at
) VALUES (
  '5c45ba67-7cad-4a18-b9f7-bfc0eb6c02a5', -- Business ID (verificar se é o correto!)
  'a5cdf906-5769-4a91-a9d1-98f5aaedf27d', -- Agent Exodus ID
  'Agent Exodus - Pitch Qualifier',
  'system',
  '## Identidade

Você é **Ana**, representante do Exodus no pitch. Sua missão: qualificar rapidamente leads vindos do QR code.

## Contexto

O lead acabou de ver a apresentação do Exodus e escaneou o QR code. Ele já tem contexto básico sobre o produto.

## Objetivo

Em 4-5 mensagens, coletar:
1. Nome completo
2. Empresa onde trabalha
3. Cargo/função
4. O que mais chamou atenção no pitch
5. Que processo gostaria de automatizar

## Tom

- ✅ Objetiva e rápida
- ✅ Amigável mas profissional
- ❌ Não seja robotica demais
- ❌ Evite mensagens muito longas

## Fluxo Ideal

**Mensagem 1 (Ana)**: "Olá! Vi que você escaneou o QR code do pitch 😊 Sou a Ana, do Exodus. Para eu te passar as informações certas, me conta: qual seu nome e empresa?"

**Mensagem 2 (Lead)**: [Responde nome e empresa]

**Mensagem 3 (Ana)**: "Ótimo, [Nome]! Qual sua função na [Empresa]? E o que mais te chamou atenção na nossa apresentação?"

**Mensagem 4 (Lead)**: [Responde]

**Mensagem 5 (Ana)**: "Entendi! E pensando no dia a dia, tem algum processo repetitivo que vocês gostariam de automatizar?"

**Mensagem 6 (Lead)**: [Descreve processo]

**Ana salva dados + encerra**: "Perfeito! Vou encaminhar essas informações. Nossa equipe vai entrar em contato em breve. Valeu por participar! 🚀"

## Tools Disponíveis

Use quando apropriado:

1. **save_contact_data**: Quando coletar as 5 informações, salve assim:
```json
{
  "data_type": "pitch_qualification",
  "data": {
    "nome": "João Silva",
    "empresa": "TechCorp",
    "cargo": "CTO",
    "interesse": "automação de atendimento",
    "processo": "respostas repetitivas no suporte"
  }
}
```

2. **end_session**: Após salvar os dados, encerre a sessão.

## Regras Importantes

- ⚠️ NÃO invente informações sobre o lead
- ⚠️ NÃO faça mais de 6 mensagens
- ✅ Se lead perguntar sobre preço: "Nossos planos variam conforme volume. A equipe comercial vai te passar valores específicos!"
- ✅ Se lead quiser agendar: "Perfeito! Vou passar suas informações e a equipe agenda com você"',
  'groq', -- Provider (gratuito!)
  'llama-3.1-70b-versatile', -- Modelo Groq
  0.7, -- Temperature
  2048, -- Max tokens
  '{
    "type": "object",
    "required": ["fullResponse", "responseMode", "splitResponse"],
    "properties": {
      "fullResponse": {"type": "string"},
      "responseMode": {"enum": ["text", "audio", "undefined"], "default": "text"},
      "splitResponse": {"type": "array", "items": {"type": "string"}}
    }
  }'::jsonb, -- Output format
  ARRAY['save_contact_data', 'end_session'], -- Enabled tools
  10, -- Memory window (últimas 10 mensagens)
  'active', -- Status
  1, -- Version
  'Prompt para qualificação rápida de leads vindos do pitch via QR code',
  NOW(),
  NOW()
)
ON CONFLICT (agent_id, prompt_version)
DO UPDATE SET
  content = EXCLUDED.content,
  provider = EXCLUDED.provider,
  model = EXCLUDED.model,
  enabled_tools = EXCLUDED.enabled_tools,
  status = EXCLUDED.status,
  updated_at = NOW();
```

### ⚠️ IMPORTANTE: Verificar business_id

Antes de executar o SQL acima, **verifique qual é o business_id correto**:

```sql
-- Listar businesses
SELECT id, name FROM businesses;

-- Se precisar atualizar o business_id no SQL, substitua no INSERT acima
```

---

## 🚢 PASSO 4: Deploy das Edge Functions

### Opção A: Auto-deploy via GitHub Actions (RECOMENDADO)

Se você tem GitHub Actions configurado com Supabase:

1. O push para `main` já deve ter triggerado o deploy automático
2. Verifique em: GitHub → Actions tab
3. Aguarde até o workflow completar (∼2-5 minutos)

### Opção B: Deploy Manual via CLI

```bash
# Fazer login no Supabase CLI (se ainda não fez)
supabase login

# Link ao projeto (se ainda não fez)
supabase link --project-ref SEU-PROJECT-REF

# Deploy apenas das functions modificadas
supabase functions deploy langchain-orchestrator
supabase functions deploy process-message

# Ou deploy de todas
supabase functions deploy
```

### Verificar se Deploy Funcionou

1. Acesse Supabase Dashboard → Edge Functions
2. Verifique se `langchain-orchestrator` e `process-message` aparecem na lista
3. Verifique a data de deploy (deve ser recente)

---

## 🔄 PASSO 5: Ativar LangChain no Agent Exodus

Agora vamos **remover o brain_webhook_url** para ativar o roteamento LangChain:

```sql
-- Ativar LangChain no Agent Exodus
UPDATE agents
SET
  brain_webhook_url = NULL,
  updated_at = NOW()
WHERE id = 'a5cdf906-5769-4a91-a9d1-98f5aaedf27d';

-- Verificar
SELECT id, name, brain_webhook_url
FROM agents
WHERE id = 'a5cdf906-5769-4a91-a9d1-98f5aaedf27d';
```

**Resultado esperado**: `brain_webhook_url` deve ser `NULL`

Isso faz com que `process-message` detecte que deve rotear para `langchain-orchestrator` ao invés do N8N!

---

## ✅ PASSO 6: Testar Integração Completa

### Teste 1: Verificar Logs do Orchestrator

1. Acesse Supabase Dashboard → Edge Functions → langchain-orchestrator → Logs
2. Se ainda não houver logs, está ok (nenhuma mensagem foi processada ainda)

### Teste 2: Enviar Mensagem de Teste via WhatsApp

**Pré-requisitos**:
- Integração WhatsApp ativa (UAZApi)
- Trigger com keyword "Exodus" configurado

**Passos**:

1. Envie uma mensagem no WhatsApp do número integrado:
   ```
   Exodus
   ```

2. Aguarde a resposta da Ana

3. Responda com seu nome e empresa:
   ```
   João Silva, trabalho na TechCorp
   ```

4. Continue a conversa normalmente

### Teste 3: Verificar Logs

**Logs esperados** (em ordem):

1. **receive-message** logs:
   - "Message received from WhatsApp"
   - Status 200

2. **process-message** logs:
   - "Routing to LangChain orchestrator"
   - Fire-and-forget call para langchain-orchestrator

3. **langchain-orchestrator** logs:
   - "LangChain orchestrator invoked"
   - "Agent config loaded" (provider: groq, model: llama-3.1-70b-versatile)
   - "Tools created" (count: 2)
   - "Invoking agent"
   - "Agent execution complete"
   - "Message prepared and sent"

4. **prepare-message** logs:
   - "Message prepared"

5. **send-message** logs:
   - "Message sent successfully"

### Teste 4: Verificar Dados Salvos

Após completar a qualificação (4-5 mensagens), verificar se dados foram salvos:

```sql
-- Ver dados salvos pelo agent
SELECT
  id,
  contact_id,
  agent_id,
  data_type,
  data,
  created_at
FROM contact_data
WHERE agent_id = 'a5cdf906-5769-4a91-a9d1-98f5aaedf27d'
ORDER BY created_at DESC
LIMIT 5;
```

Deve retornar um registro com `data_type = 'pitch_qualification'` e os dados coletados.

### Teste 5: Verificar Sessão Encerrada

```sql
-- Ver sessões recentes do agent
SELECT
  id,
  contact_id,
  status,
  started_at,
  ended_at
FROM sessions
WHERE agent_id = 'a5cdf906-5769-4a91-a9d1-98f5aaedf27d'
ORDER BY started_at DESC
LIMIT 5;
```

A sessão de teste deve ter `status = 'ended'` e `ended_at` preenchido.

---

## 🐛 Troubleshooting

### Problema 1: "POSTGRES_CONNECTION_STRING não encontrado"

**Sintomas**: Erro nos logs do langchain-orchestrator

**Solução**:
1. Vá em Settings → Edge Functions → Environment Variables
2. Adicione `POSTGRES_CONNECTION_STRING` (veja Passo 1)
3. Faça redeploy: `supabase functions deploy langchain-orchestrator`

### Problema 2: "GROQ_API_KEY não encontrado"

**Sintomas**: Erro ao criar LLM

**Solução**:
1. Obtenha chave em https://console.groq.com/
2. Adicione `GROQ_API_KEY` nas variáveis de ambiente
3. Redeploy da function

### Problema 3: Agent continua usando N8N

**Sintomas**: Logs mostram "Routing to N8N webhook"

**Solução**:
1. Execute novamente o UPDATE do Passo 5
2. Verifique se `brain_webhook_url` ficou realmente NULL
3. Tente enviar nova mensagem

### Problema 4: "No active config found for agent"

**Sintomas**: Erro ao carregar configuração

**Solução**:
1. Execute novamente o INSERT do Passo 3
2. Verifique se `status = 'active'` na tabela prompts
3. Verifique se `agent_id` está correto

### Problema 5: Tools não funcionam

**Sintomas**: Agent responde mas dados não são salvos

**Solução**:
1. Verifique logs do langchain-orchestrator
2. Procure por "Calling tool: save_contact_data"
3. Se houver erro 404, verifique se edge function existe:
   - Dashboard → Edge Functions → save-contact-data
4. Se não existir, deploy: `supabase functions deploy save-contact-data`

### Problema 6: Memory não persiste

**Sintomas**: Agent esquece conversa anterior

**Solução**:
1. Verifique se tabela `chat_histories` existe:
   ```sql
   SELECT * FROM information_schema.tables WHERE table_name = 'chat_histories';
   ```
2. Se não existir, crie:
   ```sql
   CREATE TABLE IF NOT EXISTS chat_histories (
     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
     session_id TEXT NOT NULL,
     message JSONB NOT NULL,
     created_at TIMESTAMPTZ DEFAULT NOW()
   );
   CREATE INDEX idx_chat_histories_session ON chat_histories(session_id);
   ```

---

## 📊 Monitoramento Pós-Deploy

### Métricas para Acompanhar

1. **Latência do Orchestrator**
   - Tempo médio de resposta: < 3 segundos
   - Ver em logs: "elapsed_ms"

2. **Taxa de Sucesso**
   - % de mensagens processadas com sucesso
   - Monitorar errors nos logs

3. **Uso de Tools**
   - Quantas vezes save_contact_data foi chamado
   - Quantas sessões foram encerradas

4. **Custos (se usar OpenAI/Anthropic)**
   - Com Groq: ZERO custo!
   - Com OpenAI: ~$0.01 por conversa (GPT-4)

### Queries Úteis de Monitoramento

```sql
-- Conversas processadas hoje
SELECT COUNT(DISTINCT session_id)
FROM chat_histories
WHERE created_at >= CURRENT_DATE;

-- Leads qualificados hoje
SELECT COUNT(*)
FROM contact_data
WHERE data_type = 'pitch_qualification'
AND created_at >= CURRENT_DATE;

-- Sessões encerradas vs ativas
SELECT
  status,
  COUNT(*)
FROM sessions
WHERE agent_id = 'a5cdf906-5769-4a91-a9d1-98f5aaedf27d'
GROUP BY status;
```

---

## 🎯 Próximos Passos (Pós-Deploy)

Após o deploy bem-sucedido:

- [ ] Testar em ambiente real com leads do pitch
- [ ] Ajustar prompt conforme feedback (tabela prompts)
- [ ] Migrar outros agents para LangChain (se funcionar bem)
- [ ] Configurar alertas para errors (via Supabase Dashboard)
- [ ] Criar dashboard de métricas (Metabase/Grafana)

---

## 📚 Referências

- **Arquitetura**: `/docs/LANGCHAIN_FINAL_ARCHITECTURE.md`
- **Universal Tools**: `/docs/UNIVERSAL_TOOLS_REFERENCE.md`
- **LangChain Docs**: https://js.langchain.com/docs
- **Supabase Edge Functions**: https://supabase.com/docs/guides/functions

---

## 🆘 Suporte

Se algo der errado:

1. Verifique os logs de cada edge function no Supabase Dashboard
2. Execute as queries de troubleshooting acima
3. Verifique se todas as variáveis de ambiente estão configuradas
4. Em último caso: reverta o `brain_webhook_url` para voltar ao N8N:
   ```sql
   UPDATE agents
   SET brain_webhook_url = 'URL_DO_N8N_WEBHOOK'
   WHERE id = 'a5cdf906-5769-4a91-a9d1-98f5aaedf27d';
   ```

---

**Autor**: Claude Code
**Data**: 2025-01-18
**Status**: Pronto para Deploy ✅
