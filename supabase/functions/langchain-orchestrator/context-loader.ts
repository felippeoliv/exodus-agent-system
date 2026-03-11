// deno-lint-ignore-file no-explicit-any

import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";
import type {
  ContactContext,
  PipelineStage,
  PromptConfig,
  TransferableAgent,
  TriggerInfo,
} from "./types.ts";

// =============================================================================
// HELPERS
// =============================================================================

export async function loadAgentConfig(
  agentId: string,
): Promise<PromptConfig | null> {
  const { data, error } = await supabase
    .from("prompts")
    .select("*")
    .eq("agent_id", agentId)
    .eq("status", "active")
    .order("prompt_version", { ascending: false })
    .limit(1)
    .single();

  if (error || !data) {
    logger.error("Failed to load agent config", { agentId, error });
    return null;
  }

  return data as PromptConfig;
}

// =============================================================================
// LOAD BUSINESS AGENTS (for dynamic transfer tools)
// =============================================================================

export async function loadBusinessAgents(
  businessId: string,
  currentAgentId: string,
): Promise<TransferableAgent[]> {
  const { data, error } = await supabase
    .from("agents")
    .select("id, name, description")
    .eq("business_id", businessId)
    .eq("status", "active")
    .neq("id", currentAgentId); // Exclude current agent

  if (error) {
    logger.warn("Failed to load business agents for transfer", {
      businessId,
      error: error.message,
    });
    return [];
  }

  return (data || []) as TransferableAgent[];
}

/**
 * Carrega stages do pipeline associado ao agent
 * Retorna array vazio se agent nao tem pipeline
 */
export async function loadAgentPipelineStages(
  agentId: string,
): Promise<PipelineStage[]> {
  // Buscar pipeline do agent via agent_pipelines
  const { data: agentPipeline, error: apError } = await supabase
    .from("agent_pipelines")
    .select("pipeline_id")
    .eq("agent_id", agentId)
    .eq("is_active", true)
    .limit(1)
    .single();

  if (apError || !agentPipeline) {
    // Agent nao tem pipeline associado - sem tools de stage
    return [];
  }

  // Buscar stages do pipeline
  const { data: stages, error: stagesError } = await supabase
    .from("stages")
    .select("id, name, sort_order, pipeline_id")
    .eq("pipeline_id", agentPipeline.pipeline_id)
    .order("sort_order", { ascending: true });

  if (stagesError) {
    logger.warn("Failed to load pipeline stages", {
      agentId,
      data: {
        pipelineId: agentPipeline.pipeline_id,
        error: stagesError.message,
      },
    });
    return [];
  }

  return (stages || []) as PipelineStage[];
}

// =============================================================================
// CONTACT CONTEXT LOADER
// =============================================================================

export async function loadContactContext(
  contactId: string,
  agentId: string,
  includeHistory = true,
): Promise<ContactContext | null> {
  try {
    // 1. Load contact with tags
    const { data: contact, error: contactError } = await supabase
      .from("contacts")
      .select(`
        id, name, phone, email, status, custom_fields, created_at,
        contact_tags(tag:tags(name))
      `)
      .eq("id", contactId)
      .single();

    if (contactError || !contact) {
      logger.warn("Contact not found", { data: { contactId } });
      return null;
    }

    // Extract tag names
    const tags = (contact.contact_tags || [])
      .map((ct: any) => ct.tag?.name)
      .filter(Boolean);

    // 2. Load contact memories (business + agent scoped)
    const { data: contactMemories } = await supabase
      .from("contact_memory")
      .select("key, value, scope, confidence, source")
      .eq("contact_id", contactId)
      .or(`agent_id.is.null,agent_id.eq.${agentId}`)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .order("updated_at", { ascending: false })
      .limit(30);

    // 3. Load open deal (if agent uses CRM)
    let deal: ContactContext["deal"] | undefined;
    const { data: agentPipeline } = await supabase
      .from("agent_pipelines")
      .select("pipeline_id")
      .eq("agent_id", agentId)
      .eq("is_active", true)
      .limit(1)
      .single();

    if (agentPipeline) {
      const { data: openDeal } = await supabase
        .from("deals")
        .select(`
          id, status, qualification_status, qualification_summary,
          stage:stages(name),
          pipeline:pipelines(name)
        `)
        .eq("contact_id", contactId)
        .eq("agent_id", agentId)
        .eq("status", "open")
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (openDeal) {
        deal = {
          id: openDeal.id,
          status: openDeal.status,
          stage_name: (openDeal.stage as any)?.name || "",
          pipeline_name: (openDeal.pipeline as any)?.name || "",
          qualification_status: openDeal.qualification_status,
          qualification_summary: openDeal.qualification_summary,
        };
      }
    }

    // 4. Load recent messages (last 10)
    let recentMessages: ContactContext["recent_messages"] = [];
    if (includeHistory) {
      const { data: messages } = await supabase
        .from("messages")
        .select("direction, content, created_at")
        .eq("contact_id", contactId)
        .eq("agent_id", agentId)
        .order("created_at", { ascending: false })
        .limit(10);

      recentMessages = (messages || []).reverse();
    }

    const result: ContactContext = {
      contact: {
        id: contact.id,
        name: contact.name,
        phone: contact.phone,
        email: contact.email,
        status: contact.status,
        custom_fields: contact.custom_fields || {},
        created_at: contact.created_at,
      },
      tags,
      memory: (contactMemories || []).map((m: any) => ({
        key: m.key,
        value: m.value,
        scope: m.scope,
        confidence: m.confidence,
        source: m.source,
      })),
      deal,
      recent_messages: recentMessages,
    };

    logger.debug("Contact context loaded", {
      data: {
        contactId,
        hasName: !!contact.name,
        tagsCount: tags.length,
        memoryCount: contactMemories?.length || 0,
        hasDeal: !!deal,
        messagesCount: recentMessages.length,
      },
    });

    return result;
  } catch (error) {
    logger.error("Failed to load contact context", {
      error: error instanceof Error ? error.message : String(error),
      data: { contactId },
    });
    return null;
  }
}

