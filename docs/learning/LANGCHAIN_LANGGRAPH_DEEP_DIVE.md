# 🎓 LangChain & LangGraph: Guia de Aprendizado Profundo

> **Objetivo**: Dominar as bibliotecas LangChain e LangGraph para construir agentes AI sofisticados
>
> **Data**: 2025-01-19
>
> **Nível**: Iniciante → Avançado

---

## 📚 Índice

1. [Fundamentos: O que é LangChain?](#1-fundamentos-o-que-é-langchain)
2. [Core Concepts: Runnables & LCEL](#2-core-concepts-runnables--lcel)
3. [LangChain Agents: ReAct Pattern](#3-langchain-agents-react-pattern)
4. [LangGraph: Além dos Agents](#4-langgraph-além-dos-agents)
5. [StateGraph: Workflows Complexos](#5-stategraph-workflows-complexos)
6. [Memory & Checkpointers](#6-memory--checkpointers)
7. [Multi-Agent Systems](#7-multi-agent-systems)
8. [Patterns Avançados](#8-patterns-avançados)
9. [Quando Usar O Quê?](#9-quando-usar-o-quê)
10. [Exercícios Práticos](#10-exercícios-práticos)

---

## 1. Fundamentos: O que é LangChain?

### 1.1 Definição

**LangChain** é um framework para simplificar o desenvolvimento de aplicações e agentes alimentados por LLMs (Large Language Models).

**Filosofia central**:
- Abstração de providers (OpenAI, Anthropic, Google, etc.)
- Interface padronizada para todos os componentes
- Rápido setup (< 10 linhas de código)
- Flexibilidade para customização avançada

### 1.2 Arquitetura Geral

```
┌─────────────────────────────────────────────────────┐
│                   LANGCHAIN                         │
│                                                     │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────┐ │
│  │   LLM API    │  │    Tools     │  │  Memory  │ │
│  │  (Providers) │  │  (Functions) │  │ (State)  │ │
│  └──────────────┘  └──────────────┘  └──────────┘ │
│           │                │                │      │
│           └────────────────┴────────────────┘      │
│                        │                           │
│                ┌───────▼────────┐                  │
│                │   RUNNABLES    │ ◄─── Core        │
│                │  (LCEL Chain)  │                  │
│                └────────────────┘                  │
│                        │                           │
│           ┌────────────┴────────────┐              │
│           │                         │              │
│      ┌────▼─────┐           ┌──────▼──────┐       │
│      │  AGENTS  │           │   CHAINS    │       │
│      │ (ReAct)  │           │  (Sequence) │       │
│      └──────────┘           └─────────────┘       │
│                                                    │
└────────────────────────────────────────────────────┘
                        │
                        │ Construído sobre
                        ▼
┌─────────────────────────────────────────────────────┐
│                   LANGGRAPH                         │
│                                                     │
│         Orchestration Layer (Graph-based)           │
│                                                     │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────┐ │
│  │  Nodes   │──│  Edges   │──│  Checkpointers   │ │
│  │(Actions) │  │ (Routes) │  │  (Persistence)   │ │
│  └──────────┘  └──────────┘  └──────────────────┘ │
│                                                     │
└─────────────────────────────────────────────────────┘
```

### 1.3 Componentes Principais

| Componente | Descrição | Exemplo |
|------------|-----------|---------|
| **LLM** | Interface para modelos de linguagem | ChatOpenAI, ChatAnthropic, ChatGroq |
| **Prompts** | Templates para mensagens | ChatPromptTemplate, SystemMessage |
| **Chains** | Sequências de operações | RunnableSequence via `.pipe()` |
| **Agents** | LLM + Tools + Loop de decisão | ReAct Agent, OpenAI Functions |
| **Tools** | Funções que o agent pode chamar | DynamicStructuredTool, @tool decorator |
| **Memory** | Persistência de histórico | PostgresChatMessageHistory |

---

## 2. Core Concepts: Runnables & LCEL

### 2.1 O que são Runnables?

**Runnable** é a interface base de TUDO no LangChain.

**Conceito**: Qualquer componente que pode ser executado (invocado) com input → output.

**Métodos principais**:
```typescript
interface Runnable<Input, Output> {
  invoke(input: Input): Promise<Output>
  stream(input: Input): AsyncIterator<Output>
  batch(inputs: Input[]): Promise<Output[]>
}
```

**Exemplos de Runnables**:
- LLM (ChatOpenAI)
- Prompt Template
- Output Parser
- Tool
- Agent
- Chain inteira

### 2.2 LCEL (LangChain Expression Language)

**Definição**: Linguagem declarativa para compor Runnables em chains complexas.

**Sintaxe principal**: `.pipe()`

```typescript
const chain = promptTemplate
  .pipe(llm)
  .pipe(outputParser);

// Equivalente a:
const result = outputParser(llm(promptTemplate(input)));
```

### 2.3 RunnableSequence (Chains Sequenciais)

**Quando usar**: Quando a saída de um passo alimenta o próximo.

**Exemplo básico**:
```typescript
import { ChatOpenAI } from "@langchain/openai";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { StringOutputParser } from "@langchain/core/output_parsers";

// 1. Criar componentes
const prompt = ChatPromptTemplate.fromTemplate(
  "Traduza para {language}: {text}"
);
const llm = new ChatOpenAI({ model: "gpt-4" });
const parser = new StringOutputParser();

// 2. Compor chain com .pipe()
const chain = prompt.pipe(llm).pipe(parser);

// 3. Invocar
const result = await chain.invoke({
  language: "português",
  text: "Hello world"
});

console.log(result); // "Olá mundo"
```

**Exemplo avançado** (multi-step):
```typescript
// Chain para análise de sentimento + geração de resposta
const sentimentChain = ChatPromptTemplate
  .fromTemplate("Analyze sentiment of: {text}")
  .pipe(llm)
  .pipe(new StringOutputParser());

const responseChain = ChatPromptTemplate
  .fromTemplate("Generate response for {sentiment} customer: {original_text}")
  .pipe(llm)
  .pipe(new StringOutputParser());

// Compor as duas chains
const fullChain = RunnableSequence.from([
  {
    sentiment: sentimentChain,
    original_text: (input) => input.text
  },
  responseChain
]);

await fullChain.invoke({ text: "Your product is terrible!" });
// Sentiment: negative → Response: "We're sorry to hear..."
```

### 2.4 RunnableParallel (Chains Paralelas)

**Quando usar**: Quando passos podem executar simultaneamente.

**Benefício**: Reduz latência (execução concorrente).

**Exemplo**:
```typescript
import { RunnableParallel } from "@langchain/core/runnables";

// Executar 3 análises em paralelo
const parallelChain = RunnableParallel.from({
  sentiment: sentimentAnalysisChain,
  language: languageDetectionChain,
  topics: topicExtractionChain,
});

const results = await parallelChain.invoke({ text: "..." });
// {
//   sentiment: "positive",
//   language: "en",
//   topics: ["technology", "AI"]
// }
```

### 2.5 Benefícios do LCEL

✅ **Streaming automático**: Todas as chains suportam `.stream()`
✅ **Async nativo**: Baseado em Promises
✅ **Batching**: `.batch()` para processar múltiplos inputs
✅ **Observabilidade**: Logs automáticos no LangSmith
✅ **Paralelização**: RunnableParallel otimiza execução
✅ **Composição**: Chains podem ser compostas recursivamente

---

## 3. LangChain Agents: ReAct Pattern

### 3.1 O que é um Agent?

**Definição**: Um LLM que pode usar ferramentas (tools) para realizar tarefas.

**Diferença de Chain**:
- **Chain**: Fluxo fixo (A → B → C)
- **Agent**: Fluxo dinâmico (LLM decide quais tools usar e quando parar)

### 3.2 ReAct Pattern (Reason + Act)

**Conceito**: O LLM "pensa em voz alta" seguindo o loop:

```
1. THOUGHT: "I need to check the weather"
2. ACTION: call_weather_api(location="NYC")
3. OBSERVATION: "Temperature: 72F, Sunny"
4. THOUGHT: "Now I can answer the user"
5. FINAL ANSWER: "It's 72F and sunny in NYC"
```

**Implementação em LangChain**:
```typescript
import { ChatOpenAI } from "@langchain/openai";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { tool } from "@langchain/core/tools";
import { z } from "zod";

// 1. Definir tools
const weatherTool = tool(
  async ({ location }: { location: string }) => {
    // Chamada real à API
    const response = await fetch(`https://api.weather.com/${location}`);
    return JSON.stringify(await response.json());
  },
  {
    name: "get_weather",
    description: "Get current weather for a location",
    schema: z.object({
      location: z.string().describe("City name"),
    }),
  }
);

// 2. Criar LLM
const llm = new ChatOpenAI({ model: "gpt-4" });

// 3. Criar agent
const agent = createReactAgent({
  llm,
  tools: [weatherTool],
});

// 4. Invocar
const result = await agent.invoke({
  messages: [{ role: "user", content: "What's the weather in NYC?" }]
});

console.log(result.messages[result.messages.length - 1].content);
// "It's 72F and sunny in NYC"
```

### 3.3 Anatomia do ReAct Agent

**Componentes internos**:
1. **System Prompt**: Instrui o LLM a usar tools
2. **Tool Registry**: Lista de ferramentas disponíveis
3. **Agent Executor**: Loop que invoca LLM → Tool → LLM
4. **Output Parser**: Extrai action/thought do output do LLM

**Loop interno** (simplificado):
```typescript
while (true) {
  const llmResponse = await llm.invoke(messages);

  if (llmResponse.hasToolCalls) {
    const toolResults = await executeTools(llmResponse.toolCalls);
    messages.push(llmResponse, toolResults);
  } else {
    return llmResponse.content; // FINAL ANSWER
  }
}
```

### 3.4 Quando ReAct é Suficiente

✅ **Use ReAct quando**:
- Workflow é flexível (LLM decide a ordem)
- Poucas ferramentas (< 10)
- Tarefas simples (FAQ, lookup, cálculos)
- Não há necessidade de garantir ordem específica

❌ **Não use ReAct quando**:
- Workflow deve seguir ordem estrita
- Múltiplos agents precisam colaborar
- Estado complexo precisa ser gerenciado
- Human-in-the-loop é necessário

---

## 4. LangGraph: Além dos Agents

### 4.1 Por que LangGraph foi criado?

**Problema com LangChain Agents**:
- ❌ Fluxo não-determinístico (LLM decide)
- ❌ Difícil debugar (caixa preta)
- ❌ Sem controle de estado explícito
- ❌ Sem suporte a loops/ciclos
- ❌ Difícil adicionar validação humana

**Solução: LangGraph**:
- ✅ Fluxo explícito (grafo de estados)
- ✅ Debuggable (cada passo é visível)
- ✅ Estado compartilhado gerenciável
- ✅ Suporte a loops e ciclos
- ✅ Human-in-the-loop nativo

### 4.2 Arquitetura: Graphs vs Chains

**LangChain (DAG - Directed Acyclic Graph)**:
```
A → B → C → D
(sem loops, fluxo linear)
```

**LangGraph (Cyclic Graph)**:
```
    ┌──→ B ───┐
A ──┤         ├──→ D
    └──→ C ───┘
         ↑
         └─── Loop possível
```

### 4.3 Conceitos Fundamentais

#### **State** (Estado Compartilhado)
Estrutura de dados que todos os nodes podem ler/modificar.

```typescript
interface AgentState {
  messages: BaseMessage[];
  next: string;
  loopCount: number;
}
```

#### **Nodes** (Nós = Funções)
Funções que recebem state e retornam state atualizado.

```typescript
function myNode(state: AgentState): Partial<AgentState> {
  // Lógica do node
  return {
    messages: [...state.messages, new AIMessage("Done")],
    loopCount: state.loopCount + 1
  };
}
```

#### **Edges** (Arestas = Transições)
Definem qual node executar a seguir.

**Tipos**:
- **Fixed Edge**: Sempre vai para o mesmo node
- **Conditional Edge**: Decide baseado no state

```typescript
// Fixed edge
graph.addEdge("nodeA", "nodeB");

// Conditional edge
graph.addConditionalEdges(
  "nodeA",
  (state) => {
    if (state.loopCount > 5) return "end";
    return "nodeB";
  }
);
```

### 4.4 LangGraph vs LangChain

| Aspecto | LangChain | LangGraph |
|---------|-----------|-----------|
| **Estrutura** | Chain (DAG) | Graph (Cyclic) |
| **Fluxo** | Linear/fixo | Dinâmico/condicional |
| **Estado** | Implícito (messages) | Explícito (State object) |
| **Loops** | ❌ Não suporta | ✅ Suporta |
| **Controle** | LLM decide | Developer define |
| **Debugging** | Difícil | Fácil (cada step visível) |
| **Human-in-loop** | ❌ Não nativo | ✅ Nativo (checkpoints) |
| **Complexidade** | Baixa | Média/Alta |
| **Casos de uso** | Simples, protótipos | Produção, multi-agent |

---

## 5. StateGraph: Workflows Complexos

### 5.1 Anatomia de um StateGraph

**Passo a passo**:
1. Definir State schema
2. Criar graph
3. Adicionar nodes
4. Adicionar edges
5. Compilar
6. Invocar

### 5.2 Exemplo Completo: Customer Support Agent

```typescript
import { StateGraph, END } from "@langchain/langgraph";
import { BaseMessage } from "@langchain/core/messages";

// 1. DEFINIR STATE
interface SupportState {
  messages: BaseMessage[];
  customerVerified: boolean;
  issueType: "refund" | "cancel" | "support" | null;
  actionTaken: string | null;
}

// 2. CRIAR GRAPH
const graph = new StateGraph<SupportState>({
  channels: {
    messages: { value: (x, y) => x.concat(y) },
    customerVerified: { value: (x, y) => y ?? x },
    issueType: { value: (x, y) => y ?? x },
    actionTaken: { value: (x, y) => y ?? x },
  }
});

// 3. ADICIONAR NODES

// Node: Verificar cliente
async function verifyCustomer(state: SupportState) {
  const lastMessage = state.messages[state.messages.length - 1];
  // Lógica de verificação (ex: buscar no DB)
  const isVerified = await checkCustomerInDB(lastMessage.content);

  return {
    customerVerified: isVerified,
    messages: [
      new AIMessage(
        isVerified
          ? "Cliente verificado. Como posso ajudar?"
          : "Não consegui verificar. Por favor, forneça seu email."
      )
    ]
  };
}

// Node: Classificar issue
async function classifyIssue(state: SupportState) {
  const llm = new ChatOpenAI({ model: "gpt-4" });
  const response = await llm.invoke([
    new SystemMessage("Classifique a issue como: refund, cancel, ou support"),
    ...state.messages
  ]);

  const issueType = response.content.toLowerCase().includes("refund")
    ? "refund"
    : response.content.toLowerCase().includes("cancel")
    ? "cancel"
    : "support";

  return { issueType };
}

// Node: Processar refund
async function processRefund(state: SupportState) {
  // Lógica de refund
  await triggerRefund(state.messages);

  return {
    actionTaken: "refund_processed",
    messages: [new AIMessage("Seu reembolso foi processado!")]
  };
}

// Node: Escalar para humano
async function escalateToHuman(state: SupportState) {
  await notifyHumanAgent(state);

  return {
    actionTaken: "escalated",
    messages: [new AIMessage("Um agente humano vai te atender em breve.")]
  };
}

// 4. ADICIONAR EDGES

graph.addNode("verify", verifyCustomer);
graph.addNode("classify", classifyIssue);
graph.addNode("refund", processRefund);
graph.addNode("escalate", escalateToHuman);

// Entry point
graph.setEntryPoint("verify");

// Conditional edge após verificação
graph.addConditionalEdges(
  "verify",
  (state) => state.customerVerified ? "classify" : END
);

// Conditional edge após classificação
graph.addConditionalEdges(
  "classify",
  (state) => {
    if (state.issueType === "refund") return "refund";
    return "escalate";
  }
);

// Fixed edges para finalizar
graph.addEdge("refund", END);
graph.addEdge("escalate", END);

// 5. COMPILAR
const app = graph.compile();

// 6. INVOCAR
const result = await app.invoke({
  messages: [new HumanMessage("Quero reembolso do pedido #1234")],
  customerVerified: false,
  issueType: null,
  actionTaken: null
});

console.log(result.actionTaken); // "refund_processed"
```

### 5.3 Visualização do Grafo

```
┌──────────────┐
│  START       │
└──────┬───────┘
       │
       ▼
┌──────────────┐
│   verify     │
└──────┬───────┘
       │
       ├─── [verified?]
       │
       ▼ Yes
┌──────────────┐
│   classify   │
└──────┬───────┘
       │
       ├─── [issueType?]
       │
       ├──→ refund ──→ END
       │
       └──→ escalate ─→ END
```

---

## 6. Memory & Checkpointers

### 6.1 Problema: Agentes sem Memória

Sem checkpointer:
```
User: "Meu nome é João"
Agent: "Olá! Como posso ajudar?"

User: "Qual meu nome?"
Agent: "Não sei." ❌
```

Com checkpointer:
```
User: "Meu nome é João"
Agent: "Olá João! Como posso ajudar?"

User: "Qual meu nome?"
Agent: "Seu nome é João." ✅
```

### 6.2 Checkpointers em LangGraph

**Definição**: Persistence layer que salva snapshots do state a cada passo.

**Capacidades**:
- ✅ Memória entre interações
- ✅ Pausar/resumir workflows
- ✅ Human-in-the-loop
- ✅ Rollback para estados anteriores
- ✅ Fault-tolerance

### 6.3 Tipos de Checkpointers

#### **MemorySaver** (Development)
```typescript
import { MemorySaver } from "@langchain/langgraph";

const checkpointer = new MemorySaver();

const app = graph.compile({
  checkpointer
});

// Invocar com thread_id
await app.invoke(
  { messages: [new HumanMessage("Hello")] },
  { configurable: { thread_id: "user-123" } }
);

// Próxima mensagem na mesma thread
await app.invoke(
  { messages: [new HumanMessage("What's my name?")] },
  { configurable: { thread_id: "user-123" } } // Mesmo thread_id!
);
```

⚠️ **Limitação**: Dados perdem quando servidor reinicia.

#### **PostgresSaver** (Production)
```typescript
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";

const checkpointer = PostgresSaver.fromConnString(
  process.env.POSTGRES_CONNECTION_STRING!
);

// Primeira vez: criar tabelas
await checkpointer.setup();

const app = graph.compile({ checkpointer });

// Usar normalmente
await app.invoke(
  { messages: [...] },
  { configurable: { thread_id: "conversation-abc" } }
);
```

✅ **Benefícios**:
- Persistência durável
- Suporta múltiplos workers
- Permite analytics (queries SQL)
- Escalável

### 6.4 Thread Management

**Conceito**: `thread_id` identifica uma conversa/sessão única.

**Exemplos de thread_id**:
- Session ID: `session-123`
- User ID: `user-456`
- Conversation ID: `conv-abc-def`

**Boas práticas**:
```typescript
// ❌ Ruim: Mesmo thread para todos
{ thread_id: "default" }

// ✅ Bom: Thread por sessão
{ thread_id: session.id }

// ✅ Ótimo: Thread por user + conversation
{ thread_id: `${user.id}-${conversation.id}` }
```

### 6.5 Explorando Checkpoints Salvos

```typescript
// Listar todos os checkpoints de uma thread
const checkpoints = await checkpointer.list({
  configurable: { thread_id: "user-123" }
});

checkpoints.forEach(cp => {
  console.log(cp.id, cp.ts, cp.channel_values);
});

// Restaurar checkpoint específico
const state = await checkpointer.get({
  configurable: {
    thread_id: "user-123",
    checkpoint_id: "checkpoint-xyz"
  }
});
```

---

## 7. Multi-Agent Systems

### 7.1 Por que Multi-Agent?

**Single Agent**:
```
User → Generic Agent → Response
(Um agent faz tudo, prompts gigantes)
```

**Multi-Agent**:
```
User → Supervisor Agent
         ├─→ Research Agent (especialista em busca)
         ├─→ Writer Agent (especialista em escrita)
         └─→ Code Agent (especialista em código)
```

**Benefícios**:
- ✅ Prompts menores e focados
- ✅ Especialização (cada agent é expert em 1 coisa)
- ✅ Paralelização (agents executam em paralelo)
- ✅ Manutenção mais fácil

### 7.2 Padrão: Supervisor

**Arquitetura**:
```
┌─────────────────────────────────────────┐
│           Supervisor Agent              │
│  (Decide qual specialist chamar)        │
└───┬─────────────┬──────────────┬────────┘
    │             │              │
    ▼             ▼              ▼
┌────────┐   ┌────────┐    ┌──────────┐
│Research│   │ Writer │    │  Coder   │
│ Agent  │   │ Agent  │    │  Agent   │
└────────┘   └────────┘    └──────────┘
```

**Implementação**:
```typescript
interface MultiAgentState {
  messages: BaseMessage[];
  next: "research" | "writer" | "coder" | "end";
}

// Supervisor node
async function supervisor(state: MultiAgentState) {
  const llm = new ChatOpenAI({ model: "gpt-4" });

  const prompt = `Você é um supervisor. Analise a tarefa e decida qual agent chamar:
- research: Para buscar informações online
- writer: Para escrever textos
- coder: Para escrever código
- end: Se a tarefa está completa

Tarefa atual: ${state.messages[state.messages.length - 1].content}`;

  const response = await llm.invoke([new SystemMessage(prompt)]);

  return {
    next: response.content.toLowerCase() // "research" | "writer" | "coder" | "end"
  };
}

// Research agent
async function researchAgent(state: MultiAgentState) {
  // Lógica de pesquisa
  const results = await webSearch(state.messages);

  return {
    messages: [new AIMessage(`Encontrei: ${results}`)],
    next: "supervisor" // Volta pro supervisor
  };
}

// Writer agent
async function writerAgent(state: MultiAgentState) {
  const llm = new ChatOpenAI({ model: "gpt-4" });
  const article = await llm.invoke([
    new SystemMessage("Você é um escritor expert"),
    ...state.messages
  ]);

  return {
    messages: [new AIMessage(article.content)],
    next: "supervisor"
  };
}

// Criar graph
const graph = new StateGraph<MultiAgentState>({ ... });

graph.addNode("supervisor", supervisor);
graph.addNode("research", researchAgent);
graph.addNode("writer", writerAgent);
graph.addNode("coder", coderAgent);

graph.setEntryPoint("supervisor");

// Conditional routing
graph.addConditionalEdges(
  "supervisor",
  (state) => state.next // Supervisor decide próximo node
);

// Agents voltam pro supervisor
graph.addEdge("research", "supervisor");
graph.addEdge("writer", "supervisor");
graph.addEdge("coder", "supervisor");

const app = graph.compile();
```

### 7.3 Padrão: Hierarchical Teams

**Arquitetura**:
```
        CEO Agent
            │
    ┌───────┼───────┐
    ▼       ▼       ▼
Research  Sales   Dev
  Team    Team    Team
    │       │       │
  ┌─┴─┐   ┌─┴─┐   ┌─┴─┐
  │   │   │   │   │   │
 Web DB  CRM Email FE BE
```

**Quando usar**:
- Organização complexa
- > 5 agents
- Hierarquias claras

---

## 8. Patterns Avançados

### 8.1 Human-in-the-Loop (HITL)

**Conceito**: Pausar workflow para aprovação humana.

**Implementação**:
```typescript
import { interrupt } from "@langchain/langgraph";

async function criticalAction(state: State) {
  // Pausar e pedir aprovação humana
  const approved = await interrupt({
    message: "Aprovar ação de delete?",
    options: ["yes", "no"]
  });

  if (approved === "yes") {
    await deleteData();
    return { actionTaken: "deleted" };
  }

  return { actionTaken: "cancelled" };
}
```

**Fluxo**:
```
1. Agent executa até node com interrupt()
2. Estado é salvo (checkpoint)
3. Workflow pausa
4. Humano responde
5. Workflow resume do checkpoint
```

### 8.2 Conditional Loops

**Use case**: Retry até sucesso.

```typescript
async function fetchWithRetry(state: State) {
  try {
    const data = await fetchAPI();
    return { data, retries: 0 };
  } catch (error) {
    return { retries: state.retries + 1, error };
  }
}

graph.addConditionalEdges(
  "fetch",
  (state) => {
    if (state.data) return "success";
    if (state.retries >= 3) return "fail";
    return "fetch"; // Loop back!
  }
);
```

### 8.3 Subgraphs

**Conceito**: Graph dentro de outro graph.

```typescript
// Subgraph: Email validation
const emailValidationGraph = new StateGraph({ ... });
emailValidationGraph.addNode("checkFormat", ...);
emailValidationGraph.addNode("verifyDomain", ...);
const emailValidator = emailValidationGraph.compile();

// Main graph
const mainGraph = new StateGraph({ ... });
mainGraph.addNode("validateEmail", async (state) => {
  // Invocar subgraph
  const result = await emailValidator.invoke({ email: state.email });
  return { emailValid: result.valid };
});
```

---

## 9. Quando Usar O Quê?

### 9.1 Decision Tree

```
Sua tarefa é...

├─ Simples (FAQ, lookup, cálculo)?
│  └─→ Use LangChain Chain (LCEL + .pipe())
│
├─ Precisa de tools mas workflow é flexível?
│  └─→ Use LangChain ReAct Agent
│
├─ Workflow deve seguir ordem específica?
│  ├─ Linear (A → B → C)?
│  │  └─→ Use LangChain Chain
│  │
│  └─ Com loops/condicionais?
│     └─→ Use LangGraph StateGraph
│
├─ Precisa de memória persistente?
│  └─→ Use LangGraph + PostgresSaver
│
└─ Multi-agent collaboration?
   └─→ Use LangGraph Multi-Agent (Supervisor pattern)
```

### 9.2 Tabela Comparativa

| Caso de Uso | LangChain Chain | ReAct Agent | LangGraph StateGraph |
|-------------|----------------|-------------|---------------------|
| **Tradução de texto** | ✅ Ideal | ⚠️ Overkill | ❌ Overkill |
| **FAQ Bot** | ✅ Ideal | ✅ Bom | ⚠️ Overkill |
| **RAG Simples** | ✅ Ideal | ✅ Bom | ⚠️ Overkill |
| **Customer Support** | ❌ Limitado | ⚠️ OK | ✅ Ideal |
| **Multi-step workflow** | ⚠️ Possível | ❌ Difícil | ✅ Ideal |
| **Multi-agent system** | ❌ Não suporta | ❌ Não suporta | ✅ Ideal |
| **Human-in-the-loop** | ❌ Não suporta | ❌ Difícil | ✅ Nativo |
| **Debugging** | ⚠️ Médio | ⚠️ Difícil | ✅ Fácil |
| **Produção crítica** | ✅ Estável | ⚠️ Imprevisível | ✅ Controlado |

---

## 10. Exercícios Práticos

### Nível 1: Básico (LangChain)

**Exercício 1.1**: Criar chain de tradução
- Input: Texto em inglês
- Output: Texto em português

**Exercício 1.2**: Criar RAG simples
- Carregar documentos
- Criar embeddings
- Buscar + gerar resposta

**Exercício 1.3**: Criar ReAct agent com 2 tools
- Tool 1: Calculadora
- Tool 2: Busca Wikipedia

### Nível 2: Intermediário (LangGraph)

**Exercício 2.1**: Criar StateGraph de aprovação
- Node 1: Classificar request (low/high priority)
- Node 2 (conditional): Low → Auto-approve, High → Human approval
- Node 3: Execute action

**Exercício 2.2**: Adicionar PostgresSaver
- Salvar conversas
- Implementar "recall" (buscar histórico)

**Exercício 2.3**: Criar retry loop
- Tentar ação até 3x
- Se falhar, escalar para humano

### Nível 3: Avançado (Multi-Agent)

**Exercício 3.1**: Criar sistema Supervisor + 2 specialists
- Supervisor: Decide qual specialist chamar
- Specialist 1: Pesquisador (web search)
- Specialist 2: Escritor (gera conteúdo)

**Exercício 3.2**: Implementar Human-in-the-loop
- Agent coleta dados
- Pausa para validação humana
- Continua baseado no feedback

**Exercício 3.3**: Criar pipeline completo
- Lead entra via WhatsApp
- Qualifier agent qualifica
- Se qualificado → Sales agent agenda call
- Se não → Nurture agent envia materiais

---

## 📚 Recursos Adicionais

### Documentação Oficial
- LangChain.js: https://docs.langchain.com/oss/javascript/langchain/overview
- LangGraph: https://langchain-ai.github.io/langgraphjs/

### Tutoriais Recomendados (2025)
- DataCamp: "How to Build LangGraph Agents" (Julho 2025)
- Real Python: "LangGraph: Build Stateful AI Agents" (2025)
- Medium: "Building Multi-Agent Systems with LangGraph" (Agosto 2025)

### Comunidade
- Discord LangChain: https://discord.gg/langchain
- GitHub Discussions: https://github.com/langchain-ai/langgraphjs/discussions

### Repositórios de Exemplo
- LangGraph Examples: https://github.com/langchain-ai/langgraph-examples
- LangChain Academy: https://github.com/langchain-ai/langchain-academy

---

## 🎯 Próximos Passos para Você

**Caminho de Aprendizado Recomendado**:

1. **Semana 1**: Conceitos básicos
   - [ ] Ler seções 1-3 deste guia
   - [ ] Fazer exercícios nível 1
   - [ ] Explorar LCEL na prática

2. **Semana 2**: LangGraph fundamentals
   - [ ] Ler seções 4-6 deste guia
   - [ ] Criar primeiro StateGraph
   - [ ] Implementar checkpointer

3. **Semana 3**: Patterns avançados
   - [ ] Ler seções 7-8 deste guia
   - [ ] Fazer exercícios nível 2-3
   - [ ] Criar multi-agent system

4. **Semana 4**: Aplicar no Exodus
   - [ ] Migrar 1 agent existente para StateGraph customizado
   - [ ] Implementar pattern avançado (HITL ou multi-agent)
   - [ ] Documentar learnings

---

**Autor**: Claude Code
**Data**: 2025-01-19
**Versão**: 1.0
