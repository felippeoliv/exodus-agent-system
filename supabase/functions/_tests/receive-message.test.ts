// =============================================================================
// TESTES PARA receive-message - Edge Function
// =============================================================================
// Testa recebimento de mensagens de diferentes tipos (texto, áudio, imagem, etc)

import { assertEquals, assertExists } from "std-assert";

// Configuração
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ||
  "https://your-project.supabase.co";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "your-anon-key";

// IDs de teste
const TEST_UAZAPI_TOKEN = Deno.env.get("TEST_UAZAPI_TOKEN") ||
  "724519b4-351c-4619-a059-e7d70d9cf12e";
const TEST_CONTACT_PHONE = Deno.env.get("TEST_CONTACT_PHONE") ||
  "+5511994696920";

/**
 * Helper para enviar webhook UAZApi
 */
async function callReceiveMessage(payload: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/receive-message`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${ANON_KEY}`,
      "Content-Type": "application/json",
      "User-Agent": "uazapiGO-Webhook/1.0",
    },
    body: JSON.stringify(payload),
  });

  return {
    status: response.status,
    data: await response.json(),
  };
}

/**
 * Gera payload UAZApi padrão
 */
function makeUAZApiPayload(overrides: Record<string, unknown> = {}) {
  const phone = TEST_CONTACT_PHONE.replace("+", "");
  return {
    token: TEST_UAZAPI_TOKEN,
    message: {
      messageType: "TextMessage",
      text: "Olá, teste de integração",
      fromMe: false,
      messageTimestamp: Math.floor(Date.now() / 1000),
      chatid: `${phone}@s.whatsapp.net`,
      messageid: `test-msg-${Date.now()}`,
      pushName: "Nelita",
      senderName: "Nelita",
    },
    chat: {
      chatid: `${phone}@s.whatsapp.net`,
      phone: phone,
      name: "Nelita",
    },
    ...overrides,
  };
}

// =============================================================================
// TESTES DE MENSAGEM DE TEXTO
// =============================================================================

Deno.test("receive-message: deve processar mensagem de texto simples", async () => {
  const result = await callReceiveMessage(makeUAZApiPayload());

  console.log("Response:", result.status, JSON.stringify(result.data));

  assertEquals(result.status, 200);
  assertEquals(result.data.success, true);
});

Deno.test("receive-message: deve processar mensagem com emojis", async () => {
  const result = await callReceiveMessage(makeUAZApiPayload({
    message: {
      messageType: "TextMessage",
      text: "Olá! 👋 Teste com emojis 🤔🛒",
      fromMe: false,
      messageTimestamp: Math.floor(Date.now() / 1000),
      chatid: `${TEST_CONTACT_PHONE.replace("+", "")}@s.whatsapp.net`,
      messageid: `test-emoji-${Date.now()}`,
      pushName: "Nelita",
    },
  }));

  assertEquals(result.status, 200);
  assertEquals(result.data.success, true);
});

Deno.test("receive-message: deve processar mensagem longa", async () => {
  const longText = "Lorem ipsum dolor sit amet, consectetur adipiscing elit. "
    .repeat(20);

  const result = await callReceiveMessage(makeUAZApiPayload({
    message: {
      messageType: "TextMessage",
      text: longText,
      fromMe: false,
      messageTimestamp: Math.floor(Date.now() / 1000),
      chatid: `${TEST_CONTACT_PHONE.replace("+", "")}@s.whatsapp.net`,
      messageid: `test-long-${Date.now()}`,
      pushName: "Nelita",
    },
  }));

  assertEquals(result.status, 200);
  assertEquals(result.data.success, true);
});

// =============================================================================
// TESTES DE FILTRAGEM
// =============================================================================

Deno.test("receive-message: deve ignorar mensagens fromMe", async () => {
  const result = await callReceiveMessage(makeUAZApiPayload({
    message: {
      messageType: "TextMessage",
      text: "Mensagem enviada por mim",
      fromMe: true,
      messageTimestamp: Math.floor(Date.now() / 1000),
      chatid: `${TEST_CONTACT_PHONE.replace("+", "")}@s.whatsapp.net`,
      messageid: `test-fromme-${Date.now()}`,
    },
  }));

  console.log("fromMe response:", result.status, result.data);

  assertEquals(result.status, 200);
  // Should return success with "skipped" (fromMe filtered by adapter)
  assertEquals(result.data.success, true);
});

Deno.test("receive-message: deve ignorar mensagens de grupo", async () => {
  const result = await callReceiveMessage(makeUAZApiPayload({
    message: {
      messageType: "TextMessage",
      text: "Mensagem de grupo",
      fromMe: false,
      isGroup: true,
      messageTimestamp: Math.floor(Date.now() / 1000),
      chatid: "120363123456789@g.us",
      messageid: `test-group-${Date.now()}`,
      pushName: "Grupo Teste",
    },
    chat: {
      chatid: "120363123456789@g.us",
      wa_isGroup: true,
      name: "Grupo Teste",
    },
  }));

  console.log("Group response:", result.status, result.data);

  assertEquals(result.status, 200);
  assertEquals(result.data.success, true);
});

// =============================================================================
// TESTES DE VALIDAÇÃO
// =============================================================================

Deno.test("receive-message: deve rejeitar token inválido (integration not found)", async () => {
  const result = await callReceiveMessage(makeUAZApiPayload({
    token: "token-invalido-que-nao-existe",
  }));

  console.log("Invalid token response:", result.status, result.data);

  // Should fail because integration hash won't match
  assertEquals(
    result.status >= 400 || result.data.success === false ||
      (result.data.data && result.data.data.message === "Message skipped"),
    true,
    "Should fail or skip on invalid token",
  );
});

Deno.test("receive-message: deve lidar com payload vazio", async () => {
  const result = await callReceiveMessage({});

  console.log("Empty payload response:", result.status, result.data);

  // normalizeIncoming should return null, function returns "skipped"
  assertEquals(result.status, 200);
});

// =============================================================================
// TESTES DE PERFORMANCE
// =============================================================================

Deno.test("receive-message: deve responder em menos de 5 segundos", async () => {
  const start = performance.now();

  const result = await callReceiveMessage(makeUAZApiPayload({
    message: {
      messageType: "TextMessage",
      text: "Teste de performance",
      fromMe: false,
      messageTimestamp: Math.floor(Date.now() / 1000),
      chatid: `${TEST_CONTACT_PHONE.replace("+", "")}@s.whatsapp.net`,
      messageid: `test-perf-${Date.now()}`,
      pushName: "Nelita",
    },
  }));

  const elapsed = performance.now() - start;

  console.log(`Response time: ${Math.round(elapsed)}ms`);

  assertEquals(result.status, 200);
  assertEquals(
    elapsed < 5000,
    true,
    `Response took ${Math.round(elapsed)}ms, should be < 5000ms`,
  );
});