// =============================================================================
// CONTEXT INJECTION BUILDER
// =============================================================================

export function buildContextInjection(
  contactContext: ContactContext | null,
  trigger: TriggerInfo,
): string {
  const sections: string[] = [];

  // 1. Contact info (always inject if available)
  if (contactContext) {
    const { contact, tags, memory, deal } = contactContext;

    let contactSection = `## CONTEXTO DO CONTATO\n\n`;
    contactSection += `- **Nome**: ${contact.name || "Nao informado"}\n`;
    contactSection += `- **Telefone**: ${contact.phone}\n`;
    if (contact.email) contactSection += `- **Email**: ${contact.email}\n`;
    contactSection += `- **Status**: ${contact.status}\n`;
    contactSection += `- **Cliente desde**: ${
      new Date(contact.created_at).toLocaleDateString("pt-BR")
    }\n`;

    if (tags.length > 0) {
      contactSection += `- **Tags atuais**: ${tags.join(", ")}\n`;
      contactSection +=
        `  *(NAO adicione tags que ja existem - o sistema ignora duplicatas)*\n`;
    }

    // Add memory (long-term facts about contact)
    if (memory.length > 0) {
      const businessMemory = memory.filter((m) => m.scope === "business");
      const agentMemory = memory.filter((m) => m.scope === "agent");

      if (businessMemory.length > 0) {
        contactSection += `\n### Informacoes Gerais (compartilhadas):\n`;
        for (const m of businessMemory.slice(0, 10)) {
          const valueStr = typeof m.value === "string"
            ? m.value
            : JSON.stringify(m.value);
          const truncated = valueStr.length > 150
            ? valueStr.slice(0, 150) + "..."
            : valueStr;
          contactSection += `- **${m.key}**: ${truncated}`;
          if (m.confidence < 1) {
            contactSection += ` _(${
              Math.round(m.confidence * 100)
            }% confianca)_`;
          }
          contactSection += "\n";
        }
      }

      if (agentMemory.length > 0) {
        contactSection += `\n### Contexto deste Agente:\n`;
        for (const m of agentMemory.slice(0, 10)) {
          const valueStr = typeof m.value === "string"
            ? m.value
            : JSON.stringify(m.value);
          const truncated = valueStr.length > 150
            ? valueStr.slice(0, 150) + "..."
            : valueStr;
          contactSection += `- **${m.key}**: ${truncated}\n`;
        }
      }

      contactSection +=
        `\n*Use save_memory para salvar informacoes importantes sobre o contato.*\n`;
    }

    // Add deal info if exists
    if (deal) {
      contactSection += `\n### Oportunidade (Deal):\n`;
      contactSection += `- **Pipeline**: ${deal.pipeline_name}\n`;
      contactSection += `- **Etapa**: ${deal.stage_name}\n`;
      contactSection += `- **Status**: ${deal.status}\n`;
      contactSection += `- **Qualificacao**: ${deal.qualification_status}\n`;
      if (deal.qualification_summary) {
        contactSection += `- **Resumo**: ${deal.qualification_summary}\n`;
      }
    }

    sections.push(contactSection);
  }

  // 2. Trigger-specific context
  if (trigger.type === "system_invoke") {
    let objectiveSection = `## OBJETIVO DESTA INTERACAO\n\n`;

    if (trigger.objective) {
      objectiveSection += `**Objetivo**: ${trigger.objective}\n\n`;
    }

    if (trigger.context && Object.keys(trigger.context).length > 0) {
      objectiveSection += `**Contexto adicional**:\n`;
      for (const [key, value] of Object.entries(trigger.context)) {
        objectiveSection += `- ${key}: ${JSON.stringify(value)}\n`;
      }
      objectiveSection += "\n";
    }

    if (trigger.constraints && trigger.constraints.length > 0) {
      objectiveSection += `**Restricoes**:\n`;
      for (const constraint of trigger.constraints) {
        objectiveSection += `- ${constraint}\n`;
      }
      objectiveSection += "\n";
    }

    if (trigger.source) {
      objectiveSection += `*Origem: ${trigger.source}*\n`;
    }

    sections.push(objectiveSection);
  }

  return sections.join("\n");
}
