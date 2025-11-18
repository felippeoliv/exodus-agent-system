# Universal Tools - Referência Completa

## 📋 Visão Geral

As **Universal Tools** são Edge Functions que qualquer agent pode chamar durante a execução. Elas substituem as tools duplicadas do n8n (onde cada agent tinha suas próprias Postgres Tools, HTTP Request Tools, etc).

### Filosofia

- ✅ **DRY**: Uma tool, múltiplos agents
- ✅ **Context Injection**: IDs (contact, agent, session, deal) injetados automaticamente
- ✅ **Stateless**: Cada tool é independente
- ✅ **Type-Safe**: Validação com Zod schemas

---

## 🛠️ Tools Existentes

### 1. save-contact-data

**Localização**: `supabase/functions/save-contact-data/index.ts`

**Descrição**: Salva dados estruturados históricos do contato na tabela `contact_data`.

**Quando usar**:
- Agent Nurse: salvar consultas médicas, exames, prescrições
- Agent Qualifier: salvar tickets de qualificação, questionários
- Agent Support: salvar histórico de atendimentos

**Schema**:
```typescript
{
  contact_id: string;     // UUID do contato
  agent_id: string;       // UUID do agent
  data_type: string;      // Tipo: 'consultation', 'exam', 'ticket', 'survey'
  data: Record<string, unknown>; // Payload JSON livre
}
```

**Exemplo de uso (pelo agent)**:
```json
{
  "contact_id": "...",
  "agent_id": "...",
  "data_type": "consultation",
  "data": {
    "symptoms": ["febre", "tosse"],
    "duration_days": 3,
    "severity": "moderate",
    "notes": "Paciente relata febre há 3 dias"
  }
}
```

**Implementação atual**:
```typescript
// INSERT direto na tabela contact_data
const { data, error } = await supabase
  .from("contact_data")
  .insert({
    contact_id: body.contact_id,
    agent_id: body.agent_id,
    data_type: body.data_type,
    data: body.data,
  })
  .select()
  .single();
```

**Response**:
```json
{
  "success": true,
  "id": "uuid-do-registro",
  "data_type": "consultation",
  "created_at": "2025-11-11T10:30:00Z",
  "message": "consultation saved successfully",
  "elapsed_ms": 45
}
```

---

### 2. add-contact-tag

**Localização**: `supabase/functions/add-contact-tag/index.ts`

**Descrição**: Adiciona uma tag ao contato (M:N relationship).

**Quando usar**:
- Segmentação: "lead-qualificado", "vip", "urgente"
- Status: "aguardando-retorno", "em-negociacao"
- Comportamento: "engajado", "fantasma"

**Schema**:
```typescript
{
  contact_id: string;
  tag_name: string; // Nome da tag (ex: "lead-qualificado")
}
```

**Exemplo**:
```json
{
  "contact_id": "...",
  "tag_name": "lead-qualificado"
}
```

**Implementação** (preciso verificar):
```typescript
// 1. Buscar tag pelo nome
// 2. Criar relacionamento em contact_tags
// 3. Se tag não existir, criar automaticamente?
```

**Response**:
```json
{
  "success": true,
  "tag_name": "lead-qualificado",
  "message": "Tag added successfully"
}
```

---

### 3. update-deal

**Localização**: `supabase/functions/update-deal/index.ts`

**Descrição**: Atualiza informações do deal/oportunidade no pipeline.

**Quando usar**:
- Qualificar lead: `qualification_status = "qualified"`
- Atualizar stage: mover no pipeline
- Adicionar notas: `qualification_summary`

**Schema**:
```typescript
{
  deal_id: string;
  qualification_status?: "qualified" | "unqualified" | "pending";
  qualification_summary?: string;
  stage_id?: string; // Mover para outro stage
  metadata?: Record<string, unknown>;
}
```

**Exemplo**:
```json
{
  "deal_id": "...",
  "qualification_status": "qualified",
  "qualification_summary": "Empresa tech, 200 funcionários, problema: mensagens repetitivas. Volume: 5k msgs/mês. Urgência: alta."
}
```

**Implementação** (preciso verificar):
```typescript
// UPDATE na tabela deals
// Também atualiza last_activity_at
```

---

### 4. end-session

**Localização**: `supabase/functions/end-session/index.ts` ✅ (NOVO - criado agora)

**Descrição**: Encerra a sessão de chat atual.

**Quando usar**:
- Qualificação completa: lead qualificado → encerra
- Problema resolvido: atendimento finalizado
- Transferência para humano: agent encerra antes de transferir

**Schema**:
```typescript
{
  session_id: string;
}
```

