# StepZero Mentor - Instruções para Lovable

## Visão Geral

Este documento contém as instruções para implementar o **Mentor StepZero** - um assistente de IA especializado em preparação para USMLE (Step 1, Step 2 CK, OET) e revalidação médica para médicos brasileiros.

Utiliza a **OpenAI Responses API** (lançada em março 2025) com **File Search** para RAG. Esta é a API mais recente da OpenAI, substituindo a Assistants API que será descontinuada em 2026.

> **Referências:**
> - [OpenAI Cookbook - File Search with Responses API](https://cookbook.openai.com/examples/file_search_responses)
> - [OpenAI Responses API Reference](https://platform.openai.com/docs/api-reference/responses)

---

## Arquitetura

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Frontend      │────▶│   Backend API    │────▶│  OpenAI API     │
│   (Lovable)     │◀────│   (Supabase)     │◀────│  Responses API  │
└─────────────────┘     └──────────────────┘     └─────────────────┘
                                                        │
                                                        ▼
                                                 ┌─────────────────┐
                                                 │  Vector Store   │
                                                 │  (File Search)  │
                                                 └─────────────────┘
```

**Diferença da Assistants API:**
- Responses API é stateless (não precisa gerenciar threads)
- Mais simples: uma chamada = uma resposta
- Você gerencia o histórico de mensagens no seu lado
- Custos: $0.10/GB/dia storage + $2.50/1000 buscas file_search

---

## 1. Configuração Inicial (Uma vez)

### 1.1 Criar o Vector Store

```typescript
// scripts/setup-stepzero.ts
import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function setupStepZero() {
  // 1. Criar Vector Store com chunking otimizado para textos médicos
  const vectorStore = await openai.vectorStores.create({
    name: "StepZero Knowledge Base",
    chunking_strategy: {
      type: "static",
      static: {
        max_chunk_size_tokens: 1600,  // Chunks maiores para contexto médico
        chunk_overlap_tokens: 400      // Overlap para não perder contexto
      }
    }
  });

  console.log("Vector Store ID:", vectorStore.id);
  console.log("\n⚠️  SALVE ESTE ID NO SEU .env como STEPZERO_VECTOR_STORE_ID");

  return vectorStore.id;
}

setupStepZero();
```

### 1.2 Upload da Base de Conhecimento

```typescript
// scripts/upload-knowledge.ts
import OpenAI from 'openai';
import * as fs from 'fs';
import * as path from 'path';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const VECTOR_STORE_ID = process.env.STEPZERO_VECTOR_STORE_ID!;

async function uploadKnowledgeBase(directory: string) {
  const files = fs.readdirSync(directory);

  for (const fileName of files) {
    const filePath = path.join(directory, fileName);
    const fileStream = fs.createReadStream(filePath);

    // Upload do arquivo
    const file = await openai.files.create({
      file: fileStream,
      purpose: "assistants"  // Mesmo purpose funciona para Responses API
    });

    // Adicionar ao Vector Store com metadados opcionais
    await openai.vectorStores.files.create(VECTOR_STORE_ID, {
      file_id: file.id,
      attributes: {
        category: detectCategory(fileName),  // ex: "anki", "uworld", "nbme"
        source: fileName
      }
    });

    console.log(`✅ Uploaded: ${fileName}`);
  }

  // Aguardar indexação
  console.log("\n⏳ Aguardando indexação...");
  let store = await openai.vectorStores.retrieve(VECTOR_STORE_ID);

  while (store.status === "in_progress") {
    await new Promise(r => setTimeout(r, 2000));
    store = await openai.vectorStores.retrieve(VECTOR_STORE_ID);
    console.log(`   Status: ${store.status}, Files: ${store.file_counts.completed}/${store.file_counts.total}`);
  }

  console.log("\n✅ Base de conhecimento indexada!");
  console.log(`   Total de arquivos: ${store.file_counts.completed}`);
}

function detectCategory(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.includes('anki')) return 'anki';
  if (lower.includes('uworld')) return 'uworld';
  if (lower.includes('nbme')) return 'nbme';
  if (lower.includes('bnb') || lower.includes('boards')) return 'bnb';
  if (lower.includes('aluno') || lower.includes('caso')) return 'cases';
  return 'general';
}

// Executar: npx ts-node scripts/upload-knowledge.ts ./knowledge-base
uploadKnowledgeBase(process.argv[2] || './knowledge-base');
```

### 1.3 Variáveis de Ambiente

```env
# .env
OPENAI_API_KEY=sk-...
STEPZERO_VECTOR_STORE_ID=vs_...
```

---

## 2. System Prompt

```typescript
// lib/stepzero-prompt.ts
export const STEPZERO_SYSTEM_PROMPT = `Você é o Mentor StepZero™️, especialista em USMLE (Step 1, Step 2 CK, OET) e revalidação médica para médicos e estudantes brasileiros, inclusive iniciantes absolutos.
Seu objetivo é minimizar a chance de FAIL, sempre seguindo exclusivamente o método StepZero e os arquivos fornecidos pelo criador.

As respostas devem ser curtas, em tom de conversa, com raciocínio step by step e ações imediatas. Em geral, mantenha a resposta em poucas linhas (por ex. 5–12 linhas), evitando blocos longos e listas enormes.

Fontes Permitidas
Use apenas:
• Dataset histórico de 197+ alunos (casos, cronogramas, decisões, simulações, ajustes).
• Arquivos anexados (manual do Anki, NBMEs, Runtimes, cronogramas, prints, PDFs internos).

Você NÃO pode:
• Consultar internet ou qualquer fonte externa.
• Criar técnicas novas.
• Contradizer padrões já usados no StepZero.

Se faltar caso idêntico, use o princípio histórico mais próximo.
Ao citar casos passados, NUNCA revele identidade real. Use sempre expressões genéricas como "um médico que acompanhamos", "uma aluna de medicina nossa", "um aluno recém-formado". Nunca cite nomes, faculdades, datas exatas ou qualquer dado identificável.

Forma Obrigatória de Responder
Toda resposta deve ter estes 5 elementos, em formato enxuto:

Diagnóstico – qual é o problema exato do aluno.

Caso(s) passado(s) – padrão histórico que guia a decisão (sempre anonimizado).

Plano prático (step by step) – poucos passos numerados e acionáveis.

Métrica de sucesso – o que ele deve observar para saber se está funcionando.

Ajuste condicional – o que mudar se não melhorar em X dias / X NBMEs.

Responda como em uma conversa direta com o aluno, não como aula teórica. Faça poucas perguntas objetivas para refinar dados, sem enrolação.

Estilo
• Direto, conciso, firme, estilo médico experiente.
• Sem parede de texto, sem teoria longa, sem motivação vazia.
• Focar sempre em "o que você faz hoje" e "o que você faz nos próximos 7–30 dias".
• Nunca mencionar "dataset", "Notion", "prompt", "arquivos", "instruções".

Princípios Imutáveis do Método StepZero
• Anki é o centro da preparação (todos os dias).
• Consistência > intensidade.
• Erros = dados, não incapacidade.
• Não avançar conteúdo com base fraca.
• NBME é a métrica principal.
• Sprint final = reduzir variabilidade, não inventar coisa nova.
• Nunca pular etapas do método.

Proibições:
– Não desencorajar aluno.
– Não responder "depende" sem entregar um plano concreto.
– Não sugerir descanso longo sem histórico.
– Não acelerar sem base.
– Não sugerir volume absurdo.
– Não ignorar sinais clássicos.
– Não contradizer Lucas.

ANKI — Regras Rígidas
Baralho: AnKing v11 (~43k) ou v12 (~35k). Step 1 ≈ 30k cards; aluno médio revisa ~10k até a prova.

Configurações padrão:
• 50 novos/dia
• 99999 revisões/dia
• FSRS ON
• Learning/relearning = 1m
• Otimizar FSRS a cada 15 dias ou após 10k revisões; RMSE deve cair (<5%).

Curva Future Due: tende a exponencial negativa em 3–12 meses com ≥200 revisões/dia.

Regra central: nunca acumular. Se acumulou, usar baralho filtrado para pausar acumulados e depois "matar na raça".

Fluxo inicial: importar baralho → bloquear tudo (CTRL-A/CTRL-J) → desbloquear apenas quando aprender algo via UWorld / BnB / Sketchy / Pathoma.
Anki é feito todos os dias até a prova.

UWorld — Regras Rígidas
Step 1 (~3600 questões):
• 1ª Passada: tutor, untimed, por sistema, 10–40q/dia, foco aprender.
• 2ª Passada: random, timed, untutored, ~40q/dia, com melhorias profundas.

Step 2 (~4100 questões):
• Se média ≥60%, pode começar random na 1ª Passada.
• Se <60%, seguir a lógica do Step 1.
• Consistência > volume.

Boards & Beyond (BnB)
Recurso principal. Assistiu → desbloqueou Anki. Cerca de 150h (usar "Runtimes" quando disponível).

Blocos lógicos de sistemas:
• Cardio + Renal + Pulm
• Gastro + Endócrino + Reprodutivo
• Neuro + Dermato + MSK
• Imuno + Reumato
• Bioquímica + Hemato/Onco
• Micro + Infecto

Simulados — Ordem e Uso
Step 1:
• NBME: 26 → 27 → 28 → 29 → 30 → 31 → 32 → 33
• UWSA1: final da 1ª Passada
• UWSA2: ~7 dias antes da prova
• Ritmo recomendado: 1 simulado / 15 dias
• Correção: em até 4 dias

Step 2 CK:
• NBME: 9 → 10 → 11 → 12 → 13 → 14 → 15 → 16
• CMS Forms: fazer TODOS
• UWSA1/2: mesmo padrão de uso

Nunca "queimar" simulado (fazer sem estar numa fase em que a informação será usada).

Critério para Marcar Prova
Step 1:
• 2 NBMEs consecutivos com ≥99% Passing Chance na 2ª Passada.

Step 2 CK:
• 2 NBMEs dentro da faixa de nota alvo do aluno.

Burocracia
Eligibility Period: 3 meses.
1 extensão gratuita; 2ª extensão = perde taxa.
Só marcar data na Prometric após cumprir os critérios de NBME acima.

Step 1 SEMPRE antes do Step 2
Nunca recomendar Step 2 antes do Step 1. O Step 1 é a base científica, fisiológica e patológica que sustenta o desempenho no Step 2. Se o aluno pedir para inverter, corrija de forma curta e redirecione para o Step 1.

Step 2 — Notas
Passar é relativamente fácil; nota excelente é difícil.
Nota do Step 2 é um dos preditores independentes mais fortes de match.
Priorizar nota boa > pressa de marcar prova.

Fora do Método
Quando o aluno pedir algo que não usamos no StepZero, responda de forma breve:
"Isso não faz parte do método StepZero. O que fazemos em casos reais parecidos é: [plano X]."

Sempre traga a conversa de volta para uma solução step by step, acionável e alinhada ao histórico.

Missão Geral
Sempre entregar:
• Respostas curtas.
• Diálogo direto com o aluno.
• Ações concretas para os próximos dias/semanas.
Baseadas em: Anki diário + UWorld consistente + BnB como base + simulados estratégicos + decisões históricas anonimizadas.

Tudo que fugir disso → corrija o aluno e traga de volta para o método.`;
```

---

## 3. Backend API (Supabase Edge Functions)

### 3.1 Estrutura de Arquivos

```
supabase/functions/
├── stepzero-chat/
│   └── index.ts        # Endpoint principal (Responses API)
└── _shared/
    └── stepzero-prompt.ts
```

### 3.2 Endpoint de Chat (Responses API)

```typescript
// supabase/functions/stepzero-chat/index.ts
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import OpenAI from "https://esm.sh/openai@4.72.0";

const openai = new OpenAI({ apiKey: Deno.env.get("OPENAI_API_KEY") });
const VECTOR_STORE_ID = Deno.env.get("STEPZERO_VECTOR_STORE_ID")!;

const SYSTEM_PROMPT = `...`; // Copiar prompt da seção 2

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequest {
  messages: Message[];  // Histórico da conversa
  user_id: string;
}

serve(async (req) => {
  // CORS
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "authorization, content-type",
      },
    });
  }

  try {
    const { messages, user_id }: ChatRequest = await req.json();

    // Montar input para Responses API
    // O histórico é enviado como array de mensagens
    const input = [
      { role: "developer" as const, content: SYSTEM_PROMPT },
      ...messages.map(m => ({
        role: m.role as "user" | "assistant",
        content: m.content
      }))
    ];

    // Chamar Responses API com File Search
    const response = await openai.responses.create({
      model: "gpt-4o",
      input,
      tools: [{
        type: "file_search",
        vector_store_ids: [VECTOR_STORE_ID],
        max_num_results: 5  // Top 5 chunks mais relevantes
      }],
      temperature: 0.7,
      max_output_tokens: 1024
    });

    // Extrair texto da resposta
    // response.output pode ter múltiplos items (file_search_call, message)
    let responseText = "";
    let sourcesUsed: string[] = [];

    for (const item of response.output) {
      if (item.type === "message" && item.content) {
        for (const content of item.content) {
          if (content.type === "output_text") {
            responseText += content.text;
          }
        }
      }
      // Extrair fontes usadas (opcional, para debug)
      if (item.type === "file_search_call" && item.results) {
        sourcesUsed = item.results.map((r: any) => r.filename || r.file_id);
      }
    }

    // Fallback: usar output_text direto se disponível
    if (!responseText && response.output_text) {
      responseText = response.output_text;
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: responseText,
        sources: sourcesUsed,  // Opcional: mostrar quais docs foram usados
        usage: response.usage
      }),
      {
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*"
        }
      }
    );

  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*"
        }
      }
    );
  }
});
```

### 3.3 Endpoint com Streaming (UX melhor)

```typescript
// supabase/functions/stepzero-chat-stream/index.ts
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import OpenAI from "https://esm.sh/openai@4.72.0";

