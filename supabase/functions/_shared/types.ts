// =============================================================================
// TYPES - Tipos TypeScript compartilhados entre as Edge Functions
// =============================================================================

// ==================== PLATFORM TYPES ====================

export type Platform = "uazapi" | "z-api" | "evolution";

export type MessageType =
  | "text"
  | "audio"
  | "image"
  | "video"
  | "document"
  | "sticker"
  | "location"
  | "contact";

export type MessageDirection = "incoming" | "outgoing";

// ==================== MESSAGE STRUCTURE ====================

export interface Message {
  type: MessageType;
  text: string;
  url?: string;
  caption?: string;
  mimetype?: string;
  fileSize?: number;

  /**
   * Tipo final da mensagem após processamento (ex: texto vira áudio via TTS)
   * Usado apenas em mensagens outgoing
   */
  outputType?: MessageType;

  docName?: string;
  originalText?: string;
  messagesCount?: number;
}

// ==================== CONTACT ====================

export interface ContactMetadata {
  tags?: string[];
  last_interaction?: string;
  notes?: string;
  custom_fields?: Record<string, string | number | boolean>;
  [key: string]:
    | string
    | number
    | boolean
    | string[]
    | Record<string, string | number | boolean>
    | undefined;
}

export interface Contact {
  id: string;
  business_id: string;
  phone: string;
  name: string;
  email?: string;
  instagram?: string;
  status: string;
  metadata: ContactMetadata;
  created_at: string;
  updated_at: string;
  sessionID?: string; // Adicionado dinamicamente pelo receive-message
}

// ==================== AGENT ====================

export interface VoiceSettings {
  style: number;
  stability: number;
  similarity_boost: number;
  use_speaker_boost: boolean;
}

export interface Agent {
  id: string;
  business_id: string;
  name: string;
  description?: string;
  status: string;
  buffer_time: number;
  message_style: "split" | "full";
  message_delay?: number; // Delay em ms entre mensagens splitadas (default: 1000)
  voice_enabled: boolean;
  voice_id?: string;
  voice_settings?: VoiceSettings;
  brain_webhook_url?: string;
  webhook_url?: string; // Legacy
  created_at: string;
  updated_at: string;
}

// ==================== SESSION ====================

export interface SessionMetadata {
  transfer_count?: number;
  transferred_from?: string;
  transfer_reason?: string;
  ended_reason?: string;
  [key: string]: string | number | undefined;
}

export interface Session {
  id: string;
  business_id: string;
  contact_id: string;
  agent_id: string;
  integration_id: string;
  status: string;
  started_at: string;
  ended_at?: string;
  metadata: SessionMetadata;
  agents?: Agent; // Join opcional
}

// ==================== INTEGRATION ====================

export interface IntegrationCredentials {
  token?: string;
  api_key?: string;
  instance?: string;
  webhook_token?: string;
  [key: string]: string | undefined;
}

export interface Integration {
  id: string;
  business_id: string;
  provider_type: string;
  service: string;
  credentials: IntegrationCredentials;
  status: string;
  name?: string;
  hash?: string;
  created_at: string;
  updated_at: string;
}

// ==================== CRM TYPES ====================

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
  metadata: DealMetadata;
}

export interface DealMetadata {
  status_reason?: string;
  closed_at?: string;
  custom_fields?: Record<string, string | number | boolean>;
  [key: string]:
    | string
    | number
    | boolean
    | Record<string, string | number | boolean>
    | undefined;
}

// ==================== TAGS ====================

/**
 * Tag: Etiqueta para segmentação e filtros
 * Business-scoped, pode ter categorias (status, priority, segment, etc)
 */
export interface Tag {
  id: string;
  business_id: string;
  name: string;
  slug: string; // URL-friendly (auto-generated)
  color?: string; // Hex color
  category?: string; // 'status', 'priority', 'segment', 'lifecycle'
  description?: string;
  created_at: string;
  updated_at: string;
}

/**
 * ContactTag: Associação M:N entre contact e tag
 */
export interface ContactTag {
  contact_id: string;
  tag_id: string;
  added_by?: string; // agent_id, user_id, ou 'system'
  added_at: string;
}

// ==================== CONTACT DATA ====================

/**
 * ContactData: Dados históricos pesados por agent
 * Use esta tabela para armazenar grandes volumes de dados agent-specific
 * ao invés de contact.metadata (ex: consultas médicas, tickets, transações)
 */
export interface ContactDataPayload {
  // Estrutura flexível para diferentes tipos de dados
  [key: string]: string | number | boolean | string[] | null | undefined;
}

export interface ContactData {
  id: string;
  contact_id: string;
  agent_id: string;
  data_type: string; // 'consultation', 'exam', 'ticket', 'transaction', etc
  data: ContactDataPayload;
  created_at: string;
}

// ==================== JOURNEY TYPES ====================

/**
 * JourneyActionType: Tipos de ações que podem ser executadas em journeys
 * Cada action_type mapeia para uma Edge Function em supabase/functions/
 */
