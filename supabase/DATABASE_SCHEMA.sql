-- =============================================
-- EXODUS AGENT SYSTEM - DATABASE SCHEMA
-- Generated: 2025-10-25
-- Project: gooksjffofqzxjpzdicb (us-east-2)
-- =============================================

-- =============================================
-- DROP TABLES (if recreating schema)
-- =============================================
-- Uncomment to drop all tables
/*
DROP TABLE IF EXISTS public.chat_assignments CASCADE;
DROP TABLE IF EXISTS public.contact_tags CASCADE;
DROP TABLE IF EXISTS public.contact_data CASCADE;
DROP TABLE IF EXISTS public.scheduled_actions CASCADE;
DROP TABLE IF EXISTS public.contact_journeys CASCADE;
DROP TABLE IF EXISTS public.agent_journey_steps CASCADE;
DROP TABLE IF EXISTS public.agent_journeys CASCADE;
DROP TABLE IF EXISTS public.deals CASCADE;
DROP TABLE IF EXISTS public.stages CASCADE;
DROP TABLE IF EXISTS public.agent_pipelines CASCADE;
DROP TABLE IF EXISTS public.pipelines CASCADE;
DROP TABLE IF EXISTS public.messages CASCADE;
DROP TABLE IF EXISTS public.chat_histories CASCADE;
DROP TABLE IF EXISTS public.sessions CASCADE;
DROP TABLE IF EXISTS public.prompts CASCADE;
DROP TABLE IF EXISTS public.tags CASCADE;
DROP TABLE IF EXISTS public.contacts CASCADE;
DROP TABLE IF EXISTS public.agent_integrations CASCADE;
DROP TABLE IF EXISTS public.agents CASCADE;
DROP TABLE IF EXISTS public.integrations CASCADE;
DROP TABLE IF EXISTS public.businesses CASCADE;
*/

-- =============================================
-- CREATE TABLES
-- =============================================

-- Empresas/clientes do sistema (multi-tenant)
CREATE TABLE public.businesses (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active'::text,
  max_agents integer DEFAULT 10,
  max_contacts integer DEFAULT 10000,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.businesses IS 'Empresas/clientes do sistema (multi-tenant)';

-- Integrações com serviços externos (WhatsApp, AI, etc)
CREATE TABLE public.integrations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  provider_type text NOT NULL,
  service text NOT NULL,
  credentials jsonb NOT NULL,
  status text NOT NULL DEFAULT 'active'::text,
  name text,
  hash text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.integrations IS 'Integrações com serviços externos (WhatsApp, AI, etc)';

-- Agentes de atendimento configuráveis
CREATE TABLE public.agents (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'active'::text,
  buffer_time integer DEFAULT 7,
  message_style text DEFAULT 'split'::text,
  voice_enabled boolean DEFAULT false,
  voice_id text,
  voice_settings jsonb DEFAULT '{"style": 0, "stability": 0.5, "similarity_boost": 0.75, "use_speaker_boost": true}'::jsonb,
  brain_webhook_url text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  message_delay integer DEFAULT 3,
  session_timeout_minutes integer DEFAULT 120
);

COMMENT ON TABLE public.agents IS 'Agentes de atendimento configuráveis';
COMMENT ON COLUMN public.agents.session_timeout_minutes IS 'Session auto-closes after N minutes of inactivity. Default: 120 (2 hours). NULL = never closes automatically.';

-- Relação entre agentes e integrações
CREATE TABLE public.agent_integrations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  trigger_type text NOT NULL DEFAULT 'keyword'::text,
  trigger_keywords text[],
  created_at timestamp with time zone DEFAULT now()
);

