# Análise REAL dos Workflows n8n do Exodus

## 🎯 O Que Descobri

Analisando os workflows ativos via MCP do n8n, entendi a arquitetura REAL que você está usando.

---

## 📊 Estrutura Atual dos Workflows

### Padrão Comum (TODOS os 10 agents seguem isso):

```
1. Webhook (recebe do Supabase process-message)
   ↓
2. Map (extrai body do webhook)
   ↓
3. AI Agent (LangChain Agent node do n8n)
   ├─ OpenAI Chat Model (GPT-4o-mini)
   ├─ Memory (PostgreSQL chat history)
   ├─ Structured Output Parser (formata resposta)
   └─ Tools específicos do agent:
      • end_session (encerra sessão no Supabase)
      • save_*_data (salva dados no deal/contact)
      • web_scrapper (opcional - só Qualifier tem)
   ↓
4. Format & Prepare Payload (monta JSON pro Supabase)
   ↓
5. Send to prepare-message (POST para Supabase Edge Function)
```

---

## 🔍 Exemplo REAL: Agent Exodus Qualifier

### Nós do Workflow (12 total):

1. **Webhook** - `POST /webhook/agent-exodus-qualifier`
2. **Map** - Extrai `body` do request
3. **AI Agent** - LangChain Agent com:
   - System prompt GIGANTE (900+ linhas!)
   - Usa GPT-4o-mini
   - Tem 3 tools disponíveis
4. **OpenAI Chat Model** - GPT-4.1 (modelo principal)
5. **OpenAI Chat Model1** - GPT-4.1-mini (pro output parser)
6. **Structured Output Parser** - Garante formato JSON:
   ```json
   {
     "fullResponse": "string",
     "responseMode": "text|audio|undefined",
     "splitResponse": ["array", "de", "strings"]
   }
   ```
7. **Memory** - PostgreSQL `chat_histories` table com 20 mensagens de contexto
8. **end_session** - Postgres Tool que atualiza `sessions.status = 'ended'`
9. **save_lead_data** - Postgres Tool que atualiza `deals` com:
   - `qualification_summary`
   - `qualification_status` (qualified/unqualified)
10. **web_scrapper** - HTTP Request Tool para Railway worker de scraping
11. **Format & Prepare Payload** - Code node que monta payload completo
12. **Send to prepare-message** - POST para `https://gooksjffofqzxjpzdicb.supabase.co/functions/v1/prepare-message`

### Dados que o Webhook Recebe (do process-message):

```typescript
{
  message: {
    type: "audio" | "text" | "image",
    text: "conteúdo transcrito ou original",
    url?: "url da mídia",
    messagesCount: 1
  },
  contact: {
    id, name, phone, email, metadata: { lead_data }
  },
  agent: {
    id, name, voice_enabled, buffer_time,
    brain_webhook_url: "https://design32.up.railway.app/webhook/..."
  },
  session: { id, status, started_at },
  deal: {
    id, qualification_status, qualification_summary
  },
  platform: "uazapi",
  conversationHistory: [...], // histórico recente
  metadata: { processedAt, bufferTime, mediaProcessed }
}
```

---

## 🧩 O Que Cada Agent CUSTOMIZA

### Agent Exodus Qualifier:
- **Prompt**: Qualificação de leads B2B
- **Tools**: `end_session`, `save_lead_data`, `web_scrapper`
- **Objetivo**: Descobrir problema, volume, urgência → passar pro consultor

### Agent Nurse:
- **Prompt**: Triagem médica
- **Tools**: `end_session`, `save_patient_data`
- **Objetivo**: Coletar sintomas, urgência, histórico → agendar consulta

### Agent Vivaz / José / Verbai / etc:
- **Prompt**: Personalizado por cliente
- **Tools**: Variam conforme necessidade
- **Objetivo**: Específico do negócio

---

## 💡 Insights Cruciais

### 1. **Você NÃO está usando n8n "puro"**

Você está usando o **LangChain Agent node** do n8n, que é:
- ✅ Um wrapper visual pro LangChain.js
- ✅ Já usa ReAct pattern
- ✅ Já tem Tools, Memory, Output Parsing
- ✅ Basicamente o que eu ia recomendar!

