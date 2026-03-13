// deno-lint-ignore-file no-explicit-any no-import-prefix

import { z } from "npm:zod@3.24.1";
import { tool } from "npm:@langchain/core@0.3.13/tools";
import { logger } from "../_shared/core/logger.ts";
import {
  DEFAULT_MESSAGE_DELAY_SECONDS,
  MAX_MESSAGES_PER_TURN,
} from "../_shared/utils/constants.ts";
import type {
  PipelineStage,
  ToolExecutionContext,
  TransferableAgent,
} from "./types.ts";
import { generateAudio } from "./audio.ts";
import { sendToWhatsApp } from "./tools/send-message.ts";
import { executeTransfer } from "./tools/transfer.ts";
import { executeMoveDealToStage } from "./tools/deal-stage.ts";

// =============================================================================
// TOOL REGISTRY - Universal tools disponiveis
// =============================================================================

// Tools que fazem chamadas HTTP para Edge Functions
export const REMOTE_TOOL_DEFINITIONS: Record<
  string,
  {
    description: string;
    schema: z.ZodObject<any>;
    endpoint: string;
  }
> = {
  save_memory: {
    description:
      "Salva informacao importante sobre o contato na memoria de longo prazo. Use para nome, empresa, cargo, dores, orcamento, timeline, etc. Informacoes com scope='business' sao compartilhadas entre todos os agentes.",
    schema: z.object({
      key: z.string().describe(
        "Chave da memoria: name, company, role, pain_points, budget_range, timeline, objections, interests, last_topic, etc",
      ),
      value: z.any().describe(
        "Valor a ser salvo (string, numero, array, objeto)",
      ),
      scope: z.enum(["business", "agent"]).nullable().default("business")
        .describe(
          "Escopo: 'business' (compartilhado entre agentes, default) ou 'agent' (especifico deste agente)",
        ),
    }),
    endpoint: "/functions/v1/save-memory",
  },

  add_contact_tag: {
    description:
      "Adiciona uma tag ao contato. Idempotente: se a tag ja existir, ignora silenciosamente. Verifique as tags atuais no contexto antes de adicionar.",
    schema: z.object({
      tag_name: z.string().describe(
        "Nome da tag (ex: qualified_lead, deal_closed)",
      ),
    }),
    endpoint: "/functions/v1/add-contact-tag",
  },

  update_deal: {
    description:
      "Atualiza informacoes do deal/oportunidade. Use para qualificacao, fechamento e metadados.",
    schema: z.object({
      status: z.enum(["open", "won", "lost"]).nullable().optional().describe(
        "Status do deal: 'won' quando ganhou, 'lost' quando perdeu",
      ),
      status_reason: z.string().nullable().optional().describe(
        "Motivo do fechamento (salvo em custom_fields)",
      ),
      qualification_status: z
        .enum(["qualified", "unqualified", "in_review", "not_qualified"])
        .nullable()
        .optional()
        .describe("Status de qualificacao"),
      qualification_summary: z.string().nullable().optional().describe(
        "Resumo da qualificacao",
      ),
      custom_fields: z.record(z.any()).nullable().optional().describe(
        "Campos personalizados salvos em custom_fields (ex: produto, faturamento, dor)",
      ),
    }),
    endpoint: "/functions/v1/update-deal",
  },

  end_session: {
    description:
      "Encerra a sessao de chat atual. Use quando a conversa chegou ao fim natural ou o usuario se despediu.",
    schema: z.object({}),
    endpoint: "/functions/v1/end-session",
  },

  start_journey: {
    description: "Inicia uma journey (sequencia automatizada) para o contato",
    schema: z.object({
      journey_id: z.string().describe("ID da journey a ser iniciada"),
      scheduled_start_date: z.string().nullable().describe(
        "Data de inicio agendada (ISO timestamp) - opcional",
      ),
    }),
    endpoint: "/functions/v1/start-journey",
  },

  get_contact_context: {
    description:
      "Consulta informacoes detalhadas do contato: historico de dados salvos, mensagens recentes, tags e deal. Use quando precisar de mais detalhes alem do contexto basico injetado.",
    schema: z.object({
      include_history: z.boolean().nullable().describe(
        "Incluir historico de mensagens (padrao: true)",
      ),
    }),
    endpoint: "/functions/v1/get-contact-context",
  },

  pause_journey: {
    description:
      "Pausa a jornada atual do contato. Use quando o objetivo foi atingido antes do fim da jornada, quando o contato pediu para parar, ou quando nao faz mais sentido continuar. A jornada pode ser retomada posteriormente.",
    schema: z.object({
      reason: z.string().describe(
        "Motivo da pausa (ex: 'Cliente ja comprou', 'Pediu para nao enviar mais', 'Objetivo atingido')",
      ),
    }),
    endpoint: "/functions/v1/pause-journey",
  },

  cancel_journey: {
    description:
      "Cancela a jornada atual do contato permanentemente. Use quando a jornada nao deve mais continuar e nao faz sentido retomar depois (ex: cliente desistiu completamente, lead desqualificado).",
    schema: z.object({
      reason: z.string().describe(
        "Motivo do cancelamento (ex: 'Lead desqualificado', 'Cliente solicitou remocao')",
      ),
    }),
    endpoint: "/functions/v1/cancel-journey",
  },

  http_request: {
    description: "Faz requisicao HTTP externa generica",
    schema: z.object({
      url: z.string().url().describe("URL de destino"),
      method: z.enum(["GET", "POST", "PUT", "DELETE"]).nullable().describe(
        "Metodo HTTP (padrao: GET)",
      ),
      headers: z.record(z.string()).nullable().describe("Headers HTTP"),
      body: z.any().nullable().describe("Body da requisicao"),
    }),
    endpoint: "/functions/v1/http-request",
  },

  list_products: {
    description:
      "Lista produtos disponíveis no catálogo do negócio. Use quando o cliente quiser ver opções de produtos.",
    schema: z.object({
      category: z.string().nullable().optional()
        .describe("Categoria para filtrar. Null para todos."),
      search: z.string().nullable().optional()
        .describe("Texto para busca no nome/descrição."),
    }),
    endpoint: "/functions/v1/list-products",
  },

  generate_product_preview: {
    description:
      "Gera imagem de preview mostrando um produto aplicado na foto de referência do cliente. Use DEPOIS que o cliente enviar uma foto e escolher um produto. Retorna preview_url — envie via send_message(type='image', media_url=preview_url).",
    schema: z.object({
      reference_image_url: z.string().url()
        .describe("URL da foto de referência enviada pelo cliente"),
      product_id: z.string()
        .describe("ID do produto escolhido (obtido via list_products)"),
      custom_prompt: z.string().nullable().optional()
        .describe("Instruções adicionais para a geração"),
    }),
    endpoint: "/functions/v1/generate-product-preview",
  },
};

