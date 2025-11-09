# Guia de Teste Local

Este guia mostra como testar o Worker Server localmente antes do deploy.

## Pré-requisitos

1. Node.js 20+ instalado
2. API Key do Anthropic (Claude)
3. Redis local OU comentar código de cache

## Setup Rápido

### 1. Configurar .env

Edite o arquivo `.env`:

```bash
# Substitua com sua API Key real
ANTHROPIC_API_KEY=sk-ant-api03-...

# Para teste local, qualquer chave serve
API_KEY=test_key_123

# Redis local (ou comente o código de cache)
REDIS_URL=redis://localhost:6379

# Outras configs
PORT=3000
NODE_ENV=development
LOG_LEVEL=info
```

### 2. Opção A: Com Redis

Se quiser testar cache, instale Redis:

**Docker:**
```bash
docker run -d -p 6379:6379 redis
```

**Windows (via Chocolatey):**
```bash
choco install redis
```

**macOS:**
```bash
brew install redis
brew services start redis
```

### 2. Opção B: Sem Redis

Comente o código de cache em `src/routes/scraping.ts`:

```typescript
// Verificar cache
// const cached = await getCachedResult(cacheKey);
// if (cached) {
//   ...
// }

// ... código ...

// Salvar em cache
// await setCachedResult(cacheKey, result, cache_ttl);
```

### 3. Iniciar Servidor

```bash
npm run dev
```

Você verá:
```
✅ Worker Server listening on port 3000 { env: 'development' }
✅ Redis connected
```

## Testes

### Teste 1: Health Check

```bash
curl http://localhost:3000/health
```

**Resposta esperada:**
```json
{
  "status": "healthy",
  "timestamp": "2024-01-08T...",
  "services": {
    "mcp_playwright": true,
    "redis": true,
    "anthropic_api_key": true
  }
}
```

**Possíveis erros:**

| Serviço | `false` | Solução |
|---------|---------|---------|
| `mcp_playwright` | MCP não conectou | Verifique se `npx` funciona: `npx -y @playwright/mcp-server --help` |
| `redis` | Redis offline | Inicie Redis ou comente código de cache |
| `anthropic_api_key` | API key vazia | Configure `ANTHROPIC_API_KEY` no `.env` |

### Teste 2: Scraping Simples (Sem Autenticação)

Primeiro, **remova temporariamente** o middleware de auth em `src/server.ts`:

```typescript
// Comentar esta linha:
// app.use("/scrape", authMiddleware, scrapingRouter);

// Substituir por:
app.use("/scrape", scrapingRouter);
```

Então teste:

```bash
curl -X POST http://localhost:3000/scrape \
  -H "Content-Type: application/json" \
  -d '{
    "task": "Get the title of the Hacker News homepage",
    "url": "https://news.ycombinator.com"
  }'
```

**Resposta esperada (pode demorar 20-60s):**

```json
{
  "success": true,
  "data": {
    "success": true,
    "data": {
      "title": "Hacker News"
    },
    "metadata": {
      "pages_visited": 1,
      "execution_time_ms": 45320,
      "iterations": 3
    }
  },
  "cached": false,
  "execution_time_ms": 45350
}
```

### Teste 3: Scraping com Autenticação

Restaure o middleware de auth e teste com API key:

```bash
curl -X POST http://localhost:3000/scrape \
  -H "Content-Type: application/json" \
  -H "x-api-key: test_key_123" \
  -d '{
    "task": "Buscar os 3 primeiros links da página do Google",
    "url": "https://www.google.com"
  }'
```

### Teste 4: Cache

Execute o mesmo request 2 vezes. A segunda vez deve retornar instantaneamente:

```bash
# Primeira vez (lento, ~40s)
curl -X POST http://localhost:3000/scrape \
  -H "Content-Type: application/json" \
  -H "x-api-key: test_key_123" \
  -d '{
    "task": "Get title from news.ycombinator.com",
    "url": "https://news.ycombinator.com"
  }'

# Segunda vez (rápido, <100ms)
# (mesmo comando)
```

Na segunda chamada, `"cached": true` deve aparecer na resposta.

### Teste 5: Timeout

Teste um scraping impossível com timeout curto:

```bash
curl -X POST http://localhost:3000/scrape \
  -H "Content-Type: application/json" \
  -H "x-api-key: test_key_123" \
  -d '{
    "task": "Scrape all products from Amazon.com with prices",
    "url": "https://www.amazon.com",
    "timeout": 5000
  }'
```

