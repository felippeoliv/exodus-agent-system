---
description: Testar Edge Function localmente com curl
argument-hint: <function-name>
allowed-tools: Bash(curl:*), Bash(supabase:*), Read
---

## Testar Edge Function: $ARGUMENTS

### 1. Verificar se Supabase está rodando

```bash
supabase status
```

Se não estiver rodando:
```bash
supabase start
```

### 2. Ler código da função para entender payload esperado

```bash
# Verificar interface RequestPayload
```

### 3. Executar teste

```bash
curl -X POST http://localhost:54321/functions/v1/$ARGUMENTS \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $SUPABASE_ANON_KEY" \
  -d '{
    "business_id": "test-uuid",
    // outros campos...
  }'
```

### 4. Verificar resposta

Resposta esperada:
```json
{
  "success": true,
  "data": { ... }
}
```

Ou em caso de erro:
```json
{
  "success": false,
  "error": "mensagem de erro"
}
```

### 5. Verificar logs

```bash
# Logs aparecem no terminal do `supabase functions serve`
```
