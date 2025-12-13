---
description: Deploy uma Edge Function para produção
argument-hint: <function-name>
allowed-tools: Bash(supabase functions deploy:*), Bash(deno:*)
---

## Deploy Edge Function: $ARGUMENTS

### Checklist Pré-Deploy

1. Verificar se o código está formatado
2. Verificar se passa no type check
3. Deploy para produção

### Passos

```bash
# 1. Format
deno fmt supabase/functions/$ARGUMENTS/

# 2. Type check
deno check supabase/functions/$ARGUMENTS/index.ts

# 3. Deploy
supabase functions deploy $ARGUMENTS
```

Após executar, confirme que:
- [ ] Função deployada sem erros
- [ ] Logs mostram função ativa
- [ ] Teste rápido funciona (se aplicável)
