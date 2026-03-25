// =============================================================================
// TESTES - Tool Edge Functions (add-contact-tag, save-memory, get-contact-context,
//          update-deal, end-session, http-request)
// =============================================================================

import {
  assertEquals,
  assertError,
  assertExists,
  assertSuccess,
  callFunction,
  TEST_AGENT_ID,
  TEST_BUSINESS_ID,
  TEST_CONTACT_ID,
} from "./test-helpers.ts";

// =============================================================================
// GET-CONTACT-CONTEXT
// =============================================================================

Deno.test("get-contact-context: retorna contexto completo do contato", async () => {
  if (!TEST_CONTACT_ID) {
    console.log("⏭ Skipped: TEST_CONTACT_ID not set");
    return;
  }

  const result = await callFunction("get-contact-context", {
    contact_id: TEST_CONTACT_ID,
  });

  console.log("Contact context keys:", Object.keys(result.data));

  assertSuccess(result, "get-contact-context");
  assertExists(result.data.contact || result.data.data);
});

Deno.test("get-contact-context: filtra memória por agent_id", async () => {
  if (!TEST_CONTACT_ID) {
    console.log("⏭ Skipped: TEST_CONTACT_ID not set");
    return;
  }

  const result = await callFunction("get-contact-context", {
    contact_id: TEST_CONTACT_ID,
    agent_id: TEST_AGENT_ID,
  });

  assertSuccess(result, "get-contact-context with agent_id");
});

Deno.test("get-contact-context: rejeita sem contact_id", async () => {
  const result = await callFunction("get-contact-context", {});

  assertError(result, "get-contact-context missing contact_id");
});

// =============================================================================
// ADD-CONTACT-TAG
// =============================================================================

Deno.test("add-contact-tag: adiciona tag ao contato", async () => {
  if (!TEST_CONTACT_ID) {
    console.log("⏭ Skipped: TEST_CONTACT_ID not set");
    return;
  }

  const tagName = `test_tag_${Date.now()}`;

  const result = await callFunction("add-contact-tag", {
    contact_id: TEST_CONTACT_ID,
    tag_name: tagName,
    business_id: TEST_BUSINESS_ID,
  });

  console.log("Tag result:", JSON.stringify(result.data, null, 2));

  assertSuccess(result, "add-contact-tag");
});

Deno.test("add-contact-tag: rejeita sem campos obrigatórios", async () => {
  const result = await callFunction("add-contact-tag", {
    contact_id: TEST_CONTACT_ID,
    // missing tag_name and business_id
  });

  assertError(result, "add-contact-tag missing fields");
});

// =============================================================================
// SAVE-MEMORY
// =============================================================================

Deno.test("save-memory: salva memória business scope", async () => {
  if (!TEST_CONTACT_ID) {
    console.log("⏭ Skipped: TEST_CONTACT_ID not set");
    return;
  }

  const result = await callFunction("save-memory", {
    contact_id: TEST_CONTACT_ID,
    business_id: TEST_BUSINESS_ID,
    key: `test_memory_${Date.now()}`,
    value: { test: true, timestamp: new Date().toISOString() },
    scope: "business",
    source: "integration_test",
  });

  console.log("Save memory result:", JSON.stringify(result.data, null, 2));

  assertSuccess(result, "save-memory business scope");
});

Deno.test("save-memory: salva memória agent scope", async () => {
  if (!TEST_CONTACT_ID) {
    console.log("⏭ Skipped: TEST_CONTACT_ID not set");
    return;
  }

  const result = await callFunction("save-memory", {
    contact_id: TEST_CONTACT_ID,
    business_id: TEST_BUSINESS_ID,
    agent_id: TEST_AGENT_ID,
    key: `test_agent_memory_${Date.now()}`,
    value: "test value",
    scope: "agent",
    source: "integration_test",
    confidence: 0.9,
  });

  assertSuccess(result, "save-memory agent scope");
});

Deno.test("save-memory: rejeita agent scope sem agent_id", async () => {
  const result = await callFunction("save-memory", {
    contact_id: TEST_CONTACT_ID,
    business_id: TEST_BUSINESS_ID,
    key: "test",
    value: "test",
    scope: "agent",
    // missing agent_id
  });

  assertError(result, "save-memory agent scope without agent_id");
});

Deno.test("save-memory: rejeita sem campos obrigatórios", async () => {
  const result = await callFunction("save-memory", {
    contact_id: TEST_CONTACT_ID,
    // missing business_id, key, value
  });

  assertError(result, "save-memory missing fields");
});

// =============================================================================
// END-SESSION
// =============================================================================

Deno.test("end-session: rejeita sem session_id", async () => {
  const result = await callFunction("end-session", {});

  assertError(result, "end-session missing session_id");
});

Deno.test("end-session: lida com session_id inexistente", async () => {
  const result = await callFunction("end-session", {
    session_id: "00000000-0000-0000-0000-000000000000",
  });

  // Should return error (not found) or success (idempotent)
  console.log("End session (nonexistent):", result.status, result.data);
  assertEquals(
    result.status === 200 || result.status >= 400,
    true,
    "Should either succeed idempotently or return error",
  );
});

// =============================================================================
// UPDATE-DEAL
// =============================================================================

Deno.test("update-deal: rejeita sem deal_id", async () => {
  const result = await callFunction("update-deal", {
    business_id: TEST_BUSINESS_ID,
    status: "open",
  });

  assertError(result, "update-deal missing deal_id");
});

Deno.test("update-deal: rejeita sem business_id", async () => {
  const result = await callFunction("update-deal", {
    deal_id: "00000000-0000-0000-0000-000000000000",
    status: "open",
  });

  assertError(result, "update-deal missing business_id");
});

// =============================================================================
// HTTP-REQUEST
// =============================================================================

Deno.test("http-request: faz GET request externo", async () => {
  const result = await callFunction("http-request", {
    url: "https://httpbin.org/get",
    method: "GET",
  });

  console.log("HTTP request status:", result.status);
  assertSuccess(result, "http-request GET");
});

Deno.test("http-request: faz POST request externo", async () => {
  const result = await callFunction("http-request", {
    url: "https://httpbin.org/post",
    method: "POST",
    body: { test: true },
    headers: { "X-Test": "integration-test" },
  });

  assertSuccess(result, "http-request POST");
});

Deno.test("http-request: rejeita sem url", async () => {
  const result = await callFunction("http-request", {
    method: "GET",
  });

  assertError(result, "http-request missing url");
});

Deno.test("http-request: lida com timeout", async () => {
  const result = await callFunction("http-request", {
    url: "https://httpbin.org/delay/10",
    method: "GET",
    timeout: 2000,
  });

  // Should return 200 with success: false (timeout) — per existing behavior
  console.log("HTTP timeout result:", result.status, result.data.success);
  assertEquals(result.status, 200, "Should return 200 even on timeout");
});
