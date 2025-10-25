# Setup Guide - Exodus Development Environment

## Passo 1: Configurar variáveis de ambiente

1. Copie o arquivo `.env.example` para `.env`:
```bash
cp .env.example .env
```

2. Obtenha as credenciais do projeto:
```bash
# Service Role Key (necessário para as functions)
npx supabase projects api-keys --project-ref gooksjffofqzxjpzdicb

# Ou acesse: https://supabase.com/dashboard/project/gooksjffofqzxjpzdicb/settings/api
```

3. Preencha o arquivo `.env` com as credenciais corretas

## Passo 2: Linkar projeto (opcional)

Se você tiver as permissões necessárias:

```bash
npx supabase link --project-ref gooksjffofqzxjpzdicb
```

Se não funcionar, tudo bem! Você pode trabalhar localmente e fazer deploy manual via MCP.

## Passo 3: Testar localmente

```bash
# Iniciar servidor local
npx supabase start

# Servir todas as functions
npx supabase functions serve
```

As functions estarão disponíveis em:
- http://localhost:54321/functions/v1/receive-message
- http://localhost:54321/functions/v1/process-message
- etc.

## Passo 4: Deploy via MCP

Como você tem o MCP do Supabase configurado, pode fazer deploy direto:

```typescript
// Deploy via Claude Code MCP
await mcp__supabase__deploy_edge_function({
  project_id: "gooksjffofqzxjpzdicb",
  name: "receive-message",
  files: [
    {
      name: "index.ts",
      content: "... código aqui ..."
    }
  ]
})
```

## Passo 5: Testar no ambiente remoto

Após fazer deploy, teste o webhook:

```bash
curl -X POST https://gooksjffofqzxjpzdicb.supabase.co/functions/v1/receive-message \
  -H "Authorization: Bearer YOUR_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"test": true}'
```

## Comandos úteis

### Ver logs remotos
```bash
# Via MCP no Claude Code
await mcp__supabase__get_logs({
  project_id: "gooksjffofqzxjpzdicb",
  service: "edge-function"
})
```

### Listar functions remotas
```bash
await mcp__supabase__list_edge_functions({
  project_id: "gooksjffofqzxjpzdicb"
})
```

### Baixar function remota
```bash
await mcp__supabase__get_edge_function({
  project_id: "gooksjffofqzxjpzdicb",
  function_slug: "receive-message"
})
```

## Estrutura criada

```
exodus-dev/
├── .env.example              # Template de variáveis
├── README.md                 # Documentação principal
├── SETUP.md                  # Este arquivo
└── supabase/
    ├── config.toml           # Configuração do Supabase CLI
    └── functions/
        ├── receive-message/
        │   └── index.ts      # ✅ Criado
        ├── process-message/
        │   └── index.ts      # Pendente
        ├── prepare-message/
        │   └── index.ts      # Pendente
        ├── send-message/
        │   └── index.ts      # Pendente
        ├── transfer-agent/
        │   └── index.ts      # Pendente
        ├── process-scheduled-actions/
        │   └── index.ts      # Pendente
        └── _shared/
            ├── logger.ts     # ✅ Criado
            ├── supabase.ts   # ✅ Criado
            ├── crm-helper.ts # ✅ Criado
            └── journey-helper.ts # Pendente
```

## Próximos passos

Você pode me pedir para:
1. Criar os arquivos das outras functions (process-message, send-message, etc)
2. Criar o arquivo journey-helper.ts
3. Fazer deploy de uma função específica via MCP
4. Configurar testes automatizados
5. Criar scripts de desenvolvimento

Basta me dizer o que você precisa!
