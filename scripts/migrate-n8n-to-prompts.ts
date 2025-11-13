#!/usr/bin/env -S deno run --allow-net --allow-env

/**
 * Migration Script: n8n → prompts table
 *
 * Extrai configurações dos workflows n8n ativos e popula a tabela prompts
 * no Supabase com toda a configuração LangChain necessária.
 *
 * Usage:
 *   deno run --allow-net --allow-env scripts/migrate-n8n-to-prompts.ts
 *
 * Env vars required:
 *   - SUPABASE_URL
 *   - SUPABASE_SERVICE_ROLE_KEY
 *   - N8N_API_URL (e.g., https://design32.up.railway.app)
 *   - N8N_API_KEY
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// =============================================================================
// CONFIG
// =============================================================================

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const N8N_API_URL = Deno.env.get("N8N_API_URL") || "https://design32.up.railway.app";
const N8N_API_KEY = Deno.env.get("N8N_API_KEY");

if (!SUPABASE_URL || !SUPABASE_KEY || !N8N_API_KEY) {
  console.error("❌ Missing environment variables");
  console.log("Required: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, N8N_API_KEY");
  Deno.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// =============================================================================
// TYPES
// =============================================================================

interface N8nWorkflow {
  id: string;
  name: string;
  active: boolean;
  nodes: Array<{
    id: string;
    name: string;
    type: string;
    parameters?: Record<string, unknown>;
    typeVersion?: number;
  }>;
  settings?: Record<string, unknown>;
}

interface N8nAgentNode {
  systemPrompt: string;
  model: string;
  temperature: number;
  maxTokens: number;
}

interface N8nMemoryNode {
  sessionIdTemplate: string;
  contextWindowLength: number;
}

interface AgentMapping {
  workflow_id: string;
  workflow_name: string;
  agent_id: string;
  agent_name: string;
}

// =============================================================================
// N8N API CLIENT
// =============================================================================

async function fetchN8nWorkflows(): Promise<N8nWorkflow[]> {
  console.log("📡 Fetching workflows from n8n...");

  const response = await fetch(`${N8N_API_URL}/api/v1/workflows`, {
    headers: {
      "X-N8N-API-KEY": N8N_API_KEY!,
      "Accept": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`n8n API error: ${response.statusText}`);
  }

  const data = await response.json();
  console.log(`✅ Found ${data.data.length} workflows`);

  return data.data;
}

async function fetchN8nWorkflowDetails(workflowId: string): Promise<N8nWorkflow> {
  const response = await fetch(`${N8N_API_URL}/api/v1/workflows/${workflowId}`, {
    headers: {
      "X-N8N-API-KEY": N8N_API_KEY!,
      "Accept": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch workflow ${workflowId}: ${response.statusText}`);
  }

  return await response.json();
}

// =============================================================================
// MAPPING: n8n workflow → Supabase agent
// =============================================================================

async function mapWorkflowsToAgents(): Promise<AgentMapping[]> {
  console.log("\n🔍 Mapping n8n workflows to Supabase agents...");

  const workflows = await fetchN8nWorkflows();
  const activeAgentWorkflows = workflows.filter((w) =>
    w.active && w.name.toLowerCase().includes("agent")
  );

  console.log(`   Found ${activeAgentWorkflows.length} active agent workflows`);

  const { data: agents, error } = await supabase
    .from("agents")
    .select("id, name, brain_webhook_url")
    .eq("status", "active");

  if (error) throw error;

  console.log(`   Found ${agents.length} active agents in database`);

  const mappings: AgentMapping[] = [];

  for (const workflow of activeAgentWorkflows) {
    // Match workflow name to agent name
    // Example: "Agent Exodus Qualifier" → agent com name "Exodus Qualifier"
    const agentNameFromWorkflow = workflow.name
      .replace(/^agent\s+/i, "")
      .trim();

    const agent = agents.find((a) =>
      a.name.toLowerCase() === agentNameFromWorkflow.toLowerCase() ||
      a.brain_webhook_url?.includes(workflow.id)
    );

    if (agent) {
      mappings.push({
        workflow_id: workflow.id,
        workflow_name: workflow.name,
        agent_id: agent.id,
        agent_name: agent.name,
      });
      console.log(`   ✓ ${workflow.name} → ${agent.name}`);
    } else {
      console.log(`   ⚠ ${workflow.name} → No matching agent found`);
    }
  }

  return mappings;
}

// =============================================================================
// EXTRACTION: Parse n8n workflow nodes
// =============================================================================

function extractAgentConfig(workflow: N8nWorkflow) {
  // Find AI Agent node
  const aiAgentNode = workflow.nodes.find(
    (n) => n.type === "n8n-nodes-langchain.agent"
  );

  if (!aiAgentNode || !aiAgentNode.parameters) {
    throw new Error("AI Agent node not found in workflow");
  }

  const params = aiAgentNode.parameters as any;

  // Find OpenAI Chat Model node
  const chatModelNode = workflow.nodes.find(
    (n) => n.type === "n8n-nodes-langchain.lmChatOpenAi"
  );

  const modelParams = chatModelNode?.parameters as any;

  // Find Memory node
  const memoryNode = workflow.nodes.find(
    (n) => n.type === "n8n-nodes-langchain.memoryPostgresChat"
  );

  const memoryParams = memoryNode?.parameters as any;

  // Find Tools (Postgres Tool, HTTP Request Tool, etc)
  const toolNodes = workflow.nodes.filter((n) =>
    n.type === "n8n-nodes-langchain.toolPostgres" ||
    n.type === "n8n-nodes-langchain.toolHttpRequest"
  );

  const enabled_tools = toolNodes.map((t) => {
    // Map n8n tool names to our universal tools
    if (t.name.includes("save")) return "save_contact_data";
    if (t.name.includes("tag")) return "add_contact_tag";
    if (t.name.includes("end")) return "end_session";
    if (t.name.includes("deal")) return "update_deal";
    if (t.name.includes("web") || t.name.includes("scrapp")) return "web_scraper";
    return t.name.toLowerCase().replace(/\s+/g, "_");
  });

  return {
    provider: "openai", // Padrão dos workflows atuais
    model: modelParams?.model || "gpt-4o-mini",
    temperature: modelParams?.temperature ?? 0.7,
    top_p: modelParams?.topP ?? 1.0,
    max_tokens: modelParams?.maxTokens ?? 4096,
    frequency_penalty: modelParams?.frequencyPenalty ?? 0.0,
    presence_penalty: modelParams?.presencePenalty ?? 0.0,
    system_prompt: params.systemMessage || params.text || "",
    enabled_tools: Array.from(new Set(enabled_tools)), // Remove duplicates
    memory_window: memoryParams?.contextWindowLength ?? 20,
    memory_type: "postgres",
    output_format: {
      type: "object",
      properties: {
        fullResponse: { type: "string" },
        responseMode: { type: "string", enum: ["text", "audio"] },
        splitResponse: { type: "array", items: { type: "string" } },
      },
      required: ["fullResponse", "responseMode", "splitResponse"],
    },
  };
}

// =============================================================================
// INSERTION: Populate prompts table
// =============================================================================

async function insertPromptConfig(
  mapping: AgentMapping,
  config: ReturnType<typeof extractAgentConfig>,
) {
  console.log(`\n📝 Inserting config for ${mapping.agent_name}...`);

  // Get business_id from agent
  const { data: agent } = await supabase
    .from("agents")
    .select("business_id")
    .eq("id", mapping.agent_id)
    .single();

  const { data, error } = await supabase
    .from("prompts")
    .insert({
      business_id: agent?.business_id,
      agent_id: mapping.agent_id,
      name: `${mapping.agent_name} - System Prompt`,
      type: "system",
      content: config.system_prompt,
      provider: config.provider,
      model: config.model,
      temperature: config.temperature,
      top_p: config.top_p,
      max_tokens: config.max_tokens,
      frequency_penalty: config.frequency_penalty,
      presence_penalty: config.presence_penalty,
      enabled_tools: config.enabled_tools,
      output_format: config.output_format,
      memory_type: config.memory_type,
      memory_window: config.memory_window,
      version: 1,
      is_active: true,
      status: "active",
      description: `Migrated from n8n workflow: ${mapping.workflow_name}`,
    })
    .select()
    .single();

  if (error) {
    console.error(`   ❌ Error: ${error.message}`);
    throw error;
  }

  console.log(`   ✅ Config inserted (ID: ${data.id})`);
  return data;
}

// =============================================================================
// MAIN
// =============================================================================

async function main() {
  console.log("🚀 Starting n8n → prompts migration\n");
  console.log("="".repeat(60));

  try {
    // 1. Map workflows to agents
    const mappings = await mapWorkflowsToAgents();

    if (mappings.length === 0) {
      console.log("\n⚠️  No workflows to migrate");
      return;
    }

    console.log(`\n📦 Will migrate ${mappings.length} workflows\n`);
    console.log("="".repeat(60));

    // 2. Process each mapping
    for (const mapping of mappings) {
      console.log(`\n🔄 Processing: ${mapping.workflow_name}`);

      // Fetch full workflow details
      const workflow = await fetchN8nWorkflowDetails(mapping.workflow_id);

      // Extract config
      const config = extractAgentConfig(workflow);

      console.log(`   Provider: ${config.provider}`);
      console.log(`   Model: ${config.model}`);
      console.log(`   Tools: ${config.enabled_tools.join(", ")}`);
      console.log(`   Prompt length: ${config.system_prompt.length} chars`);

      // Insert into prompts table
      await insertPromptConfig(mapping, config);
    }

    console.log("\n="".repeat(60));
    console.log(`\n✅ Migration complete! Migrated ${mappings.length} agents\n`);

    console.log("📋 Next steps:");
    console.log("   1. Review configs in Supabase prompts table");
    console.log("   2. Test langchain-orchestrator with one agent");
    console.log("   3. Update process-message to call orchestrator");
    console.log("   4. Deploy all functions");
    console.log("   5. Gradually deprecate n8n workflows\n");
  } catch (error) {
    console.error("\n❌ Migration failed:", error);
    Deno.exit(1);
  }
}

// Run
if (import.meta.main) {
  main();
}
