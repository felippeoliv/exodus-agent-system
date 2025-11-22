// =============================================================================
// PREPARE-MESSAGE - Processa resposta do brain e prepara para envio
// =============================================================================
// Fluxo:
// 1. Recebe response do brain + contexto do process-message
// 2. Determina tipo de output (texto/áudio)
// 3. Gera áudio se necessário (ElevenLabs)
// 4. Prepara mensagem única ou splitada
// 5. Dispara send-message para cada parte
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import type { PrepareMessagePayload } from "@/types";

// ==================== CONFIG ====================
const MESSAGE_SPLIT_DELAY_MS = 1000; // Delay entre mensagens splitadas

// ==================== HELPER FUNCTIONS ====================

/**
 * Escolhe o tipo de output baseado no responseMode
 */
function chooseOutputType(
  responseMode: string | undefined,
  currentOutputType: string,
): string {
  const normalizedMode = responseMode === "undefined" ||
      responseMode === undefined ||
      responseMode === null ||
      typeof responseMode === "undefined"
    ? undefined
    : responseMode;

  if (normalizedMode === "audio" || normalizedMode === "text") {
    return normalizedMode;
  }

  return currentOutputType || "text";
}

/**
 * Determina se a mensagem deve ser enviada em partes
 */
function determineSplitMessage(
  agentMessageStyle: string,
  splitResponse: string[],
): "split" | "full" {
  if (
    agentMessageStyle === "split" && splitResponse && splitResponse.length > 1
  ) {
    return "split";
  }
  return "full";
}

/**
 * Gera áudio usando ElevenLabs e faz upload no Cloudinary
 */
