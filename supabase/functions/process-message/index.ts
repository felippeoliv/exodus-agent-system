// =============================================================================
// PROCESS-MESSAGE - Processa mensagens e envia para LangChain orchestrator
// =============================================================================
// Fluxo:
// 1. Recebe contexto do receive-message
// 2. Baixa mídia (se necessário e for UAZApi)
// 3. Transcreve áudio (Whisper) ou analisa imagem/vídeo/doc (GPT Vision/Gemini)
// 4. Salva mensagem INCOMING no banco
// 5. Aplica buffer logic com Redis
// 6. Agrega mensagens se houver buffer
// 7. Envia para LangChain orchestrator
// =============================================================================

import { serve } from "std/http/server.ts";
import { Redis } from "@upstash/redis";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";
import type { MessageContext, MessageInsert, MessageType } from "@/types";

// Local LogContext type for process-message
interface LogContext {
  businessId?: string;
  contactId?: string;
  agentId?: string;
  sessionId?: string;
  contactPhone?: string;
  platform?: string;
  data?: Record<string, unknown>;
  durationMs?: number;
  error?: unknown;
  [key: string]:
    | string
    | number
    | boolean
    | Record<string, unknown>
    | unknown
    | undefined;
}

interface MessageBlock {
  message: string;
  type: MessageType;
  timestamp: string;
  id: string;
  /** URL da mídia original (para multimodal) */
  mediaUrl?: string;
  /** MIME type da mídia */
  mimeType?: string;
}

/** Tipo de mídia para o orchestrator */
type MediaPartType =
  | "text"
  | "audio"
  | "image"
  | "video"
  | "document"
  | "sticker";

/** Parte de mídia para mensagens multimodais */
interface MediaPart {
  type: MediaPartType;
  /** Texto ou transcrição (para fallback) */
  text?: string;
  /** URL pública */
  url?: string;
  /** MIME type */
  mimeType?: string;
}

// ==================== DOWNLOAD DE MÍDIA UAZAPI ====================
async function downloadMediaFromUAZApi(
  messageId: string,
  integrationHash: string,
  logCtx: LogContext,
) {
  try {
    logger.info("Downloading UAZApi media", { ...logCtx, data: { messageId } });

    const { data: integration } = await supabase
      .from("integrations")
      .select("credentials")
      .eq("hash", integrationHash)
      .eq("provider_type", "whatsapp")
      .eq("status", "active")
      .single();

    if (!integration?.credentials?.url || !integration?.credentials?.token) {
      throw new Error("UAZApi credentials not found");
    }

    const response = await fetch(
      `${integration.credentials.url}/message/download`,
      {
        method: "POST",
        headers: {
          token: integration.credentials.token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: messageId,
          return_base64: false,
          return_link: true,
          transcribe: false,
        }),
      },
    );

    if (!response.ok) {
      throw new Error(`UAZApi download failed: ${response.status}`);
    }

    const result = await response.json();

    logger.success("Media downloaded", {
      ...logCtx,
      data: { url: result.fileURL },
    });

    return {
      fileURL: result.fileURL,
      mimetype: result.mimetype,
      fileSize: result.fileSize,
    };
  } catch (error) {
    logger.error("Media download failed", { ...logCtx, error });
    return null;
  }
}

// ==================== UPLOAD PARA SUPABASE STORAGE ====================
/**
 * Faz upload de mídia para o Supabase Storage e retorna URL pública permanente
 * Bucket: media-files (público)
 * Path: {business_id}/{contact_id}/{timestamp}_{filename}
 */
