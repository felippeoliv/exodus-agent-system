# Plano de Implementação: Sistema de Web Scraping Agêntico

## 1. ANÁLISE DO CÓDIGO ATUAL

### 1.1 Estrutura de Tools no Exodus

O Exodus implementa tools como **Edge Functions do Supabase** que podem ser invocadas de três formas:

1. **Via Journeys**: `process-scheduled-actions` invoca `supabase.functions.invoke(action_type, ...)`
2. **Diretamente via HTTP**: Chamadas síncronas entre Edge Functions
3. **Fire-and-Forget**: Invocações assíncronas sem aguardar resposta

**Exemplo de Tool Existente: `http-request`**

```typescript
// supabase/functions/http-request/index.ts
serve(async (req) => {
  const payload: HttpRequestPayload = await req.json();

  const response = await fetch(payload.url, {
    method: payload.method || "POST",
    headers: { "Content-Type": "application/json", ...payload.headers },
    body: payload.body ? JSON.stringify(payload.body) : undefined,
    signal: AbortSignal.timeout(payload.timeout || 30000),
  });

  return new Response(JSON.stringify({
    success: response.ok,
    status_code: response.status,
    response: await response.json(),
  }));
});
```

**Pattern observado:**
- ✅ Timeout handling (30s default)
- ✅ Error handling com retry logic
- ✅ Retorna sempre 200 com `success: true/false`
- ✅ Logging estruturado

### 1.2 Sistema de Jornadas

**Fluxo de Execução:**
```
1. start-journey → cria ScheduledActions para cada step
2. process-scheduled-actions (cron 1min) → busca actions pendentes
3. Resolve variáveis {{contact.name}}, {{deal.value}}, etc
4. Invoca tool: supabase.functions.invoke(action_type, config)
5. Marca como sent/failed com retry logic (3 tentativas)
```

**Tipos de Action suportados atualmente:**
```typescript
type JourneyActionType =
  | "send-message"
  | "http-request"
  | "add-contact-tag"
  | "save-contact-data"
  | "update-deal"
  | "get-contact-context"
  | "start-journey"
  | "cancel-journey";
```

### 1.3 Padrões de Comunicação HTTP

**Exemplo: OpenAI Whisper (transcrição de áudio)**
```typescript
// process-message/index.ts:114-174
const response = await fetch(
  "https://api.openai.com/v1/audio/transcriptions",
  {
    method: "POST",
    headers: { "Authorization": `Bearer ${openaiKey}` },
    body: formData,
  },
);

if (!response.ok) {
  throw new Error(`Whisper API failed: ${response.status}`);
}
```

**Padrões observados:**
- ✅ Autenticação via API Key ou Token
- ✅ Graceful degradation (áudio falha → texto)
- ✅ Retry com exponential backoff
- ✅ PII masking em logs

### 1.4 Gestão de Credenciais

**Armazenamento:** Tabela `integrations` do Supabase

```typescript
// Buscar integração
const { data: integration } = await supabase
  .from("integrations")
  .select("*")
  .eq("business_id", businessId)
  .eq("provider_type", "web_scraping")
  .eq("status", "active")
  .single();

// Acessar credenciais
const workerUrl = integration.credentials?.url;
const apiKey = integration.credentials?.api_key;
```

**Estrutura `integrations.credentials` (JSONB):**
```json
{
  "url": "https://worker-server.railway.app",
  "api_key": "sk_exodus_...",
  "timeout": 120000
}
```

---

## 2. ARQUITETURA DETALHADA DO SISTEMA DE SCRAPING

### 2.1 Visão Geral

```mermaid
graph TB
    A[Cliente WhatsApp] -->|mensagem| B[Agente Exodus]
    B -->|precisa scraping| C[Edge Function: web_scraping]
    C -->|HTTP POST| D[Worker Server]
    D -->|stdio| E[MCP Playwright]
    E -->|executa| F[Playwright Browser]
    F -->|retorna dados| D
    D -->|JSON estruturado| C
    C -->|resultado| B
    B -->|resposta| A
```

### 2.2 Componentes

#### 2.2.1 Edge Function `web_scraping`

**Responsabilidades:**
- Receber solicitação de scraping do sistema de journeys ou agentes
- Validar payload e autenticação
- Fazer HTTP POST para Worker Server
- Implementar timeout e retry logic
- Retornar dados estruturados

**Localização:** `supabase/functions/web_scraping/index.ts`

**Interface:**
```typescript
interface WebScrapingPayload {
  task: string;              // Descrição em linguagem natural
  url?: string;              // URL inicial (opcional)
  context?: {
    contact_id: string;
    agent_id: string;
    business_id: string;
  };
  timeout?: number;          // ms, default 120000 (2min)
  cache_ttl?: number;        // segundos, default 3600 (1h)
}

interface WebScrapingResponse {
  success: boolean;
  data?: Record<string, unknown>;
  error?: string;
  cached?: boolean;
  execution_time_ms?: number;
}
```

**Exemplo de uso em Journey:**
```json
{
  "action_type": "web_scraping",
  "action_config": {
    "task": "Buscar preços de notebook Dell Inspiron 15 no Google Shopping",
    "url": "https://www.google.com/shopping",
    "timeout": 90000
  }
}
```

#### 2.2.2 Worker Server (Node.js)

**Responsabilidades:**
- Servidor HTTP rodando 24/7
- Gerenciar conexão com MCP Playwright via stdio
- Implementar agente especialista em scraping com Claude SDK
- Executar loop de tool calling
- Implementar sistema de cache
- Logging e monitoramento

**Stack Tecnológica:**
- Runtime: Node.js 20+
- Framework: Express.js
- AI SDK: @anthropic-ai/sdk
- MCP Client: @modelcontextprotocol/sdk
- Browser: Playwright (via MCP)
- Cache: Redis (Upstash - já existe no Exodus)
- Deploy: Railway ou Render

**Estrutura de Pastas:**
```
worker-server/
├── src/
│   ├── server.ts              # Express app principal
│   ├── routes/
│   │   └── scraping.ts        # POST /scrape endpoint
│   ├── services/
│   │   ├── mcp-client.ts      # Conexão com MCP Playwright
│   │   ├── scraping-agent.ts  # Agente Claude especialista
│   │   └── cache.ts           # Redis cache layer
│   ├── middleware/
│   │   ├── auth.ts            # Validação de API key
│   │   └── rate-limit.ts      # Rate limiting
│   ├── utils/
│   │   ├── logger.ts          # Winston/Pino logging
│   │   └── error-handler.ts   # Error handling centralizado
│   └── types/
│       └── index.ts           # TypeScript types
├── .env.example
├── package.json
├── tsconfig.json
└── Dockerfile
```

#### 2.2.3 MCP Playwright Server

**Instalação:**
```bash
npx -y @modelcontextprotocol/create-server@latest \
  --name playwright-server \
  --transport stdio
```

**Configuração:** Executado via `spawn` no Worker Server

```typescript
// src/services/mcp-client.ts
import { spawn } from "child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export async function initMcpClient() {
  const serverProcess = spawn("npx", [
    "-y",
    "@playwright/mcp-server"
  ]);

  const transport = new StdioClientTransport({
    command: serverProcess,
  });

  const client = new Client({
    name: "exodus-scraping-worker",
    version: "1.0.0",
  }, {
    capabilities: {},
  });

  await client.connect(transport);
  return client;
}
```

**Ferramentas Disponíveis do MCP Playwright:**
- `browser_navigate`: Navegar para URL
- `browser_click`: Clicar em elemento
- `browser_evaluate`: Executar JavaScript no contexto da página
- `browser_screenshot`: Capturar screenshot
- `browser_fill`: Preencher formulário
- `browser_select`: Selecionar opção de dropdown

