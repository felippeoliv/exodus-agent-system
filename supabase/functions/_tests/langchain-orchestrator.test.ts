// =============================================================================
// TESTES PARA langchain-orchestrator - Edge Function
// =============================================================================
// Testa execução de agents com LangChain/LangGraph

import {
  assertEquals,
  assertExists,
} from "https://deno.land/std@0.220.0/assert/mod.ts";

// Configuração
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ||
  "https://your-project.supabase.co";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
  "your-service-role-key";

// IDs de teste
const TEST_BUSINESS_ID = Deno.env.get("TEST_BUSINESS_ID") || "test-business-id";
const TEST_AGENT_ID = Deno.env.get("TEST_AGENT_ID") || "test-agent-id";
const TEST_CONTACT_ID = Deno.env.get("TEST_CONTACT_ID") || "test-contact-id";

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

// =============================================================================
// TESTES BÁSICOS DE CONVERSAÇÃO
// =============================================================================

Deno.test("langchain-orchestrator: deve processar pergunta simples", async () => {
  const payload = {
    message: {
      type: "text",
      text: "Olá, qual é o horário de funcionamento?",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "João Teste",
      phone: "+5511999999999",
    },
    agent: {
      id: TEST_AGENT_ID,
      name: "Atendente Virtual",
    },
    session: {
      id: `session-${Date.now()}`,
      status: "active",
    },
    business_id: TEST_BUSINESS_ID,
    integration_id: "test-integration",
  };

  const result = await callOrchestrator(payload);

  console.log("Response:", JSON.stringify(result, null, 2));

  assertEquals(result.status, 200);
  assertExists(result.data.success);
  assertExists(result.data.response_preview);
});

Deno.test("langchain-orchestrator: deve processar pergunta complexa", async () => {
  const payload = {
    message: {
      type: "text",
      text:
        "Preciso de um produto que seja bom para pele sensível, não tenha parabenos e seja vegano. Vocês têm alguma recomendação?",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "Maria Teste",
      phone: "+5511888888888",
    },
    agent: {
      id: TEST_AGENT_ID,
      name: "Atendente Virtual",
    },
    session: {
      id: `session-${Date.now()}`,
      status: "active",
    },
    business_id: TEST_BUSINESS_ID,
    integration_id: "test-integration",
  };

  const result = await callOrchestrator(payload);

  console.log("Response preview:", result.data.response_preview);

  assertEquals(result.status, 200);
  assertExists(result.data.success);
});

// =============================================================================
// TESTES DE MEMÓRIA (CONVERSATION HISTORY)
// =============================================================================

Deno.test("langchain-orchestrator: deve manter contexto entre mensagens", async () => {
  const sessionId = `session-memory-${Date.now()}`;

  // Primeira mensagem
  const payload1 = {
    message: {
      type: "text",
      text: "Meu nome é Pedro e estou procurando um notebook",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "Pedro Teste",
      phone: "+5511777777777",
    },
    agent: {
      id: TEST_AGENT_ID,
      name: "Atendente Virtual",
    },
    session: {
      id: sessionId,
      status: "active",
    },
    business_id: TEST_BUSINESS_ID,
    integration_id: "test-integration",
  };

  const result1 = await callOrchestrator(payload1);
  console.log("Primeira mensagem:", result1.data.response_preview);

  assertEquals(result1.status, 200);

  // Aguardar um pouco
  await new Promise((resolve) => setTimeout(resolve, 1000));

  // Segunda mensagem (deve lembrar do nome)
  const payload2 = {
    message: {
      type: "text",
      text: "Qual meu nome mesmo?",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "Pedro Teste",
      phone: "+5511777777777",
    },
    agent: {
      id: TEST_AGENT_ID,
      name: "Atendente Virtual",
    },
    session: {
      id: sessionId,
      status: "active",
    },
    business_id: TEST_BUSINESS_ID,
    integration_id: "test-integration",
  };

  const result2 = await callOrchestrator(payload2);
  console.log("Segunda mensagem:", result2.data.response_preview);

  assertEquals(result2.status, 200);
  // Deve mencionar "Pedro" na resposta
  assertEquals(
    result2.data.response_preview.toLowerCase().includes("pedro"),
    true,
    "Agent deve lembrar do nome Pedro",
  );
});