-- Jornadas (sequências de mensagens programadas)
CREATE TABLE public.agent_journeys (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  trigger_type text NOT NULL DEFAULT 'manual'::text,
  trigger_config jsonb,
  behavior_config jsonb DEFAULT '{"pause_on_reply": false, "cancel_on_keyword": null}'::jsonb,
  status text DEFAULT 'active'::text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

COMMENT ON TABLE public.agent_journeys IS 'Jornadas (sequências de mensagens programadas)';

-- Steps individuais de cada jornada com day/time
CREATE TABLE public.agent_journey_steps (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  journey_id uuid NOT NULL,
  step integer NOT NULL,
  day integer NOT NULL DEFAULT 0,
  time time without time zone NOT NULL DEFAULT '08:00:00'::time without time zone,
  timezone text DEFAULT 'America/Sao_Paulo'::text,
  action_type text NOT NULL DEFAULT 'message_static'::text,
  action_config jsonb NOT NULL,
  integration_id uuid,
  created_at timestamp with time zone DEFAULT now()
);

COMMENT ON TABLE public.agent_journey_steps IS 'Steps individuais de cada jornada com day/time';
COMMENT ON COLUMN public.agent_journey_steps.day IS 'Dia relativo ao início da jornada (0 = mesmo dia)';
COMMENT ON COLUMN public.agent_journey_steps.time IS 'Horário do dia para envio (HH:MM:SS)';

-- Contatos
CREATE TABLE public.contacts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  phone text NOT NULL,
  name text,
  email text,
  status text DEFAULT 'active'::text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  instagram text
);

-- Sessões de conversa ativas
CREATE TABLE public.sessions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  status text DEFAULT 'active'::text,
  started_at timestamp with time zone DEFAULT now(),
  ended_at timestamp with time zone,
  metadata jsonb DEFAULT '{}'::jsonb
);

COMMENT ON TABLE public.sessions IS 'Sessões de conversa ativas';

-- Rastreia progresso de contatos em jornadas
CREATE TABLE public.contact_journeys (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  journey_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active'::text,
  current_step integer DEFAULT 0,
  started_at timestamp with time zone NOT NULL DEFAULT now(),
  completed_at timestamp with time zone,
  paused_at timestamp with time zone,
  cancelled_at timestamp with time zone,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.contact_journeys IS 'Rastreia progresso de contatos em jornadas';
COMMENT ON COLUMN public.contact_journeys.current_step IS 'Último step executado';
COMMENT ON COLUMN public.contact_journeys.started_at IS 'Timestamp de referência (anchor) para cálculo dos steps';

-- Histórico completo de mensagens
CREATE TABLE public.chat_histories (
  id bigint NOT NULL DEFAULT nextval('chat_histories_id_seq'::regclass),
  session_id uuid NOT NULL,
  business_id uuid,
  contact_id uuid,
  agent_id uuid,
  integration_id uuid,
  direction text,
  message jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.chat_histories IS 'Histórico completo de mensagens';

-- Pipelines (funis de vendas)
CREATE TABLE public.pipelines (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  name text NOT NULL,
  description text,
  created_at timestamp with time zone DEFAULT now()
);

-- Estágios dos pipelines
CREATE TABLE public.stages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  pipeline_id uuid NOT NULL,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone DEFAULT now()
);

-- Negócios/oportunidades
CREATE TABLE public.deals (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  agent_id uuid,
  pipeline_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  status text DEFAULT 'open'::text,
  qualification_status text DEFAULT 'pending'::text,
  qualification_summary text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  last_activity_at timestamp with time zone DEFAULT now(),
  metadata jsonb DEFAULT '{}'::jsonb
);

-- Ações agendadas (mensagens da jornada)
CREATE TABLE public.scheduled_actions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  journey_id uuid,
  step_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  deal_id uuid,
  contact_journey_id uuid,
  type text NOT NULL DEFAULT 'journey'::text,
  action_type text NOT NULL,
  action_config jsonb NOT NULL,
  status text NOT NULL DEFAULT 'waiting'::text,
  scheduled_for timestamp with time zone NOT NULL,
  sent_at timestamp with time zone,
  error_message text,
  retry_count integer DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.scheduled_actions IS 'Ações agendadas (mensagens da jornada)';
COMMENT ON COLUMN public.scheduled_actions.contact_journey_id IS 'Referência ao progresso da jornada';

-- Prompts para LLM
CREATE TABLE public.prompts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  business_id uuid,
  agent_id uuid,
  name text NOT NULL,
  type text NOT NULL,
  content text NOT NULL,
  model text DEFAULT 'gpt-4.1'::text,
  temperature real DEFAULT 1.0,
  status text DEFAULT 'active'::text,
  created_at timestamp with time zone DEFAULT now()
);

