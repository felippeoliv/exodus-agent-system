// =============================================================================
// GENERATE-PRODUCT-PREVIEW - Gera preview de produto com IA (Gemini)
// =============================================================================
// Recebe foto de referência do cliente + produto do catálogo e gera imagem
// mostrando o produto aplicado no contexto do cliente (Gemini 2.5 Flash Image).

import "@supabase/functions-js/edge-runtime.d.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";
import {
  AppError,
  createErrorResponse,
  createSuccessResponse,
  ErrorCode,
  handleCORS,
  validateRequired,
} from "../_shared/utils/index.ts";

// =============================================================================
// TYPES
// =============================================================================

interface GeneratePreviewRequest {
  business_id: string;
  contact_id: string;
  reference_image_url: string;
  product_id: string;
  custom_prompt?: string | null;
}

interface Product {
  id: string;
  name: string;
  description: string | null;
  image_url: string;
  preview_prompt: string | null;
  metadata: Record<string, unknown>;
}

// =============================================================================
// CONSTANTS
// =============================================================================

const GEMINI_MODEL = Deno.env.get("GEMINI_IMAGE_MODEL") ||
  "gemini-2.5-flash-image";
const GEMINI_TIMEOUT_MS = 50_000;

const DEFAULT_PREVIEW_PROMPT = `You are a professional product visualizer.
Image 1: reference photo from the customer showing their current environment.
Image 2: a product called "{name}" - {description}.
Generate a realistic photo showing this product applied/installed in the customer's environment.
Maintain proper perspective, lighting, scale, and proportions.
The result should look like a real professional photograph.`;

// =============================================================================
// HELPERS
// =============================================================================

async function downloadAsBase64(
  url: string,
): Promise<{ base64: string; mimeType: string }> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new AppError(
      ErrorCode.EXTERNAL_API_ERROR,
      `Failed to download image: ${response.status} ${response.statusText}`,
      502,
      { url },
    );
  }

  const buffer = await response.arrayBuffer();
  const uint8 = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < uint8.length; i += 8192) {
    binary += String.fromCharCode(...Array.from(uint8.slice(i, i + 8192)));
  }

  return {
    base64: btoa(binary),
    mimeType: response.headers.get("content-type") || "image/jpeg",
  };
}

function buildPrompt(product: Product, customPrompt?: string | null): string {
  if (customPrompt) return customPrompt;
  if (product.preview_prompt) return product.preview_prompt;
  return DEFAULT_PREVIEW_PROMPT
    .replace("{name}", product.name)
    .replace("{description}", product.description || "no description");
}

async function getGoogleApiKey(businessId: string): Promise<string> {
  const { data } = await supabase
    .from("integrations")
    .select("credentials")
    .eq("business_id", businessId)
    .eq("service", "google")
    .eq("provider_type", "ai_model")
    .eq("status", "active")
    .limit(1)
    .single();

  const key = (data?.credentials as Record<string, string> | null)?.api_key ||
    Deno.env.get("GOOGLE_API_KEY");

  if (!key) {
    throw new AppError(
      ErrorCode.VALIDATION_ERROR,
      "Google API key not configured for this business",
      400,
      { businessId },
    );
  }

  return key;
}

