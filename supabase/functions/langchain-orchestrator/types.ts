// deno-lint-ignore-file no-explicit-any

// =============================================================================
// TYPES
// =============================================================================

/** Tipos de trigger suportados */
export type TriggerType = "user_message" | "system_invoke";

/** Tipos de midia suportados */
export type MediaType =
  | "text"
  | "audio"
  | "image"
  | "video"
  | "document"
  | "sticker";

/** Parte de midia para mensagens multimodais */
export interface MediaPart {
  type: MediaType;
  /** Texto ou transcricao (para fallback) */
  text?: string;
  /** URL publica ou base64 data URL */
  url?: string;
  /** MIME type (ex: image/jpeg, audio/ogg, video/mp4) */
  mimeType?: string;
  /** Gemini File URI (para arquivos grandes ja uploadados) */
  fileUri?: string;
}

/** Informacao de trigger para invocacao do agent */
export interface TriggerInfo {
  type: TriggerType;
  /** Para user_message: a mensagem do usuario (legacy) */
  message?: {
    type: "audio" | "text" | "image";
    text: string;
    url?: string;
  };
  /** Partes de midia multimodal (novo formato) */
  mediaParts?: MediaPart[];
  /** Para system_invoke: objetivo que o agent deve cumprir */
  objective?: string;
  /** Contexto adicional injetado no agent */
  context?: Record<string, any>;
  /** Restricoes para a execucao */
  constraints?: string[];
  /** Origem da invocacao (journey, api, webhook, etc) */
  source?: string;
  /** ID da jornada (se aplicavel) */
  journey_id?: string;
  /** ID do step da jornada (se aplicavel) */
  step_id?: string;
  /** ID do contact_journey (para pause/cancel) */
  contact_journey_id?: string;
}

/** Contexto do contato carregado do banco */
export interface ContactContext {
  contact: {
    id: string;
    name: string | null;
    phone: string;
    email: string | null;
    status: string;
    custom_fields: Record<string, any>;
    created_at: string;
  };
  tags: string[];
  memory: Array<{
    key: string;
    value: unknown;
    scope: "business" | "agent";
    confidence: number;
    source: string;
  }>;
  deal?: {
    id: string;
    status: string;
    stage_name: string;
    pipeline_name: string;
    qualification_status: string;
    qualification_summary: string | null;
  };
  recent_messages: Array<{
    direction: string;
    content: string;
    created_at: string;
  }>;
  summary?: string;
}

export interface OrchestratorRequest {
  /** Trigger info (novo formato preferido) */
  trigger?: TriggerInfo;
  /** @deprecated Use trigger.message instead */
  message?: {
    type: "audio" | "text" | "image";
    text: string;
    url?: string;
  };
  contact: {
    id: string;
    name: string;
    phone: string;
    email?: string;
    business_id: string;
  };
  agent: {
    id: string;
    name: string;
    message_delay?: number;
    voice_enabled?: boolean;
    voice_id?: string;
    voice_settings?: {
      style: number;
      stability: number;
      similarity_boost: number;
      use_speaker_boost: boolean;
    };
  };
  /** Session info - OPCIONAL para system_invoke (sera criada automaticamente) */
  session?: {
    id: string;
    status: string;
  };
  deal?: {
    id: string;
  };
  platform: {
    service: string;
    credentials: Record<string, string>;
  };
  allIntegrations?: Array<{
    service: string;
    provider_type: string;
    credentials: Record<string, string>;
  }>;
  business_id: string;
  integration_id: string;
}

// Contexto compartilhado entre tools durante execucao
export interface ToolExecutionContext {
  contactId: string;
  contactPhone: string;
  agentId: string;
  sessionId: string;
  businessId: string;
  integrationId: string;
  dealId?: string;
  // Journey context (para tools pause/cancel)
  contactJourneyId?: string;
  platform: {
    service: string;
    credentials: Record<string, string>;
  };
  agent: OrchestratorRequest["agent"];
  allIntegrations?: OrchestratorRequest["allIntegrations"];
  // Contexto do contato (mutavel - atualizado quando tags/data sao adicionados)
  contactContext?: ContactContext;
  // Estado mutavel durante execucao
  messagesSent: number;
  isTyping: boolean;
  // Lock para garantir envio sequencial de mensagens
  // Quando multiplas send_message sao chamadas em paralelo pelo LLM,
  // este lock garante que sejam enviadas uma por vez, mantendo a ordem
  sendMessageLock: Promise<void>;
}

/** Agent disponivel para transferencia */
export interface TransferableAgent {
  id: string;
  name: string;
  description: string | null;
}

/** Stage do pipeline para tools dinamicas */
export interface PipelineStage {
  id: string;
  name: string;
  sort_order: number;
  pipeline_id: string;
}

export interface PromptConfig {
  id: string;
  agent_id: string;
  provider: string;
  model: string;
  temperature: number;
  top_p: number;
  max_tokens: number;
  frequency_penalty: number;
  presence_penalty: number;
  provider_fallback?: string;
  model_fallback?: string;
  content: string; // system prompt
  enabled_tools: string[];
  tool_config: Record<string, unknown>;
  output_format: Record<string, unknown>;
  memory_type: string;
  memory_window: number;
  memory_config: Record<string, unknown>;
}
