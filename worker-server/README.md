# Exodus Scraping Worker

Worker server para web scraping com suporte **multi-modelo** (Claude, Gemini, GPT, Groq) usando Puppeteer MCP.

## Features

- ✅ **Multi-modelo** - Claude, Gemini, GPT, Groq (via LangChain)
- ✅ **Configurável** - Troca de modelo via variáveis de ambiente
- ✅ **Econômico** - Gemini 2.5 Pro grátis (economia de 97-100% vs Claude)
- ✅ MCP Puppeteer integration
- ✅ Redis caching com TTL
- ✅ API key authentication
- ✅ Structured logging
- ✅ Rate limiting
- ✅ Health checks

## Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

**Para usar Gemini 2.5 Pro (GRÁTIS - Recomendado):**

```env
LLM_PROVIDER=google
LLM_MODEL=gemini-2.5-pro-exp-0827
GOOGLE_API_KEY=sua-chave-aqui
```

Obtenha sua chave em: https://aistudio.google.com/app/apikey

**Outros modelos disponíveis:**

```env
# Claude (Anthropic)
LLM_PROVIDER=anthropic
LLM_MODEL=claude-sonnet-4-5-20250929
ANTHROPIC_API_KEY=sua-chave

# GPT (OpenAI)
LLM_PROVIDER=openai
LLM_MODEL=gpt-4o
OPENAI_API_KEY=sua-chave

# Llama (Groq - GRÁTIS)
LLM_PROVIDER=groq
LLM_MODEL=llama-3.1-70b-versatile
GROQ_API_KEY=sua-chave
```

**Outras variáveis:**
- `API_KEY`: Secret key para autenticar requests
- `UPSTASH_REDIS_URL`: Redis connection (opcional para dev)

### 3. Run Locally

```bash
# Development (with hot reload)
npm run dev

# Build
npm run build

# Production
npm start
```

The server will start on `http://localhost:3000`

## API Endpoints

### Health Check

```bash
GET /health

Response:
{
  "status": "healthy",
  "timestamp": "2024-01-08T12:00:00.000Z",
  "services": {
    "mcp_playwright": true,
    "redis": true,
    "anthropic_api_key": true
  }
}
```

### Scraping (Async Job Queue)

**Step 1: Create scraping job (returns immediately)**

```bash
POST /scrape
Headers:
  x-api-key: sk_exodus_worker_your_secret_key_here
  Content-Type: application/json

Body:
{
  "task": "Buscar preços de notebook Dell no Google Shopping",
  "url": "https://www.google.com/shopping",
  "timeout": 90000,
  "callback_url": "https://your-n8n-webhook.com/scrape-complete" // optional
}

Response (immediate, < 100ms):
{
  "success": true,
  "job_id": "1736738260000-abc123",
  "status": "pending",
  "message": "Scraping job queued. Use GET /scrape/:job_id to check status.",
  "execution_time_ms": 45
}
```

**Step 2: Check job status (polling)**

```bash
GET /scrape/:job_id
Headers:
  x-api-key: sk_exodus_worker_your_secret_key_here

Response (while processing):
{
  "success": true,
  "job_id": "1736738260000-abc123",
  "status": "processing",
  "created_at": 1736738260000,
  "started_at": 1736738261000
}

Response (when completed):
{
  "success": true,
  "job_id": "1736738260000-abc123",
  "status": "completed",
  "result": {
    "success": true,
    "data": {
      "products": [
        {
          "name": "Dell Inspiron 15",
          "price": 3499.90,
          "url": "https://..."
        }
      ]
    },
    "metadata": {
      "pages_visited": 2,
      "execution_time_ms": 45320,
      "iterations": 5
    }
  },
  "created_at": 1736738260000,
  "started_at": 1736738261000,
  "completed_at": 1736738305320
}
```

**Step 3: Webhook callback (optional)**

If you provide a `callback_url`, the worker will POST to it when the job completes:

```bash
POST https://your-n8n-webhook.com/scrape-complete

Body:
{
  "job_id": "1736738260000-abc123",
  "status": "completed",
  "result": { ... }
}
```

## Testing

### Test Health Endpoint

```bash
curl http://localhost:3000/health
```

### Test Scraping (requires API key)

```bash
curl -X POST http://localhost:3000/scrape \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -d '{
    "task": "Extrair o título da página",
    "url": "https://example.com"
  }'
```

## Comparação de Custos

**Estimativa para 1000 scraping tasks/mês (~4M tokens):**

