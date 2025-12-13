// =============================================================================
// SEND-MESSAGE - Envia mensagens para WhatsApp via plataforma
// =============================================================================
// Fluxo:
// 1. Recebe mensagem preparada do prepare-message
// 2. Valida payload
// 3. Envia para a plataforma via provider adapter
// 4. Salva mensagem OUTGOING no banco
// 5. Retorna resultado
// =============================================================================

import "@supabase/functions-js/edge-runtime.d.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import {
  AppError,
  createErrorResponse,
  createSuccessResponse,
  ErrorCode,
  handleCORS,
} from "../_shared/utils/index.ts";
import type { IntegrationCredentials, Message, MessageInsert } from "@/types";

// Providers - nova arquitetura de adapters
import { sendMedia, sendText } from "../_shared/providers/index.ts";
import type {
  MediaMessage,
  ProviderCredentials,
  ProviderName,
  SendResult,
} from "../_shared/providers/index.ts";

// =============================================================================
// TYPES
// =============================================================================

interface LogContext {
  businessId?: string;
  contactId?: string;
  agentId?: string;
  sessionId?: string;
  platform?: string;
  contactPhone?: string;
  data?: Record<string, unknown>;
  durationMs?: number;
  [key: string]:
    | string
    | number
    | boolean
    | Record<string, unknown>
    | undefined;
}

interface SendMessagePayload {
  message: Message;
  platform: {
    service: string;
    credentials: IntegrationCredentials;
  };
  contact: {
    id: string;
    phone: string;
    business_id?: string;
    sessionID?: string;
    [key: string]: string | number | boolean | undefined;
  };
  agent: {
    id: string;
    fullResponse?: string;
    [key: string]: string | number | boolean | undefined;
  };
  session: {
    id: string;
    [key: string]: string | number | boolean | undefined;
  };
  metadata?: {
    isSplit?: boolean;
    splitIndex?: number;
    totalParts?: number;
    splitGroupId?: string;
    iaResponse?: string;
    preparedAt?: string;
    [key: string]: string | number | boolean | undefined;
  };
  [key: string]: unknown;
}

interface WhatsAppResult {
  key?: { id?: string };
  id?: string;
  messageId?: string;
  [key: string]: unknown;
}

// =============================================================================
// MESSAGE PROCESSOR
// =============================================================================

async function processMessage(
  payload: SendMessagePayload,
  logCtx: LogContext,
): Promise<
  { success: boolean; error?: string; result?: Record<string, unknown> }