-- Tabela de mensagens completas com metadados
CREATE TABLE public.messages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  business_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  direction text NOT NULL,
  type text NOT NULL,
  content text,
  original_content text,
  media_url text,
  media_type text,
  media_size bigint,
  platform text,
  platform_message_id text,
  is_split boolean DEFAULT false,
  split_index integer,
  total_parts integer,
  split_group_id uuid,
  was_transcribed boolean DEFAULT false,
  was_analyzed boolean DEFAULT false,
  audio_generated boolean DEFAULT false,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now()
);

COMMENT ON TABLE public.messages IS 'Tabela de mensagens completas com metadados. Separada da chat_histories que é gerenciada pelo LangChain.';
COMMENT ON COLUMN public.messages.direction IS 'Direção da mensagem: incoming (recebida do contato) ou outgoing (enviada pelo agente)';
COMMENT ON COLUMN public.messages.content IS 'Conteúdo processado: texto original, transcrição de áudio, ou análise de imagem/vídeo/documento';
COMMENT ON COLUMN public.messages.original_content IS 'Conteúdo original antes de qualquer processamento (útil para auditoria)';
COMMENT ON COLUMN public.messages.split_group_id IS 'UUID que agrupa múltiplas mensagens enviadas como partes de uma resposta dividida';
COMMENT ON COLUMN public.messages.was_transcribed IS 'TRUE se era áudio e foi transcrito via Whisper ou outro serviço';
COMMENT ON COLUMN public.messages.was_analyzed IS 'TRUE se era imagem/vídeo/documento e foi analisado via GPT Vision ou Gemini';
COMMENT ON COLUMN public.messages.audio_generated IS 'TRUE se o áudio foi gerado via TTS (ElevenLabs) a partir de texto';

