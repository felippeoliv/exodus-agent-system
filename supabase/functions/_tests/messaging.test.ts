// =============================================================================
// TESTES - Messaging Edge Functions (send-message, invoke-agent, process-message)
// =============================================================================
// NOTA: Estes testes focam em validação e format checking.
//       Testes que enviam mensagens reais estão marcados com [LIVE].

import {
  assertError,
  assertSuccess,
  callFunction,
  assertEquals,
  assertExists,
  TEST_AGENT_ID,
  TEST_BUSINESS_ID,
  TEST_CONTACT_ID,
  TEST_INTEGRATION_ID,
} from "./test-helpers.ts";

// =============================================================================
// SEND-MESSAGE - Validation
// =============================================================================

Deno.test("send-message: rejeita payload vazio", async () => {
  const result = await callFunction("send-message", {});

  assertError(result, "send-message empty payload");
});

Deno.test("send-message: rejeita sem message", async () => {
  const result = await callFunction("send-message", {
    platform: { service: "uazapi" },
    contact: { id: TEST_CONTACT_ID, phone: "+5511999999999" },
    agent: { id: TEST_AGENT_ID },
    session: { id: "test-session" },
  });

  assertError(result, "send-message missing message");
});

Deno.test("send-message: rejeita sem platform", async () => {
  const result = await callFunction("send-message", {
    message: { text: "test", type: "text" },
    contact: { id: TEST_CONTACT_ID, phone: "+5511999999999" },
    agent: { id: TEST_AGENT_ID },
    session: { id: "test-session" },
  });

  assertError(result, "send-message missing platform");
});

// =============================================================================
// INVOKE-AGENT - Validation
// =============================================================================

Deno.test("invoke-agent: rejeita sem campos obrigatórios", async () => {
  const result = await callFunction("invoke-agent", {
    contact_id: TEST_CONTACT_ID,
    // missing agent_id, integration_id, objective
  });

  assertError(result, "invoke-agent missing fields");
});

Deno.test("invoke-agent: rejeita contact_id inválido", async () => {
  const result = await callFunction("invoke-agent", {
    contact_id: "not-a-uuid",
    agent_id: TEST_AGENT_ID,
    integration_id: TEST_INTEGRATION_ID,
    objective: "Test objective",
  });

  console.log("Invoke agent (invalid ID):", result.status, result.data);
  // Should return validation error or not-found
  assertError(result, "invoke-agent invalid contact_id");
});

// =============================================================================
// PROCESS-MESSAGE - Validation
// =============================================================================

Deno.test("process-message: rejeita payload incompleto", async () => {
  const result = await callFunction("process-message", {
    message: { type: "text", text: "test" },
    // missing contact, agent, session, platform, business_id
  });

  assertError(result, "process-message incomplete payload");
});

// =============================================================================
// WEB-SCRAPING
// =============================================================================

Deno.test("web-scraping: rejeita sem task", async () => {
  const result = await callFunction("web-scraping", {
    url: "https://example.com",
  });

  assertError(result, "web-scraping missing task");
});

Deno.test("web-scraping: rejeita task muito curta", async () => {
  const result = await callFunction("web-scraping", {
    task: "hi",
    url: "https://example.com",
  });

  console.log("Web scraping (short task):", result.status, result.data);
  assertError(result, "web-scraping task too short");
});
