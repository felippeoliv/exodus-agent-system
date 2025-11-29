// =============================================================================
// SEND-MESSAGE - Envia mensagens para WhatsApp via plataforma
// =============================================================================
// Fluxo:
// 1. Recebe mensagem preparada do prepare-message
// 2. Valida payload
// 3. Envia para a plataforma (UAZApi, Z-API, Evolution)
// 4. Salva mensagem OUTGOING no banco
// 5. Retorna resultado
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import { saveToChatHistory } from "../_shared/chat-history.ts";
import type { IntegrationCredentials, Message, MessageInsert } from "@/types";

// Local types for send-message
interface WhatsAppResult {
  key?: {
    id?: string;
  };
  id?: string;
  messageId?: string;
  [key: string]: unknown;
}

interface ApiRequestBody {
  number?: string;
  phone?: string;
  text?: string;
  message?: string;
  type?: string;
  file?: string;
  url?: string;
  image?: string;
  video?: string;
  audio?: string;
  document?: string;
  caption?: string;
  fileName?: string;
  docName?: string;
  mediaUrl?: string;
  mediatype?: string;
  [key: string]: string | number | boolean | undefined;
}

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

// ==================== UAZAPI HELPERS ====================
async function sendUazapiRequest(
  endpoint: string,
  body: ApiRequestBody,
  credentials: IntegrationCredentials,
  logCtx: LogContext,
): Promise<Record<string, unknown>> {
  const baseUrl = credentials.url || "https://free.uazapi.com";
  const url = `${baseUrl}${endpoint}`;

  logger.debug("UAZApi request", { ...logCtx, data: { endpoint } });

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      token: credentials.token as string,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`UAZApi ${response.status}: ${errorText.slice(0, 100)}`);
  }

  const result = await response.json();

  logger.success("UAZApi request successful", {
    ...logCtx,
    data: { messageId: result?.key?.id || result?.id },
  });

  return result;
}

async function sendUazapiText(
  credentials: IntegrationCredentials,
  phone: string,
  text: string,
  logCtx: LogContext,
): Promise<Record<string, unknown>> {
  logger.info("Sending text message", {
    ...logCtx,
    data: { chars: text.length },
  });

  return await sendUazapiRequest(
    "/send/text",
    { number: phone, text },
    credentials,
    logCtx,
  );
}

async function sendUazapiMedia(
  credentials: IntegrationCredentials,
  phone: string,
  message: Message,
  logCtx: LogContext,
): Promise<Record<string, unknown>> {
  logger.info(`Sending ${message.type} message`, {
    ...logCtx,
    data: { hasCaption: !!message.text },
  });

  const body: ApiRequestBody = {
    number: phone,
    type: message.type,
    file: message.url,
  };

  // Caption para imagens/vídeos
  if (message.text && (message.type === "image" || message.type === "video")) {
    body.text = message.text;
  }

  // Nome do documento
  if (message.docName && message.type === "document") {
    body.docName = message.docName;
  }

  return await sendUazapiRequest("/send/media", body, credentials, logCtx);
}

// ==================== Z-API HELPERS ====================
async function sendZApiRequest(
  endpoint: string,
  body: ApiRequestBody,
  credentials: IntegrationCredentials,
  logCtx: LogContext,
): Promise<Record<string, unknown>> {
  const baseUrl = credentials.url || credentials.instanceUrl;
  const url = `${baseUrl}${endpoint}`;

  logger.debug("Z-API request", { ...logCtx, data: { endpoint } });

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Client-Token": credentials.clientToken as string,
      "Authorization": `Bearer ${credentials.token}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Z-API ${response.status}: ${errorText.slice(0, 100)}`);
  }

  return await response.json();
}

async function sendZApiText(
  credentials: IntegrationCredentials,
  phone: string,
  text: string,
  logCtx: LogContext,
): Promise<Record<string, unknown>> {
  logger.info("Sending Z-API text", {
    ...logCtx,
    data: { chars: text.length },
  });

  return await sendZApiRequest(
    "/send-text",
    { phone, message: text },
    credentials,
    logCtx,
  );
}

