// =============================================================================
// RECEIVE-MESSAGE - Recebe webhooks das plataformas WhatsApp
// =============================================================================
// Fluxo:
// 1. Detecta plataforma (UAZApi, Z-API, Evolution)
// 2. Normaliza payload para formato padrão
// 3. Cria/busca contato
// 4. Detecta agente (via keywords ou "any")
// 5. Cria/busca sessão
// 6. Cria/busca deal (se necessário)
// 7. Invoca process-message de forma assíncrona
// 8. Retorna 200 imediatamente
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import { getOrCreateDeal } from "../_shared/crm-helper.ts";
import type {
  Agent,
  Contact,
  ContactUpdates,
  Deal as _Deal,
  MessageContext,
  NormalizedWebhookMessage,
  Session,
  WebhookPayload,
} from "@/types";

// ==================== HASH HELPER ====================
async function createHash(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ==================== PLATFORM DETECTION ====================
function detectPlatform(
  body: WebhookPayload,
  headers: Record<string, string>,
): string | null {
  // UAZApi: User-Agent específico
  const userAgent = headers["user-agent"] || headers["User-Agent"];
  if (userAgent?.includes("uazapiGO-Webhook/1.0")) {
    return "uazapi";
  }

  // Z-API: header específico
  const zApiToken = headers["z-api-token"] || headers["Z-Api-Token"];
  if (zApiToken && body?.type === "ReceivedCallback") {
    return "z-api";
  }

  // Evolution API: estrutura específica
  if (body?.event && body?.instance && body?.data?.key?.remoteJid) {
    return "evolution";
  }

  return null;
}

// ==================== NORMALIZATION - UAZAPI ====================
async function normalizeUAZApi(
  body: WebhookPayload,
): Promise<NormalizedWebhookMessage | null> {
  try {
    const message = body.message;
    const chat = body.chat;

    if (!message || message.fromMe === true) {
      return null;
    }

    let messageType = "text";
    let text = null;
    let mimetype = null;
    let fileSize = null;
    let mediaUrl = null;
    let caption = "";

    switch (message.messageType) {
      case "TextMessage":
      case "Conversation":
      case "ExtendedTextMessage":
        messageType = "text";
        text = message.text || message.content || null;
        break;

      case "ImageMessage":
        messageType = "image";
        caption = message.text || message.caption || "";
        text = caption;
        mediaUrl = message.fileURL || message.mediaUrl || message.url || null;
        mimetype = message.mimetype || "image/jpeg";
        fileSize = message.fileLength || message.size || null;
        break;

      case "VideoMessage":
        messageType = "video";
        caption = message.text || message.caption || "";
        text = caption;
        mediaUrl = message.fileURL || message.mediaUrl || message.url || null;
        mimetype = message.mimetype || "video/mp4";
        fileSize = message.fileLength || message.size || null;
        break;

      case "AudioMessage":
      case "VoiceMessage":
      case "PttMessage":
        messageType = "audio";
        text = null;
        mediaUrl = message.fileURL || message.mediaUrl || message.url || null;
        mimetype = message.mimetype || "audio/ogg";
        fileSize = message.fileLength || message.size || null;
        break;

      case "DocumentMessage":
        messageType = "document";
        caption = message.text || message.caption || message.fileName || "";
        text = caption;
        mediaUrl = message.fileURL || message.mediaUrl || message.url || null;
        mimetype = message.mimetype || "application/pdf";
        fileSize = message.fileLength || message.size || null;
        break;

      case "StickerMessage":
        messageType = "sticker";
        text = "";
        mediaUrl = message.fileURL || message.mediaUrl || message.url || null;
        mimetype = message.mimetype || "image/webp";
        fileSize = message.fileLength || message.size || null;
        break;

      case "ContactMessage":
        messageType = "contact";
        text = message.text || message.content?.displayName || message.vcard ||
          null;
        break;

      case "LocationMessage":
        messageType = "location";
        text = JSON.stringify({
          latitude: message.latitude || message.degreesLatitude,
          longitude: message.longitude || message.degreesLongitude,
          name: message.name,
          address: message.address,
        });
        mediaUrl = body.location?.url || null;
        break;

      default:
        logger.warn("Unsupported message type", {
          data: { type: message.messageType },
        });
        return null;
    }

    // Telefone
    let phone = message.sender_pn || chat?.phone || chat?.wa_chatid ||
      message.chatid || message.sender || "";
    phone = phone.replace(/[\s\-]/g, "").replace("@s.whatsapp.net", "").replace(
      "@g.us",
      "",
    );
    if (!phone.startsWith("+")) {
      phone = "+" + phone;
    }

    const name = message.senderName || message.pushName || chat?.name ||
      chat?.wa_name ||
      chat?.wa_contactName || chat?.lead_fullName || chat?.lead_name || phone;

    const email = chat?.lead_email || undefined;

    const chatId = message.chatid || message.key?.remoteJid || chat?.chatid ||
      chat?.wa_chatid || phone;
    const isGroup = message.isGroup || chat?.wa_isGroup ||
      chatId.includes("@g.us") || false;

    const credentialsHash = await createHash(body.token || "");

    return {
      messageId: message.messageid || message.id || message.key?.id ||
        crypto.randomUUID(),
      platform: "uazapi",
      timestamp: message.messageTimestamp
        ? message.messageTimestamp * 1000
        : Date.now(),
      phone,
      name,
      email,
      message: {
        type: messageType,
        text: text || "",
        url: mediaUrl || undefined,
        caption,
        mimetype: mimetype || undefined,
        fileSize: fileSize || undefined,
      },
      chatId,
      isGroup,
      isFromMe: message.fromMe || false,
      quotedMessageId: message.quotedMessageId ||
        message.contextInfo?.stanzaId || undefined,
      credentialsHash,
      rawPayload: body,
    };
  } catch (error) {
    logger.error("UAZApi normalization failed", { error });
    return null;
  }
}

// ==================== NORMALIZATION - Z-API ====================
async function normalizeZApi(
  body: WebhookPayload,
  token: string,
): Promise<NormalizedWebhookMessage | null> {
  try {
    if (body.type !== "ReceivedCallback" || body.fromMe === true) {
      return null;
    }

    let phone = body.phone || "";
    if (!phone.startsWith("+")) {
      phone = "+" + phone;
    }

    let messageType = "text";
    let url;
    let text = body.text?.message || "";
    let mimetype;
    let fileSize;
    let caption = "";

    if (body.audio) {
      messageType = "audio";
      url = body.audio.audioUrl;
      mimetype = body.audio.mimetype || "audio/ogg";
      text = "";
    } else if (body.image) {
      messageType = "image";
      url = body.image.imageUrl;
      mimetype = body.image.mimetype || "image/jpeg";
      caption = body.image.caption || text;
    } else if (body.video) {
      messageType = "video";
      url = body.video.videoUrl;
      mimetype = body.video.mimetype || "video/mp4";
      caption = body.video.caption || text;
    } else if (body.document) {
      messageType = "document";
      url = body.document.documentUrl;
      mimetype = body.document.mimetype;
      caption = body.document.fileName || text;
    } else if (body.sticker) {
      messageType = "sticker";
      url = body.sticker.stickerUrl;
      mimetype = "image/webp";
      text = "";
    } else if (body.location) {
      messageType = "location";
      url = body.location.url;
      text = JSON.stringify({
        latitude: body.location.latitude,
        longitude: body.location.longitude,
        name: body.location.name,
        address: body.location.address,
      });
    }

    const credentialsHash = await createHash(token);

    return {
      messageId: body.messageId || crypto.randomUUID(),
      platform: "z-api",
      timestamp: body.timestamp || Date.now(),
      phone,
      name: body.senderName || body.chatName || phone,
      message: {
        type: messageType,
        text,
        url,
        caption,
        mimetype,
        fileSize,
      },
      chatId: body.chatId || phone,
      isGroup: body.isGroup || false,
      isFromMe: false,
      credentialsHash,
      rawPayload: body,
    };
  } catch (error) {
    logger.error("Z-API normalization failed", { error });
    return null;
  }
}

// ==================== NORMALIZATION - EVOLUTION ====================
async function normalizeEvolution(
  body: WebhookPayload,
): Promise<NormalizedWebhookMessage | null> {
  try {
    const data = body.data;
    const key = data.key;
    const message = data.message;

    if (!key || !message || key.fromMe === true) {
      return null;
    }

    let phone = key.remoteJid.replace("@s.whatsapp.net", "").replace(
      "@g.us",
      "",
    );
    if (!phone.startsWith("+")) {
      phone = "+" + phone;
    }

    const name = data.pushName || phone;

    let messageType = "text";
    let text = "";
    let url;
    let mimetype;
    let fileSize;
    let caption = "";

    if (message.conversation) {
      text = message.conversation;
    } else if (message.extendedTextMessage) {
      text = message.extendedTextMessage.text;
    } else if (message.imageMessage) {
      messageType = "image";
      caption = message.imageMessage.caption || "";
      text = caption;
      url = message.imageMessage.url;
      mimetype = message.imageMessage.mimetype;
      fileSize = message.imageMessage.fileLength;
    } else if (message.videoMessage) {
      messageType = "video";
      caption = message.videoMessage.caption || "";
      text = caption;
      url = message.videoMessage.url;
      mimetype = message.videoMessage.mimetype;
      fileSize = message.videoMessage.fileLength;
    } else if (message.audioMessage) {
      messageType = "audio";
      url = message.audioMessage.url;
      mimetype = message.audioMessage.mimetype;
      fileSize = message.audioMessage.fileLength;
    } else if (message.documentMessage) {
      messageType = "document";
      caption = message.documentMessage.fileName || "";
      text = caption;
      url = message.documentMessage.url;
      mimetype = message.documentMessage.mimetype;
      fileSize = message.documentMessage.fileLength;
    } else if (message.stickerMessage) {
      messageType = "sticker";
      url = message.stickerMessage.url;
      mimetype = "image/webp";
    } else if (message.locationMessage) {
      messageType = "location";
      text = JSON.stringify({
        latitude: message.locationMessage.degreesLatitude,
        longitude: message.locationMessage.degreesLongitude,
        name: message.locationMessage.name,
        address: message.locationMessage.address,
      });
    }

    const credentialsHash = await createHash(body.instance);

    return {
      messageId: key.id,
      platform: "evolution",
      timestamp: data.messageTimestamp * 1000,
      phone,
      name,
      message: {
        type: messageType,
        text,
        url,
        caption,
        mimetype,
        fileSize,
      },
      chatId: key.remoteJid,
      isGroup: key.remoteJid.includes("@g.us"),
      isFromMe: false,
      credentialsHash,
      rawPayload: body,
    };
  } catch (error) {
    logger.error("Evolution normalization failed", { error });
    return null;
  }
}

// ==================== MAIN NORMALIZER ====================
async function normalizeMessage(
  body: WebhookPayload,
  platform: string,
  headers: Record<string, string>,
): Promise<NormalizedWebhookMessage | null> {
  switch (platform) {
    case "uazapi":
      return await normalizeUAZApi(body);
    case "z-api": {
      const token = headers["z-api-token"] || headers["Z-Api-Token"] || "";
      return await normalizeZApi(body, token);
    }
    case "evolution":
      return await normalizeEvolution(body);
    default:
      return null;
  }
}

// ==================== VALIDATION ====================
function validateNormalizedMessage(msg: NormalizedWebhookMessage): boolean {
  if (!msg.messageId || !msg.phone || !msg.chatId) {
    return false;
  }

  if (!msg.phone.match(/^\+\d{10,15}$/)) {
    return false;
  }

  if (msg.message.url && !msg.message.url.match(/^https?:\/\/.+/)) {
    return false;
  }

  return true;
}

// ==================== DATABASE HELPERS ====================
async function getOrCreateContact(
  normalized: NormalizedWebhookMessage,
  businessId: string,
): Promise<Contact> {
  const { data: existingContact } = await supabase
    .from("contacts")
    .select("*")
    .eq("business_id", businessId)
    .eq("phone", normalized.phone)
    .single();

  if (existingContact) {
    const updates: ContactUpdates = { updated_at: new Date().toISOString() };

    if (existingContact.name !== normalized.name) {
      updates.name = normalized.name;
    }

    if (normalized.email && existingContact.email !== normalized.email) {
      updates.email = normalized.email;
    }

    if (Object.keys(updates).length > 1) {
      await supabase
        .from("contacts")
        .update(updates)
        .eq("id", existingContact.id);

      return { ...existingContact, ...updates };
    }

    return existingContact;
  }

  const { data: newContact, error } = await supabase
    .from("contacts")
    .insert({
      business_id: businessId,
      phone: normalized.phone,
      name: normalized.name,
      email: normalized.email || null,
      status: "active",
    })
    .select()
    .single();

  if (error) throw error;

  return newContact;
}

async function detectAgent(
  integrationId: string,
  messageText: string,
): Promise<Agent | null> {
  const { data: agentIntegrations, error } = await supabase
    .from("agent_integrations")
    .select(`*, agents!inner(*)`)
    .eq("integration_id", integrationId)
    .eq("agents.status", "active");

  if (error || !agentIntegrations || agentIntegrations.length === 0) {
    return null;
  }

  const lowerText = messageText.toLowerCase();

  // 1. KEYWORD match (prioridade)
  const keywordAgents = agentIntegrations.filter((ai) =>
    ai.trigger_type === "keyword"
  );
  for (const ai of keywordAgents) {
    if (ai.trigger_keywords && Array.isArray(ai.trigger_keywords)) {
      for (const keyword of ai.trigger_keywords) {
        if (lowerText.includes(keyword.toLowerCase())) {
          return ai.agents;
        }
      }
    }
  }

  // 2. ANY (catch-all)
  const anyAgent = agentIntegrations.find((ai) => ai.trigger_type === "any");
  if (anyAgent) {
    return anyAgent.agents;
  }

  return null;
}

async function getOrCreateSession(
  contactId: string,
  agentId: string,
  integrationId: string,
  businessId: string,
): Promise<Session> {
  const { data: existingSession } = await supabase
    .from("sessions")
    .select("*")
    .eq("contact_id", contactId)
    .eq("agent_id", agentId)
    .eq("status", "active")
    .single();

  if (existingSession) {
    return existingSession;
  }

  const { data: newSession, error } = await supabase
    .from("sessions")
    .insert({
      business_id: businessId,
      contact_id: contactId,
      agent_id: agentId,
      integration_id: integrationId,
      status: "active",
    })
    .select()
    .single();

  if (error) throw error;

  return newSession;
}

async function getIntegrationWithCredentials(integrationHash: string) {
  const { data: integration, error } = await supabase
    .from("integrations")
    .select("*")
    .eq("hash", integrationHash)
    .eq("status", "active")
    .single();

  if (error || !integration) {
    throw new Error("Integration not found");
  }

  return integration;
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
            "authorization, x-client-info, apikey, content-type, z-api-token",
        },
      });
    }

    const body = await req.json();
    const headers = Object.fromEntries(req.headers.entries());

    logger.info("Webhook received");

    // Detecta plataforma
    const platform = detectPlatform(body, headers);
    if (!platform) {
      logger.warn("Unknown platform");
      return new Response(
        JSON.stringify({ success: false, error: "UNKNOWN_PLATFORM" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Normaliza mensagem
    const normalized = await normalizeMessage(body, platform, headers);
    if (!normalized) {
      logger.info("Message skipped");
      return new Response(
        JSON.stringify({ success: true, message: "Message skipped" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Valida
    if (!validateNormalizedMessage(normalized)) {
      logger.warn("Invalid message");
      return new Response(
        JSON.stringify({ success: false, error: "INVALID_MESSAGE" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Ignora grupos
    if (normalized.isGroup) {
      logger.info("Group message ignored");
      return new Response(
        JSON.stringify({ success: true, message: "Group message ignored" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Busca integração completa
    const integration = await getIntegrationWithCredentials(
      normalized.credentialsHash,
    );

    const logCtx = {
      businessId: integration.business_id,
      platform: platform,
      contactPhone: normalized.phone,
    };

    logger.info("Integration loaded", logCtx);

    // Busca ou cria contato
    const contact = await getOrCreateContact(
      normalized,
      integration.business_id,
    );
    logCtx.contactPhone = contact.phone;

    logger.success("Contact ready", {
      ...logCtx,
      data: { contactId: contact.id },
    });

    // Verifica sessão ativa existente
    const { data: existingSession } = await supabase
      .from("sessions")
      .select("*, agents!inner(*)")
      .eq("contact_id", contact.id)
      .eq("integration_id", integration.id)
      .eq("status", "active")
      .single();

    let agent: Agent;
    let session: Session;

    if (existingSession) {
      agent = existingSession.agents;
      session = existingSession;

      logger.info("Using existing session", {
        ...logCtx,
        sessionId: session.id,
        agentId: agent.id,
      });
    } else {
      // Detecta novo agente
      agent = await detectAgent(integration.id, normalized.message.text);

      if (!agent) {
        logger.info("No agent triggered");
        return new Response(
          JSON.stringify({
            success: true,
            message: "No agent triggered",
            elapsed_ms: Math.round(performance.now() - start),
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      logger.success("Agent detected", {
        ...logCtx,
        data: { agentId: agent.id, agentName: agent.name },
      });

      // Cria nova sessão
      session = await getOrCreateSession(
        contact.id,
        agent.id,
        integration.id,
        integration.business_id,
      );

      logger.success("Session created", { ...logCtx, sessionId: session.id });
    }

    // Deal (apenas se agent tiver pipeline default ativo)
    const deal = await getOrCreateDeal(
      contact.id,
      agent.id,
      integration.business_id,
    );

    // Prepara contexto para process-message
    const context: MessageContext = {
      message: normalized.message,
      contact: {
        ...contact,
        sessionID: session.id,
      },
      agent,
      session,
      deal,
      platform: {
        service: integration.service,
        credentials: integration.credentials,
      },
      integration_hash: normalized.credentialsHash,
      timestamp: normalized.timestamp,
      messageId: normalized.messageId,
      chatId: normalized.chatId,
      quotedMessageId: normalized.quotedMessageId,
      rawPayload: normalized.rawPayload,
      allIntegrations: [],
      conversationHistory: [],
    };

    logger.info("Invoking process-message", {
      ...logCtx,
      sessionId: session.id,
      agentId: agent.id,
    });

    // Invoca process-message (async, não bloqueia)
    supabase.functions
      .invoke("process-message", { body: context })
      .catch((err) =>
        logger.error("process-message invocation failed", {
          ...logCtx,
          error: err,
        })
      );

    const elapsed = Math.round(performance.now() - start);

    logger.success("Webhook processed", {
      ...logCtx,
      sessionId: session.id,
      durationMs: elapsed,
    });

    return new Response(
      JSON.stringify({
        success: true,
        contact_id: contact.id,
        agent_id: agent.id,
        session_id: session.id,
        message_type: normalized.message.type,
        platform: integration.service,
        elapsed_ms: elapsed,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    logger.error("Fatal error in receive-message", { error });

    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        stack: error.stack,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});
