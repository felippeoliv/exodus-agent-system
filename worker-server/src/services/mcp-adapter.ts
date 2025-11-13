import { DynamicStructuredTool } from "@langchain/core/tools";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { z } from "zod";
import { log } from "../utils/logger.js";

/**
 * Converte JSON Schema para Zod Schema (simplificado)
 * Suporta apenas tipos básicos usados pelo MCP Puppeteer
 */
function jsonSchemaToZod(schema: any): z.ZodTypeAny {
  if (!schema || typeof schema !== "object") {
    return z.any();
  }

  // Se tem tipo definido
  if (schema.type === "object" && schema.properties) {
    const shape: Record<string, z.ZodTypeAny> = {};

    for (const [key, value] of Object.entries(schema.properties)) {
      const propSchema = value as any;

      if (propSchema.type === "string") {
        shape[key] = z.string().describe(propSchema.description || "");
      } else if (propSchema.type === "number") {
        shape[key] = z.number().describe(propSchema.description || "");
      } else if (propSchema.type === "boolean") {
        shape[key] = z.boolean().describe(propSchema.description || "");
      } else if (propSchema.type === "array") {
        shape[key] = z.array(z.any()).describe(propSchema.description || "");
      } else if (propSchema.type === "object") {
        shape[key] = jsonSchemaToZod(propSchema);
      } else {
        shape[key] = z.any().describe(propSchema.description || "");
      }

      // Tornar opcional se não estiver em required
      if (!schema.required || !schema.required.includes(key)) {
        shape[key] = shape[key].optional();
      }
    }

    return z.object(shape);
  }

  return z.any();
}

/**
 * Converte MCP tools para LangChain DynamicStructuredTools
 *
 * Isso permite usar ferramentas MCP (como Puppeteer) com qualquer
 * modelo LLM suportado pelo LangChain (Claude, Gemini, GPT, etc)
 */
export async function convertMcpToolsToLangChain(
  mcpClient: Client
): Promise<DynamicStructuredTool[]> {
  try {
    // Buscar ferramentas disponíveis do MCP
    const toolsResponse = await mcpClient.listTools();

    log.info("Converting MCP tools to LangChain", {
      toolCount: toolsResponse.tools.length,
      tools: toolsResponse.tools.map((t) => t.name),
    });

    // Converter cada MCP tool para LangChain tool
    const langchainTools = toolsResponse.tools.map((mcpTool) => {
      // Converter JSON Schema para Zod Schema
      const zodSchema = jsonSchemaToZod(mcpTool.inputSchema) as any;

      return new DynamicStructuredTool({
        name: mcpTool.name,
        description: mcpTool.description || `Execute ${mcpTool.name}`,
        schema: zodSchema,

        // Função que executa a tool via MCP
        func: async (input: Record<string, unknown>) => {
          try {
            log.info(`Executing MCP tool: ${mcpTool.name}`, { input });

            // Chamar ferramenta via MCP
            const result = await mcpClient.callTool({
              name: mcpTool.name,
              arguments: input,
            });

            log.success(`MCP tool ${mcpTool.name} executed successfully`, {
              hasContent: !!result.content,
            });

            // LangChain espera string como retorno
            return JSON.stringify(result.content);
          } catch (error) {
            log.error(`MCP tool ${mcpTool.name} failed`, {
              error: (error as Error).message,
            });

            // Retornar erro como JSON para o LLM processar
            return JSON.stringify({
              error: (error as Error).message,
              tool: mcpTool.name,
            });
          }
        },
      });
    });

    return langchainTools;
  } catch (error) {
    log.error("Failed to convert MCP tools to LangChain", {
      error: (error as Error).message,
    });
    throw error;
  }
}
