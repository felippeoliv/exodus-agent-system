# Web Scraping Agent - Implementação Completa

Este documento mostra como implementar um agent especialista em web scraping usando LangChain + MCP Server (Puppeteer).

## 1. Classe WebScrapingAgent

```typescript
// supabase/functions/_shared/agents/web-scraping-agent.ts

import { BaseAgent } from "./base-agent.ts";
import { tool } from "npm:@langchain/core@0.3.13/tools";
import { z } from "npm:zod@3.24.1";
import { logger } from "../logger.ts";

export interface WebScrapingInput {
  url: string;
  extraction_instructions: string;
  business_id: string;
  output_format?: "json" | "markdown" | "text";
}

export class WebScrapingAgent extends BaseAgent {
  constructor(businessId: string) {
    super("web_scraping", businessId);
  }

  /**
   * Cria tools do Puppeteer usando MCP Server
   */
  protected createPuppeteerTools() {
    const mcpServerUrl = Deno.env.get("MCP_PUPPETEER_SERVER_URL")!;

    // Tool 1: Navigate to URL
    const navigateTool = tool(
      async (input: { url: string; waitUntil?: string }) => {
        logger.info("Puppeteer navigate", { data: input });

        const response = await fetch(`${mcpServerUrl}/navigate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: input.url,
            waitUntil: input.waitUntil || "networkidle2",
          }),
        });

        const result = await response.json();
        return JSON.stringify(result);
      },
      {
        name: "puppeteer_navigate",
        description: "Navega para uma URL usando Puppeteer",
        schema: z.object({
          url: z.string().url().describe("URL de destino"),
          waitUntil: z
            .enum(["load", "domcontentloaded", "networkidle0", "networkidle2"])
            .optional()
            .describe("Condição de espera para navegação"),
        }),
      }
    );

    // Tool 2: Click element
    const clickTool = tool(
      async (input: { selector: string; waitForNavigation?: boolean }) => {
        logger.info("Puppeteer click", { data: input });

        const response = await fetch(`${mcpServerUrl}/click`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });

        const result = await response.json();
        return JSON.stringify(result);
      },
      {
        name: "puppeteer_click",
        description: "Clica em um elemento da página",
        schema: z.object({
          selector: z.string().describe("Seletor CSS do elemento"),
          waitForNavigation: z
            .boolean()
            .optional()
            .describe("Aguardar navegação após o clique"),
        }),
      }
    );

    // Tool 3: Extract data
    const extractTool = tool(
      async (input: { selectors: Record<string, string>; extractAll?: boolean }) => {
        logger.info("Puppeteer extract", { data: input });

        const response = await fetch(`${mcpServerUrl}/extract`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });

        const result = await response.json();
        return JSON.stringify(result);
      },
      {
        name: "puppeteer_extract",
        description: "Extrai dados da página usando seletores CSS",
        schema: z.object({
          selectors: z
            .record(z.string())
            .describe("Mapa de nome_campo -> seletor CSS"),
          extractAll: z
            .boolean()
            .optional()
            .describe("Extrair todos os elementos ou apenas o primeiro"),
        }),
      }
    );

    // Tool 4: Take screenshot
    const screenshotTool = tool(
      async (input: { fullPage?: boolean; element?: string }) => {
        logger.info("Puppeteer screenshot", { data: input });

        const response = await fetch(`${mcpServerUrl}/screenshot`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });

        const result = await response.json();
        return JSON.stringify(result);
      },
      {
        name: "puppeteer_screenshot",
        description: "Captura screenshot da página ou elemento",
        schema: z.object({
          fullPage: z.boolean().optional().describe("Capturar página inteira"),
          element: z
            .string()
            .optional()
            .describe("Seletor CSS do elemento específico"),
        }),
      }
    );

    return [navigateTool, clickTool, extractTool, screenshotTool];
  }

  async execute(input: WebScrapingInput): Promise<string> {
    logger.info("WebScrapingAgent execution started", { data: input });

    // 1. Criar LangGraph agent com Puppeteer tools
    const { createReactAgent } = await import(
      "npm:@langchain/langgraph@0.2.45/prebuilt"
    );

    const tools = this.createPuppeteerTools();

    // 2. Formatar prompt com instruções do cliente
    const userPrompt = this.config.user_prompt_template
      .replace("{{url}}", input.url)
      .replace("{{extraction_instructions}}", input.extraction_instructions);

    const agent = createReactAgent({
      llm: this.llm,
      tools,
      messageModifier: this.config.system_prompt,
    });

    // 3. Executar agent
    const result = await agent.invoke({
      messages: [{ role: "user", content: userPrompt }],
    });

    const finalMessage = result.messages[result.messages.length - 1].content;

    logger.success("WebScrapingAgent execution completed", {
      data: { responseLength: (finalMessage as string).length },
    });

    return finalMessage as string;
  }
}
```

## 2. MCP Server do Puppeteer (Exemplo)

```typescript
// mcp-servers/puppeteer/index.ts

import { serve } from "std/http/server.ts";
import puppeteer from "npm:puppeteer@23.0.0";

let browser: any = null;
let page: any = null;

