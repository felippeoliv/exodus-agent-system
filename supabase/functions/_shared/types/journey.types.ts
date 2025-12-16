// =============================================================================
// JOURNEY TYPES - Tipos relacionados ao sistema de journeys
// =============================================================================
// ARQUITETURA: Tudo passa pelo langchain-orchestrator via system_invoke
// Cada step define objective/context/constraints e o LLM decide a ação

/**
 * ScheduleMode: Modo de agendamento para journey steps
 * - absolute: Agendamento por dia/hora específico (padrão)
 * - immediate: Executa imediatamente ao iniciar a journey
 * - relative_previous: Delay relativo ao step anterior
 * - relative_start: Delay relativo ao início da journey
 */
export type ScheduleMode =
  | "absolute"
  | "immediate"
  | "relative_previous"
  | "relative_start";

/**
 * AgentJourney: Sequência automatizada de ações (ex: "Onboarding 5 dias", "Follow-up Vendas")
 * Pode ser disparada manualmente ou por eventos (tag adicionada, stage mudado, etc)
 */
export interface AgentJourney {
  id: string;
  agent_id: string;
  name: string;
  description?: string;
  trigger_type:
    | "manual"
    | "tag_added"
    | "deal_stage_changed"
    | "qualification_status";
  trigger_config?: Record<string, unknown>;
  behavior_config: {
    pause_on_reply?: boolean;
    cancel_on_keyword?: string | null;
  };
  status: "active" | "inactive" | "archived";
  created_at: string;
  updated_at: string;
}

/**
 * AgentJourneyStep: Etapa individual dentro de uma journey
 * Define O QUE fazer (objective) e QUANDO (schedule_mode + campos relacionados)
 *
 * ARQUITETURA: Tudo passa pelo langchain-orchestrator via system_invoke
 * - objective: O que o LLM deve buscar alcançar
 * - context: Informações adicionais para o LLM
 * - constraints: Restrições/limites para a ação
 *
 * MODOS DE AGENDAMENTO:
 * - absolute: day + time + timezone (ex: "dia 2 às 08:00")
 * - immediate: executa imediatamente ao iniciar journey
 * - relative_previous: delay_minutes após step anterior
 * - relative_start: delay_minutes após início da journey
 */
export interface AgentJourneyStep {
  id: string;
  journey_id: string;
  step: number;

  // Modo de agendamento (default: 'absolute' para retrocompatibilidade)
  schedule_mode: ScheduleMode;

  // Agendamento absoluto (usado quando schedule_mode = 'absolute')
  day?: number | null; // Dias após início (0 = mesmo dia, 1 = +1 dia...)
  time?: string | null; // time without timezone (ex: "08:00:00")
  timezone?: string; // IANA timezone (ex: "America/Sao_Paulo")

  // Agendamento relativo (usado quando schedule_mode = 'relative_*')
  delay_minutes?: number; // Minutos de delay (default: 0)

  // Campos para orchestrator (tudo passa pelo LLM)
  objective: string; // O que o LLM deve buscar alcançar
  context?: Record<string, unknown>; // Informações adicionais para o LLM
  constraints?: string[]; // Restrições/limites (ex: ["não mencionar preço", "máx 2 mensagens"])

  // Metadados
  integration_id?: string; // WhatsApp integration (usado em send-message)
  created_at: string;
}

/**
 * ContactJourney: Tracking de qual contato está em qual journey
 * Controla status (agendado, ativo, pausado, completado, cancelado) e step atual
 */
export interface ContactJourney {
  id: string;
  contact_id: string;
  agent_id: string;
  journey_id: string;
  status: "scheduled" | "active" | "paused" | "completed" | "cancelled";
  current_step: number;
  scheduled_start_date?: string; // Data agendada para início (se status = scheduled)
  started_at: string;
  completed_at?: string;
  paused_at?: string;
  cancelled_at?: string;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

/**
 * ScheduledAction: Fila de ações agendadas (processada por cron job)
 * Cada action representa 1 step de 1 journey para 1 contato
 *
 * ARQUITETURA: Tudo passa pelo langchain-orchestrator via system_invoke
 * Os campos objective/context/constraints são passados para o orchestrator
 */
export interface ScheduledAction {
  id: string;
  contact_id: string;
  agent_id: string;
  journey_id?: string;
  step_id: string;
  integration_id: string;
  deal_id?: string;
  contact_journey_id?: string;
  type: "journey" | "one_off";

  // Campos para orchestrator (tudo passa pelo LLM)
  objective: string; // O que o LLM deve buscar alcançar
  context?: Record<string, unknown>; // Informações adicionais para o LLM
  constraints?: string[]; // Restrições/limites para a ação
  trigger_source?: string; // "journey" | "api" | "manual"

  status: "pending" | "sent" | "failed" | "cancelled";
  scheduled_for: string; // UTC timestamp
  sent_at?: string;
  error_message?: string;
  retry_count: number;
  created_at: string;
  updated_at: string;
}

/**
 * Prompt: Templates reutilizáveis para geração de mensagens via LLM
 * Usado em journeys quando action_config contém prompt_id
 */
export interface Prompt {
  id: string;
  business_id?: string;
  agent_id?: string;
  name: string;
  type: string;
  content: string; // Template com variáveis {{contact.name}}, {{deal.value}}, etc
  model: string;
  temperature: number;
  status: "active" | "inactive";
  created_at: string;
}

/**
 * JourneyVariableContext: Contexto disponível para substituição de variáveis dinâmicas
 * Usado por resolveVariables() para popular {{contact.name}}, {{deal.value}}, etc
 */
export interface JourneyVariableContext {
  contact: {
    id: string;
    name?: string;
    phone: string;
    email?: string;
    custom_fields: Record<string, unknown>;
  };
  agent: {
    id: string;
    name: string;
  };
  deal?: {
    id: string;
    status: string;
    custom_fields: Record<string, unknown>;
  };
  session?: {
    id: string;
    metadata: Record<string, unknown>;
  };
  business: {
    id: string;
    name: string;
  };
  journey?: {
    id: string;
    name: string;
  };
  // Variáveis de ambiente (apenas as seguras/whitelisted)
  env?: Record<string, string>;
}