async function generateAudioWithElevenLabs(
  text: string,
  payload: PrepareMessagePayload,
  logCtx: {
    businessId?: string;
    sessionId?: string;
    platform?: string;
    data?: Record<string, unknown>;
  },
): Promise<string | null> {
  try {
    logger.info("Generating audio with ElevenLabs", logCtx);

    // Busca integração ElevenLabs
    const elevenLabsIntegration = payload.allIntegrations?.find(
      (integration: { service: string; provider_type: string }) =>
        integration.service === "elevenlabs" &&
        integration.provider_type === "tts",
    );

    if (!elevenLabsIntegration?.credentials?.api_key) {
      logger.warn("ElevenLabs API key not found", logCtx);
      return null;
    }

    const apiKey = elevenLabsIntegration.credentials.api_key;
    const voiceId = payload.agent?.voice_id || "kxr8w20Sxqozo3CRStJZ";
    const voiceSettings = payload.agent?.voice_settings || {
      stability: 0.35,
      similarity_boost: 0.9,
      style: 0.5,
      use_speaker_boost: true,
    };

    logger.debug("Calling ElevenLabs API", {
      ...logCtx,
      data: { voiceId, textLength: text.length },
    });

    // Chama API ElevenLabs
    const elevenLabsHeaders: HeadersInit = {
      "xi-api-key": String(apiKey),
      "Content-Type": "application/json",
    };

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
      {
        method: "POST",
        headers: elevenLabsHeaders,
        body: JSON.stringify({
          text: text,
          model_id: "eleven_multilingual_v2",
          voice_settings: voiceSettings,
          output_format: "mp3_44100_128",
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      logger.error("ElevenLabs API failed", { ...logCtx, error: errorText });
      return null;
    }

    const audioBlob = await response.blob();

    logger.success("Audio generated", {
      ...logCtx,
      data: { sizeBytes: audioBlob.size },
    });

    // Upload para Cloudinary
    const sessionID = payload.contact?.sessionID || crypto.randomUUID();
    const timestamp = Math.floor(Date.now() / 1000);
    const fileName = `${timestamp}_${sessionID}_ptt_guru`;

    const formData = new FormData();
    formData.append("file", audioBlob, `${fileName}.mp3`);
    formData.append("upload_preset", "nofb6egy");
    formData.append("public_id", fileName);

    logger.debug("Uploading to Cloudinary", logCtx);

    const cloudinaryResponse = await fetch(
      "https://api.cloudinary.com/v1_1/dv0nyhmmu/video/upload",
      {
        method: "POST",
        body: formData,
      },
    );

    if (!cloudinaryResponse.ok) {
      const errorText = await cloudinaryResponse.text();
      logger.error("Cloudinary upload failed", { ...logCtx, error: errorText });
      return null;
    }

    const cloudinaryData = await cloudinaryResponse.json();

    logger.success("Audio uploaded to Cloudinary", {
      ...logCtx,
      data: { url: cloudinaryData.secure_url },
    });

    return cloudinaryData.secure_url;
  } catch (error) {
    logger.error("Audio generation failed", { ...logCtx, error });
    return null;
  }
}

// ==================== MAIN HANDLER ====================
serve(async (req) => {
  const start = performance.now();
  const _requestId = crypto.randomUUID();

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

    // Validação Content-Type
    const contentType = req.headers.get("content-type");
    if (!contentType?.includes("application/json")) {
      logger.error("Invalid Content-Type", { data: { contentType } });

      return new Response(
        JSON.stringify({
          success: false,
          error: "INVALID_CONTENT_TYPE",
          message: "Content-Type must be application/json",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Parse body
    let payload: PrepareMessagePayload;
    try {
      const text = await req.text();
      if (!text || text.trim().length === 0) {
        logger.error("Empty request body");

        return new Response(
          JSON.stringify({
            success: false,
            error: "EMPTY_BODY",
            message: "Request body cannot be empty",
          }),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      payload = JSON.parse(text);
    } catch (parseError) {
      const errorMessage = parseError instanceof Error
        ? parseError.message
        : String(parseError);
      logger.error("JSON parse failed", { error: errorMessage });

      return new Response(
        JSON.stringify({
          success: false,
          error: "INVALID_JSON",
          message: `Failed to parse JSON: ${errorMessage}`,
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const logCtx = {
      businessId: payload.contact?.business_id,
      sessionId: payload.session?.id,
      platform: payload.platform?.provider_type || "unknown",
      data: {
        contactPhone: payload.contact?.phone,
      },
    };

    logger.info("Preparing message from brain response", {
      ...logCtx,
      data: {
        ...logCtx.data,
        responseMode: payload.response?.responseMode,
        splitResponseLength: payload.response?.splitResponse?.length,
        agentMessageStyle: payload.agent?.message_style,
      },
    });

    // Validação
    if (!payload.response || !payload.response.fullResponse) {
      throw new Error("Invalid payload: missing response.fullResponse");
    }

    // Buscar todas as integrações do business (para ElevenLabs, etc)
    const { data: allIntegrations } = await supabase
      .from("integrations")
      .select("*")
      .eq("business_id", payload.contact.business_id)
      .eq("status", "active");

    payload.allIntegrations = allIntegrations || [];

    logger.debug("Integrations loaded", {
      ...logCtx,
      data: {
        ...logCtx.data,
        count: allIntegrations?.length || 0,
      },
    });

    // STEP 1: Determinar outputType
    const currentOutputType = payload.message?.outputType ??
      payload.message?.type;
    let finalOutputType = chooseOutputType(
      payload.response.responseMode,
      currentOutputType,
    );

    logger.info("Output type determined", {
      ...logCtx,
      data: {
        ...logCtx.data,
        original: currentOutputType,
        responseMode: payload.response.responseMode,
        final: finalOutputType,
      },
    });

    // STEP 2: Gerar áudio se necessário
    let audioUrl = "";
    if (finalOutputType === "audio") {
      audioUrl = await generateAudioWithElevenLabs(
        payload.response.fullResponse,
        payload,
        logCtx,
      ) || "";

      if (!audioUrl) {
        logger.warn("Audio generation failed, falling back to text", logCtx);
        finalOutputType = "text";
      }
    }

    // STEP 3: Determinar splitMessage
    const splitMessageType = determineSplitMessage(
      payload.agent?.message_style,
      payload.response.splitResponse || [],
    );

    logger.info("Split message type determined", {
      ...logCtx,
      data: {
        ...logCtx.data,
        type: splitMessageType,
        parts: payload.response.splitResponse?.length || 1,
      },
    });

    // STEP 4: Preparar mensagem base
    const baseMessage = {
      message: {
        text: payload.response.fullResponse,
        type: finalOutputType,
        url: audioUrl,
        outputType: finalOutputType,
        originalText: payload.message?.text,
        messagesCount: payload.message?.messagesCount,
      },
      agent: payload.agent,
      contact: payload.contact,
      session: payload.session,
      platform: payload.platform,
      allIntegrations: payload.allIntegrations,
      conversationHistory: payload.conversationHistory,
      deal: payload.deal,
      metadata: {
        ...payload.metadata,
        preparedAt: new Date().toISOString(),
        iaResponse: payload.response,
        audioGenerated: !!audioUrl,
        source: "prepare_message",
      },
    };

    // STEP 5: Parar "escrevendo..." antes de enviar (fire-and-forget)
    const { data: integration } = await supabase
      .from("integrations")
      .select("credentials, service")
      .eq("id", payload.integration_id)
      .single();

    if (
      integration?.credentials?.url && integration?.credentials?.token &&
      integration.service === "uazapi"
    ) {
      // Remove '+' do início do número (BD tem formato +5511..., API precisa 5511...)
      const cleanNumber = payload.contact.phone.replace(/^\+/, '');

      fetch(`${integration.credentials.url}/message/presence`, {
        method: "POST",
        headers: {
          "token": integration.credentials.token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          number: cleanNumber,
          presence: "paused",
        }),
      }).catch(() => {}); // Ignora erro
      logger.debug("Presence 'paused' sent", {
        ...logCtx,
        data: { ...logCtx.data, number: cleanNumber }
      });
    }

    // STEP 6: Invocar send-message (fire-and-forget)
    logger.info("Dispatching to send-message (fire-and-forget)", logCtx);

    let messagesToSend = 0;

    // Se for mensagem splitada
    if (
      splitMessageType === "split" &&
      Array.isArray(payload.response.splitResponse) &&
      payload.response.splitResponse.length > 1
    ) {
      const validParts = payload.response.splitResponse.filter((part: string) =>
        part && part.trim().length > 0
      );
      const splitGroupId = crypto.randomUUID();
      messagesToSend = validParts.length;

      logger.info("Sending split messages (fire-and-forget)", {
        ...logCtx,
        data: {
          ...logCtx.data,
          totalParts: validParts.length,
          splitGroupId,
        },
      });

      // Dispara todas as partes em sequência com delay (mas sem aguardar o resultado)
      (async () => {
        for (let index = 0; index < validParts.length; index++) {
          const part = validParts[index];
          let partAudioUrl = "";

          // Gera áudio para cada parte se necessário
          if (finalOutputType === "audio") {
            partAudioUrl =
              await generateAudioWithElevenLabs(part, payload, logCtx) || "";
          }

          const partMessage = {
            ...baseMessage,
            message: {
              ...baseMessage.message,
              text: part,
              url: partAudioUrl,
            },
            metadata: {
              ...baseMessage.metadata,
              splitIndex: index,
              totalParts: validParts.length,
              splitGroupId: splitGroupId,
              isSplit: true,
            },
          };

          logger.debug(
            `Dispatching part ${index + 1}/${validParts.length}`,
            logCtx,
          );

          // Fire-and-forget
          supabase.functions
            .invoke("send-message", { body: partMessage })
            .then(({ error }) => {
              if (error) {
                logger.error(`Part ${index + 1} failed`, { ...logCtx, error });
              } else {
                logger.success(`Part ${index + 1} dispatched`, logCtx);
              }
            })
            .catch((err) =>
              logger.error(`Part ${index + 1} error`, { ...logCtx, error: err })
            );

          // Delay entre mensagens (exceto na última)
          if (index < validParts.length - 1) {
            await new Promise((resolve) =>
              setTimeout(resolve, MESSAGE_SPLIT_DELAY_MS)
            );
          }
        }
      })();
    } else {
      // Envia mensagem completa (fire-and-forget)
      messagesToSend = 1;
      logger.info("Sending complete message (fire-and-forget)", logCtx);

      supabase.functions
        .invoke("send-message", {
          body: {
            ...baseMessage,
            metadata: {
              ...baseMessage.metadata,
              isSplit: false,
            },
          },
        })
        .then(({ error }) => {
          if (error) {
            logger.error("Complete message failed", { ...logCtx, error });
          } else {
            logger.success("Complete message dispatched", logCtx);
          }
        })
        .catch((err) =>
          logger.error("Complete message error", { ...logCtx, error: err })
        );
    }

    const elapsed = Math.round(performance.now() - start);

    logger.success("Prepare-message completed", {
      ...logCtx,
      data: {
        ...logCtx.data,
        durationMs: elapsed,
        messagesToSend,
      },
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: "Message prepared and dispatched (fire-and-forget)",
        session_id: payload.session?.id,
        split_mode: splitMessageType,
        audio_generated: !!audioUrl,
        messages_dispatched: messagesToSend,
        elapsed_ms: elapsed,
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
    logger.error("Prepare-message failed", { error: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: "PREPARE_MESSAGE_ERROR",
        message: errorMessage,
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
