# LangChain Migration - Arquitetura Final Proposta

## 🎯 Visão Estratégica

Baseado nos workflows reais do n8n e na tabela `prompts` do SuperSDR, aqui está a arquitetura ideal:

---

## 💡 Princípios Fundamentais

### 1. **Tools Universais** (não duplicadas por agent)

**Problema atual no n8n**:
```
Agent Qualifier → save_lead_data (Postgres Tool)
Agent Nurse     → save_patient_data (Postgres Tool)
Agent Vivaz     → save_client_data (Postgres Tool)
```
↑ Mesmo comportamento, 3 tools diferentes!

**Solução com Edge Functions**:
```
Todos os agents chamam:
  → save-contact-data (universal)
  → add-contact-tag (universal)
  → update-deal (universal)
  → end-session (universal)
```

**Benefícios**:
- ✅ 1 código, testado uma vez, usado por N agents
- ✅ Bugfix em 1 lugar beneficia todos
- ✅ Versionamento centralizado
- ✅ Métricas de uso consolidadas

---

### 2. **Configuração no Banco** (não no n8n)

**Inspirado na tabela `prompts` do SuperSDR**:

```sql
CREATE TABLE agent_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id),
  agent_id UUID NOT NULL REFERENCES agents(id),

  -- LLM Config
  provider TEXT NOT NULL, -- 'openai', 'anthropic', 'groq'
  model TEXT NOT NULL, -- 'gpt-4o-mini', 'llama-3.1-70b-versatile'
  temperature REAL DEFAULT 0.7,
  max_tokens INTEGER DEFAULT 4096,
  top_p REAL DEFAULT 1.0,
  frequency_penalty REAL DEFAULT 0.0,
  presence_penalty REAL DEFAULT 0.0,

  -- Fallback (se provider principal falhar)
  provider_fallback TEXT,
  model_fallback TEXT,

  -- Prompt Config
  system_prompt TEXT NOT NULL, -- O prompt gigante de 900 linhas
  prompt_version INTEGER DEFAULT 1,

  -- Output Format (JSON Schema)
  output_format JSONB DEFAULT '{
    "type": "object",
    "required": ["fullResponse", "responseMode", "splitResponse"],
    "properties": {
      "fullResponse": {"type": "string"},
      "responseMode": {"enum": ["text", "audio", "undefined"]},
      "splitResponse": {"type": "array", "items": {"type": "string"}}
    }
  }',

  -- Tools Habilitadas (array de IDs de tools)
  enabled_tools TEXT[] DEFAULT ARRAY[]::TEXT[],

  -- Memory Config
  memory_type TEXT DEFAULT 'postgres', -- 'postgres', 'redis', 'none'
  memory_window INTEGER DEFAULT 20, -- quantas mensagens de contexto

  -- Metadata
  status TEXT DEFAULT 'active', -- 'active', 'testing', 'deprecated'
  tags TEXT[],
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,

  UNIQUE(agent_id, prompt_version)
);
```

**Por que isso é MELHOR que n8n**:

| Aspecto | n8n | Banco de Dados |
|---------|-----|----------------|
| **Versionamento** | ❌ Só tem 1 versão ativa | ✅ Histórico completo (prompt_version) |
| **A/B Test** | ❌ Impossível testar 2 configs | ✅ Fácil (status: 'testing') |
| **Rollback** | ❌ Manual | ✅ UPDATE status WHERE version=X |
| **Auditoria** | ❌ Quem mudou? Quando? | ✅ Logs nativos do Postgres |
| **Multi-tenant** | ⚠️ 1 workflow = 1 agent | ✅ N configs por business_id |
| **API** | ❌ Precisa acessar n8n | ✅ REST direto no Supabase |

---

## 🏗️ Arquitetura Proposta

### Fluxo Completo (novo):

