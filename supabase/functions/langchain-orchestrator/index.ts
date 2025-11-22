// =============================================================================
// LANGCHAIN ORCHESTRATOR - Substitui n8n para execução de agents
// =============================================================================
// Carrega configuração do banco (tabela prompts) e executa LangChain agent
// com tools universais, memory PostgreSQL, e output estruturado.

// deno-lint-ignore-file no-import-prefix no-explicit-any

import { serve } from "std/http/server.ts";
import { ChatOpenAI } from "npm:@langchain/openai@0.3.14";
import { ChatAnthropic } from "npm:@langchain/anthropic@0.3.12";
import { ChatGroq } from "npm:@langchain/groq@0.1.2";
import { ChatGoogleGenerativeAI } from "npm:@langchain/google-genai@0.1.5";
import { createReactAgent } from "npm:@langchain/langgraph@0.2.45/prebuilt";
import { PostgresSaver } from "npm:@langchain/langgraph-checkpoint-postgres@0.0.1";
import { tool } from "npm:@langchain/core@0.3.13/tools";
import { BaseChatModel } from "npm:@langchain/core@0.3.13/language_models/chat_models";
import { z } from "npm:zod@3.24.1";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";

// =============================================================================
// TYPES
// =============================================================================

interface OrchestratorRequest {
  message: {
    type: "audio" | "text" | "image";
    text: string;
    url?: string;
  };
  contact: {
    id: string;
    name: string;
    phone: string;
    email?: string;
  };
  agent: {
    id: string;
    name: string;
  };
  session: {
    id: string;
    status: string;
  };
  deal?: {
    id: string;
  };
  business_id: string;
  integration_id: string;
}

interface PromptConfig {
  id: string;
  agent_id: string;
  provider: string;
  model: string;
  temperature: number;
  top_p: number;
  max_tokens: number;
  frequency_penalty: number;
  presence_penalty: number;
  provider_fallback?: string;
  model_fallback?: string;
  content: string; // system prompt
  enabled_tools: string[];
  tool_config: Record<string, unknown>;
  output_format: Record<string, unknown>;
  memory_type: string;
  memory_window: number;
  memory_config: Record<string, unknown>;
}

// =============================================================================
// TOOL REGISTRY - Universal tools disponíveis
// =============================================================================

const TOOL_DEFINITIONS: Record<
  string,
  {
    description: string;
    schema: z.ZodObject<any>;
    endpoint: string;
  }
> = {
  save_contact_data: {
    description: "Salva dados estruturados do contato (consulta, ticket, etc)",
    schema: z.object({
      data_type: z.string().describe(
        "Tipo de dado (consultation, ticket, etc)",
      ),
      data: z.record(z.any()).describe("Dados a serem salvos"),
    }),
    endpoint: "/functions/v1/save-contact-data",
  },

  add_contact_tag: {
    description: "Adiciona uma tag ao contato",
    schema: z.object({
      tag_name: z.string().describe("Nome da tag"),
    }),
    endpoint: "/functions/v1/add-contact-tag",
  },

  update_deal: {
    description: "Atualiza informações do deal/oportunidade",
    schema: z.object({
      qualification_status: z.enum(["qualified", "unqualified", "pending"])
        .nullable()
        .describe("Status de qualificação"),
      qualification_summary: z.string().nullable().describe(
        "Resumo da qualificação",
      ),
      metadata: z.record(z.any()).nullable().describe("Metadados adicionais"),
    }),
    endpoint: "/functions/v1/update-deal",
  },

  end_session: {
    description: "Encerra a sessão de chat atual",
    schema: z.object({}),
    endpoint: "/functions/v1/end-session",
  },

  start_journey: {
    description: "Inicia uma journey (sequência automatizada) para o contato",
    schema: z.object({
      journey_id: z.string().describe("ID da journey a ser iniciada"),
      scheduled_start_date: z.string().nullable().describe(
        "Data de início agendada (ISO timestamp) - opcional",
      ),
    }),
    endpoint: "/functions/v1/start-journey",
  },

  http_request: {
    description: "Faz requisição HTTP externa genérica",
    schema: z.object({
      url: z.string().url().describe("URL de destino"),
      method: z.enum(["GET", "POST", "PUT", "DELETE"]).nullable().describe(
        "Método HTTP (padrão: GET)",
      ),
      headers: z.record(z.string()).nullable().describe("Headers HTTP"),
      body: z.any().nullable().describe("Body da requisição"),
    }),
    endpoint: "/functions/v1/http-request",
  },

  // DISABLED: web_scraper - não está pronto ainda
  // web_scraper: {
  //   description: "Faz scraping de uma URL para obter informações",
  //   schema: z.object({
  //     url: z.string().url().describe("URL a ser processada"),
  //   }),
  //   endpoint: "/functions/v1/web-scraping",
  // },
};

// =============================================================================
// HELPERS
// =============================================================================

