export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5";
  };
  public: {
    Tables: {
      agent_integrations: {
        Row: {
          agent_id: string;
          created_at: string | null;
          id: string;
          integration_id: string;
          trigger_keywords: string[] | null;
          trigger_type: string;
        };
        Insert: {
          agent_id: string;
          created_at?: string | null;
          id?: string;
          integration_id: string;
          trigger_keywords?: string[] | null;
          trigger_type?: string;
        };
        Update: {
          agent_id?: string;
          created_at?: string | null;
          id?: string;
          integration_id?: string;
          trigger_keywords?: string[] | null;
          trigger_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "agent_integrations_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "agent_integrations_integration_id_fkey";
            columns: ["integration_id"];
            isOneToOne: false;
            referencedRelation: "integrations";
            referencedColumns: ["id"];
          },
        ];
      };
      agent_journey_steps: {
        Row: {
          action_config: Json;
          action_type: string;
          created_at: string | null;
          day: number;
          id: string;
          integration_id: string | null;
          journey_id: string;
          step: number;
          time: string;
          timezone: string | null;
        };
        Insert: {
          action_config: Json;
          action_type?: string;
          created_at?: string | null;
          day?: number;
          id?: string;
          integration_id?: string | null;
          journey_id: string;
          step: number;
          time?: string;
          timezone?: string | null;
        };
        Update: {
          action_config?: Json;
          action_type?: string;
          created_at?: string | null;
          day?: number;
          id?: string;
          integration_id?: string | null;
          journey_id?: string;
          step?: number;
          time?: string;
          timezone?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "agent_journey_steps_integration_id_fkey";
            columns: ["integration_id"];
            isOneToOne: false;
            referencedRelation: "integrations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "agent_journey_steps_journey_id_fkey";
            columns: ["journey_id"];
            isOneToOne: false;
            referencedRelation: "agent_journeys";
            referencedColumns: ["id"];
          },
        ];
      };
      agent_journeys: {
        Row: {
          agent_id: string;
          behavior_config: Json | null;
          created_at: string | null;
          description: string | null;
          id: string;
          name: string;
          status: string | null;
          trigger_config: Json | null;
          trigger_type: string;
          updated_at: string | null;
        };
        Insert: {
          agent_id: string;
          behavior_config?: Json | null;
          created_at?: string | null;
          description?: string | null;
          id?: string;
          name: string;
          status?: string | null;
          trigger_config?: Json | null;
          trigger_type?: string;
          updated_at?: string | null;
        };
        Update: {
          agent_id?: string;
          behavior_config?: Json | null;
          created_at?: string | null;
          description?: string | null;
          id?: string;
          name?: string;
          status?: string | null;
          trigger_config?: Json | null;
          trigger_type?: string;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "agent_journeys_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
        ];
      };
      agent_pipelines: {
        Row: {
          agent_id: string;
          created_at: string | null;
          id: string;
          is_active: boolean | null;
          is_default: boolean | null;
          pipeline_id: string;
          updated_at: string | null;
        };
        Insert: {
          agent_id: string;
          created_at?: string | null;
          id?: string;
          is_active?: boolean | null;
          is_default?: boolean | null;
          pipeline_id: string;
          updated_at?: string | null;
        };
        Update: {
          agent_id?: string;
          created_at?: string | null;
          id?: string;
          is_active?: boolean | null;
          is_default?: boolean | null;
          pipeline_id?: string;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "agent_pipelines_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "agent_pipelines_pipeline_id_fkey";
            columns: ["pipeline_id"];
            isOneToOne: false;
            referencedRelation: "pipelines";
            referencedColumns: ["id"];
          },
        ];
      };
      agents: {
        Row: {
          buffer_time: number | null;
          business_id: string;
          created_at: string;
          description: string | null;
          id: string;
          message_delay: number | null;
          message_style: string | null;
          name: string;
          session_timeout_minutes: number | null;
          status: string;
          updated_at: string;
          voice_enabled: boolean | null;
          voice_id: string | null;
          voice_settings: Json | null;
        };
        Insert: {
          buffer_time?: number | null;
          business_id: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          message_delay?: number | null;
          message_style?: string | null;
          name: string;
          session_timeout_minutes?: number | null;
          status?: string;
          updated_at?: string;
          voice_enabled?: boolean | null;
          voice_id?: string | null;
          voice_settings?: Json | null;
        };
        Update: {
          buffer_time?: number | null;
          business_id?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
          message_delay?: number | null;
          message_style?: string | null;
          name?: string;
          session_timeout_minutes?: number | null;
          status?: string;
          updated_at?: string;
          voice_enabled?: boolean | null;
          voice_id?: string | null;
          voice_settings?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "agents_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      businesses: {
        Row: {
          created_at: string;
          id: string;
          max_agents: number | null;
          max_contacts: number | null;
          name: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          max_agents?: number | null;
          max_contacts?: number | null;
          name: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          max_agents?: number | null;
          max_contacts?: number | null;
          name?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      chat_assignments: {
        Row: {
          business_id: string;
          context_summary: string | null;
          id: string;
          recipient_id: string;
          recipient_type: string;
          sender_id: string | null;
          sender_type: string | null;
          session_id: string;
          transfer_reason: string | null;
          transferred_at: string;
        };
        Insert: {
          business_id: string;
          context_summary?: string | null;
          id?: string;
          recipient_id: string;
          recipient_type: string;
          sender_id?: string | null;
          sender_type?: string | null;
          session_id: string;
          transfer_reason?: string | null;
          transferred_at?: string;
        };
        Update: {
          business_id?: string;
          context_summary?: string | null;
          id?: string;
          recipient_id?: string;
          recipient_type?: string;
          sender_id?: string | null;
          sender_type?: string | null;
          session_id?: string;
          transfer_reason?: string | null;
          transferred_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_assignments_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_assignments_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_histories: {
        Row: {
          agent_id: string | null;
          business_id: string | null;
          contact_id: string | null;
          created_at: string;
          direction: string | null;
          id: number;
          integration_id: string | null;
          message: Json | null;
          session_id: string;
        };
        Insert: {
          agent_id?: string | null;
          business_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          direction?: string | null;
          id?: number;
          integration_id?: string | null;
          message?: Json | null;
          session_id: string;
        };
        Update: {
          agent_id?: string | null;
          business_id?: string | null;
          contact_id?: string | null;
          created_at?: string;
          direction?: string | null;
          id?: number;
          integration_id?: string | null;
          message?: Json | null;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_histories_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_histories_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_histories_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_histories_integration_id_fkey";
            columns: ["integration_id"];
            isOneToOne: false;
            referencedRelation: "integrations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_histories_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      checkpoint_blobs: {
        Row: {
          blob: string | null;
          channel: string;
          checkpoint_ns: string;
          thread_id: string;
          type: string;
          version: string;
        };
        Insert: {
          blob?: string | null;
          channel: string;
          checkpoint_ns?: string;
          thread_id: string;
          type: string;
          version: string;
        };
        Update: {
          blob?: string | null;
          channel?: string;
          checkpoint_ns?: string;
          thread_id?: string;
          type?: string;
          version?: string;
        };
        Relationships: [];
      };
      checkpoint_migrations: {
        Row: {
          v: number;
        };
        Insert: {
          v: number;
        };
        Update: {
          v?: number;
        };
        Relationships: [];
      };
      checkpoint_writes: {
        Row: {
          blob: string;
          channel: string;
          checkpoint_id: string;
          checkpoint_ns: string;
          idx: number;
          task_id: string;
          thread_id: string;
          type: string | null;
        };
        Insert: {
          blob: string;
          channel: string;
          checkpoint_id: string;
          checkpoint_ns?: string;
          idx: number;
          task_id: string;
          thread_id: string;
          type?: string | null;
        };
        Update: {
          blob?: string;
          channel?: string;
          checkpoint_id?: string;
          checkpoint_ns?: string;
          idx?: number;
          task_id?: string;
          thread_id?: string;
          type?: string | null;
        };
        Relationships: [];
      };
      checkpoints: {
        Row: {
          checkpoint: Json;
          checkpoint_id: string;
          checkpoint_ns: string;
          metadata: Json;
          parent_checkpoint_id: string | null;
          thread_id: string;
          type: string | null;
        };
        Insert: {
          checkpoint: Json;
          checkpoint_id: string;
          checkpoint_ns?: string;
          metadata?: Json;
          parent_checkpoint_id?: string | null;
          thread_id: string;
          type?: string | null;
        };
        Update: {
          checkpoint?: Json;
          checkpoint_id?: string;
          checkpoint_ns?: string;
          metadata?: Json;
          parent_checkpoint_id?: string | null;
          thread_id?: string;
          type?: string | null;
        };
        Relationships: [];
      };
      contact_data: {
        Row: {
          agent_id: string;
          contact_id: string;
          created_at: string | null;
          data: Json;
          data_type: string;
          id: string;
        };
        Insert: {
          agent_id: string;
          contact_id: string;
          created_at?: string | null;
          data: Json;
          data_type: string;
          id?: string;
        };
        Update: {
          agent_id?: string;
          contact_id?: string;
          created_at?: string | null;
          data?: Json;
          data_type?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contact_data_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_data_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
        ];
      };
      contact_journeys: {
        Row: {
          agent_id: string;
          cancelled_at: string | null;
          completed_at: string | null;
          contact_id: string;
          created_at: string;
          current_step: number | null;
          id: string;
          journey_id: string;
          metadata: Json | null;
          paused_at: string | null;
          scheduled_start_date: string | null;
          started_at: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          agent_id: string;
          cancelled_at?: string | null;
          completed_at?: string | null;
          contact_id: string;
          created_at?: string;
          current_step?: number | null;
          id?: string;
          journey_id: string;
          metadata?: Json | null;
          paused_at?: string | null;
          scheduled_start_date?: string | null;
          started_at?: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          agent_id?: string;
          cancelled_at?: string | null;
          completed_at?: string | null;
          contact_id?: string;
          created_at?: string;
          current_step?: number | null;
          id?: string;
          journey_id?: string;
          metadata?: Json | null;
          paused_at?: string | null;
          scheduled_start_date?: string | null;
          started_at?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contact_journeys_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_journeys_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_journeys_journey_id_fkey";
            columns: ["journey_id"];
            isOneToOne: false;
            referencedRelation: "agent_journeys";
            referencedColumns: ["id"];
          },
        ];
      };
      contact_tags: {
        Row: {
          added_at: string | null;
          added_by: string | null;
          contact_id: string;
          tag_id: string;
        };
        Insert: {
          added_at?: string | null;
          added_by?: string | null;
          contact_id: string;
          tag_id: string;
        };
        Update: {
          added_at?: string | null;
          added_by?: string | null;
          contact_id?: string;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contact_tags_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "contacts_by_tag";
            referencedColumns: ["tag_id"];
          },
          {
            foreignKeyName: "contact_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      contacts: {
        Row: {
          business_id: string;
          created_at: string;
          email: string | null;
          id: string;
          instagram: string | null;
          metadata: Json | null;
          name: string | null;
          phone: string;
          status: string | null;
          updated_at: string;
        };
        Insert: {
          business_id: string;
          created_at?: string;
          email?: string | null;
          id?: string;
          instagram?: string | null;
          metadata?: Json | null;
          name?: string | null;
          phone: string;
          status?: string | null;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          email?: string | null;
          id?: string;
          instagram?: string | null;
          metadata?: Json | null;
          name?: string | null;
          phone?: string;
          status?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contacts_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      deals: {
        Row: {
          agent_id: string | null;
          business_id: string;
          contact_id: string;
          created_at: string;
          id: string;
          last_activity_at: string | null;
          metadata: Json | null;
          pipeline_id: string;
          qualification_status: string | null;
          qualification_summary: string | null;
          stage_id: string;
          status: string | null;
          updated_at: string;
        };
        Insert: {
          agent_id?: string | null;
          business_id: string;
          contact_id: string;
          created_at?: string;
          id?: string;
          last_activity_at?: string | null;
          metadata?: Json | null;
          pipeline_id: string;
          qualification_status?: string | null;
          qualification_summary?: string | null;
          stage_id: string;
          status?: string | null;
          updated_at?: string;
        };
        Update: {
          agent_id?: string | null;
          business_id?: string;
          contact_id?: string;
          created_at?: string;
          id?: string;
          last_activity_at?: string | null;
          metadata?: Json | null;
          pipeline_id?: string;
          qualification_status?: string | null;
          qualification_summary?: string | null;
          stage_id?: string;
          status?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deals_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deals_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deals_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deals_pipeline_id_fkey";
            columns: ["pipeline_id"];
            isOneToOne: false;
            referencedRelation: "pipelines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "deals_stage_id_fkey";
            columns: ["stage_id"];
            isOneToOne: false;
            referencedRelation: "stages";
            referencedColumns: ["id"];
          },
        ];
      };
      integrations: {
        Row: {
          business_id: string;
          created_at: string;
          credentials: Json;
          hash: string | null;
          id: string;
          name: string | null;
          provider_type: string;
          service: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          business_id: string;
          created_at?: string;
          credentials: Json;
          hash?: string | null;
          id?: string;
          name?: string | null;
          provider_type: string;
          service: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          credentials?: Json;
          hash?: string | null;
          id?: string;
          name?: string | null;
          provider_type?: string;
          service?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "integrations_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: {
          agent_id: string;
          audio_generated: boolean | null;
          business_id: string;
          contact_id: string;
          content: string | null;
          created_at: string | null;
          direction: string;
          id: string;
          integration_id: string;
          is_split: boolean | null;
          media_size: number | null;
          media_type: string | null;
          media_url: string | null;
          metadata: Json | null;
          original_content: string | null;
          platform: string | null;
          platform_message_id: string | null;
          session_id: string;
          split_group_id: string | null;
          split_index: number | null;
          total_parts: number | null;
          type: string;
          was_analyzed: boolean | null;
          was_transcribed: boolean | null;
        };
        Insert: {
          agent_id: string;
          audio_generated?: boolean | null;
          business_id: string;
          contact_id: string;
          content?: string | null;
          created_at?: string | null;
          direction: string;
          id?: string;
          integration_id: string;
          is_split?: boolean | null;
          media_size?: number | null;
          media_type?: string | null;
          media_url?: string | null;
          metadata?: Json | null;
          original_content?: string | null;
          platform?: string | null;
          platform_message_id?: string | null;
          session_id: string;
          split_group_id?: string | null;
          split_index?: number | null;
          total_parts?: number | null;
          type: string;
          was_analyzed?: boolean | null;
          was_transcribed?: boolean | null;
        };
        Update: {
          agent_id?: string;
          audio_generated?: boolean | null;
          business_id?: string;
          contact_id?: string;
          content?: string | null;
          created_at?: string | null;
          direction?: string;
          id?: string;
          integration_id?: string;
          is_split?: boolean | null;
          media_size?: number | null;
          media_type?: string | null;
          media_url?: string | null;
          metadata?: Json | null;
          original_content?: string | null;
          platform?: string | null;
          platform_message_id?: string | null;
          session_id?: string;
          split_group_id?: string | null;
          split_index?: number | null;
          total_parts?: number | null;
          type?: string;
          was_analyzed?: boolean | null;
          was_transcribed?: boolean | null;
        };
        Relationships: [
          {
            foreignKeyName: "messages_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_integration_id_fkey";
            columns: ["integration_id"];
            isOneToOne: false;
            referencedRelation: "integrations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      pipelines: {
        Row: {
          business_id: string;
          created_at: string | null;
          description: string | null;
          id: string;
          name: string;
        };
        Insert: {
          business_id: string;
          created_at?: string | null;
          description?: string | null;
          id?: string;
          name: string;
        };
        Update: {
          business_id?: string;
          created_at?: string | null;
          description?: string | null;
          id?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pipelines_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      prompts: {
        Row: {
          agent_id: string | null;
          business_id: string | null;
          content: string;
          created_at: string | null;
          description: string | null;
          enabled_tools: string[] | null;
          frequency_penalty: number | null;
          id: string;
          last_used_at: string | null;
          max_tokens: number | null;
          memory_type: string | null;
          memory_window: number | null;
          model: string | null;
          model_fallback: string | null;
          name: string;
          output_format: Json | null;
          presence_penalty: number | null;
          prompt_version: number | null;
          provider: string | null;
          provider_fallback: string | null;
          status: string | null;
          tags: string[] | null;
          temperature: number | null;
          top_p: number | null;
          type: string;
          updated_at: string | null;
        };
        Insert: {
          agent_id?: string | null;
          business_id?: string | null;
          content: string;
          created_at?: string | null;
          description?: string | null;
          enabled_tools?: string[] | null;
          frequency_penalty?: number | null;
          id?: string;
          last_used_at?: string | null;
          max_tokens?: number | null;
          memory_type?: string | null;
          memory_window?: number | null;
          model?: string | null;
          model_fallback?: string | null;
          name: string;
          output_format?: Json | null;
          presence_penalty?: number | null;
          prompt_version?: number | null;
          provider?: string | null;
          provider_fallback?: string | null;
          status?: string | null;
          tags?: string[] | null;
          temperature?: number | null;
          top_p?: number | null;
          type: string;
          updated_at?: string | null;
        };
        Update: {
          agent_id?: string | null;
          business_id?: string | null;
          content?: string;
          created_at?: string | null;
          description?: string | null;
          enabled_tools?: string[] | null;
          frequency_penalty?: number | null;
          id?: string;
          last_used_at?: string | null;
          max_tokens?: number | null;
          memory_type?: string | null;
          memory_window?: number | null;
          model?: string | null;
          model_fallback?: string | null;
          name?: string;
          output_format?: Json | null;
          presence_penalty?: number | null;
          prompt_version?: number | null;
          provider?: string | null;
          provider_fallback?: string | null;
          status?: string | null;
          tags?: string[] | null;
          temperature?: number | null;
          top_p?: number | null;
          type?: string;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "prompts_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prompts_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      scheduled_actions: {
        Row: {
          action_config: Json;
          action_type: string;
          agent_id: string;
          contact_id: string;
          contact_journey_id: string | null;
          created_at: string;
          deal_id: string | null;
          error_message: string | null;
          id: string;
          integration_id: string;
          journey_id: string | null;
          retry_count: number | null;
          scheduled_for: string;
          sent_at: string | null;
          status: string;
          step_id: string;
          type: string;
          updated_at: string;
        };
        Insert: {
          action_config: Json;
          action_type: string;
          agent_id: string;
          contact_id: string;
          contact_journey_id?: string | null;
          created_at?: string;
          deal_id?: string | null;
          error_message?: string | null;
          id?: string;
          integration_id: string;
          journey_id?: string | null;
          retry_count?: number | null;
          scheduled_for: string;
          sent_at?: string | null;
          status?: string;
          step_id: string;
          type?: string;
          updated_at?: string;
        };
        Update: {
          action_config?: Json;
          action_type?: string;
          agent_id?: string;
          contact_id?: string;
          contact_journey_id?: string | null;
          created_at?: string;
          deal_id?: string | null;
          error_message?: string | null;
          id?: string;
          integration_id?: string;
          journey_id?: string | null;
          retry_count?: number | null;
          scheduled_for?: string;
          sent_at?: string | null;
          status?: string;
          step_id?: string;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "scheduled_actions_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scheduled_actions_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scheduled_actions_contact_journey_id_fkey";
            columns: ["contact_journey_id"];
            isOneToOne: false;
            referencedRelation: "contact_journeys";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scheduled_actions_deal_id_fkey";
            columns: ["deal_id"];
            isOneToOne: false;
            referencedRelation: "deals";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scheduled_actions_integration_id_fkey";
            columns: ["integration_id"];
            isOneToOne: false;
            referencedRelation: "integrations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scheduled_actions_journey_id_fkey";
            columns: ["journey_id"];
            isOneToOne: false;
            referencedRelation: "agent_journeys";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scheduled_actions_step_id_fkey";
            columns: ["step_id"];
            isOneToOne: false;
            referencedRelation: "agent_journey_steps";
            referencedColumns: ["id"];
          },
        ];
      };
      sessions: {
        Row: {
          agent_id: string;
          business_id: string;
          contact_id: string;
          ended_at: string | null;
          id: string;
          integration_id: string;
          metadata: Json | null;
          started_at: string | null;
          status: string | null;
        };
        Insert: {
          agent_id: string;
          business_id: string;
          contact_id: string;
          ended_at?: string | null;
          id?: string;
          integration_id: string;
          metadata?: Json | null;
          started_at?: string | null;
          status?: string | null;
        };
        Update: {
          agent_id?: string;
          business_id?: string;
          contact_id?: string;
          ended_at?: string | null;
          id?: string;
          integration_id?: string;
          metadata?: Json | null;
          started_at?: string | null;
          status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sessions_agent_id_fkey";
            columns: ["agent_id"];
            isOneToOne: false;
            referencedRelation: "agents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessions_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessions_integration_id_fkey";
            columns: ["integration_id"];
            isOneToOne: false;
            referencedRelation: "integrations";
            referencedColumns: ["id"];
          },
        ];
      };
      stages: {
        Row: {
          created_at: string | null;
          id: string;
          name: string;
          pipeline_id: string;
          sort_order: number;
        };
        Insert: {
          created_at?: string | null;
          id?: string;
          name: string;
          pipeline_id: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string | null;
          id?: string;
          name?: string;
          pipeline_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "stages_pipeline_id_fkey";
            columns: ["pipeline_id"];
            isOneToOne: false;
            referencedRelation: "pipelines";
            referencedColumns: ["id"];
          },
        ];
      };
      tags: {
        Row: {
          business_id: string;
          category: string | null;
          color: string | null;
          created_at: string | null;
          description: string | null;
          id: string;
          name: string;
          slug: string;
          updated_at: string | null;
        };
        Insert: {
          business_id: string;
          category?: string | null;
          color?: string | null;
          created_at?: string | null;
          description?: string | null;
          id?: string;
          name: string;
          slug: string;
          updated_at?: string | null;
        };
        Update: {
          business_id?: string;
          category?: string | null;
          color?: string | null;
          created_at?: string | null;
          description?: string | null;
          id?: string;
          name?: string;
          slug?: string;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tags_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      contacts_by_tag: {
        Row: {
          business_id: string | null;
          category: string | null;
          color: string | null;
          contact_count: number | null;
          percentage: number | null;
          tag_id: string | null;
          tag_name: string | null;
          tag_slug: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tags_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      auto_tag_contacts: { Args: never; Returns: number };
      find_contacts_with_all_tags: {
        Args: {
          required_count: number;
          result_limit?: number;
          tag_ids: string[];
        };
        Returns: {
          contact_id: string;
        }[];
      };
      get_current_assignment: {
        Args: { p_session_id: string };
        Returns: {
          recipient_id: string;
          recipient_type: string;
        }[];
      };
      migrate_tags_from_metadata: {
        Args: never;
        Returns: {
          migrated_associations: number;
          migrated_contacts: number;
          migrated_tags: number;
        }[];
      };
      unaccent: { Args: { "": string }; Returns: string };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema =
  DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof (
      & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
        "Tables"
      ]
      & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
        "Views"
      ]
    )
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
} ? (
    & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
      "Tables"
    ]
    & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
      "Views"
    ]
  )[TableName] extends {
    Row: infer R;
  } ? R
  : never
  : DefaultSchemaTableNameOrOptions extends keyof (
    & DefaultSchema["Tables"]
    & DefaultSchema["Views"]
  ) ? (
      & DefaultSchema["Tables"]
      & DefaultSchema["Views"]
    )[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R;
    } ? R
    : never
  : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
      "Tables"
    ]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
    "Tables"
  ][TableName] extends {
    Insert: infer I;
  } ? I
  : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I;
    } ? I
    : never
  : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
      "Tables"
    ]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
    "Tables"
  ][TableName] extends {
    Update: infer U;
  } ? U
  : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U;
    } ? U
    : never
  : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]][
      "Enums"
    ]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][
    EnumName
  ]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[
      PublicCompositeTypeNameOrOptions["schema"]
    ]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]][
    "CompositeTypes"
  ][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