```
┌─────────────────────────────────────────────────────────────────┐
│ 1. WhatsApp → receive-message (Edge Function)                   │
│    └─ Detecta plataforma, cria contato, sessão                  │
└─────────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│ 2. process-message (Edge Function)                              │
│    ├─ Buffer de mensagens                                       │
│    ├─ Transcreve áudio (Whisper)                                │
│    ├─ Analisa imagem/vídeo (GPT Vision)                         │
│    └─ Envia pra brain (NOVO: langchain-orchestrator)            │
└─────────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│ 3. langchain-orchestrator (Edge Function) ← NOVO                │
│                                                                  │
│    ┌──────────────────────────────────────┐                     │
│    │ A. Carrega config do banco           │                     │
│    │    SELECT * FROM agent_configs       │                     │
│    │    WHERE agent_id = $1               │                     │
│    │    AND status = 'active'             │                     │
│    │    ORDER BY prompt_version DESC      │                     │
│    │    LIMIT 1                           │                     │
│    └──────────────────────────────────────┘                     │
│                      ↓                                           │
│    ┌──────────────────────────────────────┐                     │
│    │ B. Instancia LLM                     │                     │
│    │    - Groq (FREE) ou OpenAI ou Claude │                     │
│    │    - Com params do config            │                     │
│    └──────────────────────────────────────┘                     │
│                      ↓                                           │
│    ┌──────────────────────────────────────┐                     │
│    │ C. Carrega Tools Universais          │                     │
│    │    - Filtra por enabled_tools[]      │                     │
│    │    - Cria DynamicStructuredTool      │                     │
│    │      apontando pra Edge Functions    │                     │
│    └──────────────────────────────────────┘                     │
│                      ↓                                           │
│    ┌──────────────────────────────────────┐                     │
│    │ D. Carrega Memory (Postgres)         │                     │
│    │    - Últimas N mensagens             │                     │
│    │    - N = config.memory_window        │                     │
│    └──────────────────────────────────────┘                     │
│                      ↓                                           │
│    ┌──────────────────────────────────────┐                     │
│    │ E. Cria Agent (ReAct pattern)        │                     │
│    │    createReactAgent({                │                     │
│    │      llm,                             │                     │
│    │      tools,                           │                     │
│    │      messageModifier: systemPrompt   │                     │
│    │    })                                 │                     │
│    └──────────────────────────────────────┘                     │
│                      ↓                                           │
│    ┌──────────────────────────────────────┐                     │
│    │ F. Invoca Agent                      │                     │
│    │    const result = await agent.invoke│                     │
│    └──────────────────────────────────────┘                     │
│                      ↓                                           │
│    ┌──────────────────────────────────────┐                     │
│    │ G. Valida Output (Structured Parser) │                     │
│    │    - Garante JSON no formato certo   │                     │
│    └──────────────────────────────────────┘                     │
└─────────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│ 4. prepare-message (Edge Function - já existe)                  │
│    ├─ Gera áudio TTS (se necessário)                            │
│    ├─ Split de mensagens longas                                 │
│    └─ Fire-and-forget pro send-message                          │
└─────────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────────┐
│ 5. send-message (Edge Function - já existe)                     │
│    └─ Envia pro WhatsApp                                        │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🛠️ Tools Universais (Edge Functions)

### Tools Atuais (migrar do n8n):

```typescript
// supabase/functions/tools/

1. save-contact-data (substitui save_lead_data, save_patient_data, etc)
   POST /functions/v1/tools/save-contact-data
   {
     "contact_id": "uuid",
     "data_type": "qualification" | "medical" | "custom",
     "data": { ... } // JSON flexível
   }

2. add-contact-tag (já existe - manter)
   POST /functions/v1/tools/add-contact-tag

3. update-deal (já existe como update-deal - expandir)
   POST /functions/v1/tools/update-deal
   {
     "deal_id": "uuid",
     "qualification_status": "qualified" | "unqualified",
     "qualification_summary": "texto",
     "metadata": { ... }
   }

4. end-session (migrar do Postgres Tool)
   POST /functions/v1/tools/end-session
   {
     "session_id": "uuid"
   }

5. start-journey (já existe - manter)
   POST /functions/v1/tools/start-journey

6. http-request (já existe - manter)
   POST /functions/v1/tools/http-request
```

### Tools Novas (expandir capacidades):

```typescript
7. rag-search (busca em documentos/base de conhecimento)
   POST /functions/v1/tools/rag-search
   {
     "query": "sintomas de gripe",
     "collection": "medical_knowledge",
     "top_k": 3
   }