**Implementação**:
```typescript
const { data, error } = await supabase
  .from("sessions")
  .update({
    status: "ended",
    ended_at: new Date().toISOString(),
  })
  .eq("id", body.session_id)
  .select()
  .single();
```

---

### 5. web-scraping

**Localização**: `supabase/functions/web_scraping/index.ts`

**Descrição**: Faz scraping de uma URL para extrair informações.

**Quando usar**:
- Qualificação: buscar info sobre empresa do lead
- Contexto: ler página de produto que cliente mencionou
- Validação: verificar se empresa existe

**Schema** (preciso verificar):
```typescript
{
  url: string; // URL completa
  extract?: string[]; // Campos específicos? ou retorna tudo?
}
```

**Exemplo**:
```json
{
  "url": "https://empresaxyz.com.br"
}
```

**Implementação atual** (preciso verificar):
- Usa Puppeteer/Playwright?
- Retorna HTML? Markdown? Structured data?

**Response esperada**:
```json
{
  "success": true,
  "url": "https://empresaxyz.com.br",
  "data": {
    "title": "Empresa XYZ - Soluções em Tech",
    "description": "...",
    "employees": "200+",
    "sector": "fintech"
  }
}
```

---

### 6. http-request

**Localização**: `supabase/functions/http-request/index.ts`

**Descrição**: Faz requisição HTTP genérica para APIs externas.

**Quando usar**:
- Integrar com CRM externo (HubSpot, Pipedrive)
- Consultar API de terceiros (CEP, CNPJ)
- Webhooks: enviar notificação para outro sistema

**Schema**:
```typescript
{
  url: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  headers?: Record<string, string>;
  body?: unknown; // JSON
}
```

**Exemplo**:
```json
{
  "url": "https://api.hubspot.com/contacts/v1/contact",
  "method": "POST",
  "headers": {
    "Authorization": "Bearer ..."
  },
  "body": {
    "email": "lead@empresa.com",
    "properties": [...]
  }
}
```

---

## 🔍 Tools que FALTAM (Discussão)

### 7. get-contact-context (já existe!)

**Localização**: `supabase/functions/get-contact-context/index.ts`

Já existe! Vou verificar o que ela faz:

```typescript
// Provavelmente retorna:
// - Dados do contato
// - Tags
// - Deals ativos
// - Histórico recente de contact_data
// - Sessões anteriores
```

**Deveria ser uma tool?** 🤔
- ❌ Não! Context deveria vir automaticamente no payload do process-message
- ✅ Mas pode ser útil se agent quiser buscar histórico antigo

---

### 8. start-journey (já existe!)

**Localização**: `supabase/functions/start-journey/index.ts`

Inicia uma jornada para o contato.

**Schema esperado**:
```typescript
{
  contact_id: string;
  agent_id: string;
  journey_id: string;
  scheduled_start_date?: string; // ISO date
}
```

---

### 9. cancel-journey (já existe!)

**Localização**: `supabase/functions/cancel-journey/index.ts`

Cancela jornada ativa do contato.

---

## 🎯 Discussões Necessárias

### 1. **MCP Integration**

**Opção A: Tools chamam MCPs**
```typescript
// Dentro de save-contact-data
const result = await mcpClient.call("supabase-exodus", "execute_sql", {
  query: "INSERT INTO contact_data ..."
});
```

**Opção B: Tools são wrappers de MCPs**
```typescript
// langchain-orchestrator chama MCP diretamente
const tools = [
  mcpToolToLangChainTool("supabase-exodus", "execute_sql"),
  mcpToolToLangChainTool("n8n-mcp", "n8n_trigger_webhook"),
];
```

**Opção C: Híbrido**
- Tools universais para operações comuns (save, tag, deal)
- MCP direto para operações complexas (criar workflow n8n, buscar docs)

### 2. **Tool Discovery**

Como agent descobre quais tools estão disponíveis?

**Atualmente**: Hardcoded em `TOOL_DEFINITIONS`
```typescript
const TOOL_DEFINITIONS = {
  save_contact_data: { ... },
  add_contact_tag: { ... },
  // ...
};
```

**Com MCP**: Poderia ser dinâmico
```typescript
// Lista tools de todos os MCPs conectados
const mcpTools = await listAllMcpTools();

// Filtra por enabled_tools do agent
const agentTools = mcpTools.filter(t =>
  config.enabled_tools.includes(t.name)
);
```

### 3. **Context Injection**

**Atualmente**: Orchestrator injeta IDs manualmente
```typescript
const payload = {
  ...input,
  contact_id: input.contact_id || context.contactId,
  agent_id: input.agent_id || context.agentId,
  // ...
};
```

