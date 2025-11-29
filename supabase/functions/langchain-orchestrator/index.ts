// =============================================================================
// LANGCHAIN ORCHESTRATOR - Execução de agents com tools diretas
// =============================================================================
// Carrega configuração do banco (tabela prompts) e executa LangChain agent
// com tools universais incluindo send_message para envio direto de mensagens.
// O agent controla QUANDO e O QUE enviar, tornando conversas mais naturais.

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
import { saveToChatHistory } from "../_shared/chat-history.ts";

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
    business_id: string;
  };
  agent: {
    id: string;
    name: string;
    message_delay?: number;
    voice_enabled?: boolean;
    voice_id?: string;
    voice_settings?: {
      style: number;
      stability: number;
      similarity_boost: number;
      use_speaker_boost: boolean;
    };
  };
  session: {
    id: string;
    status: string;
  };
  deal?: {
    id: string;
  };
  platform: {
    service: string;
    credentials: Record<string, string>;
  };
  allIntegrations?: Array<{
    service: string;
    provider_type: string;
    credentials: Record<string, string>;
  }>;
  business_id: string;
  integration_id: string;
}

// Contexto compartilhado entre tools durante execução
interface ToolExecutionContext {
  contactId: string;
  contactPhone: string;
  agentId: string;
  sessionId: string;
  businessId: string;
  integrationId: string;
  dealId?: string;
  platform: {
    service: string;
    credentials: Record<string, string>;
  };
  agent: OrchestratorRequest["agent"];
  allIntegrations?: OrchestratorRequest["allIntegrations"];
  // Estado mutável durante execução
  messagesSent: number;
  isTyping: boolean;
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
// CONSTANTS
// =============================================================================

const MAX_MESSAGES_PER_TURN = 10;
const DEFAULT_MESSAGE_DELAY_MS = 1000;

// =============================================================================
// TYPING INDICATOR HELPERS
// =============================================================================

async function setTypingIndicator(
  ctx: ToolExecutionContext,
  presence: "composing" | "paused",
): Promise<void> {
  try {
    if (ctx.platform.service !== "uazapi") return;

    const { url, token } = ctx.platform.credentials;
    if (!url || !token) return;

    // Remove '+' do início do número
    const cleanNumber = ctx.contactPhone.replace(/^\+/, "");

    await fetch(`${url}/message/presence`, {
      method: "POST",
      headers: {
        token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        number: cleanNumber,
        presence,
      }),
    });

    ctx.isTyping = presence === "composing";

    logger.debug(`Typing indicator set to ${presence}`, {
      sessionId: ctx.sessionId,
    });
  } catch {
    // Ignora erros de typing indicator
  }
}

// =============================================================================
// TTS HELPER (ElevenLabs)
// =============================================================================

async function generateAudio(
  text: string,
  ctx: ToolExecutionContext,
): Promise<string | null> {
  try {
    // Busca integração ElevenLabs
    const elevenLabsIntegration = ctx.allIntegrations?.find(
      (i) => i.service === "elevenlabs" && i.provider_type === "tts",
    );

    if (!elevenLabsIntegration?.credentials?.api_key) {
      logger.warn("ElevenLabs API key not found", { sessionId: ctx.sessionId });
      return null;
    }

    const apiKey = elevenLabsIntegration.credentials.api_key;
    const voiceId = ctx.agent.voice_id || "kxr8w20Sxqozo3CRStJZ";
    const voiceSettings = ctx.agent.voice_settings || {
      stability: 0.35,
      similarity_boost: 0.9,
      style: 0.5,
      use_speaker_boost: true,
    };

    logger.debug("Generating audio with ElevenLabs", {
      sessionId: ctx.sessionId,
      data: { voiceId, textLength: text.length },
    });

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: voiceSettings,
          output_format: "mp3_44100_128",
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      logger.error("ElevenLabs API failed", {
        sessionId: ctx.sessionId,
        error: errorText,
      });
      return null;
    }

    const audioBlob = await response.blob();

    // Upload para Cloudinary
    const timestamp = Math.floor(Date.now() / 1000);
    const fileName = `${timestamp}_${ctx.sessionId}_ptt_agent`;

    const formData = new FormData();
    formData.append("file", audioBlob, `${fileName}.mp3`);
    formData.append("upload_preset", "nofb6egy");
    formData.append("public_id", fileName);

    const cloudinaryResponse = await fetch(
      "https://api.cloudinary.com/v1_1/dv0nyhmmu/video/upload",
      { method: "POST", body: formData },
    );

    if (!cloudinaryResponse.ok) {
      logger.error("Cloudinary upload failed", { sessionId: ctx.sessionId });
      return null;
    }

    const cloudinaryData = await cloudinaryResponse.json();

    logger.success("Audio generated and uploaded", {
      sessionId: ctx.sessionId,
      data: { url: cloudinaryData.secure_url },
    });

    return cloudinaryData.secure_url;
  } catch (error) {
    logger.error("Audio generation failed", {
      sessionId: ctx.sessionId,
      error,
    });
    return null;
  }
}