| Provider | Modelo | Custo/mês | vs Claude |
|----------|--------|-----------|-----------|
| **Google** | gemini-2.5-pro-exp | **$0** 🎉 | **100%** economia |
| **Groq** | llama-3.1-70b | **$0** 🎉 | **100%** economia |
| Google | gemini-1.5-flash | **$1.50** | **97%** economia |
| OpenAI | gpt-4o-mini | $3.00 | 93% economia |
| Anthropic | claude-sonnet-4-5 | **$72.00** | baseline |

## Deployment

### Railway

1. Install Railway CLI:
```bash
npm install -g @railway/cli
```

2. Login and initialize:
```bash
railway login
railway init
```

3. Set environment variables:
```bash
railway variables set ANTHROPIC_API_KEY=sk-ant-...
railway variables set API_KEY=sk_exodus_worker_...
railway variables set REDIS_URL=redis://...
```

4. Deploy:
```bash
railway up
```

5. Get deployment URL:
```bash
railway domain
```

### Environment Variables for Production

Required:
- `ANTHROPIC_API_KEY`
- `API_KEY`
- `REDIS_URL`
- `NODE_ENV=production`
- `PORT` (automatically set by Railway)

Optional:
- `LOG_LEVEL=info` (default)

## How It Works (Async Architecture)

### Overview
The worker uses an **async job queue** to handle long-running scraping tasks:

```
Client → POST /scrape → Job Queue (Redis) → Background Worker → Result
         (< 100ms)          ↓                     ↓
                     Returns job_id          Processes in background
                            ↓                     ↓
                     GET /scrape/:job_id    Saves result to Redis
                     (polls for status)          ↓
                                           Calls webhook (optional)
```

### Detailed Flow

1. **Request arrives** at `POST /scrape`
2. **Authentication** via API key in `x-api-key` header
3. **Cache check** in Redis (hash of task + url)
4. If not cached:
   - **Job created** and added to Redis queue
   - **job_id returned immediately** (< 100ms response)
5. **Background worker** picks up job from queue:
   - **MCP Puppeteer** server spawned via stdio
   - **LLM (Gemini/Claude/GPT)** receives task description
   - **Tool calling loop**: LLM calls Puppeteer tools (navigate, click, evaluate)
   - **JSON extraction** from LLM's final response
   - **Result saved** to job in Redis
   - **Result cached** in Redis with TTL
   - **Webhook called** if callback_url provided
6. **Client polls** `GET /scrape/:job_id` to check status
7. **When completed**, client gets full result

### Benefits
- ✅ **No timeouts** - Jobs can take hours if needed
- ✅ **N8N compatible** - Fast initial response, then poll
- ✅ **Webhook support** - Get notified when job completes
- ✅ **Better resource usage** - Queue prevents overload
- ✅ **Job persistence** - Jobs survive server restarts (Redis)

## Troubleshooting

### MCP Playwright not connecting

Ensure `npx` is available and can install packages:
```bash
npx -y @playwright/mcp-server --help
```

### Redis connection issues

For local development without Redis:
- Comment out cache-related code in `src/routes/scraping.ts`
- Or use local Redis: `docker run -p 6379:6379 redis`

### Claude API errors

- Check your API key is valid
- Ensure you have credits in your Anthropic account
- Check API rate limits

### Timeout issues

Increase timeout in request:
```json
{
  "timeout": 180000
}
```

Or adjust MAX_ITERATIONS in `src/services/scraping-agent.ts`

## Architecture Details

### File Structure

```
worker-server/
├── src/
│   ├── server.ts              # Express app entry point
│   ├── routes/
│   │   ├── scraping.ts        # POST /scrape endpoint
│   │   └── health.ts          # GET /health endpoint
│   ├── services/
│   │   ├── mcp-client.ts      # MCP Playwright client
│   │   ├── scraping-agent.ts  # Claude AI agent
│   │   └── cache.ts           # Redis cache layer
│   ├── middleware/
│   │   └── auth.ts            # API key validation
│   └── utils/
│       ├── logger.ts          # Winston logging
│       └── error-handler.ts   # Error handling
├── package.json
├── tsconfig.json
└── .env.example
```

### Dependencies

- `@anthropic-ai/sdk`: Claude AI TypeScript SDK
- `@modelcontextprotocol/sdk`: MCP client for connecting to Playwright
- `express`: HTTP server
- `ioredis`: Redis client for caching
- `winston`: Structured logging
- `dotenv`: Environment variable management

## License

MIT