8. web-scraper (já existe no n8n - migrar pra Edge Function)
   POST /functions/v1/tools/web-scraper
   {
     "task": "Pesquise preços de produto X"
   }

9. send-notification (email, SMS, push)
   POST /functions/v1/tools/send-notification
   {
     "type": "email",
     "to": "email@exemplo.com",
     "template": "lead_qualified",
     "data": { ... }
   }
```

---

## 📝 Código Exemplo: langchain-orchestrator

```typescript
// supabase/functions/langchain-orchestrator/index.ts

import { serve } from "std/http/server.ts";
import { ChatOpenAI } from "@langchain/openai";
import { ChatAnthropic } from "@langchain/anthropic";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { PostgresChatMessageHistory } from "@langchain/community/stores/message/postgres";
import { DynamicStructuredTool } from "@langchain/core/tools";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { z } from "zod";

// ===== TYPES =====
interface AgentConfig {
  id: string;
  provider: "openai" | "anthropic" | "groq";
  model: string;
  temperature: number;
  max_tokens: number;
  top_p: number;
  frequency_penalty: number;
  presence_penalty: number;
  provider_fallback?: string;
  model_fallback?: string;
  system_prompt: string;
  prompt_version: number;
  output_format: object;
  enabled_tools: string[];
  memory_type: "postgres" | "redis" | "none";
  memory_window: number;
}

// ===== CONFIG LOADER =====
async function loadAgentConfig(
  supabase: any,
  agentId: string
): Promise<AgentConfig> {
  const { data, error } = await supabase
    .from("agent_configs")
    .select("*")
    .eq("agent_id", agentId)
    .eq("status", "active")
    .order("prompt_version", { ascending: false })
    .limit(1)
    .single();

  if (error || !data) {
    throw new Error(`Agent config not found for ${agentId}`);
  }

  return data;
}

// ===== LLM FACTORY =====
function createLLM(config: AgentConfig) {
  const commonParams = {
    temperature: config.temperature,
    maxTokens: config.max_tokens,
    topP: config.top_p,
    frequencyPenalty: config.frequency_penalty,
    presencePenalty: config.presence_penalty,
  };

  switch (config.provider) {
    case "groq":
      return new ChatOpenAI({
        modelName: config.model,
        apiKey: Deno.env.get("GROQ_API_KEY"),
        configuration: {
          baseURL: "https://api.groq.com/openai/v1",
        },
        ...commonParams,
      });

    case "openai":
      return new ChatOpenAI({
        modelName: config.model,
        apiKey: Deno.env.get("OPENAI_API_KEY"),
        ...commonParams,
      });

    case "anthropic":
      return new ChatAnthropic({
        modelName: config.model,
        apiKey: Deno.env.get("ANTHROPIC_API_KEY"),
        ...commonParams,
      });

    default:
      throw new Error(`Unknown provider: ${config.provider}`);
  }
}

// ===== TOOLS REGISTRY =====
const AVAILABLE_TOOLS: Record<string, any> = {
  save_contact_data: {
    name: "save_contact_data",
    description: "Salva dados customizados do contato (lead, paciente, etc)",
    schema: z.object({
      contact_id: z.string(),
      data_type: z.string(),
      data: z.record(z.any()),
    }),
    endpoint: "/functions/v1/tools/save-contact-data",
  },

  add_contact_tag: {
    name: "add_contact_tag",
    description: "Adiciona tag ao contato",
    schema: z.object({
      contact_id: z.string(),
      tag_name: z.string(),
    }),
    endpoint: "/functions/v1/tools/add-contact-tag",
  },

  update_deal: {
    name: "update_deal",
    description: "Atualiza status/qualificação do deal",
    schema: z.object({
      deal_id: z.string(),
      qualification_status: z.enum(["qualified", "unqualified"]).optional(),
      qualification_summary: z.string().optional(),
      metadata: z.record(z.any()).optional(),
    }),
    endpoint: "/functions/v1/tools/update-deal",
  },

  end_session: {
    name: "end_session",
    description: "Encerra a sessão de chat",
    schema: z.object({
      session_id: z.string(),
    }),
    endpoint: "/functions/v1/tools/end-session",
  },

  web_scraper: {
    name: "web_scraper",
    description: "Faz web scraping para buscar informações online",
    schema: z.object({
      task: z.string(),
    }),
    endpoint: "/functions/v1/tools/web-scraper",
  },

  rag_search: {
    name: "rag_search",
    description: "Busca em base de conhecimento/documentos",
    schema: z.object({
      query: z.string(),
      collection: z.string(),
      top_k: z.number().default(3),
    }),
    endpoint: "/functions/v1/tools/rag-search",
  },
};