async function callGemini(
  referenceImg: { base64: string; mimeType: string },
  productImg: { base64: string; mimeType: string },
  prompt: string,
  apiKey: string,
): Promise<string> {
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{
        parts: [
          {
            inlineData: {
              mimeType: referenceImg.mimeType,
              data: referenceImg.base64,
            },
          },
          {
            inlineData: {
              mimeType: productImg.mimeType,
              data: productImg.base64,
            },
          },
          { text: prompt },
        ],
      }],
      generationConfig: {
        responseModalities: ["IMAGE", "TEXT"],
        temperature: 0.4,
      },
    }),
    signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new AppError(
      ErrorCode.EXTERNAL_API_ERROR,
      `Gemini API error: ${response.status}`,
      502,
      { status: response.status, body: body.slice(0, 500) },
    );
  }

  const result = await response.json();
  const parts = result.candidates?.[0]?.content?.parts;

  if (!parts?.length) {
    throw new AppError(
      ErrorCode.PROCESSING_ERROR,
      "Gemini returned no content",
      500,
    );
  }

  const imagePart = parts.find(
    (p: { inlineData?: { data: string } }) => p.inlineData?.data,
  );

  if (!imagePart) {
    const textPart = parts.find((p: { text?: string }) => p.text);
    throw new AppError(
      ErrorCode.PROCESSING_ERROR,
      `Gemini did not generate an image: ${
        (textPart?.text ?? "unknown reason").slice(0, 200)
      }`,
      500,
    );
  }

  return imagePart.inlineData.data;
}

async function uploadToStorage(
  base64Data: string,
  businessId: string,
  contactId: string,
): Promise<string> {
  const filePath = `${businessId}/${contactId}/preview_${Date.now()}.png`;

  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const { error } = await supabase.storage
    .from("media-files")
    .upload(filePath, bytes, { contentType: "image/png", upsert: false });

  if (error) {
    throw new AppError(
      ErrorCode.PLATFORM_ERROR,
      `Storage upload failed: ${error.message}`,
      500,
      { filePath },
    );
  }

  const { data } = supabase.storage.from("media-files").getPublicUrl(filePath);
  return data.publicUrl;
}

// =============================================================================
// MAIN HANDLER
// =============================================================================

Deno.serve(async (req) => {
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

  const start = performance.now();

  try {
    const body = await req.json() as GeneratePreviewRequest;
    validateRequired(body as unknown as Record<string, unknown>, [
      "business_id",
      "contact_id",
      "reference_image_url",
      "product_id",
    ]);

    const logCtx = { businessId: body.business_id, contactId: body.contact_id };
    logger.info("Generating product preview", {
      ...logCtx,
      data: { productId: body.product_id },
    });

    // 1. Busca produto
    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id, name, description, image_url, preview_prompt, metadata")
      .eq("id", body.product_id)
      .eq("business_id", body.business_id)
      .eq("status", "active")
      .single();

    if (productError || !product) {
      throw new AppError(
        ErrorCode.NOT_FOUND,
        `Product not found: ${body.product_id}`,
        404,
        { productId: body.product_id },
      );
    }

    // 2. Download das duas imagens em paralelo
    const [referenceImg, productImg] = await Promise.all([
      downloadAsBase64(body.reference_image_url),
      downloadAsBase64(product.image_url),
    ]);

    logger.info("Images downloaded", { ...logCtx });

    // 3. Prompt + API key
    const prompt = buildPrompt(product as Product, body.custom_prompt);
    const apiKey = await getGoogleApiKey(body.business_id);

    // 4. Chama Gemini
    const generatedBase64 = await callGemini(
      referenceImg,
      productImg,
      prompt,
      apiKey,
    );

    // 5. Upload para Storage
    const previewUrl = await uploadToStorage(
      generatedBase64,
      body.business_id,
      body.contact_id,
    );

    const elapsed = Math.round(performance.now() - start);
    logger.success("Product preview generated", {
      ...logCtx,
      data: { productName: product.name, previewUrl, elapsed },
    });

    return createSuccessResponse(
      {
        preview_url: previewUrl,
        product_name: product.name,
        generation_time_ms: elapsed,
      },
      elapsed,
    );
  } catch (error) {
    if (error instanceof AppError) {
      logger.error("Generate preview failed", {
        data: {
          code: error.code,
          message: error.message,
          context: error.context,
        },
      });
      return createErrorResponse(error.code, error.statusCode, error.message);
    }
    const msg = error instanceof Error ? error.message : String(error);
    logger.error("Unexpected error", { error: msg });
    return createErrorResponse(ErrorCode.PROCESSING_ERROR, 500, msg);
  }
});