// Schema para send_message tool (executada localmente, nao via HTTP)
// NOTA: OpenAI Structured Outputs requer .nullable() junto com .optional()
// https://platform.openai.com/docs/guides/structured-outputs#all-fields-must-be-required
export const SEND_MESSAGE_SCHEMA = z.object({
  text: z.string().describe(
    "Texto da mensagem. Quando type='image', vira legenda da imagem.",
  ),
  type: z.enum(["text", "audio", "image"]).nullable().optional().describe(
    "Tipo: 'text' (padrão), 'audio' (voz, só se voice_enabled), 'image' (envia imagem com legenda).",
  ),
  media_url: z.string().url().nullable().optional().describe(
    "URL da imagem. Obrigatório quando type='image'. Use a URL retornada por generate_product_preview.",
  ),
});

// =============================================================================
// CREATE TOOLS
// =============================================================================

export function createTools(
  enabledTools: string[],
  supabaseUrl: string,
  serviceKey: string,
  ctx: ToolExecutionContext,
  transferableAgents: TransferableAgent[] = [],
  pipelineStages: PipelineStage[] = [],
) {
  const tools: any[] = [];

  // 1. SEND_MESSAGE TOOL - Sempre disponivel (e a tool principal)
  // Usa lock para garantir envio sequencial quando LLM chama multiplas vezes em paralelo
  const sendMessageTool = tool(
    async (input: {
      text: string;
      type?: "text" | "audio" | "image" | null;
      media_url?: string | null;
    }) => {
      // Aguarda o lock anterior terminar para garantir ordem
      // Quando LLM retorna multiplas tool_calls, elas sao executadas em paralelo
      // Este lock garante que as mensagens sejam enviadas uma por vez
      const previousLock = ctx.sendMessageLock;
      let resolveCurrentLock: () => void;
      ctx.sendMessageLock = new Promise((resolve) => {
        resolveCurrentLock = resolve;
      });

      try {
        // Aguarda a mensagem anterior terminar de enviar
        await previousLock;

        const { text, type: inputType, media_url } = input;
        const type = inputType || "text"; // Default to "text" if null/undefined

        // Rate limit check
        if (ctx.messagesSent >= MAX_MESSAGES_PER_TURN) {
          logger.warn("Rate limit reached", {
            sessionId: ctx.sessionId,
            data: {
              messagesSent: ctx.messagesSent,
              max: MAX_MESSAGES_PER_TURN,
            },
          });
          return JSON.stringify({
            success: false,
            error:
              `Limite de ${MAX_MESSAGES_PER_TURN} mensagens por turno atingido`,
          });
        }

        // Delay entre mensagens (exceto na primeira)
        if (ctx.messagesSent > 0) {
          const delaySeconds = ctx.agent.message_delay ??
            DEFAULT_MESSAGE_DELAY_SECONDS;
          await new Promise((resolve) =>
            setTimeout(resolve, delaySeconds * 1000)
          );
        }

        // Envia imagem
        if (type === "image" && media_url) {
          const result = await sendToWhatsApp(ctx, text, "image", media_url);
          if (result.success) {
            ctx.messagesSent++;
            logger.success("Image sent via tool", {
              sessionId: ctx.sessionId,
              data: { messageNumber: ctx.messagesSent, hasCaption: !!text },
            });
          }
          return JSON.stringify(result);
        }

        // Valida voice_enabled para audio
        const finalType = type === "audio" && ctx.agent.voice_enabled
          ? "audio"
          : "text";

        let audioUrl: string | undefined;

        // Gera audio se necessario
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
      } finally {
        // Libera o lock para a proxima mensagem
        resolveCurrentLock!();
      }
    },
    {
      name: "send_message",
      description:
        `Envia uma mensagem para o usuario no WhatsApp. Use esta tool para TODA comunicacao com o usuario.
Voce pode chamar multiplas vezes para enviar mensagens em sequencia (conversacional).
Mensagens curtas (1-3 frases) sao mais naturais.${
          ctx.agent.voice_enabled
            ? " Voce pode usar type='audio' para enviar mensagens de voz."
            : ""
        }`,
      schema: SEND_MESSAGE_SCHEMA,
    },
  );
  tools.push(sendMessageTool);

  // 2. REMOTE TOOLS - Tools que chamam Edge Functions
  if (enabledTools && Array.isArray(enabledTools)) {
    for (const toolName of enabledTools) {
      // Skip send_message se estiver na lista (ja adicionamos acima)
      if (toolName === "send_message") continue;

      const toolDef = REMOTE_TOOL_DEFINITIONS[toolName];
      if (!toolDef) {
        logger.warn("Unknown tool requested", { data: { toolName } });
        continue;
      }

      const remoteTool = tool(
        async (input: Record<string, any>) => {
          // ===========================================================
          // SMART CHECK: add_contact_tag - verificar se tag ja existe
          // ===========================================================
          if (toolName === "add_contact_tag" && ctx.contactContext) {
            const existingTags = ctx.contactContext.tags || [];
            const tagToAdd = input.tag_name?.toLowerCase().trim();

            // Verificar se tag ja existe (case-insensitive)
            const alreadyHasTag = existingTags.some(
              (t) => t.toLowerCase() === tagToAdd,
            );

            if (alreadyHasTag) {
              logger.info("Tag already exists, skipping add", {
                sessionId: ctx.sessionId,
                data: { tag: input.tag_name, existingTags },
              });
              return JSON.stringify({
                success: true,
                already_existed: true,
                tag: { name: input.tag_name },
                all_tags: existingTags.map((t) => ({ name: t })),
                message: `Tag "${input.tag_name}" ja existe no contato`,
              });
            }
          }

          // Injeta IDs do contexto automaticamente
          const payload = {
            ...input,
            contact_id: ctx.contactId,
            agent_id: ctx.agentId,
            session_id: ctx.sessionId,
            business_id: ctx.businessId,
            deal_id: ctx.dealId,
            // Para pause/cancel journey
            contact_journey_id: ctx.contactJourneyId,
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

          // ===========================================================
          // SMART UPDATE: Atualizar contexto local apos add_contact_tag
          // ===========================================================
          if (
            toolName === "add_contact_tag" && result.success &&
            ctx.contactContext
          ) {
            const newTag = input.tag_name;
            if (!ctx.contactContext.tags.includes(newTag)) {
              ctx.contactContext.tags.push(newTag);
            }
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

  // 3. DYNAMIC TRANSFER TOOLS - Generated from business agents
  if (transferableAgents.length > 0) {
    for (const targetAgent of transferableAgents) {
      // Normalize agent name for tool name (lowercase, replace spaces with underscores)
      const normalizedName = targetAgent.name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "") // Remove accents
        .replace(/[^a-z0-9]+/g, "_") // Replace non-alphanumeric with underscore
        .replace(/^_|_$/g, ""); // Trim underscores

      const toolName = `transfer_to_${normalizedName}`;

      const transferTool = tool(
        async (input: { reason: string }) => {
          const result = await executeTransfer(ctx, targetAgent, input.reason);
          return JSON.stringify(result);
        },
        {
          name: toolName,
          description: `Transfere o atendimento para ${targetAgent.name}. ${
            targetAgent.description || ""
          } Use quando o assunto for mais adequado para este agente.`,
          schema: z.object({
            reason: z.string().describe(
              "Motivo da transferencia (breve resumo do contexto)",
            ),
          }),
        },
      );

      tools.push(transferTool);
    }

    logger.info("Transfer tools created", {
      sessionId: ctx.sessionId,
      data: {
        count: transferableAgents.length,
        agents: transferableAgents.map((a) => a.name),
      },
    });
  }

  // 4. DYNAMIC STAGE TOOLS - Generated from agent's pipeline stages
  if (pipelineStages.length > 0) {
    for (const stage of pipelineStages) {
      // Normalize stage name for tool name (lowercase, replace spaces with underscores)
      const normalizedName = stage.name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "") // Remove accents
        .replace(/[^a-z0-9]+/g, "_") // Replace non-alphanumeric with underscore
        .replace(/^_|_$/g, ""); // Trim underscores

      const toolName = `move_deal_to_${normalizedName}`;

      const stageTool = tool(
        async (_input: Record<string, never>) => {
          const result = await executeMoveDealToStage(ctx, stage);
          return JSON.stringify(result);
        },
        {
          name: toolName,
          description:
            `Move o deal do contato para a etapa "${stage.name}" do pipeline. Use quando o contato avancar ou retroceder no processo comercial.`,
          schema: z.object({}),
        },
      );

      tools.push(stageTool);
    }

    logger.info("Stage tools created", {
      sessionId: ctx.sessionId,
      data: {
        count: pipelineStages.length,
        stages: pipelineStages.map((s) => s.name),
      },
    });
  }

  logger.info("Tools created", {
    sessionId: ctx.sessionId,
    data: { count: tools.length, names: tools.map((t) => t.name) },
  });

  return tools;
}
