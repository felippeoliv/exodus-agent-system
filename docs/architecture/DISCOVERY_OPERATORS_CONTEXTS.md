# Discovery: Operadores, Equipes e Contextos

> **Status**: Em exploração
> **Data**: 2024-11-30
> **Objetivo**: Mapear como o Exodus vai suportar diferentes contextos de negócio, operadores humanos e tipos de agentes.

---

## 1. O Problema Central

O Exodus não é "um chatbot de vendas". É uma **plataforma de agentes** que pode operar em qualquer contexto:

- Hospital: Pacientes, agendamentos, triagem, pós-consulta
- E-commerce: Pré-venda, pedidos, entregas, trocas
- SaaS B2B: SDR, Closer, Onboarding, CS, Suporte
- Serviços: Agendamentos, orçamentos, manutenção

Cada contexto tem:
- Diferentes **tipos de "casos"** (deal, ticket, appointment, etc.)
- Diferentes **responsáveis** (comercial, suporte, CS, etc.)
- Diferentes **tools** que o agent precisa

---

## 2. Camadas do Sistema

```
Business (empresa cliente)
  └── Teams (equipes: comercial, suporte, CS)
        └── Operators (humanos da equipe)
              └── Agents (IAs configuradas)
                    └── Contacts (leads/clientes)
                          ├── Sessions (conversas)
                          ├── Deals (oportunidades - vendas)
                          ├── [Tickets] (chamados - suporte) *futuro
                          ├── [Appointments] (agendamentos) *futuro
                          └── Contact_memory (memória de longo prazo)
```

---

## 3. O Que Existe Hoje

### Tabelas Atuais
- `businesses` - Multi-tenant
- `agents` - IAs configuráveis
- `contacts` - Leads/clientes
- `sessions` - Conversas ativas
- `deals` - Oportunidades comerciais (pipeline/stages)
- `contact_memory` - Memória de longo prazo com scope (business/agent) ✅ **IMPLEMENTADO**
- `chat_assignments` - Log de transferências (já prevê `user` como recipient)

### O Que Falta
- `users` - Operadores humanos
- `teams` - Equipes
- `agents.type` - Categorização do agent
- Tabelas específicas por contexto (tickets, appointments, etc.) - **sob demanda**

---

## 4. Modelo Proposto

### 4.1 Usuários e Equipes

```sql
-- Usuários (integra com Supabase Auth)
users (
  id uuid PRIMARY KEY,
  email text UNIQUE,        -- Supabase Auth
  name text,
  avatar_url text,
  status text DEFAULT 'active',
  created_at timestamptz,
  updated_at timestamptz
)

-- Um usuário pode ter acesso a múltiplos businesses
user_businesses (
  user_id uuid REFERENCES users(id),
  business_id uuid REFERENCES businesses(id),
  role text CHECK (role IN ('owner', 'admin', 'operator', 'viewer')),
  created_at timestamptz,
  PRIMARY KEY (user_id, business_id)
)

-- Equipes dentro de um business
teams (
  id uuid PRIMARY KEY,
  business_id uuid REFERENCES businesses(id),
  name text,                -- 'Comercial', 'Suporte N1', 'CS'
  description text,
  created_at timestamptz
)

-- Membros das equipes
team_members (
  team_id uuid REFERENCES teams(id),
  user_id uuid REFERENCES users(id),
  role text DEFAULT 'member' CHECK (role IN ('leader', 'member')),
  created_at timestamptz,
  PRIMARY KEY (team_id, user_id)
)
```

### 4.2 Agent Types e Tools

```sql
-- Adicionar type ao agent
ALTER TABLE agents ADD COLUMN type text DEFAULT 'general';
-- Valores: 'sales', 'support', 'cs', 'scheduling', 'general', ...
```

**Tools por Type (conceitual)**:

| Agent Type | Tools Disponíveis |
|------------|-------------------|
| `sales` | deal_*, qualification_*, move_deal_*, pipeline_* |
| `support` | ticket_* (futuro), escalate_*, resolve_* |
| `cs` | nps_*, health_check_*, save_memory, churn_* |
| `scheduling` | appointment_* (futuro), calendar_*, confirm_* |
| `general` | Básicas (send_message, save_memory, add_tag) |

**Questão em aberto**: Como configurar tools por agent?
- Opção A: Baseado em `agent.type` (automático)
- Opção B: Lista explícita em `prompts.enabled_tools` (já existe)
- Opção C: Híbrido - type define base, enabled_tools adiciona/remove
- Opção D: Integrações externas (DocuSign, Calendly, etc.) como tools dinâmicas

