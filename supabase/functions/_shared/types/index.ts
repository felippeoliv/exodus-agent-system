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
} from './platform.types.ts';

// Message
export type { Message, MessageInsert } from './message.types.ts';

// Contact
export type { Contact, ContactData } from './contact.types.ts';

// Agent
export type { Agent, VoiceSettings } from './agent.types.ts';

// Session
export type { Session } from './session.types.ts';

// CRM
export type { AgentPipeline, Deal, Pipeline, Stage } from './crm.types.ts';

// Tags
export type { ContactTag, Tag } from './tag.types.ts';

// Journey
export type {
  AgentJourney,
  AgentJourneyStep,
  ContactJourney,
  JourneyActionType,
  JourneyVariableContext,
  Prompt,
  ScheduledAction,
} from './journey.types.ts';

// Context & Brain
export type {
  BrainRequestContext,
  BrainResponse,
  MessageContext,
  PrepareMessagePayload,
} from './context.types.ts';

// Transfer Agent
export type {
  ChatAssignment,
  TransferAgentPayload,
  TransferAgentResponse,
} from './transfer.types.ts';

// API Helpers
export type { ApiResponse, RetryConfig } from './api.types.ts';