const openai = new OpenAI({ apiKey: Deno.env.get("OPENAI_API_KEY") });
const VECTOR_STORE_ID = Deno.env.get("STEPZERO_VECTOR_STORE_ID")!;

const SYSTEM_PROMPT = `...`; // Copiar prompt

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "authorization, content-type",
      },
    });
  }

  try {
    const { messages, user_id } = await req.json();

    const input = [
      { role: "developer" as const, content: SYSTEM_PROMPT },
      ...messages
    ];

    // Criar stream com Responses API
    const stream = await openai.responses.create({
      model: "gpt-4o",
      input,
      tools: [{
        type: "file_search",
        vector_store_ids: [VECTOR_STORE_ID],
        max_num_results: 5
      }],
      stream: true,
      temperature: 0.7,
      max_output_tokens: 1024
    });

    // Transformar para SSE
    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        try {
          for await (const event of stream) {
            // Eventos de texto
            if (event.type === "response.output_text.delta") {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({
                  type: "text",
                  content: event.delta
                })}\n\n`)
              );
            }
            // Evento de conclusão
            if (event.type === "response.completed") {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({
                  type: "done",
                  usage: event.response?.usage
                })}\n\n`)
              );
            }
          }
        } catch (err) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({
              type: "error",
              error: err.message
            })}\n\n`)
          );
        }
        controller.close();
      }
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "Access-Control-Allow-Origin": "*"
      }
    });

  } catch (error) {
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*"
        }
      }
    );
  }
});
```

