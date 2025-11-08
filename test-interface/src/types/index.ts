export interface Business {
  id: string;
  name: string;
  status: string;
}

export interface Agent {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  status: string;
}

export interface Contact {
  id: string;
  business_id: string;
  phone: string;
  name: string | null;
  email: string | null;
  status: string;
  metadata: any;
}

export interface Session {
  id: string;
  business_id: string;
  contact_id: string;
  agent_id: string;
  integration_id: string;
  status: string;
  started_at: string;
  ended_at: string | null;
}

export interface Message {
  id: string;
  session_id: string;
  business_id: string;
  contact_id: string;
  agent_id: string;
  integration_id: string;
  direction: 'incoming' | 'outgoing';
  type: string;
  content: string | null;
  created_at: string;
}

export interface Pipeline {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
}

export interface Stage {
  id: string;
  pipeline_id: string;
  name: string;
  sort_order: number;
}

export interface Deal {
  id: string;
  business_id: string;
  contact_id: string;
  agent_id: string | null;
  pipeline_id: string;
  stage_id: string;
  status: 'open' | 'won' | 'lost';
  qualification_status: 'pending' | 'qualified' | 'disqualified';
  qualification_summary: string | null;
  created_at: string;
  updated_at: string;
  metadata: any;
}

export interface Integration {
  id: string;
  business_id: string;
  provider_type: string;
  service: string;
  name: string | null;
  status: string;
}
