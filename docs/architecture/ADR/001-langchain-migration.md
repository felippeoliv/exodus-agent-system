# ADR 001: Migracao de n8n para LangChain

## Status

**Aceito** - Implementado em Janeiro/2025

## Contexto

O sistema Exodus usava n8n como "brain" para processar mensagens e executar a logica dos agentes de IA. Cada agente tinha um workflow no n8n com:
- Prompts configurados visualmente
- Tools duplicadas por workflow (Postgres Tool, HTTP Request, etc)
- Webhooks para receber mensagens do `process-message`

### Problemas Identificados

1. **Prompts nao versionados** - Mudancas no n8n nao eram trackeadas no Git
2. **Tools duplicadas** - Cada agent tinha suas proprias tools, mesmo comportamento
3. **Dificil testar** - Workflows visuais nao permitem testes automatizados
4. **Debugging complexo** - Logs espalhados entre n8n e Edge Functions
5. **Custo** - OpenAI + Railway (n8n) ~$30-50/mes
6. **Coupling** - Dependencia de UI visual para mudancas

## Decisao

Migrar o brain dos agentes de n8n para uma Edge Function `langchain-orchestrator` usando LangChain nativo.

### Arquitetura Nova

```
process-message
      |
      v
langchain-orchestrator (Edge Function)
  |-- Carrega config do banco (tabela `prompts`)
  |-- Cria LLM (OpenAI/Groq/Anthropic/Google)
  |-- Carrega tools universais
  |-- Executa ReAct Agent
  |-- Salva memoria (PostgreSQL)
      |
      v
prepare-message
```

### Tabela `prompts` Expandida

```sql
-- Novos campos adicionados
provider TEXT,           -- 'openai', 'groq', 'anthropic', 'google'
model TEXT,              -- 'gpt-4o', 'llama-3.1-70b-versatile'
temperature REAL,
max_tokens INTEGER,
enabled_tools TEXT[],    -- ['save_contact_data', 'end_session']
memory_type TEXT,        -- 'postgres'
memory_window INTEGER,   -- quantas mensagens de contexto
output_format JSONB,
prompt_version INTEGER,
status TEXT              -- 'active', 'testing'
```

## Consequencias

### Positivas

- **Prompts versionados** - Toda config no banco, auditavel
- **Tools universais** - Uma tool, multiplos agents (DRY)
- **A/B testing** - Facil testar diferentes configs (status: 'testing')
- **Custo zero** - Groq e gratuito, Edge Functions no free tier
- **Debugging melhor** - Logs estruturados no mesmo lugar
- **Type safety** - TypeScript com validacao Zod

### Negativas

- **Curva de aprendizado** - LangChain e mais complexo que n8n visual
- **Menos flexivel para nao-devs** - Precisa editar banco ao inves de UI

### Mitigacoes

- Documentacao clara das tools e configuracoes
- Futuro: UI simples para editar prompts (frontend/dashboard)

## Implementacao

1. Migration SQL: `20251111000001_expand_prompts_for_langchain.sql`
2. Edge Function: `supabase/functions/langchain-orchestrator/`
3. Roteamento: `process-message` verifica `brain_webhook_url`:
   - NULL -> LangChain orchestrator
   - SET -> n8n (backward compatible)

## Referencias

- `docs/migration/LANGCHAIN_MIGRATION_GUIDE.md`
- `docs/migration/MIGRATION_SUMMARY.md`
- `docs/architecture/LANGCHAIN_FINAL_ARCHITECTURE.md`