**Com MCP**: Poderia ser middleware
```typescript
// MCP wrapper que sempre injeta context
function wrapMcpTool(mcpTool, context) {
  return async (input) => {
    const enrichedInput = { ...context, ...input };
    return await mcpTool.func(enrichedInput);
  };
}
```

### 4. **Tool Composition**

Algumas operações precisam de múltiplas tools:

**Exemplo**: "Qualificar lead e iniciar jornada de nutrição"
```typescript
// Atualmente: Agent precisa chamar 2 tools separadamente
1. update_deal({ qualification_status: "qualified", ... })
2. start_journey({ journey_id: "...", ... })

// Poderia ter tool composta?
qualify_and_nurture({
  deal_id: "...",
  qualification_status: "qualified",
  journey_id: "nurture-qualified-leads"
})
```

Isso ajudaria ou atrapalharia? 🤔

### 5. **Error Handling**

**Atualmente**: Tool falha → agent vê erro → tenta novamente ou desiste

**Com retry automático?**
```typescript
const tool = new DynamicStructuredTool({
  // ...
  func: async (input) => {
    return await retryWithBackoff(async () => {
      // call actual tool
    }, { maxRetries: 3 });
  }
});
```

### 6. **Rate Limiting**

Tools que chamam APIs externas (web-scraping, http-request) podem precisar de rate limiting.

**Solução**: Redis counter?
```typescript
// Dentro de web-scraping
const count = await redis.incr(`rate-limit:web-scraping:${contact_id}`);
if (count > 10) {
  throw new Error("Rate limit exceeded: max 10 scrapes per contact");
}
await redis.expire(`rate-limit:web-scraping:${contact_id}`, 3600); // 1h
```

---

## 📊 Tools Comparison Table

| Tool | Tabela Afetada | MCP Equivalente? | Assíncrona? | Retry Necessário? |
|------|----------------|------------------|-------------|-------------------|
| save-contact-data | contact_data | ✅ execute_sql | ❌ | ❌ |
| add-contact-tag | contact_tags | ✅ execute_sql | ❌ | ❌ |
| update-deal | deals | ✅ execute_sql | ❌ | ❌ |
| end-session | sessions | ✅ execute_sql | ❌ | ❌ |
| web-scraping | - | ❌ (custom) | ✅ (lento) | ✅ |
| http-request | - | ❌ (custom) | ✅ | ✅ |
| start-journey | contact_journeys | ✅ execute_sql | ❌ | ❌ |
| cancel-journey | contact_journeys | ✅ execute_sql | ❌ | ❌ |
| get-contact-context | múltiplas | ✅ execute_sql | ❌ | ❌ |

---

## 🤔 Perguntas para Discussão

1. **Substituir tools por MCP calls diretos?**
   - Vantagem: Menos código, usa MCP nativo
   - Desvantagem: Perde type safety das Edge Functions

2. **Criar MCP Server próprio do Exodus?**
   ```
   mcp__exodus__save_contact_data
   mcp__exodus__add_tag
   mcp__exodus__update_deal
   ```
   - Vantagem: Reutilizável em outros projetos (frontend, CLI)
   - Desvantagem: Overhead de manter MCP server

3. **Quais tools realmente precisam existir?**
   - save-contact-data: ✅ Sim (muito usado)
   - add-contact-tag: ✅ Sim (segmentação)
   - update-deal: ✅ Sim (qualificação)
   - end-session: 🤔 Ou deixar auto-timeout?
   - web-scraping: 🤔 Ou usar MCP do Playwright?
   - http-request: 🤔 Muito genérico, agents vão abusar?

4. **Tool permissions?**
   - Alguns agents podem chamar certas tools, outros não?
   - Exemplo: Agent Qualifier pode `update_deal`, mas Agent Support não

5. **Tool analytics?**
   - Registrar cada chamada de tool?
   - Métricas: quantas vezes cada tool foi usada, taxa de erro, latência

6. **Tools com side effects perigosos?**
   - `http-request`: pode enviar spam, vazar dados
   - `web-scraping`: pode violar ToS de sites
   - Precisa de whitelist? Rate limit? Audit log?

---

## 🎯 Próximos Passos (Depois da Discussão)

- [ ] Decidir: Edge Functions vs MCP direto vs Híbrido
- [ ] Documentar tools faltantes (verificar código)
- [ ] Criar tool registry dinâmico (se usar MCP)
- [ ] Implementar context injection middleware
- [ ] Adicionar error handling + retry
- [ ] Rate limiting para external APIs
- [ ] Analytics/logging de tool usage

---

**Autor**: Claude Code
**Data**: 2025-11-11
**Status**: DRAFT - Para Discussão
