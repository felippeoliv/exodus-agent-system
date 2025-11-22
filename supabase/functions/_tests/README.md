# 🧪 Testes do Exodus Agent System

Testes automatizados para validar Edge Functions em produção usando Deno.

## 📋 Arquivos de Teste

### `receive-message.test.ts`

Testa o recebimento de mensagens de diferentes tipos:

- ✅ Mensagens de texto (simples, com emojis, longas)
- ✅ Mensagens de áudio
- ✅ Mensagens de imagem
- ✅ Mensagens de documento (PDF)
- ✅ Validações de payload
- ✅ Performance (< 5 segundos)

### `langchain-orchestrator.test.ts`

Testa a execução de agents com LangChain:

- ✅ Perguntas simples e complexas
- ✅ Memória de conversação (context entre mensagens)
- ✅ Uso de tools (save_contact_data, add_contact_tag)
- ✅ Performance (< 15 segundos)
- ✅ Validações de payload

## 🚀 Como Usar

### 1. Configurar Ambiente

Copie o arquivo de exemplo e preencha com suas credenciais:

```bash
# Na raiz do projeto
cp .env.test.example .env.test
```

Edite `.env.test` com seus dados:

```env
# Supabase Configuration
SUPABASE_URL=https://seu-projeto.supabase.co
SUPABASE_ANON_KEY=sua-anon-key
SUPABASE_SERVICE_ROLE_KEY=sua-service-role-key

# Test Data IDs
TEST_BUSINESS_ID=uuid-do-seu-business
TEST_INTEGRATION_ID=uuid-da-sua-integration
TEST_AGENT_ID=uuid-do-seu-agent
TEST_CONTACT_ID=uuid-de-um-contato-teste

# Test Contact Info
TEST_CONTACT_PHONE=+5511999999999
```

### 2. Rodar Todos os Testes

```bash
# Usando o script runner
deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts
```

### 3. Rodar Testes Específicos

```bash
# Apenas testes de receive-message
deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts --filter receive-message

# Apenas testes de langchain-orchestrator
deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts --filter langchain-orchestrator

# Apenas um teste específico
deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts --filter "deve processar mensagem de texto"
```

### 4. Rodar com Saída Detalhada

```bash
deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts --verbose
```

## 📊 Exemplo de Saída

```
🧪 Exodus Agent System - Test Suite

📋 Configuration:
   Supabase URL: https://seu-projeto.supabase.co
   Business ID:  12345678-1234-1234-1234-123456789012
   Agent ID:     87654321-4321-4321-4321-210987654321

🚀 Running tests...

test receive-message: deve processar mensagem de texto simples ... ok (1234ms)
test receive-message: deve processar mensagem com emojis ... ok (987ms)
test receive-message: deve processar mensagem de áudio ... ok (5678ms)
test langchain-orchestrator: deve processar pergunta simples ... ok (3456ms)
test langchain-orchestrator: deve manter contexto entre mensagens ... ok (7890ms)

✅ All tests passed!

test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out (19245ms)
```

## 🔍 Comandos Úteis

### Rodar Teste Individual Diretamente

```bash
# Rodar apenas receive-message.test.ts
deno test --allow-net --allow-env --allow-read supabase/functions/_tests/receive-message.test.ts

# Rodar apenas langchain-orchestrator.test.ts
deno test --allow-net --allow-env --allow-read supabase/functions/_tests/langchain-orchestrator.test.ts
```

### Rodar com Watch Mode (rerun ao modificar)

```bash
deno test --watch --allow-net --allow-env --allow-read supabase/functions/_tests/
```

### Ver Ajuda do Runner

```bash
deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts --help
```

## 📝 Adicionando Novos Testes

### 1. Criar novo arquivo de teste

```typescript
// supabase/functions/_tests/minha-funcao.test.ts

import {
  assertEquals,
  assertExists,
} from "https://deno.land/std@0.220.0/assert/mod.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";

Deno.test("minha-funcao: deve fazer algo", async () => {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/minha-funcao`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ test: "data" }),
  });

  const data = await response.json();

  assertEquals(response.status, 200);
  assertExists(data.result);
});
```

### 2. Rodar o novo teste

```bash
deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts --filter minha-funcao
```

## 🐛 Troubleshooting

### Erro: "Missing required environment variables"

**Solução:** Verifique se você criou o `.env.test` e preencheu todas as
variáveis obrigatórias.

### Erro: "fetch failed" ou timeout

**Solução:**

- Verifique se a `SUPABASE_URL` está correta
- Confirme que as Edge Functions estão deployadas
- Verifique sua conexão de internet

### Erro: "No active config found for agent"

**Solução:**

- Confirme que existe uma entrada na tabela `prompts` para o `TEST_AGENT_ID`
- Verifique se `status = 'active'` no prompt

### Testes falhando com erro 401/403

**Solução:**

- Verifique se as API keys estão corretas
- Para `receive-message`: use `SUPABASE_ANON_KEY`
- Para `langchain-orchestrator`: use `SUPABASE_SERVICE_ROLE_KEY`

## 📚 Recursos

- [Deno Testing](https://deno.land/manual/testing)
- [Deno Assertions](https://deno.land/std/assert)
- [Supabase Edge Functions](https://supabase.com/docs/guides/functions)

## ✅ Checklist Antes de Rodar Testes

- [ ] `.env.test` criado e configurado
- [ ] `SUPABASE_URL` está correta
- [ ] API keys (`ANON_KEY` e `SERVICE_ROLE_KEY`) estão corretas
- [ ] IDs de teste (`BUSINESS_ID`, `AGENT_ID`, etc) existem no banco
- [ ] Agent tem prompt ativo na tabela `prompts`
- [ ] Edge Functions estão deployadas em produção

---

**Última atualização:** 2025-01-18 **Mantido por:** Desenvolvimento Exodus Agent
System