-- Relação agentes <-> pipelines
CREATE TABLE public.agent_pipelines (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL,
  pipeline_id uuid NOT NULL,
  is_active boolean DEFAULT true,
  is_default boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

COMMENT ON TABLE public.agent_pipelines IS 'Associates agents with multiple pipelines. Agents without pipelines do not track CRM deals.';
COMMENT ON COLUMN public.agent_pipelines.is_active IS 'Inactive pipelines are hidden but not deleted (soft delete)';
COMMENT ON COLUMN public.agent_pipelines.is_default IS 'The default pipeline where deals are auto-created when contact sends first message';

-- Dados customizados de contatos por agente
CREATE TABLE public.contact_data (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  data_type text NOT NULL,
  data jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now()
);

COMMENT ON TABLE public.contact_data IS 'Stores large/historical agent-specific data for contacts (consultations, exams, tickets, etc). Use this instead of contact.metadata for heavy data.';
COMMENT ON COLUMN public.contact_data.data_type IS 'Type of data being stored (e.g., "consultation", "exam", "prescription", "ticket"). Use for filtering and analytics.';
COMMENT ON COLUMN public.contact_data.data IS 'The actual data payload as JSONB. Can be any structure needed by the agent.';

-- Tags globais
CREATE TABLE public.tags (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  color text DEFAULT '#6B7280'::text,
  category text,
  description text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

COMMENT ON TABLE public.tags IS 'Global tags for segmentation, status tracking, and filtering. Business-scoped.';
COMMENT ON COLUMN public.tags.slug IS 'URL-friendly version of name. Used for API queries and URLs.';
COMMENT ON COLUMN public.tags.category IS 'Optional category for grouping tags in UI (e.g., "status", "priority", "segment")';

-- Relação contatos <-> tags
CREATE TABLE public.contact_tags (
  contact_id uuid NOT NULL,
  tag_id uuid NOT NULL,
  added_by text,
  added_at timestamp with time zone DEFAULT now()
);

COMMENT ON TABLE public.contact_tags IS 'M:N relationship between contacts and tags. Allows multiple tags per contact.';
COMMENT ON COLUMN public.contact_tags.added_by IS 'Who/what added this tag: agent_id, user_id, or "system" for automated tagging';

-- Transferências de chat
CREATE TABLE public.chat_assignments (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  session_id uuid NOT NULL,
  recipient_type text NOT NULL,
  recipient_id uuid NOT NULL,
  sender_type text,
  sender_id uuid,
  transfer_reason text,
  context_summary text,
  transferred_at timestamp with time zone NOT NULL DEFAULT now()
);

-- =============================================
-- PRIMARY KEYS
-- =============================================

ALTER TABLE public.businesses ADD CONSTRAINT businesses_pkey PRIMARY KEY (id);
ALTER TABLE public.integrations ADD CONSTRAINT integrations_pkey PRIMARY KEY (id);
ALTER TABLE public.agents ADD CONSTRAINT agents_pkey PRIMARY KEY (id);
ALTER TABLE public.agent_integrations ADD CONSTRAINT agent_integrations_pkey PRIMARY KEY (id);
ALTER TABLE public.agent_journeys ADD CONSTRAINT agent_journeys_pkey PRIMARY KEY (id);
ALTER TABLE public.agent_journey_steps ADD CONSTRAINT agent_journey_steps_pkey PRIMARY KEY (id);
ALTER TABLE public.contacts ADD CONSTRAINT contacts_pkey PRIMARY KEY (id);
ALTER TABLE public.sessions ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);
ALTER TABLE public.contact_journeys ADD CONSTRAINT contact_journeys_pkey PRIMARY KEY (id);
ALTER TABLE public.chat_histories ADD CONSTRAINT chat_histories_pkey PRIMARY KEY (id);
ALTER TABLE public.pipelines ADD CONSTRAINT pipelines_pkey PRIMARY KEY (id);
ALTER TABLE public.stages ADD CONSTRAINT stages_pkey PRIMARY KEY (id);
ALTER TABLE public.deals ADD CONSTRAINT deals_pkey PRIMARY KEY (id);
ALTER TABLE public.scheduled_actions ADD CONSTRAINT scheduled_actions_pkey PRIMARY KEY (id);
ALTER TABLE public.prompts ADD CONSTRAINT prompts_pkey PRIMARY KEY (id);
ALTER TABLE public.messages ADD CONSTRAINT messages_pkey PRIMARY KEY (id);
ALTER TABLE public.agent_pipelines ADD CONSTRAINT agent_pipelines_pkey PRIMARY KEY (id);
ALTER TABLE public.contact_data ADD CONSTRAINT contact_data_pkey PRIMARY KEY (id);
ALTER TABLE public.tags ADD CONSTRAINT tags_pkey PRIMARY KEY (id);
ALTER TABLE public.contact_tags ADD CONSTRAINT contact_tags_pkey PRIMARY KEY (contact_id, tag_id);
ALTER TABLE public.chat_assignments ADD CONSTRAINT chat_assignments_pkey PRIMARY KEY (id);

-- =============================================
-- FOREIGN KEYS
-- =============================================

ALTER TABLE public.agents ADD CONSTRAINT agents_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id);
ALTER TABLE public.integrations ADD CONSTRAINT integrations_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id);
ALTER TABLE public.contacts ADD CONSTRAINT contacts_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id);
ALTER TABLE public.sessions ADD CONSTRAINT sessions_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id);
ALTER TABLE public.sessions ADD CONSTRAINT sessions_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id);
ALTER TABLE public.sessions ADD CONSTRAINT sessions_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts (id);
ALTER TABLE public.sessions ADD CONSTRAINT sessions_integration_id_fkey FOREIGN KEY (integration_id) REFERENCES public.integrations (id);
ALTER TABLE public.chat_histories ADD CONSTRAINT chat_histories_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id);
ALTER TABLE public.chat_histories ADD CONSTRAINT chat_histories_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts (id);
ALTER TABLE public.chat_histories ADD CONSTRAINT chat_histories_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.sessions (id);
ALTER TABLE public.chat_histories ADD CONSTRAINT chat_histories_integration_id_fkey FOREIGN KEY (integration_id) REFERENCES public.integrations (id);
ALTER TABLE public.chat_histories ADD CONSTRAINT chat_histories_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id);
ALTER TABLE public.messages ADD CONSTRAINT messages_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id) ON DELETE CASCADE;
ALTER TABLE public.messages ADD CONSTRAINT messages_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts (id) ON DELETE CASCADE;
ALTER TABLE public.messages ADD CONSTRAINT messages_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.sessions (id) ON DELETE CASCADE;
ALTER TABLE public.messages ADD CONSTRAINT messages_integration_id_fkey FOREIGN KEY (integration_id) REFERENCES public.integrations (id) ON DELETE CASCADE;
ALTER TABLE public.messages ADD CONSTRAINT messages_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id) ON DELETE CASCADE;
ALTER TABLE public.agent_integrations ADD CONSTRAINT agent_integrations_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id) ON DELETE CASCADE;
ALTER TABLE public.agent_integrations ADD CONSTRAINT agent_integrations_integration_id_fkey FOREIGN KEY (integration_id) REFERENCES public.integrations (id);
ALTER TABLE public.agent_journeys ADD CONSTRAINT agent_journeys_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id) ON DELETE CASCADE;
ALTER TABLE public.agent_journey_steps ADD CONSTRAINT agent_journey_steps_journey_id_fkey FOREIGN KEY (journey_id) REFERENCES public.agent_journeys (id) ON DELETE CASCADE;
ALTER TABLE public.agent_journey_steps ADD CONSTRAINT agent_journey_steps_integration_id_fkey FOREIGN KEY (integration_id) REFERENCES public.integrations (id);
ALTER TABLE public.contact_journeys ADD CONSTRAINT contact_journeys_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts (id);
ALTER TABLE public.contact_journeys ADD CONSTRAINT contact_journeys_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id);
ALTER TABLE public.contact_journeys ADD CONSTRAINT contact_journeys_journey_id_fkey FOREIGN KEY (journey_id) REFERENCES public.agent_journeys (id);
ALTER TABLE public.scheduled_actions ADD CONSTRAINT scheduled_actions_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts (id);
ALTER TABLE public.scheduled_actions ADD CONSTRAINT scheduled_actions_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id);
ALTER TABLE public.scheduled_actions ADD CONSTRAINT scheduled_actions_journey_id_fkey FOREIGN KEY (journey_id) REFERENCES public.agent_journeys (id);
ALTER TABLE public.scheduled_actions ADD CONSTRAINT scheduled_actions_step_id_fkey FOREIGN KEY (step_id) REFERENCES public.agent_journey_steps (id);
ALTER TABLE public.scheduled_actions ADD CONSTRAINT scheduled_actions_integration_id_fkey FOREIGN KEY (integration_id) REFERENCES public.integrations (id);
ALTER TABLE public.scheduled_actions ADD CONSTRAINT scheduled_actions_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals (id);
ALTER TABLE public.scheduled_actions ADD CONSTRAINT scheduled_actions_contact_journey_id_fkey FOREIGN KEY (contact_journey_id) REFERENCES public.contact_journeys (id);
ALTER TABLE public.pipelines ADD CONSTRAINT pipelines_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id);
ALTER TABLE public.stages ADD CONSTRAINT stages_pipeline_id_fkey FOREIGN KEY (pipeline_id) REFERENCES public.pipelines (id) ON DELETE CASCADE;
ALTER TABLE public.deals ADD CONSTRAINT deals_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id);
ALTER TABLE public.deals ADD CONSTRAINT deals_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts (id);
ALTER TABLE public.deals ADD CONSTRAINT deals_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id);
ALTER TABLE public.deals ADD CONSTRAINT deals_pipeline_id_fkey FOREIGN KEY (pipeline_id) REFERENCES public.pipelines (id);
ALTER TABLE public.deals ADD CONSTRAINT deals_stage_id_fkey FOREIGN KEY (stage_id) REFERENCES public.stages (id);
ALTER TABLE public.prompts ADD CONSTRAINT prompts_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id);
ALTER TABLE public.prompts ADD CONSTRAINT prompts_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id);
ALTER TABLE public.agent_pipelines ADD CONSTRAINT agent_pipelines_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id) ON DELETE CASCADE;
ALTER TABLE public.agent_pipelines ADD CONSTRAINT agent_pipelines_pipeline_id_fkey FOREIGN KEY (pipeline_id) REFERENCES public.pipelines (id) ON DELETE CASCADE;
ALTER TABLE public.contact_data ADD CONSTRAINT contact_data_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts (id) ON DELETE CASCADE;
ALTER TABLE public.contact_data ADD CONSTRAINT contact_data_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES public.agents (id) ON DELETE CASCADE;
ALTER TABLE public.tags ADD CONSTRAINT tags_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id) ON DELETE CASCADE;
ALTER TABLE public.contact_tags ADD CONSTRAINT contact_tags_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts (id) ON DELETE CASCADE;
ALTER TABLE public.contact_tags ADD CONSTRAINT contact_tags_tag_id_fkey FOREIGN KEY (tag_id) REFERENCES public.tags (id) ON DELETE CASCADE;
ALTER TABLE public.chat_assignments ADD CONSTRAINT chat_assignments_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.businesses (id) ON DELETE CASCADE;
ALTER TABLE public.chat_assignments ADD CONSTRAINT chat_assignments_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.sessions (id) ON DELETE CASCADE;