export type JourneyActionType =
  // Comunicação
  | "send-message"
  | "http-request"
  // CRM
  | "add-contact-tag"
  | "save-contact-data"
  | "update-deal"
  | "get-contact-context"
  // Journey Control
  | "start-journey"
  | "cancel-journey"
  | "pause-journey"
  | "resume-journey"
  | "get-journey-status";

/**
 * JourneyTriggerConfig: Configuração de triggers de journey
 */
export interface JourneyTriggerConfig {
  tag_name?: string; // Para trigger_type = 'tag_added'
  stage_id?: string; // Para trigger_type = 'deal_stage_changed'
  qualification_status?: string; // Para trigger_type = 'qualification_status'
  [key: string]: string | undefined;
}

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
  trigger_config?: JourneyTriggerConfig;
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
 * Define QUAL ação executar (action_type = tool name) e QUANDO (day + time + timezone)
 */
export interface AgentJourneyStep {
  id: string;
  journey_id: string;
  step: number;

  // Agendamento
  day: number; // 0 = imediato, 1 = 24h depois, 2 = 48h depois...
  time: string; // time without timezone (ex: "08:00:00")
  timezone: string; // IANA timezone (ex: "America/Sao_Paulo")

  // Ação = Tool a executar
  action_type: JourneyActionType;
  action_config: JourneyActionConfig; // JSONB - configuração específica da tool

  // Metadados
  integration_id?: string; // WhatsApp integration (usado em send-message)
  created_at: string;
}

/**
 * JourneyActionConfig: Configuração flexível para diferentes tipos de ações
 */
export interface JourneyActionConfig {
  // send-message
  message?: string;
  message_type?: string;

  // http-request
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: Record<string, string | number | boolean>;

  // add-contact-tag
  tag_name?: string;

  // update-deal
  status?: string;
  stage_name?: string;
  qualification_status?: string;

  // save-contact-data
  data_type?: string;
  data?: Record<string, string | number | boolean>;

  // start-journey / cancel-journey
  journey_id?: string;

  // Campos genéricos para extensibilidade
  [key: string]:
    | string
    | number
    | boolean
    | Record<string, string | number | boolean>
    | Record<string, string>
    | undefined;
}

/**
 * ContactJourney: Tracking de qual contato está em qual journey
 * Controla status (ativo, pausado, completado, cancelado) e step atual
 */
export interface ContactJourneyMetadata {
  paused_by_reply?: boolean;
  cancelled_reason?: string;
  completed_steps?: number;
  [key: string]: boolean | string | number | undefined;
}

export interface ContactJourney {
  id: string;
  contact_id: string;
  agent_id: string;
  journey_id: string;
  status: "active" | "paused" | "completed" | "cancelled";
  current_step: number;
  started_at: string;
  completed_at?: string;
  paused_at?: string;
  cancelled_at?: string;
  metadata: ContactJourneyMetadata;
  created_at: string;
  updated_at: string;
}

/**
 * ScheduledAction: Fila de ações agendadas (processada por cron job)
 * Cada action representa 1 step de 1 journey para 1 contato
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
  action_type: JourneyActionType;
  action_config: JourneyActionConfig;
  status: "waiting" | "sent" | "failed" | "cancelled";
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
    metadata: ContactMetadata;
  };
  agent: {
    id: string;
    name: string;
  };
  deal?: {
    id: string;
    title?: string;
    value?: number;
    status: string;
    metadata: DealMetadata;
  };
  session?: {
    id: string;
    metadata: SessionMetadata;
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

// ==================== CONTEXT TYPES ====================

/**
 * ConversationHistoryItem: Item individual do histórico de conversa
 */
export interface ConversationHistoryItem {
  role: "assistant" | "user" | "system";
  content: string;
  timestamp?: string;
  message_id?: string;
}

/**
 * Contexto que o process-message ENVIA para o brain (n8n)
 */
export interface BrainRequestContext {
  message: Message;
  contact: Contact;
  agent: Agent;
  session: Session;
  deal?: Deal | null;
  platform: Integration; // ✅ Objeto completo da integration com credentials
  conversationHistory: ConversationHistoryItem[];
  metadata: {
    processedAt: string;
    bufferTime: number;
    mediaProcessed: boolean;
  };
}

/**
 * ✅ Resposta que VOLTA do brain (n8n) - apenas o objeto "response"
 */
export interface BrainResponse {
  fullResponse: string;
  responseMode?: "text" | "audio" | "undefined";
  splitResponse?: string[];
}

/**
 * ✅ Payload COMPLETO que o prepare-message RECEBE
 * (response do brain + todo o contexto original do process-message)
 */
export interface PrepareMessagePayload {
  response: BrainResponse; // ✅ Vem do brain

  // ✅ Abaixo: tudo que veio do process-message
  message: Message;
  contact: Contact;
  agent: Agent;
  session: Session;
  deal?: Deal | null;
  platform: Integration; // ✅ Objeto completo da integration (mudado de string)
  integration_id: string; // ID da integração principal (WhatsApp)
  business_id: string; // ID do business
  conversationHistory: ConversationHistoryItem[];
  metadata: {
    processedAt: string;
    bufferTime: number;
    mediaProcessed: boolean;
  };