async function uploadToSupabaseStorage(
  fileUrl: string,
  mimeType: string,
  businessId: string,
  contactId: string,
  logCtx: LogContext,
): Promise<string | null> {
  try {
    logger.info("Uploading to Supabase Storage", {
      ...logCtx,
      data: { mimeType },
    });

    // Baixa o arquivo
    const response = await fetch(fileUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch file: ${response.status}`);
    }

    const fileBlob = await response.blob();
    const fileBuffer = await fileBlob.arrayBuffer();

    // Determina extensão baseado no mimeType
    const extensionMap: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
      "audio/ogg": "ogg",
      "audio/mpeg": "mp3",
      "audio/mp3": "mp3",
      "audio/mp4": "m4a",
      "audio/wav": "wav",
      "audio/webm": "webm",
      "audio/x-m4a": "m4a",
      "video/mp4": "mp4",
      "video/webm": "webm",
      "video/quicktime": "mov",
      "application/pdf": "pdf",
      "application/msword": "doc",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        "docx",
    };

    const extension = extensionMap[mimeType] || "bin";
    const timestamp = Date.now();
    const filename = `${timestamp}.${extension}`;
    const storagePath = `${businessId}/${contactId}/${filename}`;

    // Upload para o bucket media-files
    const { data, error } = await supabase.storage
      .from("media-files")
      .upload(storagePath, fileBuffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (error) {
      throw error;
    }

    // Gera URL pública
    const { data: publicUrlData } = supabase.storage
      .from("media-files")
      .getPublicUrl(data.path);

    logger.success("File uploaded to Supabase Storage", {
      ...logCtx,
      data: { path: data.path, publicUrl: publicUrlData.publicUrl },
    });

    return publicUrlData.publicUrl;
  } catch (error) {
    logger.error("Failed to upload to Supabase Storage", { ...logCtx, error });
    return null;
  }
}

// ==================== TRANSCRIÇÃO DE ÁUDIO ====================
async function transcribeAudio(
  audioUrl: string,
  openaiKey: string,
  logCtx: LogContext,
): Promise<string> {
  try {
    logger.info("Transcribing audio", logCtx);

    const audioResponse = await fetch(audioUrl);
    if (!audioResponse.ok) {
      throw new Error(`Failed to fetch audio: ${audioResponse.status}`);
    }

    const audioBlob = await audioResponse.blob();
    const contentType = audioResponse.headers.get("content-type") ||
      "audio/ogg";

    const extensionMap: Record<string, string> = {
      "audio/ogg": "audio.ogg",
      "audio/mpeg": "audio.mp3",
      "audio/mp3": "audio.mp3",
      "audio/mp4": "audio.mp4",
      "audio/wav": "audio.wav",
      "audio/webm": "audio.webm",
      "audio/x-m4a": "audio.m4a",
    };

    const filename = extensionMap[contentType] || "audio.ogg";

    const formData = new FormData();
    formData.append("file", audioBlob, filename);
    formData.append("model", "whisper-1");
    formData.append("language", "pt");
    formData.append("response_format", "json");

    const response = await fetch(
      "https://api.openai.com/v1/audio/transcriptions",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${openaiKey}` },
        body: formData,
      },
    );

    if (!response.ok) {
      throw new Error(`Whisper API failed: ${response.status}`);
    }

    const result = await response.json();

    logger.success("Audio transcribed", {
      ...logCtx,
      data: { chars: result.text?.length },
    });

    return result.text || "";
  } catch (error) {
    logger.error("Audio transcription failed", { ...logCtx, error });
    return "[Áudio não pôde ser transcrito]";
  }
}

// ==================== ANÁLISE DE IMAGEM ====================
async function analyzeImage(
  imageUrl: string,
  prompt: string,
  openaiKey: string,
  logCtx: LogContext,
): Promise<string> {
  try {
    logger.info("Analyzing image", logCtx);

    const imageResponse = await fetch(imageUrl);
    if (!imageResponse.ok) {
      throw new Error(`Failed to fetch image: ${imageResponse.status}`);
    }

    const imageBuffer = await imageResponse.arrayBuffer();
    const mimeType = imageResponse.headers.get("content-type") || "image/jpeg";
    const uint8Array = new Uint8Array(imageBuffer);

    // Converte para base64 em chunks
    let binaryString = "";
    for (let i = 0; i < uint8Array.length; i += 8192) {
      binaryString += String.fromCharCode.apply(
        null,
        Array.from(uint8Array.slice(i, i + 8192)),
      );
    }
    const base64 = btoa(binaryString);

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              {
                type: "image_url",
                image_url: {
                  url: `data:${mimeType};base64,${base64}`,
                  detail: "high",
                },
              },
            ],
          },
        ],
        max_tokens: 1000,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      throw new Error(`GPT Vision API failed: ${response.status}`);
    }

    const result = await response.json();

    logger.success("Image analyzed", logCtx);

    return (
      result.choices[0]?.message?.content ||
      "[Imagem não pôde ser analisada]"
    );
  } catch (error) {
    logger.error("Image analysis failed", { ...logCtx, error });
    return "[Imagem não pôde ser analisada]";
  }
}

