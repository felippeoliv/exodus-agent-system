// =============================================================================
// CRM HELPER - Funções para gerenciar deals com agent_pipelines
// =============================================================================

import { supabase } from "./supabase.ts";
import type { Deal } from "@/types";

interface PipelineStage {
  id: string;
  name: string;
  sort_order: number;
}

interface PipelineData {
  id: string;
  name: string;
  stages: PipelineStage[];
}

interface AgentPipelineResult {
  pipeline_id: string;
  pipelines: PipelineData;
}

/**
 * Busca o pipeline default ativo do agent
 * Retorna null se agent não tiver pipelines (não usa CRM)
 */
export async function getAgentDefaultPipeline(agentId: string) {
  const { data: agentPipeline, error } = await supabase
    .from("agent_pipelines")
    .select(`
      pipeline_id,
      pipelines!inner(
        id,
        name,
        stages(
          id,
          name,
          sort_order
        )
      )
    `)
    .eq("agent_id", agentId)
    .eq("is_active", true)
    .eq("is_default", true)
    .single();

  if (error || !agentPipeline) {
    return null;
  }

  // Cast para o tipo correto - Supabase retorna array mesmo com inner join
  const result = agentPipeline as unknown as AgentPipelineResult;
  const pipeline = result.pipelines;

  // Ordenar stages por sort_order
  if (pipeline.stages && pipeline.stages.length > 0) {
    pipeline.stages.sort((a, b) => a.sort_order - b.sort_order);
  }

  return pipeline;
}

/**
 * Busca deal aberto do contato com o agent
 * Se não existir e agent tiver pipeline default, cria novo deal
 * Se agent não tiver pipeline, retorna null
 */
export async function getOrCreateDeal(
  contactId: string,
  agentId: string,
  businessId: string,
): Promise<Deal | null> {
  // 1. Buscar deal existente aberto
  const { data: existingDeal } = await supabase
    .from("deals")
    .select("*")
    .eq("contact_id", contactId)
    .eq("agent_id", agentId)
    .eq("status", "open")
    .single();

  if (existingDeal) {
    // Deal já existe, apenas atualiza last_activity_at
    // (trigger automático do banco já faz isso, mas mantemos redundância)
    await supabase
      .from("deals")
      .update({ last_activity_at: new Date().toISOString() })
      .eq("id", existingDeal.id);

    return existingDeal;
  }

  // 2. Buscar pipeline default do agent
  const defaultPipeline = await getAgentDefaultPipeline(agentId);

  if (!defaultPipeline) {
    // Agent não tem pipeline ativo ou default
    // Isso é ESPERADO para agents de suporte, FAQ, etc
    return null;
  }

  // 3. Pegar primeiro stage do pipeline
  const firstStage = defaultPipeline.stages[0];

  if (!firstStage) {
    throw new Error(`Pipeline ${defaultPipeline.id} has no stages`);
  }

  // 4. Criar novo deal
  const { data: newDeal, error } = await supabase
    .from("deals")
    .insert({
      business_id: businessId,
      contact_id: contactId,
      agent_id: agentId,
      pipeline_id: defaultPipeline.id,
      stage_id: firstStage.id,
      status: "open",
      last_activity_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return newDeal;
}

/**
 * Move deal para outro stage (dentro do mesmo pipeline)
 * Usado pelos tools do agent
 */
export async function moveDealToStage(dealId: string, stageId: string) {
  const { data, error } = await supabase
    .from("deals")
    .update({
      stage_id: stageId,
      last_activity_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", dealId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Move deal para outro pipeline
 * Usado quando agent tem múltiplos pipelines (cross-sell)
 */
export async function moveDealToPipeline(
  dealId: string,
  pipelineId: string,
  stageId?: string,
) {
  // Se não passou stage_id, usa o primeiro stage do novo pipeline
  let targetStageId = stageId;

  if (!targetStageId) {
    const { data: firstStage } = await supabase
      .from("stages")
      .select("id")
      .eq("pipeline_id", pipelineId)
      .order("sort_order", { ascending: true })
      .limit(1)
      .single();

    if (!firstStage) {
      throw new Error(`Pipeline ${pipelineId} has no stages`);
    }

    targetStageId = firstStage.id;
  }

  const { data, error } = await supabase
    .from("deals")
    .update({
      pipeline_id: pipelineId,
      stage_id: targetStageId,
      last_activity_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", dealId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Fecha deal (won ou lost)
 */
export async function closeDeal(
  dealId: string,
  status: "won" | "lost",
  reason?: string,
) {
  const updates: Record<string, unknown> = {
    status,
    last_activity_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (reason) {
    updates.custom_fields = { close_reason: reason };
  }

  const { data, error } = await supabase
    .from("deals")
    .update(updates)
    .eq("id", dealId)
    .select()
    .single();

  if (error) throw error;
  return data;
}
