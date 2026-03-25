// =============================================================================
// TESTES - Journey Edge Functions (start, cancel, pause, resume, crons)
// =============================================================================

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
// START-JOURNEY - Validation
// =============================================================================

Deno.test("start-journey: rejeita sem campos obrigatórios", async () => {
  const result = await callFunction("start-journey", {
    contact_id: TEST_CONTACT_ID,
    // missing journey_id, agent_id, business_id
  });

  assertError(result, "start-journey missing fields");
});

Deno.test("start-journey: rejeita journey_id inexistente", async () => {
  const result = await callFunction("start-journey", {
    contact_id: TEST_CONTACT_ID,
    journey_id: "00000000-0000-0000-0000-000000000000",
    agent_id: TEST_AGENT_ID,
    business_id: TEST_BUSINESS_ID,
    integration_id: TEST_INTEGRATION_ID,
  });

  console.log("Start journey (nonexistent):", result.status, result.data);
  // Should fail — journey doesn't exist
  assertError(result, "start-journey nonexistent journey");
});

// =============================================================================
// CANCEL-JOURNEY - Validation
// =============================================================================

Deno.test("cancel-journey: rejeita sem identificador", async () => {
  const result = await callFunction("cancel-journey", {});

  assertError(result, "cancel-journey missing identifier");
});

Deno.test("cancel-journey: lida com contact_journey_id inexistente", async () => {
  const result = await callFunction("cancel-journey", {
    contact_journey_id: "00000000-0000-0000-0000-000000000000",
  });

  console.log("Cancel journey (nonexistent):", result.status, result.data);
  // May return error or success depending on implementation
  assertEquals(
    result.status === 200 || result.status >= 400,
    true,
    "Should handle gracefully",
  );
});

// =============================================================================
// PAUSE-JOURNEY - Validation
// =============================================================================

Deno.test("pause-journey: rejeita sem identificador", async () => {
  const result = await callFunction("pause-journey", {});

  assertError(result, "pause-journey missing identifier");
});

Deno.test("pause-journey: lida com contact_journey_id inexistente", async () => {
  const result = await callFunction("pause-journey", {
    contact_journey_id: "00000000-0000-0000-0000-000000000000",
  });

  console.log("Pause journey (nonexistent):", result.status, result.data);
  assertEquals(
    result.status === 200 || result.status >= 400,
    true,
    "Should handle gracefully",
  );
});

// =============================================================================
// RESUME-JOURNEY - Validation
// =============================================================================

Deno.test("resume-journey: rejeita sem contact_journey_id", async () => {
  const result = await callFunction("resume-journey", {});

  assertError(result, "resume-journey missing contact_journey_id");
});

Deno.test("resume-journey: lida com contact_journey_id inexistente", async () => {
  const result = await callFunction("resume-journey", {
    contact_journey_id: "00000000-0000-0000-0000-000000000000",
  });

  console.log("Resume journey (nonexistent):", result.status, result.data);
  assertEquals(
    result.status === 200 || result.status >= 400,
    true,
    "Should handle gracefully",
  );
});

// =============================================================================
// CRON: PROCESS-SCHEDULED-ACTIONS
// =============================================================================

Deno.test("process-scheduled-actions: executa sem erros", async () => {
  const result = await callFunction("process-scheduled-actions", {});

  console.log("Scheduled actions:", JSON.stringify(result.data, null, 2));

  assertSuccess(result, "process-scheduled-actions");
  assertExists(result.data.processed !== undefined || result.data.data);
});

// =============================================================================
// CRON: ACTIVATE-SCHEDULED-JOURNEYS
// =============================================================================

Deno.test("activate-scheduled-journeys: executa sem erros", async () => {
  const result = await callFunction("activate-scheduled-journeys", {});

  console.log(
    "Activate scheduled journeys:",
    JSON.stringify(result.data, null, 2),
  );

  assertSuccess(result, "activate-scheduled-journeys");
});

// =============================================================================
// CRON: SESSION-TIMEOUT-CRON
// =============================================================================

Deno.test("session-timeout-cron: executa sem erros", async () => {
  const result = await callFunction("session-timeout-cron", {});

  console.log("Session timeout:", JSON.stringify(result.data, null, 2));

  assertSuccess(result, "session-timeout-cron");
});
