// =============================================================================
// TESTES - Product Edge Functions (list-products, generate-product-preview)
// =============================================================================

import {
  assertError,
  assertSuccess,
  callFunction,
  assertEquals,
  assertExists,
  TEST_BUSINESS_ID,
  TEST_CONTACT_ID,
} from "./test-helpers.ts";

// =============================================================================
// LIST-PRODUCTS
// =============================================================================

Deno.test("list-products: lista produtos do business", async () => {
  const result = await callFunction("list-products", {
    business_id: TEST_BUSINESS_ID,
  });

  console.log("Products count:", (result.data.data as Record<string, unknown>)?.count ?? "N/A");

  assertSuccess(result, "list-products");
});

Deno.test("list-products: filtra por categoria", async () => {
  const result = await callFunction("list-products", {
    business_id: TEST_BUSINESS_ID,
    category: "test-category",
  });

  // May return 0 products — that's OK
  assertSuccess(result, "list-products with category filter");
});

Deno.test("list-products: busca por texto", async () => {
  const result = await callFunction("list-products", {
    business_id: TEST_BUSINESS_ID,
    search: "test",
  });

  assertSuccess(result, "list-products with search");
});

Deno.test("list-products: rejeita sem business_id", async () => {
  const result = await callFunction("list-products", {});

  assertError(result, "list-products missing business_id");
});

// =============================================================================
// GENERATE-PRODUCT-PREVIEW
// =============================================================================

Deno.test("generate-product-preview: rejeita sem campos obrigatórios", async () => {
  const result = await callFunction("generate-product-preview", {
    business_id: TEST_BUSINESS_ID,
    // missing contact_id, reference_image_url, product_id
  });

  assertError(result, "generate-product-preview missing fields");
});

Deno.test("generate-product-preview: rejeita product_id inexistente", async () => {
  if (!TEST_CONTACT_ID) {
    console.log("⏭ Skipped: TEST_CONTACT_ID not set");
    return;
  }

  const result = await callFunction("generate-product-preview", {
    business_id: TEST_BUSINESS_ID,
    contact_id: TEST_CONTACT_ID,
    reference_image_url: "https://picsum.photos/400/400",
    product_id: "00000000-0000-0000-0000-000000000000",
  });

  console.log("Product preview (nonexistent):", result.status, result.data);
  // Should fail — product doesn't exist
  assertError(result, "generate-product-preview nonexistent product");
});