### 2.3 Fluxo Detalhado de Scraping

```
┌─────────────────────────────────────────────────────────────────────────┐
│ 1. SOLICITAÇÃO                                                          │
├─────────────────────────────────────────────────────────────────────────┤
│ Journey Step:                                                           │
│ {                                                                       │
│   "action_type": "web_scraping",                                        │
│   "action_config": {                                                    │
│     "task": "Buscar preço de notebook Dell no Google Shopping",        │
│     "url": "https://www.google.com/shopping"                            │
│   }                                                                     │
│ }                                                                       │
│                                                                         │
│ process-scheduled-actions invoca:                                      │
│ → supabase.functions.invoke("web_scraping", config)                    │
└─────────────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────────────┐
│ 2. EDGE FUNCTION: web_scraping                                          │
├─────────────────────────────────────────────────────────────────────────┤
│ ├─ Valida payload                                                       │
│ ├─ Busca integração "web_scraping" para obter Worker URL + API Key     │
│ ├─ Verifica cache no Redis (hash da task)                              │
│ ├─ Se cached: retorna imediatamente                                    │
│ ├─ Se não cached:                                                       │
│ │  └─ HTTP POST para Worker Server                                     │
│ │     URL: https://worker.railway.app/scrape                           │
│ │     Headers: { "x-api-key": "sk_exodus_..." }                        │
│ │     Body: { task, url, timeout }                                     │
│ │     Timeout: 120s (AbortSignal)                                      │
│ └─ Salva resultado em cache (TTL: 1h)                                  │
└─────────────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────────────┐
│ 3. WORKER SERVER: POST /scrape                                          │
├─────────────────────────────────────────────────────────────────────────┤
│ ├─ Middleware: Valida API Key                                           │
│ ├─ Middleware: Rate limiting (10 req/min por business)                 │
│ ├─ Inicia agente de scraping                                            │
│ └─ Retorna resultado estruturado                                        │
└─────────────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────────────┐
│ 4. AGENTE DE SCRAPING (Claude SDK)                                     │
├─────────────────────────────────────────────────────────────────────────┤
│ System Prompt:                                                          │
│ "Você é um agente especialista em web scraping. Use ferramentas do     │
│  Playwright para navegar, extrair dados e retornar JSON estruturado.   │
│  Seja eficiente e resiliente a mudanças de layout."                    │
│                                                                         │
│ User Message:                                                           │
│ "Buscar preço de notebook Dell no Google Shopping                      │
│  URL inicial: https://www.google.com/shopping"                         │
│                                                                         │
│ Tool Loop:                                                              │
│ 1. Claude decide: "Preciso navegar para Google Shopping"               │
│    → Chama tool: browser_navigate(url)                                 │
│ 2. Claude decide: "Preciso buscar 'Dell notebook'"                     │
│    → Chama tool: browser_fill(selector, value)                         │
│ 3. Claude decide: "Preciso clicar em buscar"                           │
│    → Chama tool: browser_click(selector)                               │
│ 4. Claude decide: "Preciso extrair preços"                             │
│    → Chama tool: browser_evaluate(script)                              │
│ 5. Claude retorna JSON:                                                 │
│    {                                                                    │
│      "products": [                                                      │
│        { "name": "Dell Inspiron 15", "price": 3499.90, "url": "..." }, │
│        { "name": "Dell XPS 13", "price": 7999.00, "url": "..." }       │
│      ]                                                                  │
│    }                                                                    │
└─────────────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────────────┐
│ 5. RETORNO PARA EXODUS                                                  │
├─────────────────────────────────────────────────────────────────────────┤
│ Worker Server → Edge Function web_scraping:                            │
│ {                                                                       │
│   "success": true,                                                      │
│   "data": {                                                             │
│     "products": [...]                                                   │
│   },                                                                    │
│   "execution_time_ms": 45320                                            │
│ }                                                                       │
│                                                                         │
│ Edge Function → process-scheduled-actions:                             │
│ {                                                                       │
│   "success": true,                                                      │
│   "data": {...},                                                        │
│   "cached": false                                                       │
│ }                                                                       │
│                                                                         │
│ Scheduled Action marcada como "sent"                                   │
│ Journey continua para próximo step                                     │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. PLANO DE IMPLEMENTAÇÃO PASSO-A-PASSO

### FASE 1: Setup do Worker Server (Estimativa: 8h)

#### 1.1 Criar estrutura base do projeto (1h)
```bash
mkdir worker-server && cd worker-server
npm init -y
npm install express @anthropic-ai/sdk @modelcontextprotocol/sdk ioredis dotenv
npm install -D typescript @types/node @types/express tsx nodemon
npx tsc --init
```

**Dependências:**
- `express`: Servidor HTTP
- `@anthropic-ai/sdk`: Claude API
- `@modelcontextprotocol/sdk`: MCP Client
- `ioredis`: Redis cache
- `dotenv`: Env vars
- `tsx`: TypeScript execution
- `nodemon`: Hot reload

#### 1.2 Implementar servidor Express básico (1h)

**`src/server.ts`:**
```typescript
import express from "express";
import { scrapingRouter } from "./routes/scraping";
import { authMiddleware } from "./middleware/auth";
import { errorHandler } from "./utils/error-handler";
import { logger } from "./utils/logger";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "1mb" }));

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Protected routes
app.use("/scrape", authMiddleware, scrapingRouter);

// Error handling
app.use(errorHandler);

app.listen(PORT, () => {
  logger.info(`Worker Server listening on port ${PORT}`);
});
```

#### 1.3 Implementar MCP Playwright Client (2h)

**`src/services/mcp-client.ts`:**
```typescript
import { spawn } from "child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { logger } from "../utils/logger";

let mcpClient: Client | null = null;

export async function getMcpClient(): Promise<Client> {
  if (mcpClient) return mcpClient;

  logger.info("Initializing MCP Playwright client...");

  const serverProcess = spawn("npx", [
    "-y",
    "@playwright/mcp-server",
  ], {
    stdio: ["pipe", "pipe", "inherit"],
  });

  const transport = new StdioClientTransport({
    command: serverProcess,
  });

  mcpClient = new Client({
    name: "exodus-scraping-worker",
    version: "1.0.0",
  }, {
    capabilities: {},
  });

  await mcpClient.connect(transport);

  logger.success("MCP Playwright client connected");

  return mcpClient;
}

export async function listMcpTools() {
  const client = await getMcpClient();
  const tools = await client.listTools();
  return tools;
}
```

#### 1.4 Implementar Agente de Scraping com Claude (3h)

**`src/services/scraping-agent.ts`:**
```typescript
import Anthropic from "@anthropic-ai/sdk";
import { getMcpClient } from "./mcp-client";
import { logger } from "../utils/logger";

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const SYSTEM_PROMPT = `Você é um agente especialista em web scraping usando Playwright.

Seu objetivo é executar tarefas de scraping de forma eficiente e retornar dados estruturados em JSON.

DIRETRIZES:
- Use as ferramentas do Playwright (browser_navigate, browser_click, browser_evaluate, etc)
- Seja resiliente a mudanças de layout (use múltiplos seletores alternativos)
- Extraia APENAS os dados solicitados
- Retorne JSON estruturado, nunca texto livre
- Se encontrar erro, tente alternativas antes de falhar
- Limite-se a 10 tool calls por tarefa

FERRAMENTAS DISPONÍVEIS:
{tools}

FORMATO DE RESPOSTA:
Sempre retorne JSON no formato:
{
  "success": true,
  "data": { ... },
  "metadata": {
    "pages_visited": 3,
    "execution_time_ms": 12345
  }
}`;