> {
  const { message, platform, contact } = payload;
  const { text, url, type } = message;

  const platformService = platform.service as ProviderName;
  const credentials = platform.credentials;

  if (!credentials) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      `Platform credentials not found for ${platformService}`,
      400,
    );
  }

  // Validação de campos obrigatórios
  if (!credentials.url && !credentials.instanceUrl && !credentials.baseUrl) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      "Platform URL is required",
      400,
    );
  }

  const phone = contact.phone;

  logger.info("Processing outgoing message", {
    ...logCtx,
    data: {
      platform: platformService,
      type,
      outputType: message.outputType,
      hasUrl: !!url,
      hasText: !!text,
      isSplit: payload.metadata?.isSplit,
      splitIndex: payload.metadata?.splitIndex,
    },
  });

  // Validação
  if (!text?.trim() && !url?.trim()) {
    logger.warn("Empty message, skipping", logCtx);
    return { success: false, error: "Empty message" };
  }

  try {
    let result: SendResult;

    // Prepara credentials no formato esperado pelo provider
    const providerCredentials = normalizeCredentials(
      platformService,
      credentials,
    );

    // Decide se envia como mídia ou texto
    const isMedia = url?.trim() &&
      ["image", "video", "document", "audio", "ptt", "sticker"].includes(type);

    if (isMedia) {
      // Converte para MediaMessage
      const media: MediaMessage = {
        type: type as MediaMessage["type"],
        url: url!,
        caption: text,
        filename: message.docName,
        mimeType: message.mimetype,
      };

      logger.info(`Sending ${type} message via ${platformService}`, {
        ...logCtx,
        data: { hasCaption: !!text },
      });

      result = await sendMedia(
        platformService,
        providerCredentials,
        phone,
        media,
      );
    } else if (text?.trim()) {
      logger.info("Sending text message", {
        ...logCtx,
        data: { chars: text.length },
      });

      result = await sendText(
        platformService,
        providerCredentials,
        phone,
        text,
      );
    } else {
      throw new Error("No valid content to send");
    }

    if (!result.success) {
      throw new Error(result.error || "Failed to send message");
    }

    logger.success("Message sent to WhatsApp", {
      ...logCtx,
      data: { messageId: result.messageId },
    });

    // Busca session data para salvar mensagem
    const { data: session, error: sessionError } = await supabase
      .from("sessions")
      .select("business_id, integration_id")
      .eq("id", payload.session.id)
      .single();

    if (sessionError || !session) {
      logger.warn("Session not found for message save", {
        ...logCtx,
        error: sessionError?.message,
      });
    }

    // Salvar mensagem OUTGOING no banco
    await saveOutgoingMessage(
      payload,
      result.raw as WhatsAppResult || { messageId: result.messageId },
      platformService,
      session,
      logCtx,
    );

    return {
      success: true,
      result: result.raw as Record<string, unknown>,
    };
  } catch (err) {
    logger.error("Failed to send message", { ...logCtx, error: err });
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// =============================================================================
// CREDENTIALS NORMALIZATION
// =============================================================================

/**
 * Normaliza credentials para o formato esperado pelo provider.
 * Cada provider tem campos diferentes, esta função padroniza.
 */
function normalizeCredentials(
  platform: ProviderName,
  credentials: IntegrationCredentials,
): ProviderCredentials {
  switch (platform) {
    case "uazapi":
      return {
        provider: "uazapi",
        url: (credentials.url || credentials.instanceUrl ||
          credentials.baseUrl) as string,
        token: credentials.token as string,
      };

    case "z-api":
      return {
        provider: "z-api",
        url: (credentials.url || credentials.instanceUrl) as string,
        token: credentials.token as string,
        clientToken: credentials.clientToken as string,
      };

    case "evolution":
      return {
        provider: "evolution",
        url: (credentials.url || credentials.baseUrl) as string,
        apikey: credentials.apikey as string,
        instanceName:
          (credentials.instanceName || credentials.instance) as string,
      };

    case "whatsapp-cloud":
      return {
        provider: "whatsapp-cloud",
        url: (credentials.url || "https://graph.facebook.com/v18.0") as string,
        accessToken: credentials.accessToken as string,
        phoneNumberId: credentials.phoneNumberId as string,
        businessAccountId: credentials.businessAccountId as string,
      };

    default:
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        `Unsupported platform: ${platform}`,
        400,
      );
  }
}

// =============================================================================
// SAVE TO DATABASE
// =============================================================================

