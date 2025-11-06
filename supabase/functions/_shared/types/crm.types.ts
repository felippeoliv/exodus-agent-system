// =============================================================================
// CRM TYPES - Tipos relacionados ao sistema CRM
// =============================================================================

/**
 * Pipeline: Funil de vendas (ex: "Vendas Produto A", "Serviço Premium")
 * Um agent pode ter múltiplos pipelines via agent_pipelines
 */
export interface Pipeline {
  id: string;
  business_id: string;
  name: string;
  description?: string;
  created_at: string;
}

/**
 * Stage: Etapa dentro de um pipeline (ex: "Lead Novo", "Proposta Enviada", "Fechado")
 * Ordenado por sort_order
 */
export interface Stage {
  id: string;
  pipeline_id: string;
  name: string;
  sort_order: number;
  created_at: string;
}

/**
 * AgentPipeline: Associação entre agent e pipeline (muitos-para-muitos)
 * - Agents sem pipelines ativos não criam deals (ex: suporte)
 * - Agents com múltiplos pipelines podem ter um default (onde deals são auto-criados)
 * - Brain (n8n) pode mover deals entre pipelines via tools
 */
export interface AgentPipeline {
  id: string;
  agent_id: string;
  pipeline_id: string;
  is_active: boolean;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Deal: Oportunidade de venda dentro de um pipeline
 * Criado automaticamente quando contato envia primeira mensagem (se agent tiver pipeline default)
 */
export interface Deal {
  id: string;
  business_id: string;
  contact_id: string;
  agent_id?: string;
  pipeline_id: string;
  stage_id: string;

  title?: string; // Nome do deal (ex: "João Silva - Plano Premium")
  value?: number; // Valor monetário do deal

  status: string;
  qualification_status?: string;
  qualification_summary?: string;

  expected_close_date?: string; // Data prevista de fechamento (YYYY-MM-DD)

  created_at: string;
  updated_at: string;
  last_activity_at?: string;
  metadata: Record<string, unknown>;
}