### 4.3 Responsabilidade sobre Contacts/Deals

```sql
-- Adicionar responsáveis em deals
ALTER TABLE deals ADD COLUMN operator_id uuid REFERENCES users(id);
ALTER TABLE deals ADD COLUMN team_id uuid REFERENCES teams(id);
ALTER TABLE deals ADD COLUMN value numeric;
ALTER TABLE deals ADD COLUMN expected_close_date date;

-- Adicionar responsável geral no contact (ex: CS owner)
ALTER TABLE contacts ADD COLUMN assigned_operator_id uuid REFERENCES users(id);
ALTER TABLE contacts ADD COLUMN assigned_team_id uuid REFERENCES teams(id);
ALTER TABLE contacts ADD COLUMN lifecycle_stage text DEFAULT 'lead';
-- Valores: 'lead', 'qualified', 'customer', 'churned'
```

### 4.4 Sistema de Memória (contact_memory) ✅ IMPLEMENTADO

A tabela `contact_memory` substitui `contact_data` com suporte nativo a scope:

```sql
-- Já implementado na migration 20251213000000
CREATE TABLE contact_memory (
  id UUID PRIMARY KEY,
  contact_id UUID REFERENCES contacts(id),
  business_id UUID REFERENCES businesses(id),
  agent_id UUID REFERENCES agents(id),  -- NULL se scope='business'

  scope TEXT CHECK (scope IN ('business', 'agent')),
  key TEXT,           -- ex: 'tipo_negocio', 'dor_principal'
  value JSONB,        -- valor flexível
  source TEXT,        -- quem salvou
  confidence FLOAT,   -- 0.0-1.0
  expires_at TIMESTAMPTZ,  -- TTL opcional

  UNIQUE (contact_id, scope, agent_id, key)
);
```

**Scopes:**
- `business` (agent_id=NULL) → Compartilhado entre todos os agents
- `agent` (agent_id obrigatório) → Só o agent específico vê

**Tool:** `save_memory` com parâmetros `key`, `value`, `scope`

---

## 5. Contextos Específicos (Sob Demanda)

### 5.1 Deals (já existe)
Para vendas. Pipeline, stages, qualification.

### 5.2 Tickets (futuro)
Para suporte. Criar quando necessário:
```sql
tickets (
  id uuid PRIMARY KEY,
  business_id uuid,
  contact_id uuid,
  agent_id uuid,
  operator_id uuid,
  team_id uuid,

  subject text,
  category text,
  priority text,
  status text,          -- open, pending, resolved, closed

  sla_deadline timestamptz,
  first_response_at timestamptz,
  resolved_at timestamptz,

  metadata jsonb,
  created_at timestamptz
)
```

### 5.3 Appointments (futuro)
Para agendamentos:
```sql
appointments (
  id uuid PRIMARY KEY,
  business_id uuid,
  contact_id uuid,
  agent_id uuid,
  operator_id uuid,

  scheduled_at timestamptz,
  duration_minutes int,
  location text,
  type text,            -- 'consultation', 'demo', 'maintenance'

  status text,          -- scheduled, confirmed, completed, no_show, cancelled
  confirmation_sent_at timestamptz,
  reminder_sent_at timestamptz,

  metadata jsonb,
  created_at timestamptz
)
```

### 5.4 NPS/Surveys (via contact_memory)
Não precisa de tabela própria. Usar `contact_memory`:
```typescript
// Via tool save_memory
{
  "key": "nps_score",
  "value": {
    "score": 9,
    "feedback": "Muito bom o atendimento",
    "survey_id": "xyz",
    "collected_at": "2025-01-15"
  },
  "scope": "business"  // Compartilhado entre agents
}
```

Analytics via view:
```sql
CREATE VIEW nps_analytics AS
SELECT
  cm.contact_id,
  (cm.value->>'score')::int as score,
  cm.value->>'feedback' as feedback,
  cm.created_at
FROM contact_memory cm
WHERE cm.key = 'nps_score';
```

---

## 6. Sessões e Handoff Humano

### 6.1 Status de Sessão
```sql
-- Adicionar status 'paused' para handoff
-- sessions.status: 'active', 'paused', 'ended'
```

Quando `status = 'paused'`:
- Agent IA não processa mensagens
- Operador humano assume
- UI mostra na fila do operador

