// =============================================================================
// TYPES INDEX - Re-exports de todos os tipos modulares
// =============================================================================

// Platform & Integration
export type {
  Integration,
  IntegrationCredentials,
  MessageDirection,
  MessageType,
  Platform,
} from "./platform.types.ts";

// Message
export type { Message, MessageInsert } from "./message.types.ts";

// Contact
export type { Contact } from "./contact.types.ts";

// Contact Memory (long-term memory for contacts)
export type {
  ContactMemory,
  ContactMemoryInput,
  ContactMemorySaveResponse,
  ContactMemoryScope,
} from "./contact-memory.types.ts";
export { WELL_KNOWN_MEMORY_KEYS } from "./contact-memory.types.ts";

// Agent
export type { Agent, VoiceSettings } from "./agent.types.ts";

// Session
export type { Session } from "./session.types.ts";

// CRM
export type { AgentPipeline, Deal, Pipeline, Stage } from "./crm.types.ts";

// Tags
export type { ContactTag, Tag } from "./tag.types.ts";

// Journey
export type {
  AgentJourney,
  AgentJourneyStep,
  ContactJourney,
  JourneyVariableContext,
  Prompt,
  ScheduledAction,
  ScheduleMode,
} from "./journey.types.ts";

// Context
export type { MessageContext } from "./context.types.ts";

// API Helpers
export type { ApiResponse, RetryConfig } from "./api.types.ts";