/**
 * Quebra uma mensagem longa em partes menores
 * Tenta quebrar em parágrafos ou sentenças para melhor legibilidade
 */
function splitMessage(text: string, maxLength = 4000): string[] {
  if (!text || text.length <= maxLength) {
    return [text];
  }

  const parts: string[] = [];
  const paragraphs = text.split(/\n\n+/); // Quebra por parágrafos

  let currentPart = "";

  for (const paragraph of paragraphs) {
    // Se o parágrafo sozinho é maior que maxLength, quebra por sentenças
    if (paragraph.length > maxLength) {
      const sentences = paragraph.split(/(?<=[.!?])\s+/);

      for (const sentence of sentences) {
        if ((currentPart + sentence).length > maxLength) {
          if (currentPart) {
            parts.push(currentPart.trim());
            currentPart = "";
          }
          // Se uma sentença é maior que maxLength, quebra forçadamente
          if (sentence.length > maxLength) {
            for (let i = 0; i < sentence.length; i += maxLength) {
              parts.push(sentence.slice(i, i + maxLength).trim());
            }
          } else {
            currentPart = sentence;
          }
        } else {
          currentPart += (currentPart ? " " : "") + sentence;
        }
      }
    } else {
      // Parágrafo normal
      if ((currentPart + "\n\n" + paragraph).length > maxLength) {
        if (currentPart) {
          parts.push(currentPart.trim());
        }
        currentPart = paragraph;
      } else {
        currentPart += (currentPart ? "\n\n" : "") + paragraph;
      }
    }
  }

  if (currentPart) {
    parts.push(currentPart.trim());
  }

  return parts.filter((p) => p.length > 0);
}

async function loadAgentConfig(
  agentId: string,
): Promise<PromptConfig | null> {
  const { data, error } = await supabase
    .from("prompts")
    .select("*")
    .eq("agent_id", agentId)
    .eq("status", "active")
    .order("prompt_version", { ascending: false })
    .limit(1)
    .single();

  if (error || !data) {
    logger.error("Failed to load agent config", { agentId, error });
    return null;
  }

  return data as PromptConfig;
}

function createLLM(config: PromptConfig): BaseChatModel {
  const baseConfig = {
    model: config.model,
    temperature: config.temperature,
    maxCompletionTokens: config.max_tokens,
    topP: config.top_p,
    frequencyPenalty: config.frequency_penalty,
    presencePenalty: config.presence_penalty,
  };

  switch (config.provider) {
    case "openai":
      return new ChatOpenAI({
        ...baseConfig,
        apiKey: Deno.env.get("OPENAI_API_KEY"),
      }) as unknown as BaseChatModel;

    case "anthropic":
      return new ChatAnthropic({
        ...baseConfig,
        apiKey: Deno.env.get("ANTHROPIC_API_KEY"),
      }) as unknown as BaseChatModel;

    case "groq":
      return new ChatGroq({
        ...baseConfig,
        apiKey: Deno.env.get("GROQ_API_KEY"),
      }) as unknown as BaseChatModel;

    case "google":
      return new ChatGoogleGenerativeAI({
        ...baseConfig,
        apiKey: Deno.env.get("GOOGLE_API_KEY"),
      }) as unknown as BaseChatModel;

    default:
      throw new Error(`Unknown provider: ${config.provider}`);
  }
}

