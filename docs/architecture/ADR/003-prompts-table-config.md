# ADR 003: Configuracao de Agents na Tabela `prompts`

## Status

**Aceito** - Implementado em Janeiro/2025

## Contexto

Havia duas opcoes para armazenar a configuracao dos agents:

1. **Nova tabela `agent_configs`** - Tabela dedicada para configs LangChain
2. **Expandir tabela `prompts`** - Adicionar campos a tabela existente

A migration `20251111000000_create_agent_configs.sql` foi planejada mas **NAO aplicada**.

## Decisao

Expandir a tabela `prompts` existente ao inves de criar `agent_configs`.

### Motivos

1. **Simplicidade** - Uma tabela ao inves de duas
2. **Backward compatible** - Prompts existentes continuam funcionando
3. **Menos joins** - Query unica para carregar config completa
4. **Versionamento natural** - `prompt_version` ja existia

### Schema Expandido

```sql
-- Campos originais
id, agent_id, name, system_prompt, created_at, updated_at

-- Campos adicionados (migration 20251111000001)
provider TEXT,           -- 'openai', 'groq', 'anthropic', 'google'
model TEXT,
temperature REAL DEFAULT 0.7,
max_tokens INTEGER DEFAULT 4096,
top_p REAL DEFAULT 1.0,
frequency_penalty REAL DEFAULT 0.0,
presence_penalty REAL DEFAULT 0.0,
provider_fallback TEXT,
model_fallback TEXT,
output_format JSONB,
enabled_tools TEXT[] DEFAULT ARRAY[]::TEXT[],
memory_type TEXT DEFAULT 'postgres',
memory_window INTEGER DEFAULT 20,
status TEXT DEFAULT 'active',
prompt_version INTEGER DEFAULT 1
```

## Consequencias

### Positivas

- Modelo simples e direto
- Facil de consultar (uma query)
- Versionamento com `prompt_version`
- A/B testing com `status` ('active' vs 'testing')

### Negativas

- Tabela `prompts` pode crescer muito com muitas versoes
- Nome "prompts" nao reflete mais toda a funcionalidade

### Mitigacoes

- Cleanup periodico de versoes antigas
- Documentacao clara do proposito expandido da tabela

## Nota

A migration `20251111000000_create_agent_configs.sql` **NAO deve ser aplicada**. Se existir no banco, deve ser revertida. A tabela `agent_configs` NAO e usada.

## Referencias

- `supabase/migrations/20251111000001_expand_prompts_for_langchain.sql`
- `supabase/functions/langchain-orchestrator/index.ts`
