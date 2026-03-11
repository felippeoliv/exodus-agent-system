// deno-lint-ignore-file no-import-prefix no-explicit-any

// =============================================================================
// LANGCHAIN ORCHESTRATOR - Execução de agents com tools diretas
// =============================================================================
// Carrega configuração do banco (tabela prompts) e executa LangChain agent
// com tools universais incluindo send_message para envio direto de mensagens.
// O agent controla QUANDO e O QUE enviar, tornando conversas mais naturais.
//
// TRIGGER TYPES:
// - user_message: Mensagem do usuário (reativo)
// - system_invoke: Ação proativa do sistema (jornada, webhook, API)

// deno-lint-ignore-file no-explicit-any

import { serve } from "std/http/server.ts";
import { createReactAgent } from "npm:@langchain/langgraph@0.2.45/prebuilt";
import { PostgresSaver } from "npm:@langchain/langgraph-checkpoint-postgres@0.0.1";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";

// Local modules
import type {
  MediaPart,
  OrchestratorRequest,
  ToolExecutionContext,
  TriggerInfo,
  TriggerType,
} from "./types.ts";
import { createLLM, getAIIntegrations } from "./model-resolver.ts";
import {
  buildContextInjection,
  loadAgentConfig,
  loadAgentPipelineStages,
  loadBusinessAgents,
  loadContactContext,
} from "./context-loader.ts";
import { createTools } from "./tool-registry.ts";
import { buildMultimodalContent, supportsMultimodal } from "./multimodal.ts";
import { setTypingIndicator } from "./tools/send-message.ts";
import {
  cleanCorruptedCheckpoint,
  isCorruptedCheckpointError,
} from "./checkpoint.ts";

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

    // ==========================================================================
    // NORMALIZE TRIGGER (backward compatibility + new format)
    // ==========================================================================
    const trigger: TriggerInfo = payload.trigger || {
      type: "user_message" as TriggerType,
      message: payload.message,
      // Inclui mediaParts do payload para multimodal nativo
      mediaParts: (payload as { mediaParts?: MediaPart[] }).mediaParts,
    };

    // Validate trigger
    if (trigger.type === "user_message" && !trigger.message?.text) {
      throw new Error("user_message trigger requires message.text");
    }
    if (trigger.type === "system_invoke" && !trigger.objective) {
      throw new Error("system_invoke trigger requires objective");
    }
    // user_message REQUER session (comportamento existente)
    if (trigger.type === "user_message" && !payload.session?.id) {
      throw new Error("user_message trigger requires session.id");
    }

    // ==========================================================================
    // AUTO-CREATE SESSION (for system_invoke without session)
    // ==========================================================================
    let sessionId = payload.session?.id;

    if (!sessionId && trigger.type === "system_invoke") {
      logger.info("Creating session for system_invoke", {
        agentId: payload.agent.id,
        data: {
          contactId: payload.contact.id,
          objective: trigger.objective?.slice(0, 50),
        },
      });

      // Verificar se já existe sessão ativa para este contato (global)
      const { data: existingSessions } = await supabase
        .from("sessions")
        .select("id, status, agent_id")
        .eq("contact_id", payload.contact.id)
        .eq("status", "active")
        .order("started_at", { ascending: false })
        .limit(1);

      const existingSession = existingSessions?.[0] ?? null;

      if (existingSession) {
        sessionId = existingSession.id;
        logger.info("Reusing existing active session", {
          sessionId,
          data: { contactId: payload.contact.id },
        });
      } else {
        const { data: newSession, error: sessionError } = await supabase
          .from("sessions")
          .insert({
            business_id: payload.business_id,
            contact_id: payload.contact.id,
            agent_id: payload.agent.id,
            integration_id: payload.integration_id,
            status: "active",
            trigger_type: "system_invoke",
            trigger_metadata: {
              objective: trigger.objective,
              source: trigger.source || "api",
              journey_id: trigger.journey_id,
              step_id: trigger.step_id,
            },
          })
          .select("id, status")
          .single();

        if (sessionError || !newSession) {
          throw new Error(
            `Failed to create session: ${
              sessionError?.message || "Unknown error"
            }`,
          );
        }

        sessionId = newSession.id;
        logger.success("Session created for system_invoke", {
          sessionId,
          data: { contactId: payload.contact.id },
        });
      }
    }

    logger.info("LangChain orchestrator invoked", {
      agentId: payload.agent.id,
      sessionId,
      data: {
        contactId: payload.contact.id,
        triggerType: trigger.type,
        triggerSource: trigger.source,
        hasObjective: !!trigger.objective,
        messageType: trigger.message?.type,
        hasMediaParts: !!trigger.mediaParts?.length,
        mediaPartsCount: trigger.mediaParts?.length || 0,
        sessionAutoCreated: !payload.session?.id,
      },
    });

    // ==========================================================================
    // 1. LOAD AGENT CONFIG
    // ==========================================================================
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

    // ==========================================================================
    // 2. LOAD CONTACT CONTEXT
    // ==========================================================================
    const contactContext = await loadContactContext(
      payload.contact.id,
      payload.agent.id,
      trigger.type === "system_invoke", // Load history only for proactive triggers
    );

    // ==========================================================================
    // 3. CREATE EXECUTION CONTEXT
    // ==========================================================================
    ctx = {
      contactId: payload.contact.id,
      contactPhone: payload.contact.phone,
      agentId: payload.agent.id,
      sessionId: sessionId!, // Garantido existir após auto-create
      businessId: payload.business_id,
      integrationId: payload.integration_id,
      dealId: payload.deal?.id || contactContext?.deal?.id,
      contactJourneyId: trigger.contact_journey_id,
      platform: payload.platform,
      agent: payload.agent,
      allIntegrations: payload.allIntegrations,
      contactContext: contactContext || undefined,
      messagesSent: 0,
      isTyping: false,
      sendMessageLock: Promise.resolve(), // Inicia desbloqueado
    };

    // ==========================================================================
    // 4. LOAD AI INTEGRATIONS & CREATE LLM
    // ==========================================================================
    const aiKeys = await getAIIntegrations(payload.business_id);

    logger.info("AI integrations loaded", {
      sessionId: sessionId,
      data: {
        hasOpenAI: !!aiKeys.openaiKey,
        hasAnthropic: !!aiKeys.anthropicKey,
        hasGroq: !!aiKeys.groqKey,
        hasGoogle: !!aiKeys.googleKey,
        provider: config.provider,
      },
    });

    const llm = createLLM(config, aiKeys);

    // ==========================================================================
    // 5. CREATE CHECKPOINTER (MEMORY)
    // ==========================================================================
    const checkpointer = PostgresSaver.fromConnString(
      Deno.env.get("POSTGRES_CONNECTION_STRING")!,
    );

    try {
      await checkpointer.setup();
    } catch {
      // Ignora erro se tabelas já existirem
    }

    // ==========================================================================
    // 6. LOAD TRANSFERABLE AGENTS (for dynamic transfer tools)
    // ==========================================================================
    const transferableAgents = await loadBusinessAgents(
      payload.business_id,
      payload.agent.id,
    );

    if (transferableAgents.length > 0) {
      logger.info("Transferable agents loaded", {
        sessionId: sessionId,
        data: {
          count: transferableAgents.length,
          agents: transferableAgents.map((a) => a.name),
        },
      });
    }

    // ==========================================================================
    // 6.5 LOAD PIPELINE STAGES (for dynamic stage tools)
    // ==========================================================================
    const pipelineStages = await loadAgentPipelineStages(payload.agent.id);

    if (pipelineStages.length > 0) {
      logger.info("Pipeline stages loaded", {
        sessionId: sessionId,
        data: {
          count: pipelineStages.length,
          stages: pipelineStages.map((s) => s.name),
        },
      });
    }

    // ==========================================================================
    // 7. CREATE TOOLS
    // ==========================================================================
    const tools = createTools(
      config.enabled_tools,
      supabaseUrl,
      serviceKey,
      ctx,
      transferableAgents,
      pipelineStages,
    );

    // ==========================================================================
    // 8. BUILD SYSTEM PROMPT WITH CONTEXT INJECTION
    // ==========================================================================
    const voiceInstructions = payload.agent.voice_enabled
      ? `\n- Você pode enviar mensagens de voz usando type="audio" no send_message`
      : "";

    // Build context injection based on contact data and trigger
    const contextInjection = buildContextInjection(contactContext, trigger);

    const systemPrompt = `${config.content}

${contextInjection}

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

    // ==========================================================================
    // 9. CREATE AGENT
    // ==========================================================================
    const agent = createReactAgent({
      llm,
      tools,
      checkpointSaver: checkpointer,
      messageModifier: systemPrompt,
    });

    const agentConfig = {
      configurable: {
        thread_id: sessionId,
      },
    };

    // ==========================================================================
    // 10. TYPING INDICATOR
    // ==========================================================================
    // Nota: O typing é ativado no receive-message ou invoke-agent ANTES de chamar
    // o orchestrator. Não ativamos aqui para evitar que o popup pisque na tela.

    // ==========================================================================
    // 11. BUILD INPUT MESSAGE BASED ON TRIGGER TYPE
    // ==========================================================================
    let inputMessage: {
      role: "user";
      content: string | Array<{ type: string; [key: string]: unknown }>;
    };

    if (trigger.type === "user_message") {
      // Check if we have REAL multimodal content (with URLs, not just text)
      const hasMultimodal = trigger.mediaParts &&
        trigger.mediaParts.some((p) => p.url || p.fileUri);
      const isMultimodalCapable = supportsMultimodal(
        config.provider,
        config.model,
      );

      if (hasMultimodal && isMultimodalCapable) {
        // Build multimodal content array
        const multimodalContent = await buildMultimodalContent(
          trigger.mediaParts!,
          sessionId!,
          config.provider,
          aiKeys.googleKey,
        );

        logger.info("Building multimodal message", {
          sessionId: sessionId,
          data: {
            partsCount: trigger.mediaParts!.length,
            contentPartsCount: multimodalContent.length,
            provider: config.provider,
          },
        });

        inputMessage = { role: "user", content: multimodalContent };
      } else {
        // Fallback to text-only
        let textContent = trigger.message?.text || "";

        if (hasMultimodal && !isMultimodalCapable) {
          const textParts = trigger.mediaParts!
            .filter((p) => p.text)
            .map((p) => p.text);
          if (textParts.length > 0) {
            textContent = textParts.join("\n");
          }
          logger.info(
            "Falling back to text-only (provider not multimodal capable)",
            {
              sessionId: sessionId,
              data: { provider: config.provider, model: config.model },
            },
          );
        }

        inputMessage = { role: "user", content: textContent };
      }
    } else {
      // System invoke - create instruction from objective
      const systemContent =
        `[SISTEMA] Você foi invocado proativamente para realizar a seguinte tarefa:\n\n${trigger.objective}\n\nInicie a interação com o contato de forma natural e contextualizada.`;
      inputMessage = { role: "user", content: systemContent };
    }

    const inputLength = typeof inputMessage.content === "string"
      ? inputMessage.content.length
      : inputMessage.content.length; // array length for multimodal

    logger.info("Invoking agent", {
      sessionId: sessionId,
      data: {
        threadId: sessionId,
        triggerType: trigger.type,
        inputLength,
        isMultimodal: Array.isArray(inputMessage.content),
        hasContextInjection: contextInjection.length > 0,
      },
    });

    // ==========================================================================
    // 12. INVOKE AGENT (with corrupted checkpoint recovery)
    // ==========================================================================
    let result;
    try {
      result = await agent.invoke(
        { messages: [inputMessage] },
        agentConfig,
      );
    } catch (invokeError) {
      if (isCorruptedCheckpointError(invokeError)) {
        logger.warn("Corrupted checkpoint detected, cleaning and retrying", {
          sessionId: sessionId,
          error: invokeError instanceof Error
            ? invokeError.message
            : String(invokeError),
        });

        // Delete corrupted checkpoint data for this thread
        await cleanCorruptedCheckpoint(sessionId!);

        // Retry invoke — now starts with clean history
        result = await agent.invoke(
          { messages: [inputMessage] },
          agentConfig,
        );

        logger.info("Agent invocation succeeded after checkpoint cleanup", {
          sessionId: sessionId,
        });
      } else {
        throw invokeError;
      }
    }

    // ==========================================================================
    // 13. STOP TYPING INDICATOR
    // ==========================================================================
    if (ctx.messagesSent === 0) {
      await setTypingIndicator(ctx, "paused");
    }

    const elapsed = Math.round(performance.now() - start);

    const messagesSent = ctx.messagesSent;

    logger.success("Agent execution complete", {
      sessionId: sessionId,
      data: {
        messagesSent,
        durationMs: elapsed,
        triggerType: trigger.type,
        toolCalls: result.messages.filter((m: any) => m.tool_calls?.length > 0)
          .length,
      },
    });

    if (messagesSent === 0) {
      logger.warn("Agent completed without sending any messages", {
        sessionId: sessionId,
        data: { triggerType: trigger.type },
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        elapsed_ms: elapsed,
        messages_sent: messagesSent,
        session_id: sessionId,
        trigger_type: trigger.type,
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

    // Garante que typing indicator é desligado em caso de erro
    if (ctx) {
      await setTypingIndicator(ctx, "paused").catch(() => {});
    }

    logger.error("Orchestrator failed", { error: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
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