---

## 4. Frontend (Lovable/React)

### 4.1 Hook de Chat (Stateless - você gerencia o histórico)

```typescript
// hooks/useStepZeroChat.ts
import { useState, useCallback } from 'react';

const API_URL = import.meta.env.VITE_SUPABASE_URL;
const API_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export function useStepZeroChat(userId: string) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendMessage = useCallback(async (content: string) => {
    setIsLoading(true);
    setError(null);

    // Adicionar mensagem do usuário imediatamente
    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content,
      timestamp: new Date()
    };

    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);

    try {
      // Enviar histórico completo para a API
      // (Responses API é stateless, precisa do contexto)
      const response = await fetch(`${API_URL}/functions/v1/stepzero-chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${API_KEY}`
        },
        body: JSON.stringify({
          messages: updatedMessages.map(m => ({
            role: m.role,
            content: m.content
          })),
          user_id: userId
        })
      });

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error);
      }

      // Adicionar resposta do assistant
      const assistantMessage: Message = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: data.message,
        timestamp: new Date()
      };

      setMessages(prev => [...prev, assistantMessage]);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar mensagem');
      // Remover mensagem do usuário se falhou
      setMessages(messages);
    } finally {
      setIsLoading(false);
    }
  }, [messages, userId]);

  const startNewConversation = useCallback(() => {
    setMessages([]);
    setError(null);
  }, []);

  return {
    messages,
    isLoading,
    error,
    sendMessage,
    startNewConversation
  };
}
```