**Resposta esperada:**
```json
{
  "success": false,
  "error": "Scraping timeout exceeded"
}
```

### Teste 6: Task Inválida

```bash
curl -X POST http://localhost:3000/scrape \
  -H "Content-Type: application/json" \
  -H "x-api-key: test_key_123" \
  -d '{
    "task": "abc"
  }'
```

**Resposta esperada:**
```json
{
  "success": false,
  "error": "Task description too short (min 10 characters)"
}
```

### Teste 7: API Key Inválida

```bash
curl -X POST http://localhost:3000/scrape \
  -H "Content-Type: application/json" \
  -H "x-api-key: wrong_key" \
  -d '{
    "task": "Test task here"
  }'
```

**Resposta esperada:**
```json
{
  "success": false,
  "error": "Unauthorized: Invalid API key"
}
```

## Monitoramento de Logs

Em um terminal separado, acompanhe os logs:

```bash
# Via npm
npm run dev

# Logs aparecem no console:
2024-01-08 14:30:00 [info]: Starting scraping task { task: '...' }
2024-01-08 14:30:05 [info]: Iteration 1/10
2024-01-08 14:30:05 [info]: Claude response { iteration: 1, stop_reason: 'tool_use' }
2024-01-08 14:30:05 [info]: Calling tool: browser_navigate { input: { url: '...' } }
2024-01-08 14:30:10 [success]: Tool browser_navigate executed
...
2024-01-08 14:30:45 [success]: Scraping completed { iterations: 5, execution_time_ms: 45320 }
```

## Debug

### Ver ferramentas disponíveis do MCP

Adicione endpoint temporário em `src/server.ts`:

```typescript
app.get("/debug/tools", async (req, res) => {
  const tools = await listMcpTools();
  res.json({ tools });
});
```

Então:
```bash
curl http://localhost:3000/debug/tools
```

### Inspecionar mensagens do Claude

Adicione logs em `src/services/scraping-agent.ts`:

```typescript
console.log("Messages sent to Claude:", JSON.stringify(messages, null, 2));
console.log("Claude response:", JSON.stringify(response, null, 2));
```

### Testar MCP manualmente

Crie arquivo `test-mcp.ts`:

```typescript
import { getMcpClient, callMcpTool } from "./src/services/mcp-client.js";

async function test() {
  const client = await getMcpClient();

  // Navegar
  await callMcpTool("browser_navigate", { url: "https://example.com" });

  // Avaliar JavaScript
  const result = await callMcpTool("browser_evaluate", {
    script: "document.title"
  });

  console.log("Title:", result);
}

test().catch(console.error);
```

Execute:
```bash
npx tsx test-mcp.ts
```

## Troubleshooting

### MCP Playwright não inicia

**Erro:**
```
Failed to initialize MCP client
```

**Soluções:**
1. Teste manualmente:
   ```bash
   npx -y @playwright/mcp-server
   ```

2. Instale globalmente:
   ```bash
   npm install -g @playwright/mcp-server
   ```

3. Use caminho absoluto em `mcp-client.ts`:
   ```typescript
   command: "/path/to/npx"
   ```

### Claude retorna texto ao invés de JSON

O prompt pode estar confuso. Teste com task mais simples:

```json
{
  "task": "Navigate to https://example.com and return JSON with the page title in this exact format: {\"success\": true, \"data\": {\"title\": \"...\"}}",
  "url": "https://example.com"
}
```

### Timeout sempre

Possíveis causas:
- Sites bloqueando Playwright
- MAX_ITERATIONS muito baixo
- Internet lenta

Soluções:
- Aumente timeout: `"timeout": 180000`
- Aumente MAX_ITERATIONS em `scraping-agent.ts`
- Teste com sites mais simples (example.com, news.ycombinator.com)

### Redis connection refused

Se não quiser usar Redis localmente, comente todo código de cache:
- `src/routes/scraping.ts` (linhas de cache)
- `src/services/cache.ts` (export vazio)

## Próximos Passos

Depois de testar localmente:

1. ✅ Verificar todos os testes passaram
2. ✅ Confirmar health check retorna `healthy`
3. ✅ Validar scraping retorna JSON estruturado
4. ✅ Fazer deploy no Railway (ver DEPLOY.md)

---

**Tudo funcionando?** Parta para o deploy! 🚀
