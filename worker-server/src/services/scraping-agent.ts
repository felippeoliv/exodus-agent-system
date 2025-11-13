import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { createMcpClient, closeMcpClient } from "./mcp-client.js";
import { log } from "../utils/logger.js";
import { browserMutex } from "../utils/mutex.js";
import { createLLMFromEnv, estimateCost } from "./llm-factory.js";
import { convertMcpToolsToLangChain } from "./mcp-adapter.js";

const SYSTEM_PROMPT = `Você é um agente especialista em web scraping usando Puppeteer.

Seu objetivo é executar tarefas de scraping de forma eficiente e retornar dados estruturados em JSON.

DIRETRIZES:
- Use as ferramentas do Puppeteer MCP disponíveis:
  • puppeteer_navigate - navegar para URLs
  • puppeteer_evaluate - executar JavaScript e extrair dados
  • puppeteer_click - clicar em elementos
  • puppeteer_hover - passar o mouse sobre elementos
  • puppeteer_screenshot - tirar screenshots (use encoded=true para base64)
- Comece SEMPRE com puppeteer_navigate para a URL desejada
- Seja resiliente a mudanças de layout (use múltiplos seletores alternativos)
- Extraia APENAS os dados solicitados
- Retorne JSON estruturado, nunca texto livre
- Se encontrar erro, tente alternativas antes de falhar

CONFIGURAÇÃO PUPPETEER (IMPORTANTE):
Estamos rodando em ambiente Docker headless. SEMPRE use estas launch options em puppeteer_navigate:
{
  "launchOptions": {
    "headless": true,
    "args": [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu"
    ]
  },
  "allowDangerous": true
}

Exemplo correto:
puppeteer_navigate({
  "url": "https://example.com",
  "launchOptions": {"headless": true, "args": ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]},
  "allowDangerous": true
})

FLUXO RECOMENDADO:
1. puppeteer_navigate para a URL inicial
2. puppeteer_evaluate para extrair dados ou verificar elementos
3. puppeteer_click se precisar interagir com a página
4. Repita os passos 2-3 conforme necessário
5. Retorne o JSON final com os dados coletados

FORMATO DE RESPOSTA:
Sempre retorne JSON no formato:
{
  "success": true,
  "data": { ... },
  "metadata": {
    "pages_visited": 1,
    "execution_time_ms": 12345
  }
}`;

export interface ScrapingTask {
  task: string;
  url?: string;
  timeout?: number;
}