function createTools(
  enabledTools: string[],
  supabaseUrl: string,
  serviceKey: string,
  context: {
    contactId: string;
    agentId: string;
    sessionId: string;
    businessId: string;
    dealId?: string;
  },
) {
  if (!enabledTools || !Array.isArray(enabledTools)) {
    logger.warn("No enabled tools provided or invalid format", {
      data: { enabledTools },
    });
    return [];
  }

  return enabledTools
    .map((toolName) => {
      const toolDef = TOOL_DEFINITIONS[toolName];
      if (!toolDef) {
        logger.warn("Unknown tool requested", { data: { toolName } });
        return null;
      }

      // Usa o helper tool() do LangChain
      return tool(
        async (input: Record<string, any>) => {
          // Injeta IDs do contexto automaticamente
          const payload = {
            ...input,
            contact_id: context.contactId,
            agent_id: context.agentId,
            session_id: context.sessionId,
            business_id: context.businessId,
            deal_id: context.dealId,
          };

          logger.info(`Calling tool: ${toolName}`, { data: { payload } });

          const response = await fetch(`${supabaseUrl}${toolDef.endpoint}`, {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${serviceKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          });

          const result = await response.json();

          if (!response.ok) {
            logger.error(`Tool ${toolName} failed`, { data: { result } });
            throw new Error(result.error || `Tool ${toolName} failed`);
          }

          logger.success(`Tool ${toolName} executed`, { data: { result } });
          return JSON.stringify(result);
        },
        {
          name: toolName,
          description: toolDef.description,
          schema: toolDef.schema,
        },
      );
    })
    .filter((t) => t !== null);
}

// =============================================================================
// MAIN HANDLER
// =============================================================================

serve(async (req) => {
  const start = performance.now();

  try {
    // CORS
    if (req.method === "OPTIONS") {
      return new Response("ok", {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers":
            "authorization, x-client-info, apikey, content-type",
        },
      });
    }

    const payload: OrchestratorRequest = await req.json();

    logger.info("LangChain orchestrator invoked", {
      agentId: payload.agent.id,
      data: {
        contactId: payload.contact.id,
        messageType: payload.message.type,
      },
    });

    // 1. Load agent config
    const config = await loadAgentConfig(payload.agent.id);
    if (!config) {
      throw new Error(`No active config found for agent ${payload.agent.id}`);
    }

    logger.info("Agent config loaded", {
      agentId: payload.agent.id,
      data: {
        provider: config.provider,
        model: config.model,
        tools: config.enabled_tools,
      },
    });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // 2. Create LLM
    const llm = createLLM(config);

    // 3. Create Checkpointer (Memory)
    const checkpointer = PostgresSaver.fromConnString(
      Deno.env.get("POSTGRES_CONNECTION_STRING")!,
    );

    // Setup checkpointer (primeira vez que usa)
    try {
      await checkpointer.setup();
    } catch (error) {
      // Ignora erro se tabelas já existirem
      logger.debug("Checkpointer already initialized", { error });
    }

    // 4. Create Tools
    const tools = createTools(
      config.enabled_tools,
      supabaseUrl,
      serviceKey,
      {
        contactId: payload.contact.id,
        agentId: payload.agent.id,
        sessionId: payload.session.id,
        businessId: payload.business_id,
        dealId: payload.deal?.id,
      },
    );

    logger.info("Tools created", { data: { count: tools.length } });

    // 5. Create Agent com checkpointer
    const agent = createReactAgent({
      llm,
      tools,
      checkpointSaver: checkpointer,
      messageModifier: config.content, // system prompt
    });

    // 6. Invoke Agent com thread_id para persistência
    const agentConfig = {
      configurable: {
        thread_id: payload.session.id, // Usa session.id como thread_id
      },
    };

    logger.info("Invoking agent", {
      sessionId: payload.session.id,
      data: { threadId: payload.session.id },
    });

    // ✅ Buscar credenciais da integração para mostrar "escrevendo..."
    const { data: integration } = await supabase
      .from("integrations")
      .select("credentials, service")
      .eq("id", payload.integration_id)
      .single();

    // ✅ Mostrar "escrevendo..." antes do agent pensar (fire-and-forget)
    if (
      integration?.credentials?.url && integration?.credentials?.token &&
      integration.service === "uazapi"
    ) {
      fetch(`${integration.credentials.url}/message/presence`, {
        method: "POST",
        headers: {
          "token": integration.credentials.token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: payload.contact.phone,
          presence: "composing",
        }),
      }).catch(() => {}); // Ignora erro
      logger.debug("Presence 'composing' sent", {
        sessionId: payload.session.id,
      });
    }

    const result = await agent.invoke(
      {
        messages: [{ role: "user", content: payload.message.text }],
      },
      agentConfig,
    );

    const aiResponse = result.messages[result.messages.length - 1].content;

    // ✅ Parar "escrevendo..." após agent terminar (fire-and-forget)
    if (
      integration?.credentials?.url && integration?.credentials?.token &&
      integration.service === "uazapi"
    ) {
      fetch(`${integration.credentials.url}/message/presence`, {
        method: "POST",
        headers: {
          "token": integration.credentials.token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: payload.contact.phone,
          presence: "paused",
        }),
      }).catch(() => {}); // Ignora erro
      logger.debug("Presence 'paused' sent", {
        sessionId: payload.session.id,
      });
    }

    logger.success("Agent execution complete", {
      sessionId: payload.session.id,
      data: { responseLength: (aiResponse as string).length },
    });

    // 8. Quebrar mensagem se necessário
    const splitResponse = splitMessage(aiResponse as string, 4000);

    logger.info("Message split complete", {
      sessionId: payload.session.id,
      data: {
        originalLength: (aiResponse as string).length,
        parts: splitResponse.length,
      },
    });

    // 9. Send to prepare-message usando supabase.functions.invoke
    const { data: _prepareData, error: prepareError } = await supabase.functions
      .invoke("prepare-message", {
        body: {
          response: {
            fullResponse: aiResponse,
            responseMode: "text",
            splitResponse: splitResponse,
          },
          ...payload,
        },
      });

    if (prepareError) {
      throw new Error(`prepare-message failed: ${prepareError.message}`);
    }

    const elapsed = Math.round(performance.now() - start);

    logger.success("Message prepared and sent", {
      sessionId: payload.session.id,
      durationMs: elapsed,
    });

    return new Response(
      JSON.stringify({
        success: true,
        elapsed_ms: elapsed,
        response_preview: (aiResponse as string).substring(0, 100),
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;

    logger.error("Orchestrator failed", { error: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
        stack: errorStack,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});
