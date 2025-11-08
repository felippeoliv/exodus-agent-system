# AI Memory System - Arquitetura Atual e Futura

## Visão Geral

Este documento descreve como o sistema de memória do AI Agent funciona **hoje** (com N8N/LangChain) e como será **no futuro** (Native AI).

---

## 🎯 Problema Original

**Mensagens de journey não entravam na memória do agent**, causando perda de contexto nas conversas.

### Por que isso acontecia?

```
Fluxo Normal (com memória):
Usuário → WhatsApp → N8N Agent → LangChain Memory Node → chat_histories ✅

Fluxo Journey (SEM memória - ANTES):
Cron → process-scheduled-actions → send-message → WhatsApp ❌
                                   (nunca passava pelo N8N)
```

**Resultado**: Agent esquecia tudo que foi dito nas journeys.

---

## ✅ Solução Implementada

Criamos um **helper centralizado** que salva mensagens em `chat_histories` no formato compatível com LangChain:

```typescript
// _shared/chat-history.ts
export async function saveToChatHistory(params: SaveToChatHistoryParams) {
  // Formato compatível com N8N/LangChain
  const message: ChatHistoryMessage = {
    type: direction === 'incoming' ? 'human' : 'ai',
    data: {
      content: content.trim(),
      additional_kwargs: {
        ...metadata,
        source: 'journey' | 'manual' | 'webhook',
      },
    },
  };

  await supabase.from('chat_histories').insert({
    session_id,
    business_id,
    contact_id,
    agent_id,
    integration_id,
    direction,
    message, // JSONB no formato LangChain
  });
}
```

### Onde é usado?

```typescript
// send-message/index.ts (linha ~510)
await saveToChatHistory({
  session_id: payload.session.id,
  business_id: session.business_id,
  contact_id: contact.id,
  agent_id: agent.id,
  integration_id: session.integration_id,
  direction: 'outgoing',
  content: text || '',
  metadata: {
    source: 'journey', // Identifica origem
    journey_id: payload.metadata?.journey_id,
    step_id: payload.metadata?.step_id,
  },
});
```

---

## 📊 Dual-Table Architecture

Temos **2 tabelas** com propósitos diferentes:

### 1. `messages` (Audit Trail Completo)
- **Propósito**: Histórico completo de TODAS as mensagens
- **Dados**: Texto completo, status de entrega, erros, tentativas, metadata técnica
- **Retenção**: Permanente (compliance, debug, análise)
- **Acesso**: Backoffice, relatórios, debugging

### 2. `chat_histories` (AI Agent Memory)
- **Propósito**: Memória contextual do agent (usado por N8N/LangChain hoje)
- **Dados**: Apenas conteúdo relevante para IA + metadata mínima
- **Formato**: JSONB compatível com LangChain (`{ type: "human" | "ai", data: {...} }`)
- **Retenção**: Pode ser limitada por janela de contexto (ex: últimas 50 msgs)
- **Acesso**: N8N LangChain Memory Node (hoje) + Future AI Service

**Por que não usar só `messages`?**
- LangChain espera formato específico (`type`, `data.content`, etc)
- `messages` tem muitos campos técnicos desnecessários para IA
- Separação de concerns: audit vs context

---

## 🏗️ Arquitetura Atual (N8N + LangChain)

```
┌─────────────────────────────────────────────────────────────┐
│                    MENSAGENS NORMAIS                        │
└─────────────────────────────────────────────────────────────┘

WhatsApp Webhook
    ↓
send-message (Edge Function)
    ↓
N8N Workflow (Agent)
    ↓
LangChain Chat Memory Node
    ↓
chat_histories (JSONB format)
    ↓
LangChain usa memória em próxima resposta


┌─────────────────────────────────────────────────────────────┐
│                   MENSAGENS DE JOURNEY                       │
└─────────────────────────────────────────────────────────────┘

Supabase Cron (process-scheduled-actions)
    ↓
send-message (Edge Function)
    ↓
saveToChatHistory() ← NOVO! Salva manualmente
    ↓
chat_histories (mesmo formato LangChain)
    ↓
N8N Agent vê contexto quando usuário responder
```

### Formato LangChain (usado hoje)

```typescript
// Estrutura em chat_histories.message (JSONB)
{
  "type": "human",  // ou "ai"
  "data": {
    "content": "Olá! Bem-vindo ao onboarding...",
    "additional_kwargs": {
      "source": "journey",
      "journey_id": "uuid",
      "step_id": "uuid",
      "saved_at": "2025-01-08T12:00:00Z"
    }
  }
}
```

---

## 🚀 Arquitetura Futura (Native AI)

### Visão Geral

Migrar de **N8N/LangChain** para **AI Service nativo** (Python/TypeScript).

```
┌─────────────────────────────────────────────────────────────┐
│                     NATIVE AI SERVICE                        │
│           (Python FastAPI ou TS com LangChain.js)           │
└─────────────────────────────────────────────────────────────┘

WhatsApp/Journey Messages
    ↓
send-message (Edge Function)
    ↓
saveToChatHistory() ← MESMA função!
    ↓
chat_histories
    ↓
AI Service (Python/TS) ← NOVO!
    ├─ getChatHistory(session_id) ← Busca contexto
    ├─ buildPromptWithHistory()
    ├─ callLLM() (OpenAI, Anthropic, etc)
    └─ saveToChatHistory() ← Salva resposta
```

### Mudanças Necessárias

#### 1. AI Service (novo serviço)