// ==================== UPLOAD E INTERPRETAÇÃO GEMINI ====================
async function uploadToGemini(
  fileUrl: string,
  mimeType: string,
  geminiKey: string,
  logCtx: LogContext,
) {
  try {
    logger.info("Uploading to Gemini", { ...logCtx, data: { mimeType } });

    const fileResponse = await fetch(fileUrl);
    if (!fileResponse.ok) {
      throw new Error(`Failed to fetch file: ${fileResponse.status}`);
    }

    const fileBlob = await fileResponse.blob();
    const fileBuffer = await fileBlob.arrayBuffer();
    const numBytes = fileBuffer.byteLength;

    const initResponse = await fetch(
      `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${geminiKey}`,
      {
        method: "POST",
        headers: {
          "X-Goog-Upload-Protocol": "resumable",
          "X-Goog-Upload-Command": "start",
          "X-Goog-Upload-Header-Content-Length": numBytes.toString(),
          "X-Goog-Upload-Header-Content-Type": mimeType,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          file: { display_name: `media_${Date.now()}` },
        }),
      },
    );

    if (!initResponse.ok) {
      throw new Error(`Failed to start upload: ${initResponse.status}`);
    }

    const uploadUrl = initResponse.headers.get("X-Goog-Upload-URL");
    if (!uploadUrl) throw new Error("No upload URL received");

    const uploadResponse = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        "Content-Length": numBytes.toString(),
        "X-Goog-Upload-Offset": "0",
        "X-Goog-Upload-Command": "upload, finalize",
      },
      body: fileBuffer,
    });

    if (!uploadResponse.ok) {
      throw new Error(`File upload failed: ${uploadResponse.status}`);
    }

    const uploadResult = await uploadResponse.json();

    logger.success("File uploaded to Gemini", logCtx);

    return uploadResult;
  } catch (error) {
    logger.error("Gemini upload failed", { ...logCtx, error });
    throw error;
  }
}