async function saveOutgoingMessage(
  payload: SendMessagePayload,
  whatsappResult: WhatsAppResult,
  platformService: string,
  session: { business_id: string; integration_id: string } | null,
  logCtx: LogContext,
): Promise<void> {
  try {
    const saveStart = performance.now();

    if (!session) {
      throw new Error("Session data not provided");
    }

    const splitGroupId = payload.metadata?.isSplit
      ? (payload.metadata.splitGroupId || crypto.randomUUID())
      : null;

    const messageInsert: MessageInsert = {
      session_id: payload.session.id,
      business_id: session.business_id,
      contact_id: payload.contact.id,
      agent_id: payload.agent.id,
      integration_id: session.integration_id,

      direction: "outgoing",
      type: payload.message.outputType || payload.message.type,
      content: payload.message.text || "",
      original_content: payload.agent?.fullResponse || payload.message.text ||
        "",

      media_url: payload.message.url || null,
      media_type: payload.message.mimetype || null,
      media_size: null,

      platform: platformService,
      platform_message_id: whatsappResult.key?.id ||
        whatsappResult.id ||
        whatsappResult.messageId || null,

      was_transcribed: false,
      was_analyzed: false,
      audio_generated: (payload.message.outputType === "audio" ||
        payload.message.type === "audio") && !!payload.message.url,

      is_split: payload.metadata?.isSplit || false,
      split_index: payload.metadata?.splitIndex || null,
      total_parts: payload.metadata?.totalParts || null,
      split_group_id: splitGroupId,

      metadata: {
        ia_response: payload.metadata?.iaResponse || null,
        prepared_at: payload.metadata?.preparedAt || null,
        wa_msg_id: whatsappResult.key?.id ||
          whatsappResult.id ||
          whatsappResult.messageId,
      },
    };

    const { error } = await supabase.from("messages").insert(messageInsert);

    if (error) throw error;

    const elapsed = Math.round(performance.now() - saveStart);

    logger.success("Outgoing message saved", {
      ...logCtx,
      durationMs: elapsed,
      data: {
        is_split: messageInsert.is_split,
        split_index: messageInsert.split_index,
        audio_generated: messageInsert.audio_generated,
      },
    });
  } catch (error) {
    // Não falha o envio se o save falhar
    logger.error("Failed to save outgoing message", { ...logCtx, error });
  }
}

// =============================================================================
// MAIN HANDLER
// =============================================================================

Deno.serve(async (req) => {
  // CORS
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

  const start = performance.now();

  try {
    // Validação Content-Type
    const contentType = req.headers.get("content-type");
    if (!contentType?.includes("application/json")) {
      return createErrorResponse(
        ErrorCode.VALIDATION_ERROR,
        400,
        "Content-Type must be application/json",
      );
    }

    // Parse body
    let payload: SendMessagePayload;
    try {
      const text = await req.text();
      if (!text || text.trim().length === 0) {
        return createErrorResponse(
          ErrorCode.VALIDATION_ERROR,
          400,
          "Request body cannot be empty",
        );
      }
      payload = JSON.parse(text);
    } catch (parseError) {
      const errorMsg = parseError instanceof Error
        ? parseError.message
        : String(parseError);
      return createErrorResponse(
        ErrorCode.VALIDATION_ERROR,
        400,
        `Failed to parse JSON: ${errorMsg}`,
      );
    }

    // Context de log
    const logCtx: LogContext = {
      businessId: payload.contact?.business_id,
      sessionId: payload.session?.id,
      contactPhone: payload.contact?.phone,
      platform: payload.platform?.service,
    };

    logger.info("Send-message started", {
      ...logCtx,
      data: {
        type: payload.message?.type,
        outputType: payload.message?.outputType,
        isSplit: payload.metadata?.isSplit,
        splitIndex: payload.metadata?.splitIndex,
      },
    });

    // Validações
    if (!payload.contact?.phone) {
      return createErrorResponse(
        ErrorCode.VALIDATION_ERROR,
        400,
        "contact.phone is required",
      );
    }

    if (!payload.platform?.service) {
      return createErrorResponse(
        ErrorCode.VALIDATION_ERROR,
        400,
        "platform.service is required",
      );
    }

    // Processa e envia
    const result = await processMessage(payload, logCtx);

    const elapsed = Math.round(performance.now() - start);

    if (result.success) {
      logger.success("Send-message completed", {
        ...logCtx,
        durationMs: elapsed,
      });
      return createSuccessResponse(result, elapsed);
    } else {
      logger.warn("Send-message failed", {
        ...logCtx,
        durationMs: elapsed,
        data: { error: result.error },
      });
      return createErrorResponse(
        ErrorCode.PLATFORM_ERROR,
        500,
        result.error || "Failed to send message",
      );
    }
  } catch (error) {
    if (error instanceof AppError) {
      logger.error("Request failed", {
        data: {
          code: error.code,
          message: error.message,
          context: error.context,
        },
      });
      return createErrorResponse(error.code, error.statusCode, error.message);
    }

    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Send-message fatal error", { error: errorMessage });

    return createErrorResponse(
      ErrorCode.PROCESSING_ERROR,
      500,
      errorMessage,
    );
  }
});