// =============================================================================
// SEND MESSAGE HELPER (Direct to WhatsApp)
// =============================================================================

async function sendToWhatsApp(
  ctx: ToolExecutionContext,
  text: string,
  type: "text" | "audio" = "text",
  audioUrl?: string,
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const { service, credentials } = ctx.platform;
    const phone = ctx.contactPhone;

    let result: any;

    if (service === "uazapi") {
      const baseUrl = credentials.url || "https://free.uazapi.com";

      if (type === "audio" && audioUrl) {
        // Envia áudio
        const response = await fetch(`${baseUrl}/send/media`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            token: credentials.token,
          },
          body: JSON.stringify({
            number: phone.replace(/^\+/, ""),
            type: "audio",
            file: audioUrl,
          }),
        });
        result = await response.json();
      } else {
        // Envia texto
        const response = await fetch(`${baseUrl}/send/text`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            token: credentials.token,
          },
          body: JSON.stringify({
            number: phone.replace(/^\+/, ""),
            text,
          }),
        });
        result = await response.json();
      }
    } else {
      // TODO: Suporte para Z-API e Evolution
      throw new Error(`Platform ${service} not yet supported for direct send`);
    }

    const messageId = result?.key?.id || result?.id || result?.messageId;

    // Salva no banco de dados
    const { error: dbError } = await supabase.from("messages").insert({
      session_id: ctx.sessionId,
      business_id: ctx.businessId,
      contact_id: ctx.contactId,
      agent_id: ctx.agentId,
      integration_id: ctx.integrationId,
      direction: "outgoing",
      type: type === "audio" ? "audio" : "text",
      content: text,
      media_url: audioUrl || null,
      platform: service,
      platform_message_id: messageId,
      was_transcribed: false,
      was_analyzed: false,
      audio_generated: type === "audio",
      is_split: false,
      metadata: { source: "agent_tool" },
    });

    if (dbError) {
      logger.warn("Failed to save message to DB", {
        sessionId: ctx.sessionId,
        error: dbError.message,
      });
    }

    // Salva na memória do agent (chat_histories)
    await saveToChatHistory({
      session_id: ctx.sessionId,
      business_id: ctx.businessId,
      contact_id: ctx.contactId,
      agent_id: ctx.agentId,
      integration_id: ctx.integrationId,
      direction: "outgoing",
      content: text,
      metadata: { source: "agent_tool", type },
    });

    return { success: true, messageId };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    logger.error("Failed to send message to WhatsApp", {
      sessionId: ctx.sessionId,
      error: errorMsg,
    });
    return { success: false, error: errorMsg };
  }
}

// =============================================================================
// TOOL REGISTRY - Universal tools disponíveis
// =============================================================================

// Tools que fazem chamadas HTTP para Edge Functions
const REMOTE_TOOL_DEFINITIONS: Record<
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
    description:
      "Encerra a sessão de chat atual. Use quando a conversa chegou ao fim natural ou o usuário se despediu.",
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
};

// Schema para send_message tool (executada localmente, não via HTTP)
const SEND_MESSAGE_SCHEMA = z.object({
  text: z.string().describe(
    "Texto da mensagem a enviar para o usuário",
  ),
  type: z.enum(["text", "audio"]).optional().describe(
    "Tipo da mensagem: 'text' (padrão) ou 'audio' (mensagem de voz). Só use 'audio' se voice_enabled estiver ativo.",
  ),
});