### 6.2 Sessão Nunca Expira
```sql
-- agents.session_timeout_minutes = NULL ou 0 significa nunca expira
-- Ajustar session-timeout-cron para respeitar isso
```

### 6.3 Thread do LangGraph
Ao transferir entre agents:
- Thread ID = `{session_id}_{agent_id}`
- Cada agent tem sua própria memória de curto prazo (checkpointer)
- Memória de longo prazo compartilhada via `contact_memory` (scope=business)
- Contexto carregado via `loadContactContext` (messages, memory, deal)

---

## 7. Integrações Externas (Tools Dinâmicas)

**Questão**: Como integrar ferramentas externas (DocuSign, Calendly, Stripe, etc.)?

### Opções:

**A) Tools hardcoded por integração**
```typescript
if (integrations.includes('docusign')) {
  tools.push(docusignSendContract, docusignCheckStatus);
}
```

**B) Tools genéricas + configuração**
```sql
agent_tools (
  agent_id uuid,
  tool_name text,       -- 'docusign_send', 'calendly_schedule'
  config jsonb,         -- Credenciais, templates, etc.
  enabled boolean
)
```

**C) MCP (Model Context Protocol)**
- Cada integração é um MCP server
- Agent conecta dinamicamente

**Decisão**: A definir. Depende da escala e complexidade.

---

## 8. Roteamento (Futuro)

Quem recebe cada caso?

```sql
routing_rules (
  id uuid,
  business_id uuid,

  trigger text,         -- 'new_contact', 'tag_added', 'deal_created', 'ticket_created'
  conditions jsonb,     -- { "tag": "urgent", "type": "ticket" }

  action text,          -- 'assign_team', 'assign_user', 'assign_agent', 'round_robin'
  target_id uuid,       -- team_id, user_id, ou agent_id

  priority int,
  enabled boolean
)
```

---

## 9. Decisões Pendentes

| Questão | Opções | Status |
|---------|--------|--------|
| Thread ID do LangGraph | `session_id` vs `session_id_agent_id` | **Em revisão** - tendência para separado, mas precisa validar |
| Memória cross-agent | Via scope em contact_memory | ✅ **IMPLEMENTADO** - scope: business/agent |
| Agent types | Coluna fixa vs configurável | Em aberto |
| Tools por agent | Via type vs enabled_tools vs híbrido | Em aberto |
| Integrações externas | Hardcoded vs config vs MCP | Em aberto |
| Tabela cases genérica | Sim vs tabelas específicas | **Decidido**: Tabelas específicas sob demanda |
| Roteamento | Implementar agora vs depois | Depois |

---

## 10. Próximos Passos Técnicos

### Imediato
1. [ ] `thread_id = session_id + agent_id` no orchestrator
2. [x] `contact_memory` com scope business/agent ✅ DONE (Dez/2024)
3. [ ] `agents.type` (migration)

### Curto Prazo
4. [ ] Tabela `users` + `user_businesses`
5. [ ] Tabela `teams` + `team_members`
6. [ ] `deals.operator_id` + `deals.team_id`
7. [ ] `sessions.status = 'paused'` para handoff
8. [ ] `session_timeout_minutes = 0` = nunca expira

### Médio Prazo
9. [ ] UI para operadores verem sessões pausadas
10. [ ] Tools dinâmicas por agent.type
11. [ ] Tabela `tickets` (quando necessário)
12. [ ] Roteamento básico

---

## 11. Questões para Explorar Depois

### Integrações Externas
- Sistema deve ser **independente** primeiro, mas preparado para integrações
- DocuSign, Calendly, Stripe, ERPs, etc.
- Cada operador pode ter sua própria agenda (Calendly, Google Calendar)
- Como credenciais são gerenciadas? Por business? Por operador?

### Agendamento
- Agenda do operador vs agenda do business
- Sincronização com calendários externos
- Disponibilidade em tempo real
- Conflitos de horário

### Outras Questões Mapeadas
- Métricas/atribuição: quem "ganhou" o deal se passou por 3 agents?
- Permissões: Agent B pode fechar deal do Agent A?
- Journeys cross-agent: Journey do Agent A continua se transferiu?
- Sessions cross-integration: WhatsApp + Email na mesma sessão (futuro)

---

## 12. Referências

- Tabelas atuais: Ver `supabase/functions/_shared/database.types.ts`
- Orchestrator: `supabase/functions/langchain-orchestrator/index.ts`
- CRM Helper: `supabase/functions/_shared/crm-helper.ts`
- Session Timeout: `supabase/functions/session-timeout-cron/index.ts`
