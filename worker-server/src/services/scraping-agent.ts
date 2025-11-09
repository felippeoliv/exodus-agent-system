import Anthropic from "@anthropic-ai/sdk";
import { createMcpClient, closeMcpClient } from "./mcp-client.js";
import { log } from "../utils/logger.js";
import { browserMutex } from "../utils/mutex.js";
import { tokenRateLimiter } from "./token-rate-limiter.js";

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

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
    const { client: mcpClient, transport: mcpTransport, process: mcpProcess } = await createMcpClient();

    try {

    // Buscar ferramentas disponíveis do MCP
    const toolsResponse = await mcpClient.listTools();
    const tools: Anthropic.Tool[] = toolsResponse.tools.map((tool) => ({
      name: tool.name,
      description: tool.description || "",
      input_schema: tool.inputSchema as Anthropic.Tool.InputSchema,
    }));

    log.info("Starting scraping task", {
      task: task.task,
      toolsAvailable: tools.length,
    });

    // Construir mensagem inicial
    const messages: Anthropic.Messages.MessageParam[] = [
      {
        role: "user",
        content: `TAREFA: ${task.task}${task.url ? `\nURL INICIAL: ${task.url}` : ""}`,
      },
    ];

    let iteration = 0;
    const MAX_ITERATIONS = 50; // Increased for complex scraping tasks

    while (iteration < MAX_ITERATIONS) {
      iteration++;

      log.info(`Iteration ${iteration}/${MAX_ITERATIONS}`);

      try {
        // Check token rate limit before making API call
        // Estimate: ~2000 tokens input + ~2000 tokens output = 4000 tokens per iteration
        const waitedMs = await tokenRateLimiter.checkAndWait(4000);
        if (waitedMs > 0) {
          log.info("Resumed after rate limit wait", {
            waited_seconds: (waitedMs / 1000).toFixed(1),
          });
        }

        // Chamar Claude com as ferramentas disponíveis
        const response = await anthropic.messages.create({
          model: "claude-sonnet-4-5-20250929",
          max_tokens: 4096,
          system: SYSTEM_PROMPT,
          tools,
          messages,
        });

        // Record actual token usage from response
        tokenRateLimiter.recordTokenUsage(
          response.usage.input_tokens,
          response.usage.output_tokens
        );

        log.info(`Claude response`, {
          iteration,
          stop_reason: response.stop_reason,
          content_blocks: response.content.length,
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
            // Tentar extrair JSON do texto (procura por blocos de código JSON primeiro)
            let jsonText = textContent.text.trim();

            // Remove blocos markdown se existirem
            const codeBlockMatch = jsonText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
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
            };
            log.success("Scraping completed", {
              iterations: iteration,
              execution_time_ms: Date.now() - startTime,
            });

            // Close MCP client to release browser instance
            await closeMcpClient(mcpClient, mcpTransport, mcpProcess);

            return result;
          } catch (e) {
            log.error("Failed to parse Claude response as JSON", {
              error: (e as Error).message,
              response_preview: textContent.text.substring(0, 500),
              response_length: textContent.text.length,
            });
            throw new Error(`Claude response is not valid JSON: ${(e as Error).message}`);
          }
        }

        // Se não tem conteúdo de texto, erro
        throw new Error("Claude response has no text content");
      }

      // Se Claude quer usar ferramentas
      if (response.stop_reason === "tool_use") {
        const toolResults: Anthropic.Messages.ToolResultBlockParam[] = [];

        for (const block of response.content) {
          if (block.type === "tool_use") {
            log.info(`Calling tool: ${block.name}`, { input: block.input });

            try {
              // Chamar ferramenta via MCP
              const result = await mcpClient.callTool({
                name: block.name,
                arguments: block.input as Record<string, unknown>,
              });

              log.success(`Tool ${block.name} executed`, {
                hasContent: !!result.content,
              });

              toolResults.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: JSON.stringify(result.content),
              });
            } catch (error) {
              log.error(`Tool ${block.name} failed`, {
                error: (error as Error).message,
              });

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
      } else {
        // Stop reason inesperado
        log.warn("Unexpected stop reason", {
          stop_reason: response.stop_reason,
        });
        throw new Error(`Unexpected stop reason: ${response.stop_reason}`);
      }
    } catch (error) {
      log.error("Error in scraping iteration", {
        iteration,
        error: (error as Error).message,
      });
      throw error;
    }
  }

      throw new Error(`Max iterations (${MAX_ITERATIONS}) reached without completion`);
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
