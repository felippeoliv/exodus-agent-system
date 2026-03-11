import { logger } from "../_shared/core/logger.ts";
import { uploadToCloudinary } from "../_shared/media/storage.ts";
import type { ToolExecutionContext } from "./types.ts";

// =============================================================================
// TTS HELPER (ElevenLabs)
// =============================================================================

export async function generateAudio(
  text: string,
  ctx: ToolExecutionContext,
): Promise<string | null> {
  try {
    // Busca integracao ElevenLabs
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

    const audioUrl = await uploadToCloudinary(audioBlob, fileName, {
      sessionId: ctx.sessionId,
    });

    if (!audioUrl) {
      return null;
    }

    logger.success("Audio generated and uploaded", {
      sessionId: ctx.sessionId,
      data: { url: audioUrl },
    });

    return audioUrl;
  } catch (error) {
    logger.error("Audio generation failed", {
      sessionId: ctx.sessionId,
      error,
    });
    return null;
  }
}