async function waitForFileProcessing(
  fileName: string,
  geminiKey: string,
  maxWaitTime = 300000,
) {
  const startTime = Date.now();

  while (Date.now() - startTime < maxWaitTime) {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${geminiKey}`,
    );
    const fileInfo = await response.json();

    if (fileInfo.state === "ACTIVE") return fileInfo;
    if (fileInfo.state === "FAILED") throw new Error("File processing failed");

    await new Promise((r) => setTimeout(r, 3000));
  }

  throw new Error("File processing timeout");
}

async function interpretFile(
  fileUri: string,
  mimeType: string,
  prompt: string,
  geminiKey: string,
  fileName: string,
  logCtx: LogContext,
): Promise<string> {
  try {
    if (mimeType.startsWith("video/")) {
      await waitForFileProcessing(fileName, geminiKey);
    }

    const model = "gemini-2.0-flash-exp";

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { fileData: { fileUri, mimeType } },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 8192,
          },
        }),
      },
    );

    if (!response.ok) {
      throw new Error(`Gemini API failed: ${response.status}`);
    }

    const result = await response.json();

    logger.success("File interpreted", logCtx);

    return (
      result.candidates?.[0]?.content?.parts?.[0]?.text ||
      "[Arquivo não pôde ser interpretado]"
    );
  } catch (error) {
    logger.error("File interpretation failed", { ...logCtx, error });
    return "[Arquivo não pôde ser interpretado]";
  }
}

// ==================== HELPERS ====================
function formatMessageContext(type: string, message: string): string {
  const contexts: Record<string, string> = {
    audio:
      `Você recebeu um áudio que foi transcrito. O conteúdo transcrito é: "${message}"`,
    image:
      `Você recebeu uma imagem que foi analisada. O conteúdo extraído/descrito é: "${message}"`,
    video:
      `Você recebeu um vídeo que foi processado. O conteúdo extraído é: "${message}"`,
    document:
      `Você recebeu um arquivo que foi processado. O conteúdo extraído é: "${message}"`,
    sticker:
      `Você recebeu um sticker que foi analisado. O conteúdo é: "${message}"`,
    text: `"${message}"`,
  };

  return contexts[type] || `Conteúdo recebido (${type}): "${message}"`;
}

/** Retorna mime type padrão baseado no tipo de mensagem */
function getMimeTypeFromMessageType(type: string): string {
  const mimeTypes: Record<string, string> = {
    audio: "audio/ogg",
    image: "image/jpeg",
    video: "video/mp4",
    document: "application/pdf",
    sticker: "image/webp",
  };
  return mimeTypes[type] || "application/octet-stream";
}

// ==================== BUFFER LOGIC COM REDIS ====================

/**
 * Buffer inteligente que:
 * 1. Agrega mensagens durante buffer_time (comportamento original)
 * 2. Também agrega mensagens que chegam DURANTE o processamento do orchestrator
 *
 * Keys usadas:
 * - {sessionId}:queue      - Fila de mensagens aguardando
 * - {sessionId}:lock       - Lock durante agregação (buffer_time)
 * - {sessionId}:timer      - Timer para estender buffer_time se novas msgs chegam
 * - {sessionId}:processing - Lock durante processamento do orchestrator
 */

/**
 * Adiciona mensagem no buffer.
 * Retorna 'process' se deve processar, 'queued' se foi bufferizado.
 */
async function addToBuffer(
  redis: Redis,
  sessionId: string,
  messageBlock: MessageBlock,
  bufferTime: number,
  logCtx: LogContext,
): Promise<"process" | "queued"> {
  const queueKey = `${sessionId}:queue`;
  const lockKey = `${sessionId}:lock`;
  const timerKey = `${sessionId}:timer`;
  const processingKey = `${sessionId}:processing`;

  // Adiciona mensagem na fila
  await redis.rpush(queueKey, JSON.stringify(messageBlock));

  // Se orchestrator está processando, só adiciona no buffer e retorna
  const isProcessing = await redis.get(processingKey);
  if (isProcessing) {
    logger.info("Message buffered (orchestrator processing)", logCtx);
    return "queued";
  }

  // Tenta adquirir lock de agregação
  const lockAcquired = await redis.set(lockKey, "1", {
    nx: true,
    ex: Math.max(bufferTime, 1) + 30, // Lock expira após buffer_time + margem
  });

  if (!lockAcquired) {
    // Outra execução tem o lock - estende o timer pra agregar esta msg
    const timerTimestamp = Date.now() + bufferTime * 1000;
    await redis.set(timerKey, timerTimestamp.toString(), {
      ex: bufferTime + 10,
    });
    logger.debug("Message queued in buffer (extending timer)", logCtx);
    return "queued";
  }

  // Adquiriu lock, seta timer inicial
  const timerTimestamp = Date.now() + bufferTime * 1000;
  await redis.set(timerKey, timerTimestamp.toString(), { ex: bufferTime + 10 });

  // Aguarda buffer_time, mas verifica se timer foi estendido
  let iterations = 0;
  const maxIterations = 60; // Máximo 60 iterações pra evitar loop infinito

  while (iterations < maxIterations) {
    // Espera o buffer_time (mínimo 500ms pra não travar)
    const waitTime = Math.max(bufferTime * 1000, 500);
    await new Promise((r) => setTimeout(r, waitTime));

    const currentTimer = await redis.get(timerKey);
    if (!currentTimer || parseInt(currentTimer as string) <= Date.now()) {
      break;
    }

    iterations++;
  }

  // Marca que vamos começar a processar (lock de processamento)
  // Expira em 2 minutos (timeout máximo do orchestrator)
  await redis.set(processingKey, "1", { ex: 120 });

  // Libera lock de agregação (mas mantém processing)
  await redis.del(lockKey, timerKey);

  return "process";
}

/**
 * Busca todas as mensagens do buffer e limpa a fila.
 */
async function getBufferedMessages(
  redis: Redis,
  sessionId: string,
): Promise<string[]> {
  const queueKey = `${sessionId}:queue`;

  // Busca todas as mensagens
  const messages = await redis.lrange(queueKey, 0, -1);

  // Limpa a fila
  await redis.del(queueKey);

  return messages;
}

/**
 * Verifica se há mensagens novas no buffer.
 */
async function hasBufferedMessages(
  redis: Redis,
  sessionId: string,
): Promise<boolean> {
  const queueKey = `${sessionId}:queue`;
  const length = await redis.llen(queueKey);
  return length > 0;
}

/**
 * Libera o lock de processamento.
 */
async function releaseProcessingLock(
  redis: Redis,
  sessionId: string,
): Promise<void> {
  const processingKey = `${sessionId}:processing`;
  await redis.del(processingKey);
}

// ==================== BUSCAR INTEGRAÇÕES DE IA ====================
async function getAIIntegrations(businessId: string) {
  const { data: integrations } = await supabase
    .from("integrations")
    .select("*")
    .eq("business_id", businessId)
    .eq("provider_type", "ai_model")
    .eq("status", "active");

  const openai = integrations?.find((i) => i.service === "openai");
  const gemini = integrations?.find((i) => i.service === "google");

  return {
    openaiKey: openai?.credentials?.api_key,
    geminiKey: gemini?.credentials?.api_key,
  };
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

    const context: MessageContext = await req.json();

    const logCtx: LogContext = {
      businessId: context.contact.business_id,
      sessionId: context.session.id,
      contactPhone: context.contact.phone,
      platform: typeof context.platform === "string"
        ? context.platform
        : context.platform.service,
    };

    logger.info("Processing message", {
      ...logCtx,
      data: {
        type: context.message.type,
        hasUrl: !!context.message.url,
      },
    });

    // Busca integração completa (incluindo credentials para repassar)
    const { data: integration } = await supabase
      .from("integrations")
      .select("*")
      .eq("hash", context.integration_hash)
      .single();

    if (!integration) {
      throw new Error("Integration not found");
    }

    // Busca integrações de IA
    const { openaiKey, geminiKey } = await getAIIntegrations(
      integration.business_id,
    );

    logger.debug("AI keys loaded", {
      ...logCtx,
      data: { openai: !!openaiKey, gemini: !!geminiKey },
    });

    // Processa mídia
    let processedMessage = context.message.text || "";
    let mediaUrl = context.message.url;
    let tempMediaUrl = mediaUrl; // URL temporária da plataforma (para processamento)

    // Baixa mídia APENAS se for UAZApi e não tiver URL
    if (
      context.message.type !== "text" &&
      !mediaUrl &&
      context.platform.service === "uazapi" &&
      context.messageId
    ) {
      const mediaData = await downloadMediaFromUAZApi(
        context.messageId,
        context.integration_hash,
        logCtx,
      );

      if (mediaData?.fileURL) {
        tempMediaUrl = mediaData.fileURL;
      }
    }

    // Upload para Supabase Storage (URL permanente)
    // Faz isso ANTES de processar, pois a URL temporária pode expirar
    if (context.message.type !== "text" && tempMediaUrl) {
      const mimeType = context.message.mimetype ||
        getMimeTypeFromMessageType(context.message.type);

      const storageUrl = await uploadToSupabaseStorage(
        tempMediaUrl,
        mimeType,
        integration.business_id,
        context.contact.id,
        logCtx,
      );

      if (storageUrl) {
        mediaUrl = storageUrl; // Usa URL permanente do Storage
      } else {
        // Fallback: usa URL temporária se upload falhar
        mediaUrl = tempMediaUrl;
        logger.warn("Using temporary URL (Storage upload failed)", logCtx);
      }
    }

    // Transcreve/analisa mídia (usa URL do Storage ou temporária)
    if (context.message.type !== "text" && mediaUrl) {
      switch (context.message.type) {
        case "audio":
          processedMessage = openaiKey
            ? await transcribeAudio(mediaUrl, openaiKey, logCtx)
            : "[Áudio não pôde ser transcrito - chave OpenAI ausente]";
          break;

        case "image":
        case "sticker":
          if (openaiKey) {
            processedMessage = await analyzeImage(
              mediaUrl,
              "Descreva esta imagem em detalhes",
              openaiKey,
              logCtx,
            );
          }
          break;

        case "video":
          if (geminiKey) {
            const uploadResult = await uploadToGemini(
              mediaUrl,
              "video/mp4",
              geminiKey,
              logCtx,
            );
            processedMessage = await interpretFile(
              uploadResult.file.uri,
              uploadResult.file.mimeType,
              "Descreva o que acontece neste vídeo",
              geminiKey,
              uploadResult.file.name,
              logCtx,
            );
          }
          break;

        case "document":
          if (geminiKey) {
            const mimeType = context.message.mimetype || "application/pdf";
            const uploadResult = await uploadToGemini(
              mediaUrl,
              mimeType,
              geminiKey,
              logCtx,
            );
            processedMessage = await interpretFile(
              uploadResult.file.uri,
              uploadResult.file.mimeType,
              "Extraia e resuma o conteúdo deste documento",
              geminiKey,
              uploadResult.file.name,
              logCtx,
            );
          }
          break;
      }
    }

    logger.success("Message processed", {
      ...logCtx,
      data: { processedLength: processedMessage.length },
    });

    // Salvar mensagem INCOMING no banco
    const messageInsert: MessageInsert = {
      session_id: context.session.id,
      business_id: integration.business_id,
      contact_id: context.contact.id,
      agent_id: context.agent.id,
      integration_id: integration.id,

      direction: "incoming",
      type: context.message.type,
      content: processedMessage,
      original_content: context.message.text || "",

      media_url: mediaUrl || null,
      media_type: context.message.mimetype || null,
      media_size: context.message.fileSize || null,

      platform: context.platform.service,
      platform_message_id: context.messageId,

      was_transcribed: context.message.type === "audio" &&
        !!processedMessage &&
        !processedMessage.includes("não pôde"),
      was_analyzed: ["image", "video", "document", "sticker"].includes(
        context.message.type,
      ) &&
        !!processedMessage &&
        !processedMessage.includes("não pôde"),
      audio_generated: false,

      is_split: false,
      split_index: null,
      total_parts: null,
      split_group_id: null,

      metadata: {
        quoted_message_id: context.quotedMessageId,
        chat_id: context.chatId,
        has_caption: !!context.message.caption,
      },
    };

    // Insert assíncrono - não bloqueia
    supabase
      .from("messages")
      .insert(messageInsert)
      .then(({ error }) => {
        if (error) {
          logger.error("Failed to save incoming message", { ...logCtx, error });
        } else {
          logger.success("Incoming message saved", logCtx);
        }
      });

    // Buffer logic
    const bufferTime = context.agent.buffer_time || 0;
    const sessionId = context.session.id;

    logger.debug("Starting buffer logic", { ...logCtx, data: { bufferTime } });

    const redisUrl = Deno.env.get("UPSTASH_REDIS_URL");
    const redisToken = Deno.env.get("UPSTASH_REDIS_TOKEN");

    if (!redisUrl || !redisToken) {
      throw new Error("Missing Redis credentials");
    }

    const redis = new Redis({ url: redisUrl, token: redisToken });

    const messageBlock: MessageBlock = {
      message: processedMessage,
      type: context.message.type,
      timestamp: new Date().toISOString(),
      id: crypto.randomUUID(), // ID único da mensagem
      mediaUrl: mediaUrl || undefined,
      mimeType: context.message.mimetype || undefined,
    };

    // Adiciona ao buffer e verifica se deve processar
    const bufferResult = await addToBuffer(
      redis,
      sessionId,
      messageBlock,
      bufferTime,
      logCtx,
    );

    if (bufferResult === "queued") {
      logger.info("Message queued in buffer", logCtx);

      return new Response(
        JSON.stringify({
          success: true,
          queued: true,
          session_id: sessionId,
        }),
        {
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // ========================================================================
    // PROCESSING LOOP - Processa mensagens e reprocessa se chegarem novas
    // ========================================================================
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Busca todas as integrações do business (para ElevenLabs TTS, etc)
    const { data: allIntegrations } = await supabase
      .from("integrations")
      .select("service, provider_type, credentials")
      .eq("business_id", integration.business_id)
      .eq("status", "active");

    let totalMessagesProcessed = 0;
    let loopCount = 0;
    const maxLoops = 10; // Limite de segurança

    try {
      while (loopCount < maxLoops) {
        loopCount++;

        // Busca todas as mensagens do buffer
        const messages = await getBufferedMessages(redis, sessionId);

        if (messages.length === 0) {
          logger.debug("No messages in buffer, exiting loop", logCtx);
          break;
        }

        // Reativa typing apenas a partir da 2ª iteração
        // Na 1ª iteração, o receive-message já ativou o typing
        // Nas iterações seguintes, precisa reativar porque send_message cancela
        if (
          loopCount > 1 &&
          integration?.credentials?.url &&
          integration?.credentials?.token &&
          integration.service === "uazapi"
        ) {
          const cleanNumber = context.contact.phone.replace(/^\+/, "");
          fetch(`${integration.credentials.url}/message/presence`, {
            method: "POST",
            headers: {
              token: integration.credentials.token,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              number: cleanNumber,
              presence: "composing",
            }),
          }).catch(() => {});
        }

        // Agrega mensagens
        const parsedMessages: MessageBlock[] = messages.map((m) =>
          typeof m === "string" ? JSON.parse(m) : m
        );

        // Texto agregado (para fallback/providers não-multimodais)
        const aggregatedText = parsedMessages
          .map((m) => formatMessageContext(m.type, m.message))
          .join("\n\n");

        // MediaParts para multimodal nativo
        const mediaParts: MediaPart[] = parsedMessages.map((m) => {
          const part: MediaPart = {
            type: m.type as MediaPartType,
            text: m.message,
          };

          if (m.mediaUrl) {
            part.url = m.mediaUrl;
          }
          if (m.mimeType) {
            part.mimeType = m.mimeType;
          }

          return part;
        });

        logger.info("Processing message batch", {
          ...logCtx,
          data: {
            loopCount,
            count: parsedMessages.length,
            totalChars: aggregatedText.length,
            mediaPartsWithUrl: mediaParts.filter((p) => p.url).length,
          },
        });

        // Payload para LangChain orchestrator
        const orchestratorPayload = {
          message: {
            type: context.message.type,
            text: aggregatedText,
            url: mediaUrl,
          },
          mediaParts,
          contact: {
            id: context.contact.id,
            name: context.contact.name,
            phone: context.contact.phone,
            email: context.contact.email,
            business_id: context.contact.business_id,
          },
          agent: {
            id: context.agent.id,
            name: context.agent.name,
            message_delay: context.agent.message_delay,
            voice_enabled: context.agent.voice_enabled,
            voice_id: context.agent.voice_id,
            voice_settings: context.agent.voice_settings,
          },
          session: {
            id: context.session.id,
            status: context.session.status,
          },
          deal: context.deal ? { id: context.deal.id } : undefined,
          platform: {
            service: integration.service,
            credentials: integration.credentials,
          },
          allIntegrations: allIntegrations || [],
          business_id: integration.business_id,
          integration_id: integration.id,
        };

        // Chamada SÍNCRONA ao orchestrator (espera terminar)
        logger.info("Invoking orchestrator (sync)", logCtx);

        const orchestratorResponse = await fetch(
          `${supabaseUrl}/functions/v1/langchain-orchestrator`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${serviceKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(orchestratorPayload),
          },
        );

        if (!orchestratorResponse.ok) {
          const errorText = await orchestratorResponse.text();
          logger.error("Orchestrator failed", {
            ...logCtx,
            error: errorText,
            data: { status: orchestratorResponse.status },
          });
        } else {
          const result = await orchestratorResponse.json();
          logger.success("Orchestrator completed", {
            ...logCtx,
            data: {
              messagesSent: result.messages_sent,
              elapsed: result.elapsed_ms,
            },
          });
        }

        totalMessagesProcessed += parsedMessages.length;

        // Verifica se chegaram mais mensagens durante o processamento
        const hasMore = await hasBufferedMessages(redis, sessionId);
        if (!hasMore) {
          logger.debug("No new messages, exiting loop", logCtx);
          break;
        }

        logger.info("New messages arrived during processing, reprocessing", {
          ...logCtx,
          data: { loopCount },
        });
      }
    } finally {
      // SEMPRE libera o lock de processamento
      await releaseProcessingLock(redis, sessionId);
    }

    const elapsed = Math.round(performance.now() - start);

    logger.success("Processing completed", {
      ...logCtx,
      durationMs: elapsed,
      data: { totalMessagesProcessed, loops: loopCount },
    });

    return new Response(
      JSON.stringify({
        success: true,
        session_id: sessionId,
        messages_processed: totalMessagesProcessed,
        loops: loopCount,
        elapsed_ms: elapsed,
      }),
      {
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    logger.error("Processing failed", { error });

    return new Response(
      JSON.stringify({
        success: false,
        error: "PROCESSING_ERROR",
        message: error instanceof Error ? error.message : String(error),
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});