-- =============================================
-- INDEXES
-- =============================================

-- Businesses
CREATE INDEX idx_agents_business ON public.agents USING btree (business_id);
CREATE INDEX idx_agents_status ON public.agents USING btree (status);

-- Integrations
CREATE INDEX idx_integrations_business ON public.integrations USING btree (business_id);
CREATE INDEX idx_integrations_hash ON public.integrations USING btree (hash);
CREATE UNIQUE INDEX integrations_hash_key ON public.integrations USING btree (hash);

-- Agent Integrations
CREATE UNIQUE INDEX agent_integrations_agent_id_integration_id_key ON public.agent_integrations USING btree (agent_id, integration_id);
CREATE INDEX idx_agent_integrations_agent ON public.agent_integrations USING btree (agent_id);
CREATE INDEX idx_agent_integrations_integration ON public.agent_integrations USING btree (integration_id);
CREATE UNIQUE INDEX idx_agent_integrations_one_any ON public.agent_integrations USING btree (integration_id);
CREATE INDEX idx_agent_integrations_trigger_type ON public.agent_integrations USING btree (integration_id, trigger_type);

-- Agent Journeys
CREATE INDEX idx_agent_journeys_agent ON public.agent_journeys USING btree (agent_id);
CREATE INDEX idx_agent_journeys_status ON public.agent_journeys USING btree (status);
CREATE INDEX idx_agent_journeys_trigger_type ON public.agent_journeys USING btree (trigger_type);