serve(async (req) => {
  const url = new URL(req.url);

  // Initialize browser if needed
  if (!browser) {
    browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080 });
  }

  try {
    // Navigate endpoint
    if (url.pathname === "/navigate") {
      const { url: targetUrl, waitUntil } = await req.json();

      await page.goto(targetUrl, { waitUntil: waitUntil || "networkidle2" });

      return new Response(
        JSON.stringify({
          success: true,
          url: page.url(),
          title: await page.title(),
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    }

    // Click endpoint
    if (url.pathname === "/click") {
      const { selector, waitForNavigation } = await req.json();

      if (waitForNavigation) {
        await Promise.all([
          page.waitForNavigation({ waitUntil: "networkidle2" }),
          page.click(selector),
        ]);
      } else {
        await page.click(selector);
      }

      return new Response(
        JSON.stringify({ success: true }),
        { headers: { "Content-Type": "application/json" } }
      );
    }

    // Extract endpoint
    if (url.pathname === "/extract") {
      const { selectors, extractAll } = await req.json();

      const extracted: Record<string, any> = {};

      for (const [field, selector] of Object.entries(selectors)) {
        if (extractAll) {
          extracted[field] = await page.$$eval(
            selector,
            (els: any[]) => els.map((el) => el.textContent?.trim())
          );
        } else {
          extracted[field] = await page.$eval(
            selector,
            (el: any) => el.textContent?.trim()
          );
        }
      }

      return new Response(
        JSON.stringify({ success: true, data: extracted }),
        { headers: { "Content-Type": "application/json" } }
      );
    }

    // Screenshot endpoint
    if (url.pathname === "/screenshot") {
      const { fullPage, element } = await req.json();

      let screenshotBuffer;

      if (element) {
        const elementHandle = await page.$(element);
        screenshotBuffer = await elementHandle.screenshot({ encoding: "base64" });
      } else {
        screenshotBuffer = await page.screenshot({
          fullPage: fullPage || false,
          encoding: "base64",
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          screenshot: `data:image/png;base64,${screenshotBuffer}`,
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response("Not Found", { status: 404 });
  } catch (error) {
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : String(error),
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
```

## 3. Exemplo de Uso

### Prompt Específico do Cliente no Banco

```sql
-- Cliente 1: E-commerce Scraper
INSERT INTO agent_prompts (
  business_id,
  agent_type,
  user_prompt_template,
  enabled_tools
) VALUES (
  'cliente-ecommerce-uuid',
  'web_scraping',
  'Acesse {{url}} e extraia:
  - Nome do produto
  - Preço atual
  - Preço anterior (se houver desconto)
  - Avaliação média
  - Número de avaliações
  - Estoque disponível

  Retorne os dados em JSON estruturado.',
  '["puppeteer_navigate", "puppeteer_extract", "puppeteer_screenshot"]'::jsonb
);

-- Cliente 2: News Aggregator
INSERT INTO agent_prompts (
  business_id,
  agent_type,
  user_prompt_template,
  enabled_tools
) VALUES (
  'cliente-news-uuid',
  'web_scraping',
  'Acesse {{url}} e extraia:
  - Título da notícia
  - Autor
  - Data de publicação
  - Resumo/lead
  - Corpo completo do artigo
  - Tags/categorias

  Retorne em formato markdown.',
  '["puppeteer_navigate", "puppeteer_extract"]'::jsonb
);
```

### Chamada via LangChain Router

```typescript
// Exemplo de uso no process-message ou qualquer outra função

const response = await fetch(
  `${supabaseUrl}/functions/v1/langchain-router`,
  {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      agent_type: "web_scraping",
      business_id: context.contact.business_id,
      input: {
        url: "https://exemplo.com/produto/123",
        extraction_instructions: "Extrair informações de preço e estoque",
        output_format: "json",
      },
    }),
  }
);

const result = await response.json();
// result.data contém os dados extraídos conforme prompt do cliente
```

## 4. Benefícios Dessa Arquitetura

### ✅ Customização por Cliente
- Cada cliente pode ter instruções de scraping completamente diferentes
- Prompts armazenados no banco, versionados e A/B testáveis
- Sem necessidade de deploy para mudar lógica de extração

### ✅ Ferramentas Modulares
- Cliente só ativa as tools necessárias (economia de tokens)
- Fácil adicionar novas tools (form_submit, scroll_infinite, etc)

### ✅ Observabilidade Total
- `agent_executions` registra cada scraping
- Métricas de custo por cliente/URL
- Debugging facilitado com logs estruturados

### ✅ Integração MCP
- Puppeteer isolado em servidor próprio
- Pode rodar em container separado
- Escalabilidade independente

## 5. Fluxo Completo

```
User Message
    ↓
process-message (detecta necessidade de scraping)
    ↓
Invoca langchain-router
    ↓
Router carrega WebScrapingAgent
    ↓
Agent carrega prompt do banco (específico do cliente)
    ↓
Agent cria tools do Puppeteer (via MCP)
    ↓
LangGraph ReAct executa:
    - Thought: "Preciso navegar para a URL"
    - Action: puppeteer_navigate
    - Observation: "Página carregada"
    - Thought: "Preciso extrair os campos"
    - Action: puppeteer_extract
    - Observation: "Dados extraídos"
    - Final Answer: JSON estruturado
    ↓
Resultado volta para process-message
    ↓
Dados estruturados salvos no banco via save_contact_data
```

## 6. Extensões Futuras

### Cache de Scraping
```sql
CREATE TABLE scraping_cache (
  url TEXT PRIMARY KEY,
  extracted_data JSONB,
  extracted_at TIMESTAMP,
  ttl_seconds INTEGER
);
```

### Retry Logic com Exponential Backoff
```typescript
async execute(input: WebScrapingInput): Promise<string> {
  return await retry(
    async () => {
      // scraping logic
    },
    {
      maxAttempts: 3,
      backoff: "exponential",
      onRetry: (error, attempt) => {
        logger.warn("Scraping retry", { attempt, error });
      },
    }
  );
}
```

### Rate Limiting por Domínio
```typescript
const rateLimiter = new Map<string, { count: number; resetAt: number }>();

async function checkRateLimit(url: string) {
  const domain = new URL(url).hostname;
  // ... implementar rate limit
}
```