interface ScrapingTask {
  task: string;
  url?: string;
  timeout?: number;
}

export async function executeScraping(
  task: ScrapingTask,
): Promise<Record<string, unknown>> {
  const startTime = Date.now();
  const mcpClient = await getMcpClient();

  // Buscar ferramentas disponíveis
  const toolsResponse = await mcpClient.listTools();
  const tools = toolsResponse.tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema,
  }));

  logger.info("Starting scraping task", { task: task.task });

  // Construir mensagem inicial
  let messages: Anthropic.Messages.MessageParam[] = [
    {
      role: "user",
      content: `TAREFA: ${task.task}${task.url ? `\nURL INICIAL: ${task.url}` : ""}`,
    },
  ];

  let iteration = 0;
  const MAX_ITERATIONS = 10;

  while (iteration < MAX_ITERATIONS) {
    iteration++;

    // Chamar Claude
    const response = await anthropic.messages.create({
      model: "claude-3-5-sonnet-20241022",
      max_tokens: 4096,
      system: SYSTEM_PROMPT.replace("{tools}", JSON.stringify(tools, null, 2)),
      tools,
      messages,
    });

    logger.info(`Iteration ${iteration}`, {
      stop_reason: response.stop_reason,
    });

    // Adicionar resposta do Claude às mensagens
    messages.push({
      role: "assistant",
      content: response.content,
    });

    // Se Claude retornou resposta final
    if (response.stop_reason === "end_turn") {
      // Extrair JSON da resposta
      const textContent = response.content.find((c) => c.type === "text");
      if (textContent && textContent.type === "text") {
        try {
          const result = JSON.parse(textContent.text);
          result.metadata = {
            ...result.metadata,
            execution_time_ms: Date.now() - startTime,
            iterations: iteration,
          };
          return result;
        } catch (e) {
          throw new Error("Claude response is not valid JSON");
        }
      }
    }

    // Se Claude quer usar ferramentas
    if (response.stop_reason === "tool_use") {
      const toolResults: Anthropic.Messages.ToolResultBlockParam[] = [];

      for (const block of response.content) {
        if (block.type === "tool_use") {
          logger.info(`Calling tool: ${block.name}`, { input: block.input });

          try {
            // Chamar ferramenta via MCP
            const result = await mcpClient.callTool({
              name: block.name,
              arguments: block.input,
            });

            toolResults.push({
              type: "tool_result",
              tool_use_id: block.id,
              content: JSON.stringify(result.content),
            });
          } catch (error) {
            logger.error(`Tool ${block.name} failed`, { error });
            toolResults.push({
              type: "tool_result",
              tool_use_id: block.id,
              content: JSON.stringify({ error: String(error) }),
              is_error: true,
            });
          }
        }
      }

      // Adicionar resultados das ferramentas
      messages.push({
        role: "user",
        content: toolResults,
      });
    }
  }

  throw new Error("Max iterations reached without completion");
}
```

#### 1.5 Implementar endpoint /scrape (1h)

**`src/routes/scraping.ts`:**
```typescript
import { Router } from "express";
import { executeScraping } from "../services/scraping-agent";
import { getCachedResult, setCachedResult } from "../services/cache";
import { logger } from "../utils/logger";

export const scrapingRouter = Router();

scrapingRouter.post("/", async (req, res, next) => {
  try {
    const { task, url, timeout = 120000, cache_ttl = 3600 } = req.body;

    if (!task) {
      return res.status(400).json({
        success: false,
        error: "Missing required field: task",
      });
    }

    // Gerar cache key
    const cacheKey = `scraping:${Buffer.from(JSON.stringify({ task, url })).toString("base64")}`;

    // Verificar cache
    const cached = await getCachedResult(cacheKey);
    if (cached) {
      logger.info("Returning cached result", { cacheKey });
      return res.json({
        success: true,
        data: cached,
        cached: true,
      });
    }

    // Executar scraping com timeout
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Scraping timeout")), timeout)
    );

    const result = await Promise.race([
      executeScraping({ task, url, timeout }),
      timeoutPromise,
    ]) as Record<string, unknown>;

    // Salvar em cache
    await setCachedResult(cacheKey, result, cache_ttl);

    res.json({
      success: true,
      data: result,
      cached: false,
    });
  } catch (error) {
    next(error);
  }
});
```

---

### FASE 2: Implementar Edge Function web_scraping (Estimativa: 4h)

#### 2.1 Criar Edge Function (2h)

**`supabase/functions/web_scraping/index.ts`:**
```typescript
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Database } from "../_shared/database.types.ts";
import { logger } from "../_shared/logger.ts";

const supabase = createClient<Database>(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
);

interface WebScrapingPayload {
  task: string;
  url?: string;
  contact_id?: string;
  agent_id?: string;
  business_id?: string;
  timeout?: number;
  cache_ttl?: number;
}