export async function executeScraping(
  task: ScrapingTask
): Promise<Record<string, unknown>> {
  // Use mutex to ensure only ONE scraping runs at a time
  // This prevents browser instance conflicts
  return browserMutex.runExclusive(async () => {
    const startTime = Date.now();

    // Create fresh MCP client instance for this scraping (no singleton!)
    const { client: mcpClient, transport: mcpTransport, process: mcpProcess } =
      await createMcpClient();

    try {
      // 1. Converter MCP tools para LangChain
      const tools = await convertMcpToolsToLangChain(mcpClient);

      log.info("Starting scraping task with LangChain", {
        task: task.task,
        toolsAvailable: tools.length,
        provider: process.env.LLM_PROVIDER || "google",
        model: process.env.LLM_MODEL || "gemini-2.5-pro-exp-0827",
      });

      // 2. Criar LLM a partir de variáveis de ambiente
      const llm = createLLMFromEnv();

      // Bind tools ao LLM
      // @ts-ignore - bindTools exists on BaseChatModel but TS doesn't infer it correctly
      const llmWithTools = llm.bindTools ? llm.bindTools(tools) : llm.bind({ tools: tools });

      // 3. Construir mensagens
      const messages = [
        new SystemMessage(SYSTEM_PROMPT),
        new HumanMessage(
          `TAREFA: ${task.task}${task.url ? `\nURL INICIAL: ${task.url}` : ""}`
        ),
      ];

      // 4. Executar agent loop
      let iteration = 0;
      const MAX_ITERATIONS = 50;
      let currentMessages = [...messages];

      while (iteration < MAX_ITERATIONS) {
        iteration++;
        log.info(`Iteration ${iteration}/${MAX_ITERATIONS}`);

        // Invocar LLM
        const response = await llmWithTools.invoke(currentMessages);

        // Adicionar resposta às mensagens
        currentMessages.push(response);

        // Verificar se precisa executar tools
        const toolCalls = response.tool_calls || [];

        if (toolCalls.length === 0) {
          // Sem tool calls = resposta final
          const content = typeof response.content === 'string'
            ? response.content
            : JSON.stringify(response.content);

          try {
            // Tentar extrair JSON da resposta
            let jsonText = content.trim();

            // Remove blocos markdown se existirem
            const codeBlockMatch = jsonText.match(
              /```(?:json)?\s*([\s\S]*?)\s*```/
            );
            if (codeBlockMatch) {
              jsonText = codeBlockMatch[1].trim();
            }

            // Tenta encontrar o primeiro { e último } balanceados
            const firstBrace = jsonText.indexOf("{");
            if (firstBrace === -1) {
              throw new Error("No JSON object found in response");
            }

            let braceCount = 0;
            let lastBrace = -1;
            let inString = false;
            let escapeNext = false;

            for (let i = firstBrace; i < jsonText.length; i++) {
              const char = jsonText[i];

              if (escapeNext) {
                escapeNext = false;
                continue;
              }

              if (char === "\\") {
                escapeNext = true;
                continue;
              }

              if (char === '"' || char === "'" || char === "`") {
                inString = !inString;
                continue;
              }

              if (!inString) {
                if (char === "{") {
                  braceCount++;
                } else if (char === "}") {
                  braceCount--;
                  if (braceCount === 0) {
                    lastBrace = i;
                    break;
                  }
                }
              }
            }

            if (lastBrace === -1) {
              throw new Error("Unbalanced braces in JSON");
            }

            jsonText = jsonText.substring(firstBrace, lastBrace + 1);

            const result = JSON.parse(jsonText);
            result.metadata = {
              ...result.metadata,
              execution_time_ms: Date.now() - startTime,
              iterations: iteration,
              llm_provider: process.env.LLM_PROVIDER || "google",
              llm_model: process.env.LLM_MODEL || "gemini-2.5-pro-exp-0827",
            };

            log.success("Scraping completed", {
              iterations: iteration,
              execution_time_ms: Date.now() - startTime,
            });

            // Close MCP client to release browser instance
            await closeMcpClient(mcpClient, mcpTransport, mcpProcess);

            return result;
          } catch (e) {
            log.error("Failed to parse response as JSON", {
              error: (e as Error).message,
              response_preview: content.substring(0, 500),
              response_length: content.length,
            });
            throw new Error(
              `Response is not valid JSON: ${(e as Error).message}`
            );
          }
        }

        // Executar tool calls
        log.info(`Executing ${toolCalls.length} tool calls`);

        for (const toolCall of toolCalls) {
          const tool = tools.find((t) => t.name === toolCall.name);
          if (!tool) {
            log.error(`Tool not found: ${toolCall.name}`);
            continue;
          }

          try {
            const result = await tool.func(toolCall.args);

            // Adicionar resultado às mensagens
            currentMessages.push({
              role: "tool",
              content: result,
              tool_call_id: toolCall.id,
            } as any);
          } catch (error) {
            log.error(`Tool ${toolCall.name} failed`, {
              error: (error as Error).message,
            });

            currentMessages.push({
              role: "tool",
              content: JSON.stringify({ error: String(error) }),
              tool_call_id: toolCall.id,
            } as any);
          }
        }
      }

      throw new Error(
        `Max iterations (${MAX_ITERATIONS}) reached without completion`
      );
    } catch (error) {
      // Always close MCP client on error
      await closeMcpClient(mcpClient, mcpTransport, mcpProcess);
      throw error;
    } finally {
      // Ensure cleanup even on success
      await closeMcpClient(mcpClient, mcpTransport, mcpProcess);
    }
  });
}

/**
 * Log custos estimados para monitoramento
 */
export function logEstimatedCosts(
  inputTokens: number,
  outputTokens: number
): void {
  const provider = (process.env.LLM_PROVIDER || "google") as any;
  const model =
    process.env.LLM_MODEL || "gemini-2.5-pro-exp-0827";

  const costs = estimateCost(provider, model);

  const estimatedCost =
    (inputTokens / 1_000_000) * costs.inputCostPer1M +
    (outputTokens / 1_000_000) * costs.outputCostPer1M;

  log.info("Estimated cost for this request", {
    provider,
    model,
    inputTokens,
    outputTokens,
    estimatedCostUSD: estimatedCost.toFixed(4),
  });
}