function createTools(
  enabledToolNames: string[],
  supabaseUrl: string,
  serviceKey: string
): DynamicStructuredTool[] {
  return enabledToolNames.map((toolName) => {
    const toolDef = AVAILABLE_TOOLS[toolName];
    if (!toolDef) {
      throw new Error(`Unknown tool: ${toolName}`);
    }

    return new DynamicStructuredTool({
      name: toolDef.name,
      description: toolDef.description,
      schema: toolDef.schema,
      func: async (params) => {
        const response = await fetch(`${supabaseUrl}${toolDef.endpoint}`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${serviceKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(params),
        });

        if (!response.ok) {
          const error = await response.text();
          throw new Error(`Tool ${toolName} failed: ${error}`);
        }

        return JSON.stringify(await response.json());
      },
    });
  });
}

// ===== MAIN HANDLER =====
serve(async (req) => {
  try {
    const payload = await req.json();
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const supabase = createClient(supabaseUrl, serviceKey);

    // 1. Carrega config do agent
    const config = await loadAgentConfig(supabase, payload.agent.id);

    console.log("🤖 Agent config loaded:", {
      agent: payload.agent.name,
      provider: config.provider,
      model: config.model,
      promptVersion: config.prompt_version,
      enabledTools: config.enabled_tools,
    });

    // 2. Cria LLM
    const llm = createLLM(config);

    // 3. Cria Tools (só as habilitadas)
    const tools = createTools(config.enabled_tools, supabaseUrl, serviceKey);

    // 4. Carrega Memory
    let history: any = null;
    if (config.memory_type === "postgres") {
      history = new PostgresChatMessageHistory({
        sessionId: payload.session.id,
        tableName: "chat_histories",
        connectionString: Deno.env.get("POSTGRES_CONNECTION_STRING")!,
      });
    }

    // 5. Cria Agent
    const agent = createReactAgent({
      llm,
      tools,
      messageModifier: config.system_prompt,
    });

    // 6. Monta mensagens
    const messages = history
      ? await history.getMessages()
      : [];

    messages.push({
      role: "user",
      content: payload.message.text,
    });

    // 7. Invoca Agent
    const result = await agent.invoke({
      messages,
    });

    // 8. Salva no histórico
    if (history) {
      await history.addUserMessage(payload.message.text);
      await history.addAIMessage(
        result.messages[result.messages.length - 1].content
      );
    }

    // 9. Extrai resposta
    const lastMessage = result.messages[result.messages.length - 1];
    const responseText = lastMessage.content;

    // 10. Parse com output_format (se definido)
    let parsedResponse;
    try {
      parsedResponse = JSON.parse(responseText);
    } catch {
      // Se não for JSON, usa formato padrão
      parsedResponse = {
        fullResponse: responseText,
        responseMode: "text",
        splitResponse: [responseText],
      };
    }

    // 11. Envia pro prepare-message
    await fetch(`${supabaseUrl}/functions/v1/prepare-message`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        response: parsedResponse,
        ...payload,
      }),
    });

    // 12. Atualiza last_used_at da config
    await supabase
      .from("agent_configs")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", config.id);

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("❌ Orchestrator error:", error);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
```

---

## 📊 Migration Path

### Fase 1: Setup Infraestrutura (Semana 1)

**A. Criar tabela `agent_configs`**

```sql
-- Executar migration no Supabase
CREATE TABLE agent_configs (
  -- [schema completo acima]
);
```

**B. Migrar configs do n8n → banco**

Script para extrair do n8n e inserir no Supabase:

```typescript
// scripts/migrate-n8n-to-db.ts

