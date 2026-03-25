import { logger } from "../_shared/core/logger.ts";
import { safeFetch } from "../_shared/utils/safe-fetch.ts";
import type { MediaPart, MediaType } from "./types.ts";

// =============================================================================
// MULTIMODAL HELPERS
// =============================================================================

/** Limite de tamanho para base64 inline (20MB) - acima disso usa Files API */
export const MAX_INLINE_SIZE_BYTES = 20 * 1024 * 1024;

/**
 * Faz upload de arquivo grande para Gemini Files API
 * Retorna fileUri para uso em content parts
 */
export async function uploadToGeminiFiles(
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

    // 1. Baixa o arquivo (SSRF-safe: validates URL before fetching)
    const fileResponse = await safeFetch(fileUrl, {
      maxSizeBytes: 50 * 1024 * 1024,
    });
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

    // 4. Aguarda processamento se for video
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
export async function urlToBase64(
  url: string,
  mimeType?: string,
): Promise<{ base64: string; mimeType: string; size: number } | null> {
  try {
    // SSRF-safe: validates URL before fetching
    const response = await safeFetch(url, { maxSizeBytes: 50 * 1024 * 1024 });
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
 *   - Audio/Video/Docs: { type: "media", mimeType, data } ou { fileUri }
 *
 * OpenAI:
 *   - Imagens: { type: "image_url", image_url: { url: "data:..." } }
 *   - Audio: { type: "input_audio", input_audio: { data, format } }
 *   - Video/Docs: Fallback para texto (nao suportado nativamente)
 */
export async function buildMultimodalContent(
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

    // Se ja tem fileUri do Gemini (upload previo) - so funciona com Google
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
      // Se ja e data URL (base64)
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

      // URL publica - precisa baixar e converter
      const mediaData = await urlToBase64(part.url, part.mimeType);

      if (!mediaData) {
        // Fallback para texto se nao conseguir baixar
        if (part.text) {
          contentParts.push({ type: "text", text: part.text });
        }
        continue;
      }

      // Verifica tamanho - se grande demais, usa Files API (so Gemini)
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

      // Constroi content part adaptado ao provider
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
      // Sem URL mas tem texto (ex: transcricao previa)
      contentParts.push({ type: "text", text: part.text });
    }
  }

  return contentParts;
}

/**
 * Constroi content part no formato correto para cada provider
 *
 * IMPORTANTE: Audio no OpenAI sempre usa fallback de texto (transcricao Whisper)
 * porque apenas gpt-4o-audio-preview suporta input_audio nativo, e mesmo assim
 * tem bugs no LangChain. O Whisper ja transcreveu o audio no process-message,
 * entao usamos essa transcricao como fallback.
 */
export function buildContentPartForProvider(
  mediaType: MediaType,
  mimeType: string,
  base64Data: string,
  provider: string,
  fallbackText?: string,
): { type: string; [key: string]: unknown } | null {
  // ============ GOOGLE/GEMINI ============
  if (provider === "google") {
    // Gemini aceita tudo via "media" type (imagens, audio, video, docs)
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

    // Audio - Usa transcricao Whisper (fallback texto)
    // A maioria dos modelos OpenAI nao suporta input_audio nativo
    // O Whisper ja transcreveu no process-message, usamos essa transcricao
    if (mediaType === "audio") {
      if (fallbackText) {
        return { type: "text", text: fallbackText };
      }
      return null;
    }

    // Video e Documento - OpenAI nao suporta nativamente, usa texto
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
 * NOTA: Audio nativo so funciona em gpt-4o-audio-preview (OpenAI) e Gemini.
 * Para outros modelos, usamos transcricao previa como fallback.
 */
export function supportsMultimodal(provider: string, model: string): boolean {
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

    // O1 tem suporte limitado, mas funciona para imagens basicas
    if (modelLower.startsWith("o1")) return true;
  }

  return false;
}