-- Agent Journey Steps
CREATE UNIQUE INDEX agent_journey_steps_journey_id_step_key ON public.agent_journey_steps USING btree (journey_id, step);
CREATE INDEX idx_journey_steps_day_time ON public.agent_journey_steps USING btree (journey_id, day, time);
CREATE INDEX idx_journey_steps_journey ON public.agent_journey_steps USING btree (journey_id, step);

-- Contacts
CREATE UNIQUE INDEX contacts_business_id_phone_key ON public.contacts USING btree (business_id, phone);
CREATE INDEX idx_contacts_business_phone ON public.contacts USING btree (business_id, phone);

-- Sessions
CREATE INDEX idx_sessions_agent ON public.sessions USING btree (agent_id);
CREATE INDEX idx_sessions_contact_active ON public.sessions USING btree (contact_id, status);

-- Contact Journeys
CREATE UNIQUE INDEX contact_journeys_contact_id_journey_id_agent_id_key ON public.contact_journeys USING btree (contact_id, journey_id, agent_id);
CREATE INDEX idx_contact_journeys_active ON public.contact_journeys USING btree (status);
CREATE INDEX idx_contact_journeys_agent ON public.contact_journeys USING btree (agent_id);
CREATE INDEX idx_contact_journeys_agent_active ON public.contact_journeys USING btree (agent_id, status);
CREATE INDEX idx_contact_journeys_contact ON public.contact_journeys USING btree (contact_id);
CREATE INDEX idx_contact_journeys_journey ON public.contact_journeys USING btree (journey_id);

-- Chat Histories
CREATE INDEX idx_chat_histories_contact_created ON public.chat_histories USING btree (contact_id, created_at);
CREATE INDEX idx_chat_histories_inbound_check ON public.chat_histories USING btree (contact_id, created_at);
CREATE INDEX idx_chat_histories_session ON public.chat_histories USING btree (session_id, created_at);

-- Messages
CREATE INDEX idx_messages_business_created ON public.messages USING btree (business_id, created_at);
CREATE INDEX idx_messages_contact_created ON public.messages USING btree (contact_id, created_at);
CREATE INDEX idx_messages_platform_id ON public.messages USING btree (platform_message_id);
CREATE INDEX idx_messages_session_created ON public.messages USING btree (session_id, created_at);
CREATE INDEX idx_messages_split_group ON public.messages USING btree (split_group_id);
CREATE INDEX idx_messages_type_direction ON public.messages USING btree (type, direction, created_at);
CREATE INDEX idx_messages_with_media ON public.messages USING btree (media_url, created_at);