  // ✅ Adicionado pelo prepare-message para o send-message (deprecated, usar platform)
  allIntegrations?: Integration[];
}

/**
 * ✅ Context que circula INTERNAMENTE entre as Edge Functions
 * (usado pelo receive-message e process-message)
 */
export interface MessageContextMetadata {
  processedAt?: string;
  bufferTime?: number;
  mediaProcessed?: boolean;
  [key: string]: string | number | boolean | undefined;
}

export interface MessageContext {
  message: Message;
  contact: Contact;
  agent: Agent;
  session: Session;
  deal?: Deal | null;

  platform: {
    service: string;
    credentials: IntegrationCredentials;
  };

  integration_hash: string;
  timestamp: number;
  messageId: string;
  chatId: string;
  quotedMessageId?: string;
  rawPayload?: Record<string, unknown>;
  allIntegrations?: Integration[];
  conversationHistory?: ConversationHistoryItem[];
  metadata?: MessageContextMetadata;
}

// ==================== DATABASE TYPES ====================

/**
 * Estrutura para inserção na tabela messages
 */
export interface MessageInsert {
  session_id: string;
  business_id: string;
  contact_id: string;
  agent_id: string;
  integration_id: string;

  direction: MessageDirection;
  type: MessageType;

  content: string;
  original_content?: string;

  media_url?: string | null;
  media_type?: string | null;
  media_size?: number | null;

  platform: string;
  platform_message_id?: string | null;

  was_transcribed: boolean;
  was_analyzed: boolean;
  audio_generated: boolean;

  is_split: boolean;
  split_index?: number | null;
  total_parts?: number | null;
  split_group_id?: string | null;

  metadata?: MessageContextMetadata;
}

// ==================== HELPER TYPES ====================

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface RetryConfig {
  maxRetries: number;
  delayMs: number;
  backoff?: boolean;
}

// ==================== TRANSFER AGENT TYPES ====================

/**
 * Payload para a tool transfer-agent
 * Enviado pelo brain (n8n) quando detecta necessidade de transferência
 */
export interface TransferAgentPayload {
  sessionId: string;
  currentAgentId: string;
  newAgentId: string;
  businessId: string;
  transferReason?: string;
  contextSummary: string; // Resumo que será enviado ao brain como mensagem
}

/**
 * Resposta da tool transfer-agent
 */
export interface TransferAgentResponse {
  success: boolean;
  newAgentId?: string;
  newAgentName?: string;
  elapsed_ms?: number;
  error?: string;
  message?: string;
}

/**
 * Estrutura da tabela chat_assignments
 */
export interface ChatAssignment {
  id: string;
  business_id: string;
  session_id: string;
  recipient_type: "agent" | "user";
  recipient_id: string;
  sender_type?: "agent" | "user" | null;
  sender_id?: string | null;
  transfer_reason?: string | null;
  context_summary?: string | null;
  transferred_at: string;
}

// ==================== WEBHOOK PAYLOADS ====================

/**
 * Mensagem normalizada após processamento do webhook
 * Usado em receive-message após normalizar payloads de diferentes plataformas
 */
export interface NormalizedWebhookMessage {
  messageId: string;
  platform: Platform;
  timestamp: number;
  phone: string;
  name: string;
  email?: string;
  message: Message;
  chatId: string;
  isGroup: boolean;
  isFromMe: boolean;
  quotedMessageId?: string;
  credentialsHash: string;
  rawPayload: Record<string, unknown>;
}

/**
 * Payload genérico de webhook (antes de normalização)
 * Cada plataforma tem estrutura diferente
 */
export interface WebhookPayload {
  [key: string]: unknown;
}

/**
 * Updates para contato existente
 */
export interface ContactUpdates {
  updated_at: string;
  name?: string;
  email?: string;
  [key: string]: string | undefined;
}

// ==================== SEND MESSAGE TYPES ====================

/**
 * Log context genérico usado em todo o sistema
 */
export interface LogContext {
  businessId?: string;
  contactId?: string;
  agentId?: string;
  sessionId?: string;
  platform?: string;
  [key: string]: string | number | boolean | undefined;
}

/**
 * Body genérico para requisições de API (UAZApi, Z-API, Evolution)
 */
export interface ApiRequestBody {
  number?: string;
  phone?: string;
  text?: string;
  message?: string;
  type?: string;
  file?: string;
  url?: string;
  image?: string;
  video?: string;
  audio?: string;
  document?: string;
  caption?: string;
  fileName?: string;
  docName?: string;
  mediaUrl?: string;
  [key: string]: string | number | boolean | undefined;
}

/**
 * Payload para send-message (simplificado do MessageContext)
 */
export interface SendMessagePayload {
  message: Message;
  platform: {
    service: Platform;
    credentials: IntegrationCredentials;
  };
  contact: {
    id: string;
    phone: string;
    sessionID?: string;
    [key: string]: string | number | boolean | undefined;
  };
  agent: {
    id: string;
    fullResponse?: string;
    [key: string]: string | number | boolean | undefined;
  };
  session: {
    id: string;
    [key: string]: string | number | boolean | undefined;
  };
  metadata?: MessageContextMetadata;
  [key: string]: unknown;
}
