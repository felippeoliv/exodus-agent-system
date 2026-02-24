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

/** Tipos de trigger suportados */
type TriggerType = "user_message" | "system_invoke";

/** Tipos de mídia suportados */
type MediaType =
  | "text"
  | "audio"
  | "image"
  | "video"
  | "document"
  | "sticker";

/** Parte de mídia para mensagens multimodais */
interface MediaPart {
  type: MediaType;
  /** Texto ou transcrição (para fallback) */
  text?: string;
  /** URL pública ou base64 data URL */
  url?: string;
  /** MIME type (ex: image/jpeg, audio/ogg, video/mp4) */
  mimeType?: string;
  /** Gemini File URI (para arquivos grandes já uploadados) */
  fileUri?: string;
}

/** Informação de trigger para invocação do agent */
interface TriggerInfo {
  type: TriggerType;
  /** Para user_message: a mensagem do usuário (legacy) */
  message?: {
    type: "audio" | "text" | "image";
    text: string;
    url?: string;
  };
  /** Partes de mídia multimodal (novo formato) */
  mediaParts?: MediaPart[];
  /** Para system_invoke: objetivo que o agent deve cumprir */
  objective?: string;
  /** Contexto adicional injetado no agent */
  context?: Record<string, any>;
  /** Restrições para a execução */
  constraints?: string[];
  /** Origem da invocação (journey, api, webhook, etc) */
  source?: string;
  /** ID da jornada (se aplicável) */
  journey_id?: string;
  /** ID do step da jornada (se aplicável) */
  step_id?: string;
  /** ID do contact_journey (para pause/cancel) */
  contact_journey_id?: string;
}

/** Contexto do contato carregado do banco */
interface ContactContext {
  contact: {
    id: string;
    name: string | null;
    phone: string;
    email: string | null;
    status: string;
    custom_fields: Record<string, any>;
    created_at: string;
  };
  tags: string[];
  memory: Array<{
    key: string;
    value: unknown;
    scope: "business" | "agent";
    confidence: number;
    source: string;
  }>;
  deal?: {
    id: string;
    status: string;
    stage_name: string;
    pipeline_name: string;
    qualification_status: string;
    qualification_summary: string | null;
  };
  recent_messages: Array<{
    direction: string;
    content: string;
    created_at: string;
  }>;
  summary?: string;
}