// =============================================================================
// HELPERS
// =============================================================================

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
  ctx: ToolExecutionContext,
) {
  const tools: any[] = [];

  // 1. SEND_MESSAGE TOOL - Sempre disponível (é a tool principal)
  const sendMessageTool = tool(
    async (input: { text: string; type?: "text" | "audio" }) => {
      const { text, type = "text" } = input;

      // Rate limit check
      if (ctx.messagesSent >= MAX_MESSAGES_PER_TURN) {
        logger.warn("Rate limit reached", {
          sessionId: ctx.sessionId,
          data: { messagesSent: ctx.messagesSent, max: MAX_MESSAGES_PER_TURN },
        });
        return JSON.stringify({
          success: false,
          error:
            `Limite de ${MAX_MESSAGES_PER_TURN} mensagens por turno atingido`,
        });
      }

      // Delay entre mensagens (exceto na primeira)
      if (ctx.messagesSent > 0) {
        const delay = ctx.agent.message_delay ?? DEFAULT_MESSAGE_DELAY_MS;
        await new Promise((resolve) => setTimeout(resolve, delay * 1000));
      }

      // Valida voice_enabled para áudio
      const finalType = type === "audio" && ctx.agent.voice_enabled
        ? "audio"
        : "text";

      let audioUrl: string | undefined;

      // Gera áudio se necessário
      if (finalType === "audio") {
        const generatedUrl = await generateAudio(text, ctx);
        if (generatedUrl) {
          audioUrl = generatedUrl;
        } else {
          // Fallback para texto se TTS falhar
          logger.warn("TTS failed, falling back to text", {
            sessionId: ctx.sessionId,
          });
        }
      }

      // Envia mensagem
      const result = await sendToWhatsApp(
        ctx,
        text,
        audioUrl ? "audio" : "text",
        audioUrl,
      );

      if (result.success) {
        ctx.messagesSent++;
        logger.success("Message sent via tool", {
          sessionId: ctx.sessionId,
          data: {
            messageNumber: ctx.messagesSent,
            type: audioUrl ? "audio" : "text",
            textLength: text.length,
          },
        });
      }

      return JSON.stringify(result);
    },
    {
      name: "send_message",
      description:
        `Envia uma mensagem para o usuário no WhatsApp. Use esta tool para TODA comunicação com o usuário.
Você pode chamar múltiplas vezes para enviar mensagens em sequência (conversacional).
Mensagens curtas (1-3 frases) são mais naturais.${
          ctx.agent.voice_enabled
            ? " Você pode usar type='audio' para enviar mensagens de voz."
            : ""
        }`,
      schema: SEND_MESSAGE_SCHEMA,
    },
  );
  tools.push(sendMessageTool);

  // 2. REMOTE TOOLS - Tools que chamam Edge Functions
  if (enabledTools && Array.isArray(enabledTools)) {
    for (const toolName of enabledTools) {
      // Skip send_message se estiver na lista (já adicionamos acima)
      if (toolName === "send_message") continue;

      const toolDef = REMOTE_TOOL_DEFINITIONS[toolName];
      if (!toolDef) {
        logger.warn("Unknown tool requested", { data: { toolName } });
        continue;
      }

      const remoteTool = tool(
        async (input: Record<string, any>) => {
          // Injeta IDs do contexto automaticamente
          const payload = {
            ...input,
            contact_id: ctx.contactId,
            agent_id: ctx.agentId,
            session_id: ctx.sessionId,
            business_id: ctx.businessId,
            deal_id: ctx.dealId,
          };

          logger.info(`Calling tool: ${toolName}`, { data: { payload } });

          const response = await fetch(`${supabaseUrl}${toolDef.endpoint}`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${serviceKey}`,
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

      tools.push(remoteTool);
    }
  }

  logger.info("Tools created", {
    sessionId: ctx.sessionId,
    data: { count: tools.length, names: tools.map((t) => t.name) },
  });

  return tools;
}

// =============================================================================
// MAIN HANDLER
// =============================================================================

serve(async (req) => {
  const start = performance.now();

  // Contexto será usado pelas tools
  let ctx: ToolExecutionContext | null = null;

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
      sessionId: payload.session.id,
      data: {
        contactId: payload.contact.id,
        messageType: payload.message.type,
      },
    });

    // 1. Load agent config from prompts table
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

    // 2. Create execution context (compartilhado entre tools)
    ctx = {
      contactId: payload.contact.id,
      contactPhone: payload.contact.phone,
      agentId: payload.agent.id,
      sessionId: payload.session.id,
      businessId: payload.business_id,
      integrationId: payload.integration_id,
      dealId: payload.deal?.id,
      platform: payload.platform,
      agent: payload.agent,
      allIntegrations: payload.allIntegrations,
      messagesSent: 0,
      isTyping: false,
    };

    // 3. Create LLM
    const llm = createLLM(config);

    // 4. Create Checkpointer (Memory)
    const checkpointer = PostgresSaver.fromConnString(
      Deno.env.get("POSTGRES_CONNECTION_STRING")!,
    );

    try {
      await checkpointer.setup();
    } catch {
      // Ignora erro se tabelas já existirem
    }

    // 5. Create Tools (inclui send_message automaticamente)
    const tools = createTools(
      config.enabled_tools,
      supabaseUrl,
      serviceKey,
      ctx,
    );

    // 6. Build system prompt para tool-based messaging
    const voiceInstructions = payload.agent.voice_enabled
      ? `\n- Você pode enviar mensagens de voz usando type="audio" no send_message`
      : "";

    const systemPrompt = `${config.content}

## REGRAS DE COMUNICAÇÃO

Você tem acesso à tool "send_message" para enviar mensagens ao usuário.

IMPORTANTE:
- Use send_message para TODA comunicação com o usuário
- Envie mensagens curtas e naturais (1-3 frases cada)
- Você pode enviar múltiplas mensagens em sequência para parecer mais conversacional
- NÃO retorne texto fora das tools - o usuário só vê o que você enviar via send_message
- Se não precisar responder ao usuário (ex: após end_session), não chame send_message${voiceInstructions}

Exemplos de uso natural:
- Ao cumprimentar: send_message("Oi! Tudo bem?") + send_message("Como posso ajudar?")
- Ao explicar algo: send_message("Entendi sua dúvida...") + send_message("Funciona assim...")
- Ao finalizar: send_message("Perfeito!") + send_message("Qualquer coisa, estou por aqui.")`;

    // 7. Create Agent
    const agent = createReactAgent({
      llm,
      tools,
      checkpointSaver: checkpointer,
      messageModifier: systemPrompt,
    });

    const agentConfig = {
      configurable: {
        thread_id: payload.session.id,
      },
    };

    // 8. Set typing indicator BEFORE invoking agent
    await setTypingIndicator(ctx, "composing");

    logger.info("Invoking agent", {
      sessionId: payload.session.id,
      data: { threadId: payload.session.id },
    });

    // 9. Invoke Agent
    const result = await agent.invoke(
      {
        messages: [{ role: "user", content: payload.message.text }],
      },
      agentConfig,
    );

    // 10. Stop typing indicator AFTER agent finishes
    await setTypingIndicator(ctx, "paused");

    const elapsed = Math.round(performance.now() - start);

    // Verifica se alguma mensagem foi enviada
    const messagesSent = ctx.messagesSent;

    logger.success("Agent execution complete", {
      sessionId: payload.session.id,
      data: {
        messagesSent,
        durationMs: elapsed,
        toolCalls: result.messages.filter((m: any) => m.tool_calls?.length > 0)
          .length,
      },
    });

    // Log warning se nenhuma mensagem foi enviada (pode ser intencional, ex: após end_session)
    if (messagesSent === 0) {
      logger.warn("Agent completed without sending any messages", {
        sessionId: payload.session.id,
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        elapsed_ms: elapsed,
        messages_sent: messagesSent,
        session_id: payload.session.id,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;

    // Garante que typing indicator é desligado em caso de erro
    if (ctx) {
      await setTypingIndicator(ctx, "paused").catch(() => {});
    }

    logger.error("Orchestrator failed", { error: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
        stack: errorStack,
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      },
    );
  }
});