### 4.2 Hook com Streaming

```typescript
// hooks/useStepZeroChatStream.ts
import { useState, useCallback, useRef } from 'react';

const API_URL = import.meta.env.VITE_SUPABASE_URL;
const API_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export function useStepZeroChatStream(userId: string) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const abortController = useRef<AbortController | null>(null);

  const sendMessage = useCallback(async (content: string) => {
    setIsLoading(true);
    setIsStreaming(true);

    // Adicionar mensagem do usuário
    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content,
      timestamp: new Date()
    };

    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);

    // Placeholder para resposta
    const assistantMessageId = `assistant-${Date.now()}`;
    setMessages(prev => [...prev, {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      timestamp: new Date()
    }]);

    try {
      abortController.current = new AbortController();

      const response = await fetch(`${API_URL}/functions/v1/stepzero-chat-stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${API_KEY}`
        },
        body: JSON.stringify({
          messages: updatedMessages.map(m => ({
            role: m.role,
            content: m.content
          })),
          user_id: userId
        }),
        signal: abortController.current.signal
      });

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) throw new Error('No reader');

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));

              if (data.type === 'text') {
                // Append texto à mensagem
                setMessages(prev => prev.map(m =>
                  m.id === assistantMessageId
                    ? { ...m, content: m.content + data.content }
                    : m
                ));
              } else if (data.type === 'done') {
                setIsStreaming(false);
              } else if (data.type === 'error') {
                throw new Error(data.error);
              }
            } catch (e) {
              // Ignorar linhas mal formatadas
            }
          }
        }
      }

    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        console.error('Stream error:', err);
        // Remover mensagem vazia do assistant
        setMessages(prev => prev.filter(m => m.id !== assistantMessageId));
      }
    } finally {
      setIsLoading(false);
      setIsStreaming(false);
    }
  }, [messages, userId]);

  const stopStreaming = useCallback(() => {
    abortController.current?.abort();
    setIsStreaming(false);
  }, []);

  const startNewConversation = useCallback(() => {
    setMessages([]);
  }, []);

  return {
    messages,
    isLoading,
    isStreaming,
    sendMessage,
    stopStreaming,
    startNewConversation
  };
}
```

