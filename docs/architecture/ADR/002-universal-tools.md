# ADR 002: Tools Universais

## Status

**Aceito** - Implementado em Janeiro/2025

## Contexto

No sistema antigo (n8n), cada agent tinha suas proprias tools configuradas no workflow:

```
Agent Qualifier → save_lead_data (Postgres Tool)
Agent Nurse     → save_patient_data (Postgres Tool)
Agent Support   → save_client_data (Postgres Tool)
```

Problema: Mesmo comportamento, codigo/config duplicado em cada workflow.

## Decisao

Criar **Tools Universais** como Edge Functions separadas que qualquer agent pode chamar.

### Tools Implementadas

| Tool | Edge Function | Descricao |
|------|---------------|-----------|
| save_memory | `save-memory/` | Salva memoria de longo prazo (key/value, scope: business/agent) |
| add_contact_tag | `add-contact-tag/` | Adiciona tag |
| update_deal | `update-deal/` | Atualiza deal |
| end_session | `end-session/` | Encerra sessao |
| get_contact_context | `get-contact-context/` | Obtem contexto (inclui memorias) |
| start_journey | `start-journey/` | Inicia journey |
| cancel_journey | `cancel-journey/` | Cancela journey |
| http_request | `http-request/` | HTTP generico |
| web_scraping | `web-scraping/` | Scraping web |

### Como Funciona

1. Agent config (`prompts.enabled_tools`) define quais tools estao habilitadas
2. `langchain-orchestrator` carrega apenas tools habilitadas
3. Durante execucao, LangChain chama Edge Function correspondente
4. Context (contact_id, agent_id, session_id) e injetado automaticamente

```typescript
// langchain-orchestrator
const tools = createTools(config.enabled_tools, supabaseUrl, serviceKey);

// Cada tool e um DynamicStructuredTool que chama Edge Function
new DynamicStructuredTool({
  name: "save_memory",
  func: async (params) => {
    return await fetch(`${supabaseUrl}/functions/v1/save-memory`, {
      method: "POST",
      body: JSON.stringify({
        ...params,
        contact_id: context.contactId,
        business_id: context.businessId,
      }),
    });
  }
});
```

## Consequencias

### Positivas

- **DRY** - Uma implementacao, multiplos agents
- **Testavel** - Cada tool pode ser testada isoladamente
- **Versionavel** - Codigo no Git, nao em UI visual
- **Extensivel** - Adicionar nova tool = nova Edge Function

### Negativas

- **Latencia** - Cada tool call e uma requisicao HTTP
- **Complexidade** - Mais Edge Functions para manter

### Mitigacoes

- Tools sao chamadas apenas quando necessario (agent decide)
- Cache pode ser adicionado para tools de leitura
- Monitoramento de latencia via logs estruturados

## Referencias

- `docs/architecture/UNIVERSAL_TOOLS_REFERENCE.md`
- `supabase/functions/save-memory/`
- `supabase/functions/add-contact-tag/`