interface OrchestratorRequest {
  /** Trigger info (novo formato preferido) */
  trigger?: TriggerInfo;
  /** @deprecated Use trigger.message instead */
  message?: {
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
  /** Session info - OPCIONAL para system_invoke (será criada automaticamente) */
  session?: {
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
  // Journey context (para tools pause/cancel)
  contactJourneyId?: string;
  platform: {
    service: string;
    credentials: Record<string, string>;
  };
  agent: OrchestratorRequest["agent"];
  allIntegrations?: OrchestratorRequest["allIntegrations"];
  // Contexto do contato (mutável - atualizado quando tags/data são adicionados)
  contactContext?: ContactContext;
  // Estado mutável durante execução
  messagesSent: number;
  isTyping: boolean;
  // Lock para garantir envio sequencial de mensagens
  // Quando múltiplas send_message são chamadas em paralelo pelo LLM,
  // este lock garante que sejam enviadas uma por vez, mantendo a ordem
  sendMessageLock: Promise<void>;
}

/** Agent disponível para transferência */
interface TransferableAgent {
  id: string;
  name: string;
  description: string | null;
}

/** Stage do pipeline para tools dinâmicas */
interface PipelineStage {
  id: string;
  name: string;
  sort_order: number;
  pipeline_id: string;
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
// Delay padrão entre mensagens em segundos (agent.message_delay também está em segundos)
const DEFAULT_MESSAGE_DELAY_SECONDS = 1;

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
// MULTIMODAL HELPERS
// =============================================================================

/** Limite de tamanho para base64 inline (20MB) - acima disso usa Files API */
const MAX_INLINE_SIZE_BYTES = 20 * 1024 * 1024;

/**
 * Faz upload de arquivo grande para Gemini Files API
 * Retorna fileUri para uso em content parts
 */
async function uploadToGeminiFiles(
  fileUrl: string,
  mimeType: string,
  sessionId: string,
  geminiKey?: string,
): Promise<string | null> {
  try {
    if (!geminiKey) {
      logger.warn("Google API key not available, cannot upload to Files API", {
        sessionId,
      });
      return null;
    }

    logger.info("Uploading to Gemini Files API", {
      sessionId,
      data: { mimeType },
    });

    // 1. Baixa o arquivo
    const fileResponse = await fetch(fileUrl);
    if (!fileResponse.ok) {
      throw new Error(`Failed to fetch file: ${fileResponse.status}`);
    }

    const fileBuffer = await fileResponse.arrayBuffer();
    const numBytes = fileBuffer.byteLength;

    // 2. Inicia upload resumable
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

    // 3. Faz upload do arquivo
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

    const result = await uploadResponse.json();

    // 4. Aguarda processamento se for vídeo
    if (mimeType.startsWith("video/")) {
      const maxWaitTime = 300000; // 5 minutos
      const startTime = Date.now();

      while (Date.now() - startTime < maxWaitTime) {
        const statusResponse = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/${result.file.name}?key=${geminiKey}`,
        );
        const fileInfo = await statusResponse.json();

        if (fileInfo.state === "ACTIVE") break;
        if (fileInfo.state === "FAILED") {
          throw new Error("File processing failed");
        }

        await new Promise((r) => setTimeout(r, 3000));
      }
    }

    logger.success("File uploaded to Gemini", {
      sessionId,
      data: { uri: result.file.uri },
    });

    return result.file.uri;
  } catch (error) {
    logger.error("Gemini Files upload failed", {
      sessionId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * Converte URL para base64 data URL
 */
async function urlToBase64(
  url: string,
  mimeType?: string,
): Promise<{ base64: string; mimeType: string; size: number } | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;

    const buffer = await response.arrayBuffer();
    const uint8Array = new Uint8Array(buffer);

    // Converte para base64 em chunks
    let binaryString = "";
    for (let i = 0; i < uint8Array.length; i += 8192) {
      binaryString += String.fromCharCode.apply(
        null,
        Array.from(uint8Array.slice(i, i + 8192)),
      );
    }
    const base64 = btoa(binaryString);

    const detectedMimeType = mimeType ||
      response.headers.get("content-type") ||
      "application/octet-stream";

    return {
      base64,
      mimeType: detectedMimeType,
      size: buffer.byteLength,
    };
  } catch {
    return null;
  }
}

/**
 * Converte MediaParts para content parts do LangChain
 * Adapta o formato conforme o provider:
 *
 * Google/Gemini:
 *   - Imagens: { type: "media", mimeType, data } ou { fileUri }
 *   - Áudio/Vídeo/Docs: { type: "media", mimeType, data } ou { fileUri }
 *
 * OpenAI:
 *   - Imagens: { type: "image_url", image_url: { url: "data:..." } }
 *   - Áudio: { type: "input_audio", input_audio: { data, format } }
 *   - Vídeo/Docs: Fallback para texto (não suportado nativamente)
 */
async function buildMultimodalContent(
  mediaParts: MediaPart[],
  sessionId: string,
  provider: string,
  googleKey?: string,
): Promise<Array<{ type: string; [key: string]: unknown }>> {
  const contentParts: Array<{ type: string; [key: string]: unknown }> = [];

  for (const part of mediaParts) {
    // Texto simples - igual para todos providers
    if (part.type === "text" && part.text) {
      contentParts.push({ type: "text", text: part.text });
      continue;
    }

    // Se já tem fileUri do Gemini (upload prévio) - só funciona com Google
    if (part.fileUri && provider === "google") {
      contentParts.push({
        type: "media",
        mimeType: part.mimeType || "application/octet-stream",
        fileUri: part.fileUri,
      });
      continue;
    }

    // Se tem URL, precisa converter para base64 ou usar Files API
    if (part.url) {
      // Se já é data URL (base64)
      if (part.url.startsWith("data:")) {
        const match = part.url.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          const [, mimeType, base64Data] = match;
          const contentPart = buildContentPartForProvider(
            part.type,
            mimeType,
            base64Data,
            provider,
            part.text,
          );
          if (contentPart) {
            contentParts.push(contentPart);
          }
        }
        continue;
      }

      // URL pública - precisa baixar e converter
      const mediaData = await urlToBase64(part.url, part.mimeType);

      if (!mediaData) {
        // Fallback para texto se não conseguir baixar
        if (part.text) {
          contentParts.push({ type: "text", text: part.text });
        }
        continue;
      }

      // Verifica tamanho - se grande demais, usa Files API (só Gemini)
      if (mediaData.size > MAX_INLINE_SIZE_BYTES && provider === "google") {
        const fileUri = await uploadToGeminiFiles(
          part.url,
          mediaData.mimeType,
          sessionId,
          googleKey,
        );
        if (fileUri) {
          contentParts.push({
            type: "media",
            mimeType: mediaData.mimeType,
            fileUri,
          });
          continue;
        }
        // Se falhou upload, tenta base64 mesmo assim ou fallback para texto
      }

      // Constrói content part adaptado ao provider
      const contentPart = buildContentPartForProvider(
        part.type,
        mediaData.mimeType,
        mediaData.base64,
        provider,
        part.text,
      );
      if (contentPart) {
        contentParts.push(contentPart);
      }
    } else if (part.text) {
      // Sem URL mas tem texto (ex: transcrição prévia)
      contentParts.push({ type: "text", text: part.text });
    }
  }

  return contentParts;
}

/**
 * Constrói content part no formato correto para cada provider
 *
 * IMPORTANTE: Áudio no OpenAI sempre usa fallback de texto (transcrição Whisper)
 * porque apenas gpt-4o-audio-preview suporta input_audio nativo, e mesmo assim
 * tem bugs no LangChain. O Whisper já transcreveu o áudio no process-message,
 * então usamos essa transcrição como fallback.
 */
function buildContentPartForProvider(
  mediaType: MediaType,
  mimeType: string,
  base64Data: string,
  provider: string,
  fallbackText?: string,
): { type: string; [key: string]: unknown } | null {
  // ============ GOOGLE/GEMINI ============
  if (provider === "google") {
    // Gemini aceita tudo via "media" type (imagens, áudio, vídeo, docs)
    return {
      type: "media",
      mimeType,
      data: base64Data,
    };
  }

  // ============ OPENAI ============
  if (provider === "openai") {
    // Imagens - OpenAI suporta nativamente via image_url
    if (mediaType === "image" || mediaType === "sticker") {
      return {
        type: "image_url",
        image_url: {
          url: `data:${mimeType};base64,${base64Data}`,
        },
      };
    }

    // Áudio - Usa transcrição Whisper (fallback texto)
    // A maioria dos modelos OpenAI não suporta input_audio nativo
    // O Whisper já transcreveu no process-message, usamos essa transcrição
    if (mediaType === "audio") {
      if (fallbackText) {
        return { type: "text", text: fallbackText };
      }
      return null;
    }

    // Vídeo e Documento - OpenAI não suporta nativamente, usa texto
    if (mediaType === "video" || mediaType === "document") {
      if (fallbackText) {
        return { type: "text", text: fallbackText };
      }
      return null;
    }
  }

  // Provider desconhecido - fallback para texto
  if (fallbackText) {
    return { type: "text", text: fallbackText };
  }
  return null;
}

/**
 * Verifica se o provider/model suporta multimodal nativo (imagem input)
 *
 * OpenAI models com suporte vision (2025):
 * - gpt-4o, gpt-4o-mini (multimodal nativo - imagens)
 * - gpt-4.1, gpt-4.1-mini, gpt-4.1-nano (multimodal via Responses API - imagens)
 * - o3, o4-mini (reasoning com vision integrado)
 * - gpt-4-turbo, gpt-4-vision-preview (vision)
 *
 * Google Gemini: todos os modelos recentes suportam multimodal completo
 *
 * NOTA: Áudio nativo só funciona em gpt-4o-audio-preview (OpenAI) e Gemini.
 * Para outros modelos, usamos transcrição prévia como fallback.
 */
function supportsMultimodal(provider: string, model: string): boolean {
  // Google Gemini - todos modelos recentes suportam multimodal completo
  if (provider === "google") {
    return true;
  }

  // OpenAI - modelos com suporte a vision (imagens)
  if (provider === "openai") {
    const modelLower = model.toLowerCase();

    // GPT-4o family (multimodal nativo - imagens)
    if (modelLower.includes("gpt-4o")) return true;

    // GPT-4.1 family (multimodal - imagens)
    if (modelLower.includes("gpt-4.1")) return true;

    // O-series reasoning models com vision (o3, o4-mini)
    if (modelLower.startsWith("o3") || modelLower.startsWith("o4")) return true;

    // GPT-4 turbo/vision
    if (modelLower.includes("gpt-4-turbo")) return true;
    if (modelLower.includes("vision")) return true;

    // O1 tem suporte limitado, mas funciona para imagens básicas
    if (modelLower.startsWith("o1")) return true;
  }

  return false;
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

    // Memória do agent é gerenciada automaticamente pelo PostgresSaver (LangGraph checkpointer)
    // Mensagens são persistidas na tabela messages acima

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
      "Adiciona uma tag ao contato. Idempotente: se a tag já existir, ignora silenciosamente. Verifique as tags atuais no contexto antes de adicionar.",
    schema: z.object({
      tag_name: z.string().describe(
        "Nome da tag (ex: qualified_lead, deal_closed)",
      ),
    }),
    endpoint: "/functions/v1/add-contact-tag",
  },

  update_deal: {
    description:
      "Atualiza informações do deal/oportunidade. Use para qualificação, fechamento e metadados.",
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
        .describe("Status de qualificação"),
      qualification_summary: z.string().nullable().optional().describe(
        "Resumo da qualificação",
      ),
      custom_fields: z.record(z.any()).nullable().optional().describe(
        "Campos personalizados salvos em custom_fields (ex: produto, faturamento, dor)",
      ),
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

  get_contact_context: {
    description:
      "Consulta informações detalhadas do contato: histórico de dados salvos, mensagens recentes, tags e deal. Use quando precisar de mais detalhes além do contexto básico injetado.",
    schema: z.object({
      include_history: z.boolean().nullable().describe(
        "Incluir histórico de mensagens (padrão: true)",
      ),
    }),
    endpoint: "/functions/v1/get-contact-context",
  },

  pause_journey: {
    description:
      "Pausa a jornada atual do contato. Use quando o objetivo foi atingido antes do fim da jornada, quando o contato pediu para parar, ou quando não faz mais sentido continuar. A jornada pode ser retomada posteriormente.",
    schema: z.object({
      reason: z.string().describe(
        "Motivo da pausa (ex: 'Cliente já comprou', 'Pediu para não enviar mais', 'Objetivo atingido')",
      ),
    }),
    endpoint: "/functions/v1/pause-journey",
  },

  cancel_journey: {
    description:
      "Cancela a jornada atual do contato permanentemente. Use quando a jornada não deve mais continuar e não faz sentido retomar depois (ex: cliente desistiu completamente, lead desqualificado).",
    schema: z.object({
      reason: z.string().describe(
        "Motivo do cancelamento (ex: 'Lead desqualificado', 'Cliente solicitou remoção')",
      ),
    }),
    endpoint: "/functions/v1/cancel-journey",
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
// NOTA: OpenAI Structured Outputs requer .nullable() junto com .optional()
// https://platform.openai.com/docs/guides/structured-outputs#all-fields-must-be-required
const SEND_MESSAGE_SCHEMA = z.object({
  text: z.string().describe(
    "Texto da mensagem a enviar para o usuário",
  ),
  type: z.enum(["text", "audio"]).nullable().optional().describe(
    "Tipo da mensagem: 'text' (padrão) ou 'audio' (mensagem de voz). Só use 'audio' se voice_enabled estiver ativo.",
  ),
});

// =============================================================================
// AI INTEGRATIONS LOADER
// =============================================================================

interface AIIntegrations {
  openaiKey?: string;
  anthropicKey?: string;
  groqKey?: string;
  googleKey?: string;
}

/**
 * Busca API keys das integrações de IA do business
 * Prioriza credenciais do banco sobre variáveis de ambiente
 */
async function getAIIntegrations(businessId: string): Promise<AIIntegrations> {
  const { data: integrations } = await supabase
    .from("integrations")
    .select("service, credentials")
    .eq("business_id", businessId)
    .eq("provider_type", "ai_model")
    .eq("status", "active");

  const result: AIIntegrations = {};

  // Busca do banco primeiro
  for (const integration of integrations || []) {
    const apiKey = integration.credentials?.api_key;
    if (!apiKey) continue;

    switch (integration.service) {
      case "openai":
        result.openaiKey = apiKey;
        break;
      case "anthropic":
        result.anthropicKey = apiKey;
        break;
      case "groq":
        result.groqKey = apiKey;
        break;
      case "google":
        result.googleKey = apiKey;
        break;
    }
  }

  // Fallback para variáveis de ambiente se não encontrar no banco
  if (!result.openaiKey) result.openaiKey = Deno.env.get("OPENAI_API_KEY");
  if (!result.anthropicKey) {
    result.anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
  }
  if (!result.groqKey) result.groqKey = Deno.env.get("GROQ_API_KEY");
  if (!result.googleKey) result.googleKey = Deno.env.get("GOOGLE_API_KEY");

  return result;
}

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

// =============================================================================
// LOAD BUSINESS AGENTS (for dynamic transfer tools)
// =============================================================================

async function loadBusinessAgents(
  businessId: string,
  currentAgentId: string,
): Promise<TransferableAgent[]> {
  const { data, error } = await supabase
    .from("agents")
    .select("id, name, description")
    .eq("business_id", businessId)
    .eq("status", "active")
    .neq("id", currentAgentId); // Exclude current agent

  if (error) {
    logger.warn("Failed to load business agents for transfer", {
      businessId,
      error: error.message,
    });
    return [];
  }

  return (data || []) as TransferableAgent[];
}

/**
 * Carrega stages do pipeline associado ao agent
 * Retorna array vazio se agent não tem pipeline
 */
async function loadAgentPipelineStages(
  agentId: string,
): Promise<PipelineStage[]> {
  // Buscar pipeline do agent via agent_pipelines
  const { data: agentPipeline, error: apError } = await supabase
    .from("agent_pipelines")
    .select("pipeline_id")
    .eq("agent_id", agentId)
    .eq("is_active", true)
    .limit(1)
    .single();

  if (apError || !agentPipeline) {
    // Agent não tem pipeline associado - sem tools de stage
    return [];
  }

  // Buscar stages do pipeline
  const { data: stages, error: stagesError } = await supabase
    .from("stages")
    .select("id, name, sort_order, pipeline_id")
    .eq("pipeline_id", agentPipeline.pipeline_id)
    .order("sort_order", { ascending: true });

  if (stagesError) {
    logger.warn("Failed to load pipeline stages", {
      agentId,
      data: {
        pipelineId: agentPipeline.pipeline_id,
        error: stagesError.message,
      },
    });
    return [];
  }

  return (stages || []) as PipelineStage[];
}

/**
 * Move deal para um stage específico
 */
async function executeMoveDealToStage(
  ctx: ToolExecutionContext,
  targetStage: PipelineStage,
): Promise<{ success: boolean; message: string; error?: string }> {
  // Verificar se existe deal para o contato
  if (!ctx.dealId) {
    return {
      success: false,
      message: "Contato não tem deal associado",
      error: "NO_DEAL",
    };
  }

  // Atualizar stage do deal
  const { error } = await supabase
    .from("deals")
    .update({
      stage_id: targetStage.id,
      last_activity_at: new Date().toISOString(),
    })
    .eq("id", ctx.dealId);

  if (error) {
    logger.error("Failed to move deal to stage", {
      sessionId: ctx.sessionId,
      data: {
        dealId: ctx.dealId,
        stageId: targetStage.id,
        error: error.message,
      },
    });
    return {
      success: false,
      message: `Erro ao mover deal: ${error.message}`,
      error: error.message,
    };
  }

  logger.success("Deal moved to stage", {
    sessionId: ctx.sessionId,
    data: { dealId: ctx.dealId, stageName: targetStage.name },
  });

  return {
    success: true,
    message: `Deal movido para "${targetStage.name}"`,
  };
}

// =============================================================================
// EXECUTE TRANSFER (shared logic for dynamic transfer tools)
// =============================================================================

async function executeTransfer(
  ctx: ToolExecutionContext,
  targetAgent: TransferableAgent,
  transferReason: string,
): Promise<{ success: boolean; message: string; error?: string }> {
  try {
    logger.info("Executing transfer", {
      sessionId: ctx.sessionId,
      data: {
        fromAgent: ctx.agentId,
        toAgent: targetAgent.id,
        toAgentName: targetAgent.name,
        reason: transferReason,
      },
    });

    // 1. Update session with new agent_id
    const { error: sessionError } = await supabase
      .from("sessions")
      .update({ agent_id: targetAgent.id })
      .eq("id", ctx.sessionId)
      .eq("business_id", ctx.businessId);

    if (sessionError) {
      logger.error("Failed to update session for transfer", {
        sessionId: ctx.sessionId,
        error: sessionError.message,
      });
      return {
        success: false,
        message: "Falha ao transferir sessão",
        error: sessionError.message,
      };
    }

    // 2. Create transfer record in chat_assignments
    const { error: assignmentError } = await supabase
      .from("chat_assignments")
      .insert({
        business_id: ctx.businessId,
        session_id: ctx.sessionId,
        recipient_type: "agent",
        recipient_id: targetAgent.id,
        sender_type: "agent",
        sender_id: ctx.agentId,
        transfer_reason: transferReason,
      });

    if (assignmentError) {
      logger.warn("Failed to create assignment record", {
        sessionId: ctx.sessionId,
        error: assignmentError.message,
      });
      // Don't fail transfer if only logging fails
    }

    logger.success("Transfer completed", {
      sessionId: ctx.sessionId,
      data: {
        fromAgent: ctx.agentId,
        toAgent: targetAgent.id,
        toAgentName: targetAgent.name,
      },
    });

    return {
      success: true,
      message:
        `Transferência concluída para ${targetAgent.name}. A próxima mensagem do usuário será processada por este agente.`,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    logger.error("Transfer execution failed", {
      sessionId: ctx.sessionId,
      error: errorMsg,
    });
    return {
      success: false,
      message: "Erro ao executar transferência",
      error: errorMsg,
    };
  }
}

// =============================================================================
// CONTACT CONTEXT LOADER
// =============================================================================

async function loadContactContext(
  contactId: string,
  agentId: string,
  includeHistory = true,
): Promise<ContactContext | null> {
  try {
    // 1. Load contact with tags
    const { data: contact, error: contactError } = await supabase
      .from("contacts")
      .select(`
        id, name, phone, email, status, custom_fields, created_at,
        contact_tags(tag:tags(name))
      `)
      .eq("id", contactId)
      .single();

    if (contactError || !contact) {
      logger.warn("Contact not found", { data: { contactId } });
      return null;
    }

    // Extract tag names
    const tags = (contact.contact_tags || [])
      .map((ct: any) => ct.tag?.name)
      .filter(Boolean);

    // 2. Load contact memories (business + agent scoped)
    const { data: contactMemories } = await supabase
      .from("contact_memory")
      .select("key, value, scope, confidence, source")
      .eq("contact_id", contactId)
      .or(`agent_id.is.null,agent_id.eq.${agentId}`)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .order("updated_at", { ascending: false })
      .limit(30);

    // 3. Load open deal (if agent uses CRM)
    let deal: ContactContext["deal"] | undefined;
    const { data: agentPipeline } = await supabase
      .from("agent_pipelines")
      .select("pipeline_id")
      .eq("agent_id", agentId)
      .eq("is_active", true)
      .limit(1)
      .single();

    if (agentPipeline) {
      const { data: openDeal } = await supabase
        .from("deals")
        .select(`
          id, status, qualification_status, qualification_summary,
          stage:stages(name),
          pipeline:pipelines(name)
        `)
        .eq("contact_id", contactId)
        .eq("agent_id", agentId)
        .eq("status", "open")
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (openDeal) {
        deal = {
          id: openDeal.id,
          status: openDeal.status,
          stage_name: (openDeal.stage as any)?.name || "",
          pipeline_name: (openDeal.pipeline as any)?.name || "",
          qualification_status: openDeal.qualification_status,
          qualification_summary: openDeal.qualification_summary,
        };
      }
    }

    // 4. Load recent messages (last 10)
    let recentMessages: ContactContext["recent_messages"] = [];
    if (includeHistory) {
      const { data: messages } = await supabase
        .from("messages")
        .select("direction, content, created_at")
        .eq("contact_id", contactId)
        .eq("agent_id", agentId)
        .order("created_at", { ascending: false })
        .limit(10);

      recentMessages = (messages || []).reverse();
    }

    const result: ContactContext = {
      contact: {
        id: contact.id,
        name: contact.name,
        phone: contact.phone,
        email: contact.email,
        status: contact.status,
        custom_fields: contact.custom_fields || {},
        created_at: contact.created_at,
      },
      tags,
      memory: (contactMemories || []).map((m: any) => ({
        key: m.key,
        value: m.value,
        scope: m.scope,
        confidence: m.confidence,
        source: m.source,
      })),
      deal,
      recent_messages: recentMessages,
    };

    logger.debug("Contact context loaded", {
      data: {
        contactId,
        hasName: !!contact.name,
        tagsCount: tags.length,
        memoryCount: contactMemories?.length || 0,
        hasDeal: !!deal,
        messagesCount: recentMessages.length,
      },
    });

    return result;
  } catch (error) {
    logger.error("Failed to load contact context", {
      error: error instanceof Error ? error.message : String(error),
      data: { contactId },
    });
    return null;
  }
}

// =============================================================================
// CONTEXT INJECTION BUILDER
// =============================================================================

function buildContextInjection(
  contactContext: ContactContext | null,
  trigger: TriggerInfo,
): string {
  const sections: string[] = [];

  // 1. Contact info (always inject if available)
  if (contactContext) {
    const { contact, tags, memory, deal } = contactContext;

    let contactSection = `## CONTEXTO DO CONTATO\n\n`;
    contactSection += `- **Nome**: ${contact.name || "Não informado"}\n`;
    contactSection += `- **Telefone**: ${contact.phone}\n`;
    if (contact.email) contactSection += `- **Email**: ${contact.email}\n`;
    contactSection += `- **Status**: ${contact.status}\n`;
    contactSection += `- **Cliente desde**: ${
      new Date(contact.created_at).toLocaleDateString("pt-BR")
    }\n`;

    if (tags.length > 0) {
      contactSection += `- **Tags atuais**: ${tags.join(", ")}\n`;
      contactSection +=
        `  *(NÃO adicione tags que já existem - o sistema ignora duplicatas)*\n`;
    }

    // Add memory (long-term facts about contact)
    if (memory.length > 0) {
      const businessMemory = memory.filter((m) => m.scope === "business");
      const agentMemory = memory.filter((m) => m.scope === "agent");

      if (businessMemory.length > 0) {
        contactSection += `\n### Informacoes Gerais (compartilhadas):\n`;
        for (const m of businessMemory.slice(0, 10)) {
          const valueStr = typeof m.value === "string"
            ? m.value
            : JSON.stringify(m.value);
          const truncated = valueStr.length > 150
            ? valueStr.slice(0, 150) + "..."
            : valueStr;
          contactSection += `- **${m.key}**: ${truncated}`;
          if (m.confidence < 1) {
            contactSection += ` _(${
              Math.round(m.confidence * 100)
            }% confianca)_`;
          }
          contactSection += "\n";
        }
      }

      if (agentMemory.length > 0) {
        contactSection += `\n### Contexto deste Agente:\n`;
        for (const m of agentMemory.slice(0, 10)) {
          const valueStr = typeof m.value === "string"
            ? m.value
            : JSON.stringify(m.value);
          const truncated = valueStr.length > 150
            ? valueStr.slice(0, 150) + "..."
            : valueStr;
          contactSection += `- **${m.key}**: ${truncated}\n`;
        }
      }

      contactSection +=
        `\n*Use save_memory para salvar informacoes importantes sobre o contato.*\n`;
    }

    // Add deal info if exists
    if (deal) {
      contactSection += `\n### Oportunidade (Deal):\n`;
      contactSection += `- **Pipeline**: ${deal.pipeline_name}\n`;
      contactSection += `- **Etapa**: ${deal.stage_name}\n`;
      contactSection += `- **Status**: ${deal.status}\n`;
      contactSection += `- **Qualificação**: ${deal.qualification_status}\n`;
      if (deal.qualification_summary) {
        contactSection += `- **Resumo**: ${deal.qualification_summary}\n`;
      }
    }

    sections.push(contactSection);
  }

  // 2. Trigger-specific context
  if (trigger.type === "system_invoke") {
    let objectiveSection = `## OBJETIVO DESTA INTERAÇÃO\n\n`;

    if (trigger.objective) {
      objectiveSection += `**Objetivo**: ${trigger.objective}\n\n`;
    }

    if (trigger.context && Object.keys(trigger.context).length > 0) {
      objectiveSection += `**Contexto adicional**:\n`;
      for (const [key, value] of Object.entries(trigger.context)) {
        objectiveSection += `- ${key}: ${JSON.stringify(value)}\n`;
      }
      objectiveSection += "\n";
    }

    if (trigger.constraints && trigger.constraints.length > 0) {
      objectiveSection += `**Restrições**:\n`;
      for (const constraint of trigger.constraints) {
        objectiveSection += `- ${constraint}\n`;
      }
      objectiveSection += "\n";
    }

    if (trigger.source) {
      objectiveSection += `*Origem: ${trigger.source}*\n`;
    }

    sections.push(objectiveSection);
  }

  return sections.join("\n");
}

function createLLM(
  config: PromptConfig,
  aiKeys: AIIntegrations,
): BaseChatModel {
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
      if (!aiKeys.openaiKey) {
        throw new Error("OpenAI API key not configured");
      }
      return new ChatOpenAI({
        ...baseConfig,
        apiKey: aiKeys.openaiKey,
      }) as unknown as BaseChatModel;

    case "anthropic": {
      if (!aiKeys.anthropicKey) {
        throw new Error("Anthropic API key not configured");
      }
      const anthropicLLM = new ChatAnthropic({
        model: config.model,
        temperature: config.temperature,
        maxTokens: config.max_tokens,
        apiKey: aiKeys.anthropicKey,
      });
      // ChatAnthropic defaults topP/topK to -1 which Anthropic API rejects.
      // Override after instantiation to prevent sending invalid values.
      (anthropicLLM as unknown as Record<string, unknown>).topP = undefined;
      (anthropicLLM as unknown as Record<string, unknown>).topK = undefined;
      return anthropicLLM as unknown as BaseChatModel;
    }

    case "groq":
      if (!aiKeys.groqKey) {
        throw new Error("Groq API key not configured");
      }
      return new ChatGroq({
        ...baseConfig,
        apiKey: aiKeys.groqKey,
      }) as unknown as BaseChatModel;

    case "google":
      if (!aiKeys.googleKey) {
        throw new Error("Google API key not configured");
      }
      return new ChatGoogleGenerativeAI({
        ...baseConfig,
        apiKey: aiKeys.googleKey,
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
  transferableAgents: TransferableAgent[] = [],
  pipelineStages: PipelineStage[] = [],
) {
  const tools: any[] = [];

  // 1. SEND_MESSAGE TOOL - Sempre disponível (é a tool principal)
  // Usa lock para garantir envio sequencial quando LLM chama múltiplas vezes em paralelo
  const sendMessageTool = tool(
    async (input: { text: string; type?: "text" | "audio" | null }) => {
      // Aguarda o lock anterior terminar para garantir ordem
      // Quando LLM retorna múltiplas tool_calls, elas são executadas em paralelo
      // Este lock garante que as mensagens sejam enviadas uma por vez
      const previousLock = ctx.sendMessageLock;
      let resolveCurrentLock: () => void;
      ctx.sendMessageLock = new Promise((resolve) => {
        resolveCurrentLock = resolve;
      });

      try {
        // Aguarda a mensagem anterior terminar de enviar
        await previousLock;

        const { text, type: inputType } = input;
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
      } finally {
        // Libera o lock para a próxima mensagem
        resolveCurrentLock!();
      }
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
          // ===========================================================
          // SMART CHECK: add_contact_tag - verificar se tag já existe
          // ===========================================================
          if (toolName === "add_contact_tag" && ctx.contactContext) {
            const existingTags = ctx.contactContext.tags || [];
            const tagToAdd = input.tag_name?.toLowerCase().trim();

            // Verificar se tag já existe (case-insensitive)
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
                message: `Tag "${input.tag_name}" já existe no contato`,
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
          // SMART UPDATE: Atualizar contexto local após add_contact_tag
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
              "Motivo da transferência (breve resumo do contexto)",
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
            `Move o deal do contato para a etapa "${stage.name}" do pipeline. Use quando o contato avançar ou retroceder no processo comercial.`,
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

// =============================================================================
// CHECKPOINT CORRUPTION HANDLER
// =============================================================================
// LangGraph persists tool_use + tool_result pairs in checkpoints. If a tool
// fails mid-execution (timeout, HTTP error), the checkpoint may contain
// tool_use blocks without matching tool_result blocks. Subsequent invocations
// with the same thread_id will fail with INVALID_TOOL_RESULTS from the API.
//
// This helper detects and cleans corrupted checkpoints by deleting all
// checkpoint data for the affected thread_id, allowing a fresh start.

/**
 * Detects if an error is caused by corrupted checkpoint (orphaned tool_use)
 */
function isCorruptedCheckpointError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    (msg.includes("tool_use") && msg.includes("tool_result")) ||
    msg.includes("INVALID_TOOL_RESULTS") ||
    msg.includes("tool_use` ids were found without")
  );
}

/**
 * Deletes all checkpoint data for a thread_id, allowing a fresh conversation.
 * Deletion order: writes → blobs → checkpoints (respects implicit FK ordering).
 */
async function cleanCorruptedCheckpoint(threadId: string): Promise<void> {
  const { error: writesErr } = await supabase
    .from("checkpoint_writes")
    .delete()
    .eq("thread_id", threadId);

  if (writesErr) {
    logger.warn("Failed to clean checkpoint_writes", {
      error: writesErr.message,
      data: { threadId },
    });
  }

  const { error: blobsErr } = await supabase
    .from("checkpoint_blobs")
    .delete()
    .eq("thread_id", threadId);

  if (blobsErr) {
    logger.warn("Failed to clean checkpoint_blobs", {
      error: blobsErr.message,
      data: { threadId },
    });
  }

  const { error: checkpointsErr } = await supabase
    .from("checkpoints")
    .delete()
    .eq("thread_id", threadId);

  if (checkpointsErr) {
    logger.warn("Failed to clean checkpoints", {
      error: checkpointsErr.message,
      data: { threadId },
    });
  }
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
      // Um contato = uma sessão ativa. Não importa agent ou integration.
      // Uses .limit(1) instead of .single() to avoid error if duplicates exist.
      const { data: existingSessions } = await supabase
        .from("sessions")
        .select("id, status, agent_id")
        .eq("contact_id", payload.contact.id)
        .eq("status", "active")
        .order("started_at", { ascending: false })
        .limit(1);

      const existingSession = existingSessions?.[0] ?? null;

      if (existingSession) {
        // Reutiliza sessão existente
        sessionId = existingSession.id;
        logger.info("Reusing existing active session", {
          sessionId,
          data: { contactId: payload.contact.id },
        });
      } else {
        // Cria nova sessão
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
    // 2. LOAD CONTACT CONTEXT (NEW!)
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
      // Text-only messages should NOT go through multimodal path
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
        // Fallback to text-only (use text from mediaParts if available)
        let textContent = trigger.message?.text || "";

        // If we have mediaParts but provider doesn't support multimodal,
        // concatenate any text parts as fallback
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
    // A API cancela o typing automaticamente quando envia mensagem.
    // Só precisamos cancelar manualmente se nenhuma mensagem foi enviada.
    if (ctx.messagesSent === 0) {
      await setTypingIndicator(ctx, "paused");
    }

    const elapsed = Math.round(performance.now() - start);

    // Verifica se alguma mensagem foi enviada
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

    // Log warning se nenhuma mensagem foi enviada (pode ser intencional, ex: após end_session)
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
