import { logger } from "../core/logger.ts";
import type { LogContext } from "../core/logger.ts";

/**
 * Transcreve audio usando OpenAI Whisper API
 */
export async function transcribeAudio(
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
    return "[Audio nao pode ser transcrito]";
  }
}
