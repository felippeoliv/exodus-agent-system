#!/usr/bin/env -S deno run --allow-net --allow-env --allow-read

// =============================================================================
// TEST RUNNER - Exodus Agent System
// =============================================================================
// Script para rodar todos os testes contra a instância de produção

import { parse } from "std-flags";

const args = parse(Deno.args, {
  string: ["filter", "env"],
  boolean: ["help", "verbose"],
  default: {
    env: ".env.test",
    verbose: false,
  },
});

if (args.help) {
  console.log(`
Exodus Agent System - Test Runner

USAGE:
  deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts [OPTIONS]

OPTIONS:
  --filter <pattern>   Run only tests matching pattern (e.g., "receive-message")
  --env <file>         Load environment from file (default: .env.test)
  --verbose            Show detailed output
  --help               Show this help

EXAMPLES:
  # Run all tests
  deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts

  # Run only receive-message tests
  deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts --filter receive-message

  # Run with custom env file
  deno run --allow-net --allow-env --allow-read supabase/functions/_tests/run-tests.ts --env .env.production

SETUP:
  1. Copy .env.test.example to .env.test
  2. Fill in your Supabase credentials and test data IDs
  3. Run tests

ENVIRONMENT VARIABLES REQUIRED:
  SUPABASE_URL              - Your Supabase project URL
  SUPABASE_ANON_KEY         - Anon key for public functions
  SUPABASE_SERVICE_ROLE_KEY - Service role key for protected functions
  TEST_BUSINESS_ID          - Business ID for testing
  TEST_INTEGRATION_ID       - Integration ID for testing
  TEST_AGENT_ID             - Agent ID for testing
  TEST_CONTACT_ID           - Contact ID for testing
  TEST_CONTACT_PHONE        - Phone number for testing
  `);
  Deno.exit(0);
}

// Carregar variáveis de ambiente do arquivo
if (args.env) {
  try {
    const envContent = await Deno.readTextFile(args.env);
    const lines = envContent.split("\n");

    for (const line of lines) {
      const trimmed = line.trim();

      // Ignorar comentários e linhas vazias
      if (!trimmed || trimmed.startsWith("#")) continue;

      const [key, ...valueParts] = trimmed.split("=");
      const value = valueParts.join("=").trim();

      if (key && value) {
        Deno.env.set(key.trim(), value);
      }
    }

    console.log(`✅ Loaded environment from ${args.env}\n`);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ Error loading ${args.env}:`, message);
    console.error(`\nPlease create ${args.env} from .env.test.example\n`);
    Deno.exit(1);
  }
}

// Defaults para IDs de teste (produção Exodus)
const testDefaults: Record<string, string> = {
  TEST_BUSINESS_ID: "5c45ba67-7cad-4a18-b9f7-bfc0eb6c02a5",
  TEST_AGENT_ID: "a5cdf906-5769-4a91-a9d1-98f5aaedf27d",
  TEST_INTEGRATION_ID: "ccb434eb-adf4-40cc-85b0-41b3754ca412",
  TEST_CONTACT_ID: "4b4791d1-fb1a-442f-ba9f-59d4a947c5c1",
  TEST_CONTACT_PHONE: "+5511994696920",
};

for (const [key, value] of Object.entries(testDefaults)) {
  if (!Deno.env.get(key)) {
    Deno.env.set(key, value);
  }
}

// Validar variáveis obrigatórias
const requiredVars = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "TEST_BUSINESS_ID",
  "TEST_AGENT_ID",
];

const missingVars = requiredVars.filter((v) => !Deno.env.get(v));

if (missingVars.length > 0) {
  console.error("❌ Missing required environment variables:");
  missingVars.forEach((v) => console.error(`   - ${v}`));
  console.error(`\nPlease configure ${args.env}\n`);
  Deno.exit(1);
}

// Mostrar configuração
console.log("🧪 Exodus Agent System - Test Suite\n");
console.log("📋 Configuration:");
console.log(`   Supabase URL: ${Deno.env.get("SUPABASE_URL")}`);
console.log(`   Business ID:  ${Deno.env.get("TEST_BUSINESS_ID")}`);
console.log(`   Agent ID:     ${Deno.env.get("TEST_AGENT_ID")}`);
if (args.filter) {
  console.log(`   Filter:       ${args.filter}`);
}
console.log("");

// Construir comando deno test
const testArgs = [
  "test",
  "--allow-net",
  "--allow-env",
  "--allow-read",
  "--no-check",
  "--config",
  "supabase/functions/deno.json",
];

if (args.filter) {
  testArgs.push("--filter", args.filter);
}

if (args.verbose) {
  testArgs.push("--reporter=dot");
}

// Adicionar arquivos de teste
testArgs.push("supabase/functions/_tests/");

// Executar testes
console.log("🚀 Running tests...\n");

const command = new Deno.Command("deno", {
  args: testArgs,
  stdout: "inherit",
  stderr: "inherit",
});

const { code } = await command.output();

console.log("");

if (code === 0) {
  console.log("✅ All tests passed!");
} else {
  console.log("❌ Some tests failed");
}

Deno.exit(code);