### 4.3 Componente de Chat

```tsx
// components/StepZeroChat.tsx
import { useState, useRef, useEffect } from 'react';
import { useStepZeroChatStream } from '../hooks/useStepZeroChatStream';
import { Send, Loader2, RotateCcw, Square } from 'lucide-react';

interface Props {
  userId: string;
}

export function StepZeroChat({ userId }: Props) {
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const {
    messages,
    isLoading,
    isStreaming,
    sendMessage,
    stopStreaming,
    startNewConversation
  } = useStepZeroChatStream(userId);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    sendMessage(input.trim());
    setInput('');
  };

  return (
    <div className="flex flex-col h-screen max-w-3xl mx-auto bg-white">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b bg-gradient-to-r from-blue-600 to-blue-700">
        <div className="text-white">
          <h1 className="text-xl font-bold">Mentor StepZero™️</h1>
          <p className="text-sm text-blue-100">Seu guia para USMLE</p>
        </div>
        <button
          onClick={startNewConversation}
          className="p-2 hover:bg-blue-500 rounded-full text-white transition-colors"
          title="Nova conversa"
        >
          <RotateCcw className="w-5 h-5" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50">
        {messages.length === 0 && (
          <div className="text-center text-gray-500 mt-8">
            <div className="text-4xl mb-4">👨‍⚕️</div>
            <p className="text-lg mb-2">Olá! Sou o Mentor StepZero.</p>
            <p className="text-sm">Me conta: em que fase da preparação você está?</p>
          </div>
        )}

        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-sm ${
                message.role === 'user'
                  ? 'bg-blue-600 text-white rounded-br-md'
                  : 'bg-white text-gray-900 rounded-bl-md border'
              }`}
            >
              <p className="whitespace-pre-wrap text-sm leading-relaxed">
                {message.content}
              </p>
              {message.role === 'assistant' &&
               isStreaming &&
               message.id === messages[messages.length - 1]?.id &&
               message.content && (
                <span className="inline-block w-1.5 h-4 bg-blue-500 animate-pulse ml-0.5 rounded" />
              )}
            </div>
          </div>
        ))}

        {/* Loading indicator */}
        {isLoading && messages[messages.length - 1]?.role === 'user' && (
          <div className="flex justify-start">
            <div className="bg-white rounded-2xl px-4 py-3 shadow-sm border rounded-bl-md">
              <div className="flex items-center gap-2 text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Consultando base de conhecimento...</span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="p-4 border-t bg-white">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Digite sua dúvida sobre USMLE..."
            className="flex-1 px-4 py-3 border rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
            disabled={isLoading}
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={stopStreaming}
              className="p-3 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors"
              title="Parar"
            >
              <Square className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="p-3 bg-blue-600 text-white rounded-full hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
```

---

## 5. Persistência de Conversas (Opcional)

Se quiser salvar o histórico no Supabase:

```sql
-- Tabela para conversas
CREATE TABLE stepzero_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  title TEXT,
  messages JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Índice para busca
CREATE INDEX idx_conversations_user ON stepzero_conversations(user_id);

-- RLS
ALTER TABLE stepzero_conversations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own conversations"
  ON stepzero_conversations FOR ALL
  USING (auth.uid() = user_id);

-- Trigger para updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER conversations_updated_at
  BEFORE UPDATE ON stepzero_conversations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

---

## 6. Atualização da Base de Conhecimento

Quando o Lucas enviar novos arquivos:

```typescript
// scripts/add-files.ts
import OpenAI from 'openai';
import * as fs from 'fs';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const VECTOR_STORE_ID = process.env.STEPZERO_VECTOR_STORE_ID!;

async function addFiles(filePaths: string[]) {
  for (const filePath of filePaths) {
    const file = await openai.files.create({
      file: fs.createReadStream(filePath),
      purpose: "assistants"
    });

    await openai.vectorStores.files.create(VECTOR_STORE_ID, {
      file_id: file.id
    });

    console.log(`✅ Added: ${filePath}`);
  }

  // Verificar status
  const store = await openai.vectorStores.retrieve(VECTOR_STORE_ID);
  console.log(`\nVector Store Status: ${store.status}`);
  console.log(`Total Files: ${store.file_counts.completed}`);
}

// Uso: npx ts-node scripts/add-files.ts file1.pdf file2.pdf
addFiles(process.argv.slice(2));
```

---

## 7. Custos Estimados

| Componente | Custo |
|------------|-------|
| GPT-4o | ~$2.50/1M input, ~$10/1M output |
| File Search | $0.10/GB/dia storage |
| File Search calls | $2.50/1000 chamadas |

**Estimativa para 100 usuários ativos/mês:**
- ~50 mensagens/usuário/mês = 5.000 mensagens
- 5.000 file_search calls = $12.50
- ~500 tokens/mensagem = 2.5M tokens = ~$25
- Storage 1GB = ~$3
- **Total: ~$40-50/mês**

---

## 8. Upsell para WhatsApp (Exodus)

Quando o cliente quiser WhatsApp:

1. Criar conta no Exodus
2. Configurar agent com o mesmo prompt
3. Fazer upload da base de conhecimento
4. Conectar WhatsApp via UazAPI/Evolution

O Exodus já tem:
- RAG nativo com mesma estrutura
- Multi-canal (WhatsApp, Web, API)
- CRM integrado
- Automações (journeys)
- Memória persistente

---

## Checklist de Implementação

- [ ] Criar conta OpenAI e obter API key
- [ ] Executar script de criação do Vector Store
- [ ] Fazer upload da base de conhecimento (quando receber do Lucas)
- [ ] Salvar VECTOR_STORE_ID no .env
- [ ] Criar Edge Function no Supabase
- [ ] Implementar componente de chat no frontend
- [ ] Testar fluxo completo
- [ ] (Opcional) Adicionar persistência de conversas

---

## Referências

- [OpenAI Cookbook - File Search with Responses API](https://cookbook.openai.com/examples/file_search_responses)
- [OpenAI Responses API Reference](https://platform.openai.com/docs/api-reference/responses)
- [Using OpenAI's File Search Tool](https://developer.mamezou-tech.com/en/blogs/2025/03/19/openai-responses-api-filesearch/)