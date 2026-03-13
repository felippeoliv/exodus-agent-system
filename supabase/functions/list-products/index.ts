// =============================================================================
// LIST-PRODUCTS - Lista produtos do catalogo de um business
// =============================================================================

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

interface ListProductsRequest {
  business_id: string;
  category?: string | null;
  search?: string | null;
}

Deno.serve(async (req) => {
  const corsResponse = handleCORS(req);
  if (corsResponse) return corsResponse;

  const start = performance.now();

  try {
    const body = await req.json() as ListProductsRequest;
    validateRequired(body as unknown as Record<string, unknown>, [
      "business_id",
    ]);

    const logCtx = { businessId: body.business_id };
    logger.info("Listing products", logCtx);

    let query = supabase
      .from("products")
      .select(
        "id, name, description, category, sku, image_url, price, currency, metadata, preview_prompt",
      )
      .eq("business_id", body.business_id)
      .eq("status", "active")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (body.category) {
      query = query.eq("category", body.category);
    }

    if (body.search) {
      query = query.or(
        `name.ilike.%${body.search}%,description.ilike.%${body.search}%`,
      );
    }

    const { data: products, error: dbError } = await query;

    if (dbError) {
      throw new AppError(
        ErrorCode.DATABASE_ERROR,
        `Failed to list products: ${dbError.message}`,
        500,
        { businessId: body.business_id },
      );
    }

    const elapsed = Math.round(performance.now() - start);
    logger.success("Products listed", {
      ...logCtx,
      data: { count: products?.length ?? 0 },
    });

    return createSuccessResponse(
      { products: products ?? [], count: products?.length ?? 0 },
      elapsed,
    );
  } catch (error) {
    if (error instanceof AppError) {
      logger.error("List products failed", {
        data: { code: error.code, message: error.message },
      });
      return createErrorResponse(error.code, error.statusCode, error.message);
    }
    const msg = error instanceof Error ? error.message : String(error);
    logger.error("Unexpected error", { error: msg });
    return createErrorResponse(ErrorCode.PROCESSING_ERROR, 500, msg);
  }
});