async function sendZApiMedia(
  credentials: IntegrationCredentials,
  phone: string,
  message: Message,
  logCtx: LogContext,
): Promise<Record<string, unknown>> {
  logger.info(`Sending Z-API ${message.type}`, logCtx);

  let endpoint = "";
  const body: ApiRequestBody = { phone };

  switch (message.type) {
    case "image":
      endpoint = "/send-image";
      body.image = message.url;
      if (message.text) body.caption = message.text;
      break;
    case "video":
      endpoint = "/send-video";
      body.video = message.url;
      if (message.text) body.caption = message.text;
      break;
    case "audio":
      endpoint = "/send-audio";
      body.audio = message.url;
      break;
    case "document":
      endpoint = "/send-document";
      body.document = message.url;
      if (message.docName) body.fileName = message.docName;
      break;
    default:
      throw new Error(`Unsupported Z-API media type: ${message.type}`);
  }

  return await sendZApiRequest(endpoint, body, credentials, logCtx);
}

// ==================== EVOLUTION HELPERS ====================
async function sendEvolutionRequest(
  endpoint: string,
  body: ApiRequestBody,
  credentials: IntegrationCredentials,
  logCtx: LogContext,
): Promise<Record<string, unknown>> {
  const baseUrl = credentials.url || credentials.baseUrl;
  const url = `${baseUrl}${endpoint}`;

  logger.debug("Evolution request", { ...logCtx, data: { endpoint } });

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": credentials.apikey as string,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Evolution ${response.status}: ${errorText.slice(0, 100)}`);
  }

  return await response.json();
}

async function sendEvolutionText(
  credentials: IntegrationCredentials,
  phone: string,
  text: string,
  instanceName: string,
  logCtx: LogContext,
): Promise<Record<string, unknown>> {
  logger.info("Sending Evolution text", {
    ...logCtx,
    data: { chars: text.length },
  });

  return await sendEvolutionRequest(
    `/message/sendText/${instanceName}`,
    {
      number: phone,
      text: text,
    },
    credentials,
    logCtx,
  );
}

async function sendEvolutionMedia(
  credentials: IntegrationCredentials,
  phone: string,
  message: Message,
  instanceName: string,
  logCtx: LogContext,
): Promise<Record<string, unknown>> {
  logger.info(`Sending Evolution ${message.type}`, logCtx);

  const body: ApiRequestBody = {
    number: phone,
    mediaUrl: message.url,
  };

  if (message.text) body.caption = message.text;
  if (message.docName) body.fileName = message.docName;

  let endpoint = "";
  switch (message.type) {
    case "image":
      endpoint = `/message/sendMedia/${instanceName}`;
      body.mediatype = "image";
      break;
    case "video":
      endpoint = `/message/sendMedia/${instanceName}`;
      body.mediatype = "video";
      break;
    case "audio":
      endpoint = `/message/sendWhatsAppAudio/${instanceName}`;
      break;
    case "document":
      endpoint = `/message/sendMedia/${instanceName}`;
      body.mediatype = "document";
      break;
    default:
      throw new Error(`Unsupported Evolution media type: ${message.type}`);
  }

  return await sendEvolutionRequest(endpoint, body, credentials, logCtx);
}

// ==================== MESSAGE PROCESSOR ====================
async function processMessage(
  payload: SendMessagePayload,
  logCtx: LogContext,
): Promise<
  { success: boolean; error?: string; result?: Record<string, unknown> }