serve(async (req) => {
  const startTime = Date.now();

  try {
    const payload: WebScrapingPayload = await req.json();

    const logCtx = {
      businessId: payload.business_id,
      contactId: payload.contact_id,
      agentId: payload.agent_id,
      fn: "web_scraping",
    };

    logger.info("Web scraping request received", {
      ...logCtx,
      data: { task: payload.task, url: payload.url },
    });

    // Validação
    if (!payload.task) {
      return new Response(
        JSON.stringify({ success: false, error: "Missing required field: task" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    // Buscar integração do Worker Server
    const { data: integration, error: integrationError } = await supabase
      .from("integrations")
      .select("*")
      .eq("business_id", payload.business_id)
      .eq("provider_type", "web_scraping")
      .eq("status", "active")
      .single();

    if (integrationError || !integration) {
      logger.error("Web scraping integration not found", logCtx);
      return new Response(
        JSON.stringify({
          success: false,
          error: "Web scraping integration not configured for this business",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    const workerUrl = integration.credentials?.url as string;
    const apiKey = integration.credentials?.api_key as string;

    if (!workerUrl || !apiKey) {
      logger.error("Missing Worker Server credentials", logCtx);
      return new Response(
        JSON.stringify({
          success: false,
          error: "Invalid web scraping configuration",
        }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      );
    }

    // Chamar Worker Server
    const timeout = payload.timeout || 120000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(`${workerUrl}/scrape`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({
          task: payload.task,
          url: payload.url,
          timeout,
          cache_ttl: payload.cache_ttl,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Worker Server returned ${response.status}`);
      }

      const result = await response.json();

      logger.success("Web scraping completed", {
        ...logCtx,
        data: {
          cached: result.cached,
          execution_time_ms: Date.now() - startTime,
        },
      });

      return new Response(
        JSON.stringify(result),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    } catch (error) {
      clearTimeout(timeoutId);

      const errorName = (error as Error).name;
      const errorMessage = (error as Error).message;

      if (errorName === "AbortError" || errorMessage.includes("timeout")) {
        logger.error("Web scraping timeout", logCtx);
        return new Response(
          JSON.stringify({
            success: false,
            error: "Web scraping timeout",
            timeout_ms: timeout,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      throw error;
    }
  } catch (error) {
    logger.error("Web scraping failed", {
      fn: "web_scraping",
      error: (error as Error).message,
    });

    return new Response(
      JSON.stringify({
        success: false,
        error: "Internal error during web scraping",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
});
```

#### 2.2 Adicionar tipo de action em journey.types.ts (30min)

**`supabase/functions/_shared/types/journey.types.ts`:**
```typescript
export type JourneyActionType =
  | "send-message"
  | "http-request"
  | "add-contact-tag"
  | "save-contact-data"
  | "update-deal"
  | "get-contact-context"
  | "start-journey"
  | "cancel-journey"
  | "pause-journey"
  | "resume-journey"
  | "get-journey-status"
  | "web_scraping";  // ← NOVO
```

#### 2.3 Deploy e teste da Edge Function (1h30min)

```bash
# Deploy
supabase functions deploy web_scraping

# Teste local
supabase functions serve web_scraping --env-file .env

# Teste via curl
curl -X POST http://localhost:54321/functions/v1/web_scraping \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_ANON_KEY" \
  -d '{
    "task": "Buscar preço de iPhone 15 Pro no Google Shopping",
    "url": "https://www.google.com/shopping",
    "business_id": "..."
  }'
```

---

### FASE 3: Configuração de Infraestrutura (Estimativa: 4h)

#### 3.1 Setup Railway/Render (2h)

**Opção A: Railway**
```bash
# Install Railway CLI
npm install -g @railway/cli

# Login
railway login

# Create project
railway init

# Deploy
railway up
```

**railway.json:**
```json
{
  "$schema": "https://railway.app/railway.schema.json",
  "build": {
    "builder": "NIXPACKS",
    "buildCommand": "npm run build"
  },
  "deploy": {
    "startCommand": "npm start",
    "restartPolicyType": "ON_FAILURE",
    "restartPolicyMaxRetries": 10
  }
}
```

**Opção B: Render**
```yaml
# render.yaml
services:
  - type: web
    name: exodus-scraping-worker
    env: node
    buildCommand: npm install && npm run build
    startCommand: npm start
    envVars:
      - key: NODE_ENV
        value: production
      - key: ANTHROPIC_API_KEY
        sync: false
      - key: REDIS_URL
        sync: false
```

**Variáveis de Ambiente:**
```bash
ANTHROPIC_API_KEY=sk-ant-...
REDIS_URL=redis://...
PORT=3000
API_KEY=sk_exodus_worker_...
NODE_ENV=production
```

#### 3.2 Configurar Integração no Supabase (1h)

**SQL Migration:**
```sql
-- supabase/migrations/20240108000000_add_web_scraping_integration.sql

-- Adicionar provider_type
ALTER TYPE integration_provider_type ADD VALUE IF NOT EXISTS 'web_scraping';

-- Exemplo de integração
INSERT INTO integrations (
  business_id,
  provider_type,
  service,
  credentials,
  status,
  hash
) VALUES (
  'YOUR_BUSINESS_ID',
  'web_scraping',
  'exodus_worker',
  jsonb_build_object(
    'url', 'https://exodus-scraping-worker.up.railway.app',
    'api_key', 'sk_exodus_worker_...',
    'timeout', 120000
  ),
  'active',
  md5(random()::text || clock_timestamp()::text)::uuid
);
```

#### 3.3 Implementar Cache com Redis (1h)

**`worker-server/src/services/cache.ts`:**
```typescript
import Redis from "ioredis";
import { logger } from "../utils/logger";

const redis = new Redis(process.env.REDIS_URL || "redis://localhost:6379");

redis.on("error", (err) => {
  logger.error("Redis connection error", { error: err });
});

export async function getCachedResult(
  key: string,
): Promise<Record<string, unknown> | null> {
  try {
    const cached = await redis.get(key);
    if (!cached) return null;

    return JSON.parse(cached);
  } catch (error) {
    logger.error("Cache get failed", { error, key });
    return null;
  }
}

export async function setCachedResult(
  key: string,
  value: Record<string, unknown>,
  ttl: number,
): Promise<void> {
  try {
    await redis.setex(key, ttl, JSON.stringify(value));
    logger.info("Result cached", { key, ttl });
  } catch (error) {
    logger.error("Cache set failed", { error, key });
  }
}
```

---

### FASE 4: Caso de Uso - Agente de Cotação (Estimativa: 6h)

#### 4.1 Criar Journey de Cotação (2h)

**Estrutura da Journey:**
```json
{
  "name": "Cotação de Licitação",
  "trigger_type": "manual",
  "steps": [
    {
      "step": 1,
      "day": 0,
      "time": "00:00:00",
      "action_type": "send-message",
      "action_config": {
        "text": "Olá {{contact.name}}! Vou ajudá-lo a cotar os itens da licitação. Me envie o PDF do edital ou liste os itens manualmente."
      }
    },
    {
      "step": 2,
      "day": 0,
      "time": "00:05:00",
      "action_type": "web_scraping",
      "action_config": {
        "task": "Buscar preços de {{deal.metadata.item_name}} no Google Shopping e ComprasNet. Retornar JSON com: { 'products': [{ 'source', 'name', 'price', 'url', 'supplier' }] }",
        "url": "https://www.google.com/shopping",
        "timeout": 90000
      }
    },
    {
      "step": 3,
      "day": 0,
      "time": "00:10:00",
      "action_type": "send-message",
      "action_config": {
        "text": "Encontrei os seguintes preços para {{deal.metadata.item_name}}:\n\n{{scraping_results}}"
      }
    }
  ]
}
```

**Nota:** `{{scraping_results}}` seria formatado pelo agente brain ou por um helper customizado.

#### 4.2 Implementar extração de PDF (2h)

**Adicionar ao Worker Server:**

```typescript
// src/services/pdf-parser.ts
import { PDFExtract } from "pdf.js-extract";

export async function extractItemsFromPdf(
  pdfUrl: string,
): Promise<string[]> {
  const pdfExtract = new PDFExtract();
  const data = await pdfExtract.extract(pdfUrl);

  // Lógica para extrair itens (simplificado)
  const items: string[] = [];

  for (const page of data.pages) {
    for (const content of page.content) {
      // Detectar padrão de item de licitação
      if (/ITEM \d+:/i.test(content.str)) {
        items.push(content.str);
      }
    }
  }

  return items;
}
```

#### 4.3 Criar prompt especializado para cotação (1h)

**`worker-server/src/prompts/quotation.ts`:**
```typescript
export const QUOTATION_SCRAPING_PROMPT = `Você é um agente especialista em buscar preços para licitações públicas.

OBJETIVO:
Encontrar os melhores preços de produtos/serviços solicitados em licitações.

DIRETRIZES:
1. Busque em múltiplas fontes: Google Shopping, ComprasNet, Mercado Livre
2. Extraia: nome completo, preço, fornecedor, link
3. Priorize fornecedores homologados para licitações
4. Retorne no formato JSON estruturado:
{
  "products": [
    {
      "source": "Google Shopping",
      "name": "Notebook Dell Inspiron 15",
      "price": 3499.90,
      "url": "https://...",
      "supplier": "Dell Brasil",
      "specifications": { ... }
    }
  ],
  "summary": {
    "lowest_price": 3499.90,
    "highest_price": 4999.00,
    "average_price": 4099.45,
    "total_results": 5
  }
}

ATENÇÃO:
- Preços devem ser numéricos, sem R$ ou vírgulas
- Valide se produto encontrado corresponde ao solicitado
- Se não encontrar, retorne array vazio com reason`;
```

#### 4.4 Testar fluxo completo (1h)

```bash
# 1. Enviar mensagem via WhatsApp
# 2. Agente processa e inicia journey
# 3. Journey step 2 chama web_scraping
# 4. Worker executa scraping
# 5. Resultado retorna para journey
# 6. Journey step 3 envia mensagem com preços
```

---

### FASE 5: Segurança, Monitoramento e Otimizações (Estimativa: 4h)

#### 5.1 Implementar Rate Limiting (1h)

**`worker-server/src/middleware/rate-limit.ts`:**
```typescript
import rateLimit from "express-rate-limit";
import RedisStore from "rate-limit-redis";
import redis from "../services/cache";

export const scrapingRateLimit = rateLimit({
  store: new RedisStore({
    client: redis,
    prefix: "rate_limit:",
  }),
  windowMs: 60 * 1000, // 1 minuto
  max: 10, // 10 requisições por minuto
  message: {
    success: false,
    error: "Too many scraping requests, please try again later",
  },
  keyGenerator: (req) => {
    // Rate limit por business_id
    return req.body.business_id || req.ip;
  },
});
```

#### 5.2 Implementar Logging e Monitoramento (1h)

**`worker-server/src/utils/logger.ts`:**
```typescript
import winston from "winston";

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || "info",
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json(),
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: "error.log", level: "error" }),
    new winston.transports.File({ filename: "combined.log" }),
  ],
});

// Se em produção, usar serviço de logging (Datadog, LogDNA, etc)
if (process.env.NODE_ENV === "production") {
  // logger.add(new DatadogTransport({ ... }));
}
```

**Health Check Avançado:**
```typescript
// src/routes/health.ts
import { Router } from "express";
import { getMcpClient } from "../services/mcp-client";
import redis from "../services/cache";

export const healthRouter = Router();

healthRouter.get("/", async (req, res) => {
  try {
    // Verificar MCP
    const mcpClient = await getMcpClient();
    const tools = await mcpClient.listTools();

    // Verificar Redis
    await redis.ping();

    res.json({
      status: "healthy",
      timestamp: new Date().toISOString(),
      services: {
        mcp_playwright: tools.tools.length > 0,
        redis: true,
      },
    });
  } catch (error) {
    res.status(503).json({
      status: "unhealthy",
      error: (error as Error).message,
    });
  }
});
```

#### 5.3 Implementar Circuit Breaker (1h)

**`worker-server/src/utils/circuit-breaker.ts`:**
```typescript
import CircuitBreaker from "opossum";

interface CircuitBreakerOptions {
  timeout: number;
  errorThresholdPercentage: number;
  resetTimeout: number;
}

export function createCircuitBreaker<T, R>(
  fn: (...args: T[]) => Promise<R>,
  options: CircuitBreakerOptions,
): CircuitBreaker<T[], R> {
  const breaker = new CircuitBreaker(fn, {
    timeout: options.timeout,
    errorThresholdPercentage: options.errorThresholdPercentage,
    resetTimeout: options.resetTimeout,
  });

  breaker.on("open", () => {
    logger.warn("Circuit breaker opened", { function: fn.name });
  });

  breaker.on("halfOpen", () => {
    logger.info("Circuit breaker half-open", { function: fn.name });
  });

  breaker.on("close", () => {
    logger.success("Circuit breaker closed", { function: fn.name });
  });

  return breaker;
}

// Uso:
const scrapingBreaker = createCircuitBreaker(executeScraping, {
  timeout: 120000,
  errorThresholdPercentage: 50,
  resetTimeout: 30000,
});
```

#### 5.4 Otimizações de Performance (1h)

**Worker Pool para MCP:**
```typescript
// src/services/mcp-pool.ts
import { getMcpClient } from "./mcp-client";

const POOL_SIZE = 3;
const clientPool: Promise<Client>[] = [];

export async function getMcpClientFromPool(): Promise<Client> {
  if (clientPool.length < POOL_SIZE) {
    const client = getMcpClient();
    clientPool.push(client);
    return client;
  }

  // Round-robin
  const index = Math.floor(Math.random() * POOL_SIZE);
  return clientPool[index];
}
```

**Compressão de Responses:**
```typescript
// src/server.ts
import compression from "compression";

app.use(compression());
```

---

## 4. CÓDIGO DE REFERÊNCIA E EXEMPLOS

### 4.1 Exemplo: Tool HTTP-Request Existente

**Arquivo:** `supabase/functions/http-request/index.ts`

Este é o exemplo mais próximo do que vamos implementar. Principais learnings:

```typescript
// 1. Timeout handling
signal: AbortSignal.timeout(payload.timeout || 30000)

// 2. Error handling genérico
catch (error) {
  const errorName = (error as Error).name;

  if (errorName === "TimeoutError" || errorName === "AbortError") {
    return new Response(JSON.stringify({
      success: false,
      error: "Request timeout",
    }), { status: 200 }); // 200 para não retrigger
  }

  throw error;
}

// 3. Sempre retornar success boolean
return new Response(JSON.stringify({
  success: response.ok,
  status_code: response.status,
  response: await response.json(),
}));
```

### 4.2 Exemplo: Journey Helper para Variáveis

**Arquivo:** `supabase/functions/_shared/journey-helper.ts`

```typescript
export function resolveVariables(
  template: string,
  context: JourneyVariableContext,
): string {
  return template.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
    const value = path
      .trim()
      .split(".")
      .reduce((obj, key) => obj?.[key], context);

    return value !== undefined && value !== null ? String(value) : match;
  });
}

// Uso em action_config
const resolvedConfig = resolveObjectVariables(action.action_config, context);
```

**Nosso caso:** Se queremos passar item de licitação dinamicamente:
```json
{
  "action_type": "web_scraping",
  "action_config": {
    "task": "Buscar preços de {{deal.metadata.item_name}}",
    "url": "https://google.com/shopping"
  }
}
```

O sistema resolve automaticamente antes de invocar a tool!

### 4.3 Exemplo: Retry Logic em Scheduled Actions

**Arquivo:** `supabase/functions/process-scheduled-actions/index.ts:128-200`

```typescript
const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [5000, 15000, 60000];

if (toolResponse.error) {
  const currentRetry = action.retry_count;

  if (currentRetry < MAX_RETRIES) {
    const newScheduledTime = new Date(
      Date.now() + RETRY_DELAYS_MS[currentRetry]
    );

    await supabase.from("scheduled_actions").update({
      retry_count: currentRetry + 1,
      scheduled_for: newScheduledTime.toISOString(),
      error_message: errorMessage,
    }).eq("id", action.id);
  } else {
    await supabase.from("scheduled_actions").update({
      status: "failed",
      error_message: `Max retries exceeded`,
    }).eq("id", action.id);
  }
}
```

**Aplicação:** Nossa tool `web_scraping` se beneficia automaticamente dessa lógica!

---

## 5. CHECKLIST DE IMPLEMENTAÇÃO

### MVP (Minimum Viable Product) - 1 semana

- [ ] **Dia 1-2: Worker Server Base**
  - [ ] Criar projeto Node.js + TypeScript
  - [ ] Implementar servidor Express
  - [ ] Setup MCP Playwright Client
  - [ ] Health check endpoint
  - [ ] Deploy para Railway/Render
  - **Estimativa:** 8h

- [ ] **Dia 2-3: Agente de Scraping**
  - [ ] Implementar agente com Claude SDK
  - [ ] Tool calling loop com MCP
  - [ ] Endpoint POST /scrape
  - [ ] Testes básicos de scraping
  - **Estimativa:** 8h

- [ ] **Dia 3-4: Edge Function + Integração**
  - [ ] Criar Edge Function `web_scraping`
  - [ ] Adicionar action type em journey.types.ts
  - [ ] Configurar integração no Supabase
  - [ ] Testes end-to-end
  - **Estimativa:** 6h

- [ ] **Dia 4-5: Cache e Otimizações**
  - [ ] Implementar cache Redis
  - [ ] Rate limiting
  - [ ] Error handling robusto
  - [ ] Logging estruturado
  - **Estimativa:** 4h

- [ ] **Dia 5: Journey de Cotação (Caso de Uso)**
  - [ ] Criar journey de cotação
  - [ ] Prompt especializado
  - [ ] Testes com produtos reais
  - [ ] Documentação de uso
  - **Estimativa:** 6h

**Total MVP:** ~32h (1 semana full-time)

### Melhorias Pós-MVP (Semana 2)

- [ ] **Multitenancy e Segurança**
  - [ ] Autenticação por tenant
  - [ ] Isolamento de dados
  - [ ] Audit logging
  - **Estimativa:** 4h

- [ ] **Performance**
  - [ ] Worker pool para MCP
  - [ ] Circuit breaker
  - [ ] Compressão de responses
  - [ ] Metrics e monitoring (Prometheus/Grafana)
  - **Estimativa:** 6h

- [ ] **Features Avançadas**
  - [ ] Scraping assíncrono com webhooks
  - [ ] Suporte a jobs em background
  - [ ] Dashboard de monitoring
  - [ ] API para gerenciar cache
  - **Estimativa:** 8h

- [ ] **Extração de PDF**
  - [ ] Parser de editais de licitação
  - [ ] Detecção automática de itens
  - [ ] Integração com journey
  - **Estimativa:** 6h

**Total Pós-MVP:** ~24h

---

## 6. RISCOS E MITIGAÇÕES

### 6.1 Riscos Técnicos

| Risco | Probabilidade | Impacto | Mitigação |
|-------|---------------|---------|-----------|
| **Playwright timeout em sites lentos** | Alta | Médio | - Timeout configurável por task<br>- Retry logic<br>- Fallback para scraping simplificado |
| **Rate limiting de sites alvo** | Alta | Alto | - Rotação de IPs (Bright Data, ScrapingBee)<br>- Delay entre requisições<br>- Cache agressivo |
| **Worker Server crash** | Média | Alto | - Auto-restart (Railway/Render)<br>- Health checks<br>- Circuit breaker |
| **MCP Playwright instável** | Baixa | Alto | - Logs detalhados<br>- Restart automático de conexão<br>- Pool de conexões |
| **Custos de Claude API** | Média | Médio | - Cache de resultados<br>- Limitar tool calls (max 10)<br>- Prompts otimizados |

### 6.2 Riscos de Produto

| Risco | Probabilidade | Impacto | Mitigação |
|-------|---------------|---------|-----------|
| **Scraping demora muito (>2min)** | Alta | Alto | - Jobs assíncronos com webhook<br>- Notificar cliente quando pronto<br>- Timeout ajustável |
| **Sites bloqueiam scraping** | Alta | Alto | - Usar serviços de proxy (Bright Data)<br>- Scraping via APIs quando possível<br>- Fallback para busca manual |
| **Resultados imprecisos** | Média | Médio | - Validação de resultados pelo Claude<br>- Múltiplas fontes<br>- Feedback loop do usuário |
| **Custos operacionais altos** | Baixa | Médio | - Monitoramento de custos<br>- Cache agressivo<br>- Rate limiting |

### 6.3 Riscos de Negócio

| Risco | Probabilidade | Impacto | Mitigação |
|-------|---------------|---------|-----------|
| **Violação de ToS de sites** | Média | Alto | - Respeitar robots.txt<br>- User-Agent identificável<br>- Rate limiting responsável<br>- Preferir APIs oficiais |
| **LGPD/Privacidade** | Baixa | Alto | - Não armazenar dados pessoais<br>- Cache anônimo<br>- Logs sem PII |
| **Dependência de serviço externo** | Média | Médio | - Múltiplos providers (Railway + Render backup)<br>- Documentação de deploy<br>- Docker para portabilidade |

---

## 7. CONSIDERAÇÕES TÉCNICAS DETALHADAS

### 7.1 Performance: Scraping de 30s-2min

**Problema:** Journeys são síncronas, timeout de 2min pode bloquear

**Soluções:**

#### Opção A: Síncrono com Timeout Generoso (MVP)
```typescript
// Edge Function web_scraping
const timeout = payload.timeout || 120000; // 2 minutos
const response = await fetch(workerUrl, {
  signal: AbortSignal.timeout(timeout),
});
```

**Prós:**
- Simples de implementar
- Funciona com system atual de journeys
- Retorno imediato do resultado

**Contras:**
- Bloqueia journey por 2min
- Não escala para scraping muito lento

#### Opção B: Assíncrono com Webhook (Pós-MVP)
```typescript
// 1. Edge Function cria job assíncrono
const jobId = crypto.randomUUID();
await supabase.from("scraping_jobs").insert({
  id: jobId,
  contact_id: payload.contact_id,
  task: payload.task,
  status: "pending",
});

// 2. Worker Server processa em background
processScrapingJob(jobId);

// 3. Quando termina, Worker chama webhook do Exodus
await fetch(`${exodusUrl}/webhooks/scraping-complete`, {
  body: { jobId, result },
});

// 4. Webhook do Exodus continua journey
```

**Recomendação:** Começar com Opção A (MVP), migrar para B se necessário.

### 7.2 Escalabilidade: Worker Único vs Múltiplos

#### Worker Único (MVP)
```
Railway Free Tier:
- 512MB RAM
- 1 vCPU
- $5/mês após free tier

Capacidade estimada:
- 5-10 scraping jobs simultâneos
- ~200-300 requisições/dia
```

**Quando escalar:**
- Latência > 5s no p99
- CPU > 80% consistente
- Requisições > 500/dia

#### Múltiplos Workers (Escala)
```
Load Balancer (Railway)
├─ Worker 1 (primary)
├─ Worker 2 (standby)
└─ Worker 3 (standby)
```

**Implementação:**
```typescript
// Railway load balancer automático
// Apenas aumentar número de réplicas no dashboard
```

### 7.3 Confiabilidade: Worker Server Cai

**Estratégias:**

#### 1. Health Checks (Railway/Render)
```yaml
# railway.toml
[deploy.healthcheck]
path = "/health"
interval = 30
timeout = 10
```

#### 2. Retry Logic na Edge Function
```typescript
const MAX_RETRIES = 2;
let lastError;

for (let i = 0; i < MAX_RETRIES; i++) {
  try {
    return await fetch(workerUrl);
  } catch (error) {
    lastError = error;
    await sleep(5000 * (i + 1)); // Exponential backoff
  }
}

throw lastError;
```

#### 3. Fallback para Serviço Secundário
```typescript
const primaryUrl = integration.credentials?.url;
const fallbackUrl = integration.credentials?.fallback_url;

try {
  return await fetch(primaryUrl);
} catch (error) {
  if (fallbackUrl) {
    return await fetch(fallbackUrl);
  }
  throw error;
}
```

### 7.4 Custos: Railway/Render vs Alternativas

| Provider | Custo Mensal | Pros | Contras |
|----------|--------------|------|---------|
| **Railway** | $5-20 | - Deploy fácil<br>- Logs integrados<br>- Auto-scaling | - Preço variável<br>- Cold starts |
| **Render** | $7-25 | - Free tier generoso<br>- Zero config<br>- Health checks | - Mais caro que Railway<br>- Cold starts no free |
| **Fly.io** | $0-10 | - Free tier permanente<br>- Edge locations<br>- Rápido | - Config mais complexa<br>- Docs confusas |
| **DigitalOcean App Platform** | $5-12 | - Previsível<br>- Simples<br>- Boa performance | - Menos features que Railway |
| **VPS (DigitalOcean Droplet)** | $6 | - Controle total<br>- Preço fixo | - Requer setup manual<br>- Maintenance |

**Recomendação:**
- **MVP:** Railway (simplicidade)
- **Produção:** Render (confiabilidade + preço)
- **Alta escala:** Fly.io ou VPS dedicado

**Estimativa de Custos (100 scraping/dia):**
```
Railway/Render Worker:  $10/mês
Claude API (Sonnet):    $20/mês (estimado)
Redis (Upstash):        $0 (já existe no Exodus)
Total:                  ~$30/mês
```

### 7.5 Segurança: Autenticação, Rate Limiting, Validação

#### Autenticação

**Nível 1: API Key Simples (MVP)**
```typescript
// Worker Server
app.use((req, res, next) => {
  const apiKey = req.headers["x-api-key"];

  if (apiKey !== process.env.API_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  next();
});
```

**Nível 2: JWT com Business ID (Pós-MVP)**
```typescript
// Edge Function gera JWT
const jwt = await jose.sign({
  business_id: payload.business_id,
  exp: Date.now() + 5 * 60 * 1000, // 5 minutos
}, SECRET);

// Worker valida JWT
const payload = await jose.verify(token, SECRET);
req.businessId = payload.business_id;
```

#### Rate Limiting

**Por Business:**
```typescript
import rateLimit from "express-rate-limit";

const limiter = rateLimit({
  windowMs: 60 * 1000, // 1 minuto
  max: (req) => {
    // VIP businesses: 20/min
    // Regular: 10/min
    const isVip = VIP_BUSINESSES.includes(req.businessId);
    return isVip ? 20 : 10;
  },
  keyGenerator: (req) => req.businessId,
});
```

#### Validação de Input

```typescript
import Joi from "joi";

const scrapingSchema = Joi.object({
  task: Joi.string().min(10).max(500).required(),
  url: Joi.string().uri().optional(),
  timeout: Joi.number().min(10000).max(180000).optional(),
  cache_ttl: Joi.number().min(60).max(86400).optional(),
});

// Validar
const { error, value } = scrapingSchema.validate(req.body);
if (error) {
  return res.status(400).json({ error: error.details[0].message });
}
```

---

## 8. PERGUNTAS ESPECÍFICAS RESPONDIDAS

### 8.1 Serviços Externos que Exodus já se Comunica

**Sim!** Exodus já se comunica com vários serviços externos:

| Serviço | Tipo | Pattern Usado | Arquivo |
|---------|------|---------------|---------|
| **OpenAI** | LLM/Whisper | HTTP POST com API Key | `process-message/index.ts:114` |
| **Google Gemini** | Vision/OCR | HTTP POST com API Key | `process-message/index.ts:228` |
| **ElevenLabs** | TTS | HTTP POST com API Key | `prepare-message/index.ts:61` |
| **Cloudinary** | Storage | FormData upload | `prepare-message/index.ts:120` |
| **n8n** | Brain | Fire-and-forget webhook | `process-message/index.ts:408` |
| **UAZApi/Z-API** | WhatsApp | HTTP POST | `send-message/index.ts` |

**Pattern Comum:**
```typescript
// 1. Buscar credenciais da integração
const { data: integration } = await supabase
  .from("integrations")
  .select("*")
  .eq("provider_type", "ai_model")
  .single();

const apiKey = integration.credentials?.api_key;

// 2. Fazer requisição com timeout
const response = await fetch(url, {
  method: "POST",
  headers: { "Authorization": `Bearer ${apiKey}` },
  body: JSON.stringify(payload),
  signal: AbortSignal.timeout(30000),
});

// 3. Tratamento de erro
if (!response.ok) {
  logger.error("API call failed", { status: response.status });
  // Graceful degradation ou throw
}
```

**Recomendação:** Seguir exatamente esse pattern para `web_scraping` tool!

### 8.2 Sistema de Jornadas com Scraping Assíncrono

**Resposta:** Cliente **pode** estar em jornada enquanto scraping processa!

**Cenários:**

#### Cenário A: Scraping Rápido (<30s) - Síncrono
```
Journey Step 1: send-message "Iniciando cotação..."
Journey Step 2: web_scraping (aguarda 30s)
Journey Step 3: send-message "Aqui estão os preços: {{result}}"
```

**Funcionamento:**
- `process-scheduled-actions` invoca `web_scraping`
- Aguarda até 120s (timeout)
- Marca como `sent` e continua journey

**Limitação:** Cliente não pode enviar mensagens durante scraping (journey bloqueada)

#### Cenário B: Scraping Lento (>1min) - Assíncrono (Pós-MVP)
```
Journey Step 1: send-message "Iniciando cotação. Isso pode levar alguns minutos..."
Journey Step 2: web_scraping_async (retorna imediatamente)
Journey Step 3: pause-journey (aguarda webhook)

// Quando scraping termina:
Webhook /scraping-complete → resume-journey
Journey Step 4: send-message "Cotação finalizada! {{result}}"
```

**Implementação (futuro):**
```typescript
// Edge Function web_scraping_async
const jobId = crypto.randomUUID();

await supabase.from("scraping_jobs").insert({
  id: jobId,
  contact_id: payload.contact_id,
  journey_id: payload.journey_id,
  task: payload.task,
  status: "pending",
});

// Invoca worker de forma assíncrona
fetch(workerUrl, { body: { jobId, task } }).catch(() => {});

// Retorna imediatamente
return { success: true, job_id: jobId };
```

**Recomendação:**
- **MVP:** Scraping síncrono (mais simples)
- **V2:** Scraping assíncrono se usuários reclamarem de lentidão

### 8.3 Redis/Fila vs HTTP Request/Response Direto

**Para MVP: HTTP Request/Response Direto é SUFICIENTE**

**Razões:**
1. ✅ Sistema de journeys já tem retry logic (3 tentativas)
2. ✅ Cache pode ser implementado na Edge Function (simples)
3. ✅ Railway/Render tem auto-restart
4. ✅ Menos complexidade = deploy mais rápido

**Quando usar Fila (Redis/BullMQ):**
- [ ] Scraping > 100 requisições/dia
- [ ] Necessidade de priorização de jobs
- [ ] Scraping > 5 minutos (muito lento)
- [ ] Múltiplos workers processando em paralelo

**Comparação:**

| Aspecto | HTTP Direto (MVP) | Fila Redis (Escala) |
|---------|-------------------|---------------------|
| Complexidade | Baixa | Alta |
| Latência | Média (espera worker) | Baixa (retorna job_id) |
| Confiabilidade | Média (retry 3x) | Alta (persistent queue) |
| Escalabilidade | Até 500 req/dia | Ilimitada |
| Custo | $0 extra | +$10/mês (Redis) |

**Recomendação:** Começar com HTTP direto. Migrar para fila se:
```
if (requests_per_day > 500 || avg_latency > 60s) {
  migrate_to_queue();
}
```

### 8.4 Multitenancy: Isolamento de Dados

**Estratégia: Isolamento por Business ID**

#### Nível 1: Credenciais Segregadas (Banco)
```typescript
// Cada business tem sua própria integração
const { data: integration } = await supabase
  .from("integrations")
  .select("*")
  .eq("business_id", payload.business_id) // ← Isolamento aqui
  .eq("provider_type", "web_scraping")
  .single();
```

**Garantia:** Row-Level Security (RLS) no Supabase previne acesso cruzado.

#### Nível 2: Cache Segregado (Redis)
```typescript
// Cache key inclui business_id
const cacheKey = `scraping:${businessId}:${hash(task)}`;

await redis.get(cacheKey); // ← Impossível acessar cache de outro business
```

#### Nível 3: Logs Segregados (Worker)
```typescript
logger.info("Scraping started", {
  business_id: req.businessId,
  contact_id: req.body.contact_id,
  // NUNCA logar task completa (pode ter PII)
});
```

#### Nível 4: Rate Limiting por Tenant
```typescript
const limiter = rateLimit({
  keyGenerator: (req) => req.businessId, // ← Limite por business
  max: 10, // 10 req/min por business
});
```

**Checklist de Segurança:**
- [x] Credenciais no banco com RLS
- [x] Cache com prefixo business_id
- [x] Rate limiting por business_id
- [x] Logs sem PII
- [x] JWT com business_id claim (V2)

**Vulnerabilidades Evitadas:**
- ❌ Business A não pode ver cache de Business B
- ❌ Business A não pode esgotar rate limit de Business B
- ❌ Logs não vazam dados entre tenants

### 8.5 MCP: Infraestrutura Existente no Exodus

**Resposta:** NÃO, Exodus atualmente não usa MCP servers.

**Arquitetura Atual:**
```
Exodus Edge Functions → HTTP → Serviços Externos (OpenAI, n8n, etc)
```

**Arquitetura Proposta (com Worker):**
```
Exodus Edge Functions → HTTP → Worker Server → stdio → MCP Playwright
```

**MCP é isolado no Worker Server:**
- MCP Playwright roda via `spawn()` no Worker
- Claude SDK (no Worker) se comunica com MCP via stdio
- Exodus **não precisa** saber sobre MCP (apenas chama HTTP)

**Diagrama:**
```
┌────────────────────────────────────────────────────────┐
│ EXODUS (Supabase Edge Functions)                      │
│                                                        │
│ web_scraping.ts                                        │
│ └─ HTTP POST → Worker Server                          │
│                                                        │
└────────────────────────────────────────────────────────┘
                    ↓ HTTP
┌────────────────────────────────────────────────────────┐
│ WORKER SERVER (Railway/Render)                        │
│                                                        │
│ ┌────────────────────────────────────────────────────┐│
│ │ Express API                                        ││
│ │ └─ POST /scrape                                    ││
│ └────────────────────────────────────────────────────┘│
│                    ↓                                   │
│ ┌────────────────────────────────────────────────────┐│
│ │ Claude SDK (Anthropic)                             ││
│ │ └─ messages.create() com tools                     ││
│ └────────────────────────────────────────────────────┘│
│                    ↓ stdio                             │
│ ┌────────────────────────────────────────────────────┐│
│ │ MCP Playwright Server                              ││
│ │ ├─ browser_navigate()                              ││
│ │ ├─ browser_click()                                 ││
│ │ └─ browser_evaluate()                              ││
│ └────────────────────────────────────────────────────┘│
│                                                        │
└────────────────────────────────────────────────────────┘
```

**Vantagens:**
- ✅ Exodus não precisa rodar Deno + stdio (complexo)
- ✅ Worker pode ser Node.js puro
- ✅ MCP isolado e escalável
- ✅ Fácil trocar MCP por outra ferramenta no futuro

**Desvantagens:**
- ❌ Latência de rede (HTTP call)
- ❌ Worker é ponto único de falha

**Mitigação:**
- Worker com auto-restart
- Cache agressivo
- Retry logic na Edge Function

---

## 9. PRÓXIMOS PASSOS IMEDIATOS

### Ordem Recomendada de Execução

#### **DIA 1: Setup Inicial (4h)**

1. **Criar Worker Server** (2h)
   ```bash
   mkdir worker-server && cd worker-server
   npm init -y
   npm install express @anthropic-ai/sdk @modelcontextprotocol/sdk ioredis dotenv
   npm install -D typescript @types/node @types/express tsx
   npx tsc --init
   ```

2. **Implementar servidor básico** (1h)
   - `src/server.ts` com Express
   - Health check endpoint
   - Logging básico

3. **Setup MCP Playwright** (1h)
   - `src/services/mcp-client.ts`
   - Testar conexão com `npx @playwright/mcp-server`

#### **DIA 2: Agente de Scraping (6h)**

1. **Implementar agente Claude** (3h)
   - `src/services/scraping-agent.ts`
   - Tool calling loop
   - Testes com task simples

2. **Endpoint /scrape** (2h)
   - `src/routes/scraping.ts`
   - Validação de input
   - Error handling

3. **Testes locais** (1h)
   - Testar scraping de Google Shopping
   - Validar resposta JSON estruturada

#### **DIA 3: Edge Function (4h)**

1. **Criar Edge Function** (2h)
   - `supabase/functions/web_scraping/index.ts`
   - Seguir pattern de `http-request`
   - Timeout handling

2. **Configurar integração** (1h)
   - Migration para adicionar `web_scraping` provider_type
   - Inserir integração de teste
   - Adicionar `web_scraping` em `JourneyActionType`

3. **Testes end-to-end** (1h)
   - Deploy Edge Function
   - Testar via Postman
   - Validar retry logic

#### **DIA 4: Deploy e Cache (4h)**

1. **Deploy Worker para Railway** (2h)
   - Criar projeto Railway
   - Configurar env vars
   - Deploy e testes

2. **Implementar cache** (1h)
   - `src/services/cache.ts`
   - Redis com TTL
   - Testes de cache hit/miss

3. **Rate limiting** (1h)
   - `src/middleware/rate-limit.ts`
   - Teste de limites

#### **DIA 5: Journey de Cotação (4h)**

1. **Criar journey** (2h)
   - Definir steps da journey
   - Configurar variáveis {{}}
   - Testar fluxo completo

2. **Prompt especializado** (1h)
   - Otimizar prompt para cotações
   - Testar com produtos reais

3. **Documentação** (1h)
   - README do Worker
   - Guia de uso da tool
   - Exemplos de journeys

---

## 10. CONCLUSÃO

### Resumo Executivo

O sistema de **web scraping agêntico** proposto é totalmente viável e se integra perfeitamente com a arquitetura existente do Exodus. A implementação seguirá o mesmo pattern já estabelecido para tools como `http-request`, aproveitando:

1. ✅ Sistema de journeys com retry logic
2. ✅ Gestão de credenciais via `integrations`
3. ✅ Logging estruturado compartilhado
4. ✅ Fire-and-forget para chamadas externas

### Arquitetura Final

```
Cliente WhatsApp
      ↓
Exodus Agent (Journey)
      ↓
Edge Function: web_scraping (Supabase)
      ↓ HTTP POST
Worker Server (Railway/Render)
      ↓ stdio
MCP Playwright
      ↓ Chromium
Web (Google Shopping, ComprasNet, etc)
      ↓ JSON estruturado
Retorno para Cliente
```

### Diferenciais da Solução

1. **Simplicidade**: Reutiliza toda infraestrutura existente
2. **Escalabilidade**: Worker pode ser replicado facilmente
3. **Confiabilidade**: Retry logic + cache + health checks
4. **Flexibilidade**: Task em linguagem natural (Claude decide como scrapear)
5. **Custo-efetivo**: Cache reduz chamadas ao Claude API

### KPIs de Sucesso

- [ ] Latência média < 60s por scraping
- [ ] Taxa de sucesso > 85%
- [ ] Custo < $50/mês para 500 scraping/dia
- [ ] Zero downtime no Worker (uptime > 99%)
- [ ] Cache hit rate > 40%

### Riscos Aceitáveis

- Sites podem bloquear scraping (mitigado com proxies)
- Scraping pode ser lento (mitigado com timeout + async V2)
- Custos podem variar (mitigado com monitoramento)

### Próxima Ação

**Começar pelo Worker Server (Dia 1)** - é a base de tudo e pode ser testado independentemente.

```bash
mkdir worker-server && cd worker-server
npm init -y
# ... (seguir checklist do Dia 1)
```

---

**Documento criado em:** 2024-01-08
**Versão:** 1.0
**Autor:** Claude Code (Anthropic)
**Projeto:** Exodus Agent System
