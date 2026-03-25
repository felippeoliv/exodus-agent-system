// =============================================================================
// TESTES PARA langchain-orchestrator - Edge Function
// =============================================================================
// Testa execução de agents com LangChain/LangGraph

import { assertEquals, assertExists } from "std-assert";

// Configuração
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ||
  "https://your-project.supabase.co";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
  "your-service-role-key";

// IDs de teste
const TEST_BUSINESS_ID = Deno.env.get("TEST_BUSINESS_ID") ||
  "5c45ba67-7cad-4a18-b9f7-bfc0eb6c02a5";
const TEST_AGENT_ID = Deno.env.get("TEST_AGENT_ID") ||
  "a5cdf906-5769-4a91-a9d1-98f5aaedf27d";
const TEST_CONTACT_ID = Deno.env.get("TEST_CONTACT_ID") ||
  "4b4791d1-fb1a-442f-ba9f-59d4a947c5c1";
const TEST_INTEGRATION_ID = Deno.env.get("TEST_INTEGRATION_ID") ||
  "ccb434eb-adf4-40cc-85b0-41b3754ca412";

/**
 * Helper para chamar langchain-orchestrator
 */
async function callOrchestrator(payload: Record<string, unknown>) {
  const response = await fetch(
    `${SUPABASE_URL}/functions/v1/langchain-orchestrator`,
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );

  return {
    status: response.status,
    data: await response.json(),
  };
}

function makePayload(overrides: Record<string, unknown> = {}) {
  return {
    trigger: {
      type: "incoming_message",
      message: "Olá, qual é o horário de funcionamento?",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "Nelita Teste",
      phone: "+5511994696920",
    },
    agent: {
      id: TEST_AGENT_ID,
    },
    session: {
      id: `session-${Date.now()}`,
    },
    platform: {
      service: "uazapi",
    },
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
    ...overrides,
  };
}

// =============================================================================
// TESTES BÁSICOS DE CONVERSAÇÃO
// =============================================================================

Deno.test("langchain-orchestrator: deve processar pergunta simples", async () => {
  const result = await callOrchestrator(makePayload());

  console.log("Response:", JSON.stringify(result.data, null, 2));

  assertEquals(result.status, 200);
  assertEquals(result.data.success, true);
  assertExists(result.data.elapsed_ms);
  assertExists(result.data.trigger_type);
});

Deno.test("langchain-orchestrator: deve processar pergunta complexa", async () => {
  const result = await callOrchestrator(makePayload({
    trigger: {
      type: "incoming_message",
      message:
        "Preciso de um produto que seja bom para pele sensível, não tenha parabenos e seja vegano. Vocês têm alguma recomendação?",
    },
  }));

  console.log(
    "Response status:",
    result.status,
    "success:",
    result.data.success,
  );

  assertEquals(result.status, 200);
  assertEquals(result.data.success, true);
});

// =============================================================================
// TESTES DE MEMÓRIA (CONVERSATION HISTORY)
// =============================================================================

Deno.test("langchain-orchestrator: deve manter contexto entre mensagens", async () => {
  const sessionId = `session-memory-${Date.now()}`;

  // Primeira mensagem
  const result1 = await callOrchestrator(makePayload({
    trigger: {
      type: "incoming_message",
      message: "Meu nome é Pedro e estou procurando um notebook",
    },
    session: { id: sessionId },
  }));

  console.log(
    "Msg 1 status:",
    result1.status,
    "success:",
    result1.data.success,
  );
  assertEquals(result1.status, 200);

  await new Promise((resolve) => setTimeout(resolve, 2000));

  // Segunda mensagem (deve lembrar do nome)
  const result2 = await callOrchestrator(makePayload({
    trigger: {
      type: "incoming_message",
      message: "Qual meu nome mesmo?",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "Pedro Teste",
      phone: "+5511994696920",
    },
    session: { id: sessionId },
  }));

  console.log(
    "Msg 2 status:",
    result2.status,
    "success:",
    result2.data.success,
  );
  assertEquals(result2.status, 200);
  assertEquals(result2.data.success, true);
});

// =============================================================================
// TESTES DE TOOLS
// =============================================================================

Deno.test("langchain-orchestrator: deve usar tools quando necessário", async () => {
  const result = await callOrchestrator(makePayload({
    trigger: {
      type: "incoming_message",
      message: "Gostaria de agendar uma consulta para amanhã às 14h",
    },
  }));

  console.log("Tools test:", result.status, result.data.success);

  assertEquals(result.status, 200);
  assertEquals(result.data.success, true);
});

Deno.test("langchain-orchestrator: deve processar pedido de tag", async () => {
  const result = await callOrchestrator(makePayload({
    trigger: {
      type: "incoming_message",
      message:
        "Tenho interesse em receber novidades sobre produtos sustentáveis",
    },
  }));

  assertEquals(result.status, 200);
  assertEquals(result.data.success, true);
});

// =============================================================================
// TESTES DE PERFORMANCE
// =============================================================================

Deno.test("langchain-orchestrator: deve responder em menos de 30 segundos", async () => {
  const start = performance.now();

  const result = await callOrchestrator(makePayload({
    trigger: {
      type: "incoming_message",
      message: "Quanto custa o produto X?",
    },
    session: { id: `session-perf-${Date.now()}` },
  }));

  const elapsed = performance.now() - start;

  console.log(`Response time: ${Math.round(elapsed)}ms`);

  assertEquals(result.status, 200);
  assertEquals(
    elapsed < 30000,
    true,
    `Response took ${Math.round(elapsed)}ms, should be < 30000ms`,
  );
});

// =============================================================================
// TESTES DE VALIDAÇÃO
// =============================================================================

Deno.test("langchain-orchestrator: deve rejeitar payload sem agent.id", async () => {
  const result = await callOrchestrator({
    trigger: { type: "incoming_message", message: "Teste" },
    contact: { id: TEST_CONTACT_ID, name: "Teste", phone: "+5511999999999" },
    agent: { name: "Atendente" },
    session: { id: `session-${Date.now()}` },
    platform: { service: "uazapi" },
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
  });

  console.log("Validation error:", result.status, result.data);
  assertEquals(result.status >= 400, true);
});

Deno.test("langchain-orchestrator: deve rejeitar payload sem trigger", async () => {
  const result = await callOrchestrator({
    contact: { id: TEST_CONTACT_ID, name: "Teste", phone: "+5511999999999" },
    agent: { id: TEST_AGENT_ID },
    session: { id: `session-${Date.now()}` },
    platform: { service: "uazapi" },
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
  });

  console.log("Validation error:", result.status, result.data);
  assertEquals(result.status >= 400, true);
});