import { createClient } from "@supabase/supabase-js";

const n8nWorkflows = [
  {
    agent_id: "a5cdf906-5769-4a91-a9d1-98f5aaedf27d", // Qualifier
    system_prompt: `... [copiar do n8n] ...`,
    enabled_tools: ["save_contact_data", "end_session", "web_scraper"],
  },
  {
    agent_id: "...", // Nurse
    system_prompt: `...`,
    enabled_tools: ["save_contact_data", "end_session"],
  },
  // ... outros 8 agents
];

const supabase = createClient(url, key);

for (const workflow of n8nWorkflows) {
  await supabase.from("agent_configs").insert({
    agent_id: workflow.agent_id,
    provider: "groq", // ← FREE desde o início!
    model: "llama-3.1-70b-versatile",
    temperature: 0.7,
    system_prompt: workflow.system_prompt,
    enabled_tools: workflow.enabled_tools,
  });
}
```

**C. Criar Edge Functions das Tools**

```bash
# Criar tools como edge functions
supabase functions new tools/save-contact-data
supabase functions new tools/end-session
supabase functions new tools/web-scraper
# ... etc
```

---

### Fase 2: Deploy Orchestrator (Semana 2)

**A. Deploy `langchain-orchestrator`**

```bash
cd exodus-agent-system
supabase functions deploy langchain-orchestrator
```

**B. Testar com 1 agent (Qualifier)**

```typescript
// Modificar process-message.ts para rotear:

if (agent.brain_type === "langchain") {
  // NOVO: Chama orchestrator
  await fetch(`${SUPABASE_URL}/functions/v1/langchain-orchestrator`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
} else {
  // ANTIGO: Chama n8n
  postToN8NFireAndForget(agent.brain_webhook_url, payload);
}
```

**C. A/B test por 1 semana**

- Enviar 50% tráfego pro n8n
- Enviar 50% pro langchain-orchestrator
- Comparar: qualidade, latência, erros

---

### Fase 3: Migração Gradual (Semanas 3-6)

```
Semana 3: Migrar Agent Nurse (100% tráfego)
Semana 4: Migrar Agent Vivaz + José
Semana 5: Migrar Agent Verbai + Support
Semana 6: Migrar Receptionist + Orchestrator Ebenezer
```

Após cada migração:
- Monitorar por 48h
- Rollback se >5% erro
- Senão, marcar como migrado

---

### Fase 4: Desativar n8n (Semana 7+)

Quando TODOS os 10 agents estiverem migrados:

1. Desativar workflows no n8n (não deletar ainda)
2. Monitorar por 2 semanas
3. Se tudo OK: desligar Railway worker
4. Economia: $10-20/mês + $20-30/mês LLMs = **$30-50/mês**

---

## ✅ Benefícios Finais

### 1. **Custos**
- ❌ OpenAI: $20-30/mês
- ❌ Railway: $10-20/mês
- ✅ Groq: $0/mês
- ✅ Edge Functions: $0/mês (free tier)
- **Economia: $30-50/mês = $360-600/ano**

### 2. **Flexibilidade**
- ✅ Prompts versionados no banco
- ✅ A/B test de configs
- ✅ Rollback instantâneo
- ✅ Tools compartilhadas

### 3. **Manutenção**
- ✅ 1 código pra N agents
- ✅ Testes automatizados
- ✅ CI/CD
- ✅ Métricas centralizadas

### 4. **Escalabilidade**
- ✅ Adicionar novo agent = 1 INSERT no banco
- ✅ Não precisa configurar workflow visual
- ✅ Auto-scaling das Edge Functions

---

## 🎯 Próximos Passos

**Me diz:**

**A)** "Quero começar pela tabela agent_configs"
→ Eu crio a migration SQL completa

**B)** "Quero ver código da tool save-contact-data"
→ Eu crio a edge function universal

**C)** "Quero o script de migração n8n → banco"
→ Eu crio o script que extrai configs e insere

**D)** "Quero começar do zero: criar tudo junto"
→ Eu crio PoC completo funcional end-to-end
