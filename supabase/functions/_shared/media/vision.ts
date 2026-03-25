import { logger } from "../core/logger.ts";
import type { LogContext } from "../core/logger.ts";
import { safeFetch } from "../utils/safe-fetch.ts";

/**
 * Analisa imagem usando GPT-4o Vision API
 */
export async function analyzeImage(
  imageUrl: string,
  prompt: string,
  openaiKey: string,
  logCtx: LogContext,
): Promise<string> {
  try {
    logger.info("Analyzing image", logCtx);

    // SSRF-safe: validates URL before fetching
    const imageResponse = await safeFetch(imageUrl, {
      maxSizeBytes: 20 * 1024 * 1024,
    });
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
      "[Imagem nao pode ser analisada]"
    );
  } catch (error) {
    logger.error("Image analysis failed", { ...logCtx, error });
    return "[Imagem nao pode ser analisada]";
  }
}

/**
 * Upload de arquivo para Gemini File API (resumable upload)
 */
export async function uploadToGemini(
  fileUrl: string,
  mimeType: string,
  geminiKey: string,
  logCtx: LogContext,
) {
  try {
    logger.info("Uploading to Gemini", { ...logCtx, data: { mimeType } });

    // SSRF-safe: validates URL before fetching
    const fileResponse = await safeFetch(fileUrl, {
      maxSizeBytes: 50 * 1024 * 1024,
    });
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

/**
 * Aguarda processamento de arquivo no Gemini (polling)
 */
export async function waitForFileProcessing(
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

/**
 * Interpreta arquivo usando Gemini generateContent
 */
export async function interpretFile(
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
      "[Arquivo nao pode ser interpretado]"
    );
  } catch (error) {
    logger.error("File interpretation failed", { ...logCtx, error });
    return "[Arquivo nao pode ser interpretado]";
  }
}
