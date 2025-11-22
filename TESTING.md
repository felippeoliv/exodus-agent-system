# 🧪 Guia Rápido de Testes - Exodus Agent System

## 🚀 Setup Inicial (Fazer 1x)

### 1. Criar arquivo de configuração

```bash
# Copiar exemplo
cp .env.test.example .env.test

# Editar com suas credenciais
# (use seu editor preferido)
```

### 2. Preencher `.env.test`

Você precisa preencher com dados reais da sua instância Supabase:

```env
# URL do seu projeto Supabase
SUPABASE_URL=https://seu-projeto.supabase.co

# Keys do Supabase (encontre em Settings > API)
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# IDs de teste (pegue do banco de dados)
TEST_BUSINESS_ID=uuid-do-seu-business
TEST_INTEGRATION_ID=uuid-da-sua-integration
TEST_AGENT_ID=uuid-do-seu-agent
TEST_CONTACT_ID=uuid-de-um-contato-teste

# Telefone para testes
TEST_CONTACT_PHONE=+5511999999999
```

### 3. Como pegar os IDs?

```sql
-- No Supabase SQL Editor:

-- Pegar business_id
SELECT id, name FROM businesses LIMIT 5;

-- Pegar integration_id
SELECT id, name, business_id FROM integrations LIMIT 5;

-- Pegar agent_id (precisa ter prompt ativo!)
SELECT id, name FROM agents WHERE business_id = 'seu-business-id' LIMIT 5;

-- Pegar contact_id (ou crie um contato de teste)
SELECT id, name, phone FROM contacts WHERE business_id = 'seu-business-id' LIMIT 5;
```

## ✅ Rodando os Testes

### Rodar TODOS os testes

```bash
deno task test:prod
```

### Rodar com saída detalhada

```bash
deno task test:prod:verbose
```

### Rodar apenas testes de receive-message

```bash
deno task test:prod --filter receive-message
```

### Rodar apenas testes de langchain-orchestrator

```bash
deno task test:prod --filter langchain-orchestrator
```

### Rodar um teste específico

```bash
deno task test:prod --filter "deve processar mensagem de texto"
```

## 📊 Entendendo os Resultados

### ✅ Sucesso

```
test receive-message: deve processar mensagem de texto simples ... ok (1234ms)
test receive-message: deve processar mensagem com emojis ... ok (987ms)

✅ All tests passed!

test result: ok. 2 passed; 0 failed
```

### ❌ Falha

```
test receive-message: deve processar mensagem de texto simples ... FAILED (1234ms)

failures:

receive-message: deve processar mensagem de texto simples
AssertionError: Values are not equal:
    [Diff] Actual / Expected
-   500
+   200

  at assertEquals (https://deno.land/std@0.220.0/assert/assert_equals.ts:193:9)
```

## 🐛 Troubleshooting

### ❌ "Missing required environment variables"

**Problema:** Você não configurou o `.env.test`

**Solução:**
```bash
cp .env.test.example .env.test
# Edite .env.test com suas credenciais
```

### ❌ "No active config found for agent"

**Problema:** O agent não tem prompt ativo no banco

**Solução:**
```sql
-- Verificar se existe prompt ativo
SELECT * FROM prompts
WHERE agent_id = 'seu-agent-id'
  AND status = 'active'
ORDER BY prompt_version DESC;

-- Se não existir, criar um
INSERT INTO prompts (agent_id, status, content, provider, model, temperature, max_tokens, enabled_tools)
VALUES ('seu-agent-id', 'active', 'Você é um assistente virtual...', 'openai', 'gpt-4', 0.7, 1000, '[]');
```

### ❌ Testes de áudio/imagem falhando

**Problema:** Processamento de mídia depende de APIs externas (OpenAI)

**Solução:**
- Verifique se `OPENAI_API_KEY` está configurada nas variáveis de ambiente do Supabase
- Testes de mídia podem demorar mais (até 30 segundos)

### ❌ Timeout nos testes

**Problema:** Testes muito lentos

**Solução:**
- Verifique sua conexão
- Aumente timeout no código do teste se necessário
- LangChain orchestrator pode demorar até 15s (é normal)

## 📝 O Que os Testes Validam

### `receive-message.test.ts`
- ✅ Mensagens de texto (simples, emojis, longas)
- ✅ Mensagens de áudio (transcrição)
- ✅ Mensagens de imagem (análise)
- ✅ Mensagens de documento (PDF)
- ✅ Validações de payload
- ✅ Performance (< 5 segundos)

### `langchain-orchestrator.test.ts`
- ✅ Perguntas simples ao agent
- ✅ Perguntas complexas
- ✅ Memória entre mensagens (context)
- ✅ Uso de tools (save_contact_data, add_tag)
- ✅ Performance (< 15 segundos)
- ✅ Validações de payload

## 💡 Dicas

### Ver logs em tempo real

Enquanto os testes rodam, abra outro terminal e veja os logs do Supabase:

```bash
# No dashboard do Supabase
# Vá em Logs > Edge Functions
# Filtre pela function que está testando
```

### Criar novos testes

Veja exemplos em:
- `supabase/functions/_tests/receive-message.test.ts`
- `supabase/functions/_tests/langchain-orchestrator.test.ts`

### Rodar testes durante desenvolvimento

```bash
# Watch mode - rerun ao salvar arquivos
deno test --watch --allow-net --allow-env --allow-read supabase/functions/_tests/
```

## 🎯 Checklist Antes de Rodar

- [ ] `.env.test` criado e configurado
- [ ] IDs existem no banco de dados
- [ ] Agent tem prompt ativo
- [ ] Edge Functions deployadas em produção
- [ ] Conexão com internet estável

## 📚 Documentação Completa

Para mais detalhes, veja:
- `supabase/functions/_tests/README.md` - Documentação completa
- `.env.test.example` - Variáveis de ambiente necessárias

---

**Pronto para testar?**

```bash
# Setup
cp .env.test.example .env.test
# (edite .env.test)

# Rodar testes
deno task test:prod
```

🎉 **Sucesso!** Agora você pode validar seu sistema em produção sem precisar de dispositivo para disparar mensagens!