**Tradução**: Você JÁ TÁ usando LangChain indiretamente pelo n8n! 🤯

### 2. **O que n8n adiciona de valor**

- ✅ **Interface visual** para editar prompts gigantes
- ✅ **Postgres Tools** visuais (sem escrever SQL manual)
- ✅ **Credential management** (OpenAI keys, Postgres, etc)
- ✅ **Deploy visual** (salva → ativa)
- ✅ **Pin data** para testar workflows

### 3. **O "workflow" é MÍNIMO**

Não é aquele workflow complexo com IFs, LOOPs, SWITCHES.

É basicamente:
```
Webhook → Parse → LangChain Agent → Format → HTTP POST
```

**90% da lógica está no PROMPT**, não nos nós.

---

## 🎯 Implicações para LangChain Migration

### Opção A: Manter n8n (RECOMENDADO)

**Por que faz sentido**:
1. Você JÁ usa LangChain (via n8n node)
2. Interface visual é PERFEITA pra editar prompts de 900 linhas
3. Tools visuais são mais rápidos que código
4. Deploy é instantâneo (sem CI/CD)

**Como otimizar custos**:
```javascript
// No nó "OpenAI Chat Model", trocar:
Model: gpt-4.1-mini  (atual)
   ↓
Base URL: https://api.groq.com/openai/v1
Model: llama-3.1-70b-versatile
API Key: GROQ_API_KEY (FREE!)
```

**Economia**: $20-30/mês → $0/mês (FREE tier Groq)

---

### Opção B: Migrar para LangChain Puro

**O que você ganha**:
- ✅ Prompts versionados em Git
- ✅ Testes automatizados
- ✅ Elimina Railway ($10-20/mês)

**O que você perde**:
- ❌ Interface visual pra editar prompts
- ❌ Postgres Tools visuais
- ❌ Deploy rápido (precisa CI/CD)

**Código equivalente ao workflow atual**:

```typescript
// supabase/functions/langchain-agent-qualifier/index.ts

import { serve } from "std/http/server.ts";
import { ChatOpenAI } from "@langchain/openai";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { PostgresChatMessageHistory } from "@langchain/community/stores/message/postgres";
import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";

// ===== SYSTEM PROMPT (copiar dos 900 linhas do n8n) =====
const SYSTEM_PROMPT = `
## Identidade
Você é **Ana**, consultora de automação do Exodus...
[... todo o prompt do n8n ...]
`;

// ===== TOOLS =====
const createTools = (supabaseUrl: string, serviceKey: string, sessionId: string, dealId: string) => [
  new DynamicStructuredTool({
    name: "end_session",
    description: "Encerra a sessão de chat",
    schema: z.object({}),
    func: async () => {
      await fetch(`${supabaseUrl}/rest/v1/sessions?id=eq.${sessionId}`, {
        method: "PATCH",
        headers: {
          "Authorization": `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
          "Prefer": "return=minimal"
        },
        body: JSON.stringify({
          status: "ended",
          ended_at: new Date().toISOString()
        })
      });
      return "Sessão encerrada com sucesso";
    }
  }),

  new DynamicStructuredTool({
    name: "save_lead_data",
    description: "Salva dados do lead qualificado",
    schema: z.object({
      qualification_summary: z.string(),
      qualification_status: z.enum(["qualified", "unqualified"])
    }),
    func: async ({ qualification_summary, qualification_status }) => {
      await fetch(`${supabaseUrl}/rest/v1/deals?id=eq.${dealId}`, {
        method: "PATCH",
        headers: {
          "Authorization": `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
          "Prefer": "return=minimal"
        },
        body: JSON.stringify({
          qualification_summary,
          qualification_status,
          updated_at: new Date().toISOString()
        })
      });
      return "Dados salvos com sucesso";
    }
  })
];

// ===== MAIN HANDLER =====
serve(async (req) => {
  const payload = await req.json();

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // LLM com Groq (FREE)
  const llm = new ChatOpenAI({
    modelName: "llama-3.1-70b-versatile",
    temperature: 0.7,
    apiKey: Deno.env.get("GROQ_API_KEY"),
    configuration: {
      baseURL: "https://api.groq.com/openai/v1"
    }
  });

  // Memory
  const history = new PostgresChatMessageHistory({
    connectionString: Deno.env.get("POSTGRES_CONNECTION_STRING")!,
    sessionId: payload.session.id,
    tableName: "chat_histories"
  });

  // Tools
  const tools = createTools(
    supabaseUrl,
    serviceKey,
    payload.session.id,
    payload.deal.id
  );

  // Agent
  const agent = createReactAgent({
    llm,
    tools,
    messageModifier: SYSTEM_PROMPT
  });

  // Invoca
  const result = await agent.invoke({
    messages: [
      ...await history.getMessages(),
      { role: "user", content: payload.message.text }
    ]
  });

  // Salva no histórico
  await history.addUserMessage(payload.message.text);
  await history.addAIMessage(result.messages[result.messages.length - 1].content);

  // Envia pro prepare-message
  await fetch(`${supabaseUrl}/functions/v1/prepare-message`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${serviceKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      response: {
        fullResponse: result.messages[result.messages.length - 1].content,
        responseMode: "text",
        splitResponse: [result.messages[result.messages.length - 1].content]
      },
      ...payload
    })
  });

  return new Response(JSON.stringify({ success: true }));
});
```

---

## 📊 Comparação REAL

| Aspecto | n8n Atual | LangChain Puro |
|---------|-----------|----------------|
| **Setup inicial** | ✅ 5 min (arrastar nós) | ❌ 2-3h (código + deploy) |
| **Editar prompt** | ✅ UI visual | ❌ Arquivo .ts |
| **Adicionar tool** | ✅ Arrastar nó Postgres Tool | ❌ Escrever DynamicStructuredTool |
| **Testar mudança** | ✅ Pin data + Execute | ❌ Deploy + teste real |
| **Versionamento** | ❌ Só JSON do workflow | ✅ Git completo |
| **Custos LLM** | 💰 OpenAI atual | 💰 OpenAI (mas pode trocar Groq) |
| **Custos infra** | 💰 Railway $10-20/mês | ✅ $0 (Supabase Edge Functions) |
| **Flexibilidade** | ⚠️ Limitado aos nós | ✅ Total (código) |

---

## 🎯 Minha Recomendação FINAL

### Curto Prazo (Esta Semana):
**TROCAR LLM para GROQ nos workflows n8n**

1. Abrir workflow "Agent Exodus Qualifier"
2. Clicar no nó "OpenAI Chat Model"
3. Mudar:
   ```
   Base URL: https://api.groq.com/openai/v1
   Model: llama-3.1-70b-versatile
   API Key: [criar conta Groq grátis]
   ```
4. Fazer o mesmo nos outros 9 agents

**Resultado**: $20-30/mês → $0/mês, ZERO risco, 1h de trabalho total

---

### Médio Prazo (Próximos 2-3 meses):
**MANTER n8n, mas adicionar features avançadas via LangChain**

Criar edge function `langchain-rag` que n8n pode chamar como HTTP Tool:

```
n8n Agent → web_scrapper (já existe)
           → langchain_rag (NOVO - busca em docs, PDFs, etc)
           → save_lead_data
```

**Use cases**:
- RAG: Buscar em base de conhecimento médico (Agent Nurse)
- Multi-step: Cadeia de tools complexas
- Custom: Coisas que n8n não tem node pronto

---

### Longo Prazo (Só SE crescer muito):
**Migrar agents críticos para código**

Quando workflows ficarem TÃO complexos que n8n visual vira bagunça:
- Migrar 1 agent por vez
- A/B test (n8n vs código)
- Só migra se REALMENTE valer a pena

**Não faça isso se**:
- Workflows atuais funcionam bem
- Time prefere visual
- Você não tem 1 mês pra investir

---

## ✅ Próximos Passos

**Me diz qual caminho**:

**A)** "Quero trocar pro Groq HOJE mesmo"
→ Eu crio passo-a-passo com prints

**B)** "Quero entender melhor o Groq antes"
→ Eu faço teste comparativo (Groq vs GPT-4o-mini)

**C)** "Quero adicionar RAG aos agents"
→ Eu crio PoC do `langchain-rag` edge function

**D)** "Quero migrar 1 agent pra código puro (teste)"
→ Eu crio código completo do Qualifier em LangChain puro