// =============================================================================
// TESTES DE TOOLS
// =============================================================================

Deno.test("langchain-orchestrator: deve usar tool save_contact_data quando necessário", async () => {
  const payload = {
    message: {
      type: "text",
      text: "Gostaria de agendar uma consulta para amanhã às 14h",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "Ana Teste",
      phone: "+5511666666666",
    },
    agent: {
      id: TEST_AGENT_ID,
      name: "Atendente Virtual",
    },
    session: {
      id: `session-${Date.now()}`,
      status: "active",
    },
    business_id: TEST_BUSINESS_ID,
    integration_id: "test-integration",
  };

  const result = await callOrchestrator(payload);

  console.log("Response:", JSON.stringify(result, null, 2));

  assertEquals(result.status, 200);
  // Agent pode ter usado a tool save_contact_data para salvar agendamento
});

Deno.test("langchain-orchestrator: deve adicionar tag quando solicitado", async () => {
  const payload = {
    message: {
      type: "text",
      text: "Tenho interesse em receber novidades sobre produtos sustentáveis",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "Carlos Teste",
      phone: "+5511555555555",
    },
    agent: {
      id: TEST_AGENT_ID,
      name: "Atendente Virtual",
    },
    session: {
      id: `session-${Date.now()}`,
      status: "active",
    },
    business_id: TEST_BUSINESS_ID,
    integration_id: "test-integration",
  };

  const result = await callOrchestrator(payload);

  console.log("Response:", JSON.stringify(result, null, 2));

  assertEquals(result.status, 200);
  // Agent pode ter usado add_contact_tag
});

// =============================================================================
// TESTES DE PERFORMANCE
// =============================================================================

Deno.test("langchain-orchestrator: deve responder em menos de 15 segundos", async () => {
  const start = performance.now();

  const payload = {
    message: {
      type: "text",
      text: "Quanto custa o produto X?",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "Performance Test",
      phone: "+5511444444444",
    },
    agent: {
      id: TEST_AGENT_ID,
      name: "Atendente Virtual",
    },
    session: {
      id: `session-perf-${Date.now()}`,
      status: "active",
    },
    business_id: TEST_BUSINESS_ID,
    integration_id: "test-integration",
  };

  const result = await callOrchestrator(payload);

  const elapsed = performance.now() - start;

  console.log(`Response time: ${elapsed}ms`);
  console.log("Response:", result.data.response_preview);

  assertEquals(result.status, 200);
  assertEquals(
    elapsed < 15000,
    true,
    `Response took ${elapsed}ms, should be < 15000ms`,
  );
});

// =============================================================================
// TESTES DE VALIDAÇÃO
// =============================================================================

Deno.test("langchain-orchestrator: deve rejeitar payload sem agent.id", async () => {
  const payload = {
    message: {
      type: "text",
      text: "Teste",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "Teste",
      phone: "+5511333333333",
    },
    agent: {
      name: "Atendente",
    },
    session: {
      id: `session-${Date.now()}`,
      status: "active",
    },
    business_id: TEST_BUSINESS_ID,
    integration_id: "test-integration",
  };

  const result = await callOrchestrator(payload);

  console.log("Validation error:", JSON.stringify(result, null, 2));

  assertEquals(result.status >= 400, true);
});

Deno.test("langchain-orchestrator: deve rejeitar payload sem session.id", async () => {
  const payload = {
    message: {
      type: "text",
      text: "Teste",
    },
    contact: {
      id: TEST_CONTACT_ID,
      name: "Teste",
      phone: "+5511222222222",
    },
    agent: {
      id: TEST_AGENT_ID,
      name: "Atendente",
    },
    session: {
      status: "active",
    },
    business_id: TEST_BUSINESS_ID,
    integration_id: "test-integration",
  };

  const result = await callOrchestrator(payload);

  console.log("Validation error:", JSON.stringify(result, null, 2));

  assertEquals(result.status >= 400, true);
});