```python
# Exemplo em Python com LangChain
from langchain.chat_models import ChatOpenAI
from langchain.memory import PostgresChatMessageHistory

async def process_message(session_id: str, user_message: str):
    # Busca histórico usando helper existente
    history = await get_chat_history(session_id, limit=20)

    # Monta prompt com contexto
    messages = [
        SystemMessage(content=system_prompt),
        *history,  # Histórico da sessão
        HumanMessage(content=user_message)
    ]

    # Chama LLM
    response = await llm.ainvoke(messages)

    # Salva resposta na memória (usando saveToChatHistory)
    await save_to_chat_history({
        "session_id": session_id,
        "direction": "outgoing",
        "content": response.content,
        "metadata": {"source": "ai_service"}
    })

    return response.content
```

#### 2. Tabela `prompts` (multi-prompt agents)

```sql
CREATE TABLE prompts (
  id UUID PRIMARY KEY,
  agent_id UUID REFERENCES agents(id),
  name TEXT NOT NULL,  -- "qualification", "sales", "support"
  prompt_text TEXT NOT NULL,
  is_active BOOLEAN DEFAULT true,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Agent pode ter múltiplos prompts
-- Ex: Ana do Exodus usa prompt "qualification" durante discovery
--     Depois muda pra prompt "handoff" ao transferir pro consultor
```

#### 3. Helpers Evoluídos

```typescript
// getChatHistory com RAG (futuro)
export async function getChatHistory(
  session_id: string,
  options: {
    limit?: number;
    includeEmbeddings?: boolean;  // NOVO
    semanticSearch?: string;       // NOVO - busca semântica
  }
) {
  // Buscar mensagens relevantes usando vector similarity
  // Integração com pgvector para RAG
}

// buildPromptWithHistory (novo)
export async function buildPromptWithHistory(
  agent_id: string,
  session_id: string,
  prompt_name: string = 'default'
) {
  const prompt = await getAgentPrompt(agent_id, prompt_name);
  const history = await getChatHistory(session_id);

  return {
    system: prompt.prompt_text,
    history: history,
  };
}
```

### Benefícios da Migração

1. **Controle Total**: Não dependemos de N8N para AI processing
2. **Multi-Prompt Agents**: Agents podem mudar contexto/tom dinamicamente
3. **RAG Nativo**: Integração com pgvector para busca semântica
4. **Custo**: Evita overhead de N8N (self-hosted AI)
5. **Flexibilidade**: Escolher frameworks/LLMs conforme evolução
6. **Observability**: Logging/tracing completo do fluxo de AI

---

## 🔄 Migração Incremental

### Fase 1: ✅ ATUAL (Concluída)
- [x] Criar `saveToChatHistory()` helper
- [x] Modificar `send-message` para usar helper
- [x] Journey messages salvando em `chat_histories`
- [x] Formato compatível com N8N/LangChain

### Fase 2: Preparação (Futuro próximo)
- [ ] Adicionar tabela `prompts`
- [ ] Criar `getChatHistory()` com filtros avançados
- [ ] Implementar `buildPromptWithHistory()`
- [ ] Setup pgvector para embeddings (RAG)

### Fase 3: AI Service Nativo
- [ ] Criar serviço Python/TS (FastAPI ou NestJS)
- [ ] Migrar 1 agent como piloto (ex: Ana do Exodus)
- [ ] A/B test: N8N vs Native AI
- [ ] Rollout gradual para todos agents

### Fase 4: Deprecação N8N
- [ ] Migrar 100% dos agents
- [ ] Desativar workflows N8N
- [ ] Manter N8N apenas para automações não-AI

---

## 📝 Compatibilidade Forward

O helper atual **JÁ está preparado** para o futuro:

```typescript
// HOJE: N8N chama isso automaticamente via LangChain node
// FUTURO: AI Service chama manualmente

await saveToChatHistory({
  session_id,
  business_id,
  contact_id,
  agent_id,
  integration_id,
  direction: 'outgoing',
  content: 'Resposta da IA...',
  metadata: {
    source: 'ai_service',  // ← Muda de "journey" pra "ai_service"
    model: 'gpt-4',         // ← NOVO: rastrear modelo usado
    prompt_name: 'qualification',  // ← NOVO: qual prompt foi usado
    tokens: 450,            // ← NOVO: custo tracking
  }
});
```

**Sem breaking changes!** A estrutura é a mesma.

---

## 🎯 Resumo Executivo

| Aspecto | Hoje (N8N) | Futuro (Native AI) |
|---------|------------|-------------------|
| **AI Processing** | N8N/LangChain workflows | Python/TS service |
| **Memória** | `chat_histories` (via LangChain node) | `chat_histories` (via helper) |
| **Prompts** | Hardcoded em workflows N8N | Tabela `prompts` (dinâmico) |
| **Journey Memory** | ✅ saveToChatHistory() manual | ✅ saveToChatHistory() manual |
| **RAG** | ❌ Não suportado | ✅ pgvector embeddings |
| **Multi-Prompt** | ❌ 1 prompt fixo | ✅ N prompts por agent |
| **Controle** | Limitado (N8N UI) | Total (código) |

---

## 🔗 Referências

- `supabase/functions/_shared/chat-history.ts` - Helper principal
- `supabase/functions/send-message/index.ts` - Uso em production
- `docs/exodus.md` - Prompt atual da Ana (será migrado pra tabela `prompts`)
- LangChain Chat Memory: https://js.langchain.com/docs/modules/memory/

---

**Última atualização**: 2025-01-08
**Status**: ✅ Fase 1 completa - Sistema rodando em produção com N8N