> {
  const { message, platform, contact, agent } = payload;
  const { text, url, type, outputType } = message;

  // Extrai plataforma e credenciais
  // platform agora é um objeto Integration completo
  const platformService = platform.service;
  const credentials = platform.credentials;

  if (!credentials) {
    logger.error("Platform credentials not found", {
      ...logCtx,
      data: {
        platformService,
        hasPlatform: !!platform,
        platformKeys: platform ? Object.keys(platform) : [],
      },
    });
    throw new Error(`Platform credentials not found for ${platformService}`);
  }

  // Validação específica de credenciais por plataforma
  // IMPORTANTE: Cada plataforma tem suas próprias credenciais obrigatórias
  // UAZApi: token, Z-API: token + clientToken, Evolution: apikey + instanceName
  if (platformService === "uazapi" && !credentials.token) {
    logger.error("UAZApi token missing", {
      ...logCtx,
      data: { credentialsKeys: Object.keys(credentials) },
    });
    throw new Error("UAZApi token is required but missing in credentials");
  }

  const phone = contact.phone;

  logger.info("Processing outgoing message", {
    ...logCtx,
    data: {
      platform: platformService,
      type,
      outputType,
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
    let result;

    // Envia baseado na plataforma
    switch (platformService) {
      case "uazapi":
        if (
          url?.trim() &&
          ["image", "video", "document", "audio", "ptt", "sticker"].includes(
            type,
          )
        ) {
          result = await sendUazapiMedia(credentials, phone, message, logCtx);
        } else if (text?.trim()) {
          result = await sendUazapiText(credentials, phone, text, logCtx);
        } else {
          throw new Error("No valid content");
        }
        break;

      case "z-api":
        if (
          url?.trim() &&
          ["image", "video", "document", "audio", "ptt"].includes(type)
        ) {
          result = await sendZApiMedia(credentials, phone, message, logCtx);
        } else if (text?.trim()) {
          result = await sendZApiText(credentials, phone, text, logCtx);
        } else {
          throw new Error("No valid content");
        }
        break;

      case "evolution": {
        const instanceName =
          (credentials.instanceName || credentials.instance) as string;
        if (!instanceName) throw new Error("Evolution instance name not found");

        if (
          url?.trim() &&
          ["image", "video", "document", "audio"].includes(type)
        ) {
          result = await sendEvolutionMedia(
            credentials,
            phone,
            message,
            instanceName,
            logCtx,
          );
        } else if (text?.trim()) {
          result = await sendEvolutionText(
            credentials,
            phone,
            text,
            instanceName,
            logCtx,
          );
        } else {
          throw new Error("No valid content");
        }
        break;
      }

      default:
        throw new Error(`Unsupported platform: ${platformService}`);
    }

    logger.success("Message sent to WhatsApp", logCtx);

    // Busca session data (usado em saveOutgoingMessage E saveToChatHistory)
    const { data: session, error: sessionError } = await supabase
      .from("sessions")
      .select("business_id, integration_id")
      .eq("id", payload.session.id)
      .single();

    if (sessionError || !session) {
      logger.warn("Session not found for chat history save", {
        ...logCtx,
        error: sessionError?.message,
      });
    }

    // ✅ Salvar mensagem OUTGOING no banco (messages table)
    await saveOutgoingMessage(
      payload,
      result,
      platformService,
      session,
      logCtx,
    );

    // ✅ Salvar mensagem na memória do agent (chat_histories)
    // CRÍTICO para journeys: LangChain não vê essas mensagens, então salvamos manualmente
    if (session) {
      await saveToChatHistory({
        session_id: payload.session.id,
        business_id: session.business_id,
        contact_id: contact.id,
        agent_id: agent.id,
        integration_id: session.integration_id,
        direction: "outgoing",
        content: text || "",
        metadata: {
          source: payload.metadata?.source || "send-message", // journey | manual | etc
          journey_id: payload.metadata?.journey_id,
          step_id: payload.metadata?.step_id,
          is_split: payload.metadata?.isSplit,
          split_index: payload.metadata?.splitIndex,
        },
      });
    }

    return {
      success: true,
      result,
    };
  } catch (err) {
    logger.error("Failed to send message", { ...logCtx, error: err });
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// ==================== SAVE TO DATABASE ====================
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

    // Prepara split_group_id
    const splitGroupId = payload.metadata?.isSplit
      ? (payload.metadata.splitGroupId || crypto.randomUUID())
      : null;

    // ✅ Monta MessageInsert (consistente com process-message)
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

// ==================== MAIN HANDLER ====================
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
    let payload;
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
      logger.error("JSON parse failed", { error: parseError });

      return new Response(
        JSON.stringify({
          success: false,
          error: "INVALID_JSON",
          message: `Failed to parse JSON: ${
            parseError instanceof Error
              ? parseError.message
              : String(parseError)
          }`,
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Context de log
    const logCtx = {
      businessId: payload.contact?.business_id,
      sessionId: payload.session?.id,
      contactPhone: payload.contact?.phone,
      platform: payload.platform?.service || payload.platform,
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
      logger.error("Missing phone number", logCtx);

      return new Response(
        JSON.stringify({
          success: false,
          error: "MISSING_PHONE",
          message: "contact.phone is required",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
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
    } else {
      logger.warn("Send-message completed with errors", {
        ...logCtx,
        durationMs: elapsed,
        data: { error: result.error },
      });
    }

    return new Response(
      JSON.stringify({
        success: result.success,
        result,
        elapsed_ms: elapsed,
      }),
      {
        status: result.success ? 200 : 500,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      },
    );
  } catch (error) {
    logger.error("Send-message fatal error", { error });

    return new Response(
      JSON.stringify({
        success: false,
        error: "SEND_MESSAGE_ERROR",
        message: error instanceof Error ? error.message : String(error),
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
