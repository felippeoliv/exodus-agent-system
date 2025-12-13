---
description: Verificar qualidade do código (format, lint, types)
allowed-tools: Bash(deno:*)
---

## Quality Check

Executar verificações de qualidade no código:

```bash
# 1. Formatação
deno fmt --check supabase/functions/

# 2. Lint
deno lint supabase/functions/

# 3. Type check das funções principais
deno check supabase/functions/receive-message/index.ts
deno check supabase/functions/langchain-orchestrator/index.ts
deno check supabase/functions/invoke-agent/index.ts
```

### Se houver erros de formatação:

```bash
deno fmt supabase/functions/
```

### Resultado esperado

Todos os comandos devem executar sem erros.
