// =============================================================================
// TESTES PARA receive-message - Edge Function
// =============================================================================
// Testa recebimento de mensagens de diferentes tipos (texto, áudio, imagem, etc)

import {
  assertEquals,
  assertExists,
} from "https://deno.land/std@0.220.0/assert/mod.ts";

// Configuração - AJUSTE ESTAS VARIÁVEIS PARA SUA INSTÂNCIA
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ||
  "https://your-project.supabase.co";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "your-anon-key";

// IDs de teste - AJUSTE PARA SEUS DADOS REAIS
const TEST_BUSINESS_ID = Deno.env.get("TEST_BUSINESS_ID") || "test-business-id";
const TEST_INTEGRATION_ID = Deno.env.get("TEST_INTEGRATION_ID") ||
  "test-integration-id";
const TEST_AGENT_ID = Deno.env.get("TEST_AGENT_ID") || "test-agent-id";
const TEST_CONTACT_PHONE = Deno.env.get("TEST_CONTACT_PHONE") ||
  "+5511999999999";
const TEST_UAZAPI_TOKEN = Deno.env.get("TEST_UAZAPI_TOKEN") || "test-token";

/**
 * Helper para fazer requisições à edge function
 * Simula webhook da UAZApi
 */
async function callReceiveMessage(payload: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/receive-message`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${ANON_KEY}`,
      "Content-Type": "application/json",
      "User-Agent": "uazapiGO-Webhook/1.0", // Simula UAZApi
    },
    body: JSON.stringify(payload),
  });

  return {
    status: response.status,
    data: await response.json(),
  };
}

// =============================================================================
// TESTES DE MENSAGEM DE TEXTO
// =============================================================================

Deno.test("receive-message: deve processar mensagem de texto simples", async () => {
  // Formato UAZApi
  const payload = {
    message: {
      messageType: "TextMessage",
      text: "Olá, gostaria de informações sobre o produto",
      fromMe: false,
      timestamp: Date.now(),
      chatid: `${TEST_CONTACT_PHONE}@s.whatsapp.net`,
      pushName: "João Teste",
    },
    chat: {
      id: `${TEST_CONTACT_PHONE}@s.whatsapp.net`,
      name: "João Teste",
    },
    contact: {
      id: `${TEST_CONTACT_PHONE}@s.whatsapp.net`,
      name: "João Teste",
      pushName: "João Teste",
    },
    instanceId: TEST_INTEGRATION_ID,
    token: TEST_UAZAPI_TOKEN,
  };

  const result = await callReceiveMessage(payload);

  console.log("Response:", JSON.stringify(result, null, 2));

  assertEquals(result.status, 200);
  assertExists(result.data.success);
});

Deno.test("receive-message: deve processar mensagem com emojis", async () => {
  const payload = {
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
    message: {
      type: "text",
      text: "Olá! 👋 Gostaria de saber mais 🤔 sobre seus produtos 🛒",
      timestamp: Date.now(),
    },
    contact: {
      phone: TEST_CONTACT_PHONE,
      name: "Maria Teste",
    },
  };

  const result = await callReceiveMessage(payload);

  console.log("Response:", JSON.stringify(result, null, 2));

  assertEquals(result.status, 200);
  assertExists(result.data.success);
});

Deno.test("receive-message: deve processar mensagem longa", async () => {
  const longText = "Lorem ipsum dolor sit amet, consectetur adipiscing elit. "
    .repeat(20);

  const payload = {
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
    message: {
      type: "text",
      text: longText,
      timestamp: Date.now(),
    },
    contact: {
      phone: TEST_CONTACT_PHONE,
      name: "Pedro Teste",
    },
  };

  const result = await callReceiveMessage(payload);

  console.log("Response status:", result.status);

  assertEquals(result.status, 200);
  assertExists(result.data.success);
});

// =============================================================================
// TESTES DE MENSAGEM DE ÁUDIO
// =============================================================================

Deno.test("receive-message: deve processar mensagem de áudio", async () => {
  const payload = {
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
    message: {
      type: "audio",
      url:
        "https://file-examples.com/storage/fe783c08ab66ea373a3a078/2017/11/file_example_MP3_700KB.mp3",
      mimetype: "audio/mpeg",
      timestamp: Date.now(),
    },
    contact: {
      phone: TEST_CONTACT_PHONE,
      name: "Ana Teste",
    },
  };

  const result = await callReceiveMessage(payload);

  console.log("Response:", JSON.stringify(result, null, 2));

  assertEquals(result.status, 200);
  assertExists(result.data.success);
});

// =============================================================================
// TESTES DE MENSAGEM DE IMAGEM
// =============================================================================

Deno.test("receive-message: deve processar mensagem de imagem", async () => {
  const payload = {
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
    message: {
      type: "image",
      url: "https://picsum.photos/800/600",
      caption: "Olha essa imagem!",
      mimetype: "image/jpeg",
      timestamp: Date.now(),
    },
    contact: {
      phone: TEST_CONTACT_PHONE,
      name: "Carlos Teste",
    },
  };

  const result = await callReceiveMessage(payload);

  console.log("Response:", JSON.stringify(result, null, 2));

  assertEquals(result.status, 200);
  assertExists(result.data.success);
});

// =============================================================================
// TESTES DE MENSAGEM DE DOCUMENTO
// =============================================================================

Deno.test("receive-message: deve processar mensagem de documento PDF", async () => {
  const payload = {
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
    message: {
      type: "document",
      url:
        "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
      filename: "documento.pdf",
      mimetype: "application/pdf",
      timestamp: Date.now(),
    },
    contact: {
      phone: TEST_CONTACT_PHONE,
      name: "Fernanda Teste",
    },
  };

  const result = await callReceiveMessage(payload);

  console.log("Response:", JSON.stringify(result, null, 2));

  assertEquals(result.status, 200);
  assertExists(result.data.success);
});

// =============================================================================
// TESTES DE VALIDAÇÃO
// =============================================================================

Deno.test("receive-message: deve rejeitar payload sem business_id", async () => {
  const payload = {
    integration_id: TEST_INTEGRATION_ID,
    message: {
      type: "text",
      text: "Teste",
    },
    contact: {
      phone: TEST_CONTACT_PHONE,
    },
  };

  const result = await callReceiveMessage(payload);

  console.log("Validation error:", JSON.stringify(result, null, 2));

  assertEquals(result.status >= 400, true);
});

Deno.test("receive-message: deve rejeitar payload sem message", async () => {
  const payload = {
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
    contact: {
      phone: TEST_CONTACT_PHONE,
    },
  };

  const result = await callReceiveMessage(payload);

  console.log("Validation error:", JSON.stringify(result, null, 2));

  assertEquals(result.status >= 400, true);
});

// =============================================================================
// TESTES DE PERFORMANCE
// =============================================================================

Deno.test("receive-message: deve responder em menos de 5 segundos", async () => {
  const start = performance.now();

  const payload = {
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
    message: {
      type: "text",
      text: "Teste de performance",
      timestamp: Date.now(),
    },
    contact: {
      phone: TEST_CONTACT_PHONE,
      name: "Performance Test",
    },
  };

  const result = await callReceiveMessage(payload);

  const elapsed = performance.now() - start;

  console.log(`Response time: ${elapsed}ms`);

  assertEquals(result.status, 200);
  assertEquals(
    elapsed < 5000,
    true,
    `Response took ${elapsed}ms, should be < 5000ms`,
  );
});