-- Scheduled Actions
CREATE INDEX idx_scheduled_actions_contact ON public.scheduled_actions USING btree (contact_id);
CREATE INDEX idx_scheduled_actions_contact_journey ON public.scheduled_actions USING btree (contact_journey_id);
CREATE INDEX idx_scheduled_actions_failed ON public.scheduled_actions USING btree (status, retry_count, updated_at);
CREATE INDEX idx_scheduled_actions_processing ON public.scheduled_actions USING btree (status, updated_at);
CREATE INDEX idx_scheduled_actions_status_time ON public.scheduled_actions USING btree (status, scheduled_for);

-- Pipelines
CREATE INDEX idx_pipelines_business ON public.pipelines USING btree (business_id);

-- Stages
CREATE INDEX idx_stages_pipeline ON public.stages USING btree (pipeline_id, sort_order);
CREATE UNIQUE INDEX stages_pipeline_id_sort_order_key ON public.stages USING btree (pipeline_id, sort_order);

-- Deals
CREATE INDEX idx_deals_agent ON public.deals USING btree (agent_id);
CREATE INDEX idx_deals_business_status ON public.deals USING btree (business_id, status);
CREATE INDEX idx_deals_contact ON public.deals USING btree (contact_id);
CREATE INDEX idx_deals_stage ON public.deals USING btree (stage_id);

-- Prompts
CREATE INDEX idx_prompts_agent_type ON public.prompts USING btree (agent_id, type);

-- Agent Pipelines
CREATE INDEX idx_agent_pipelines_active ON public.agent_pipelines USING btree (agent_id, is_active);
CREATE INDEX idx_agent_pipelines_agent_id ON public.agent_pipelines USING btree (agent_id);
CREATE INDEX idx_agent_pipelines_default ON public.agent_pipelines USING btree (agent_id, is_default);
CREATE UNIQUE INDEX unique_agent_default_pipeline ON public.agent_pipelines USING btree (agent_id);
CREATE UNIQUE INDEX unique_agent_pipeline ON public.agent_pipelines USING btree (agent_id, pipeline_id);

-- Contact Data
CREATE INDEX idx_contact_data_agent_type ON public.contact_data USING btree (agent_id, data_type, created_at);
CREATE INDEX idx_contact_data_created ON public.contact_data USING btree (contact_id, created_at);
CREATE INDEX idx_contact_data_lookup ON public.contact_data USING btree (contact_id, agent_id, data_type);

-- Tags
CREATE INDEX idx_tags_business ON public.tags USING btree (business_id);
CREATE INDEX idx_tags_category ON public.tags USING btree (business_id, category);
CREATE INDEX idx_tags_slug ON public.tags USING btree (business_id, slug);
CREATE UNIQUE INDEX unique_tag_per_business ON public.tags USING btree (business_id, slug);

-- Contact Tags
CREATE INDEX idx_contact_tags_contact ON public.contact_tags USING btree (contact_id);
CREATE INDEX idx_contact_tags_tag ON public.contact_tags USING btree (tag_id);

-- Chat Assignments
CREATE INDEX idx_chat_assignments_business ON public.chat_assignments USING btree (business_id);
CREATE INDEX idx_chat_assignments_recipient ON public.chat_assignments USING btree (recipient_type, recipient_id);
CREATE INDEX idx_chat_assignments_session ON public.chat_assignments USING btree (session_id);
CREATE INDEX idx_chat_assignments_transferred ON public.chat_assignments USING btree (transferred_at);

-- =============================================
-- CHECK CONSTRAINTS
-- =============================================

ALTER TABLE public.messages ADD CONSTRAINT messages_direction_check
  CHECK (direction = ANY (ARRAY['incoming'::text, 'outgoing'::text]));

ALTER TABLE public.chat_assignments ADD CONSTRAINT chat_assignments_recipient_type_check
  CHECK (recipient_type = ANY (ARRAY['agent'::text, 'user'::text]));

ALTER TABLE public.chat_assignments ADD CONSTRAINT chat_assignments_sender_type_check
  CHECK (sender_type = ANY (ARRAY['agent'::text, 'user'::text]));

-- =============================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================

-- Enable RLS on messages table
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- Enable RLS on chat_assignments table
ALTER TABLE public.chat_assignments ENABLE ROW LEVEL SECURITY;

-- =============================================
-- END OF SCHEMA
-- =============================================
