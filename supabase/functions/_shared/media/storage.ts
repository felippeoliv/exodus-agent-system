import { logger } from "../core/logger.ts";
import { supabase } from "../core/supabase.ts";
import type { LogContext } from "../core/logger.ts";
import { safeFetch } from "../utils/safe-fetch.ts";

/**
 * Faz upload de midia para o Supabase Storage e retorna URL publica permanente
 * Bucket: media-files (publico)
 * Path: {business_id}/{contact_id}/{timestamp}_{filename}
 */
export async function uploadToSupabaseStorage(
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

    // Baixa o arquivo (SSRF-safe: validates URL before fetching)
    const response = await safeFetch(fileUrl, {
      maxSizeBytes: 50 * 1024 * 1024,
    });
    if (!response.ok) {
      throw new Error(`Failed to fetch file: ${response.status}`);
    }

    const fileBlob = await response.blob();
    const fileBuffer = await fileBlob.arrayBuffer();

    // Determina extensao baseado no mimeType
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

    // Gera URL publica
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

/**
 * Upload de arquivo para Cloudinary
 * Usado por TTS (audio.ts) para hospedar audios gerados
 */
export async function uploadToCloudinary(
  blob: Blob,
  fileName: string,
  logCtx: LogContext,
): Promise<string | null> {
  try {
    const formData = new FormData();
    formData.append("file", blob, `${fileName}.mp3`);
    formData.append("upload_preset", "nofb6egy");
    formData.append("public_id", fileName);

    const response = await fetch(
      "https://api.cloudinary.com/v1_1/dv0nyhmmu/video/upload",
      { method: "POST", body: formData },
    );

    if (!response.ok) {
      logger.error("Cloudinary upload failed", logCtx);
      return null;
    }

    const data = await response.json();
    return data.secure_url;
  } catch (error) {
    logger.error("Cloudinary upload failed", { ...logCtx, error });
    return null;
  }
}
