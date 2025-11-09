# Deploy Guide - Railway

Este guia mostra como fazer deploy do Worker Server no Railway.

## Pré-requisitos

1. Conta no Railway: https://railway.app
2. API Key do Anthropic (Claude): https://console.anthropic.com
3. Redis URL (pode usar o Redis do Upstash que já existe no Exodus)

## Passo 1: Instalar Railway CLI

```bash
npm install -g @railway/cli
```

## Passo 2: Login no Railway

```bash
railway login
```

Isso abrirá o navegador para autenticação.

## Passo 3: Criar Projeto

Na pasta `worker-server`:

```bash
cd worker-server
railway init
```

- Selecione "Create new project"
- Dê um nome: `exodus-scraping-worker`

## Passo 4: Configurar Variáveis de Ambiente

### Via CLI:

```bash
# Anthropic API Key
railway variables set ANTHROPIC_API_KEY=sk-ant-api03-...

# API Key para autenticação do Exodus
railway variables set API_KEY=sk_exodus_worker_...

# Upstash Redis (usar as mesmas credenciais do Supabase Edge Functions)
railway variables set UPSTASH_REDIS_URL=https://xxxxx.upstash.io
railway variables set UPSTASH_REDIS_TOKEN=AxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxYw

# Node environment
railway variables set NODE_ENV=production
```

### Ou via Dashboard:

1. Acesse https://railway.app/dashboard
2. Selecione seu projeto `exodus-scraping-worker`
3. Vá em "Variables"
4. Adicione cada variável manualmente

## Passo 5: Deploy

```bash
railway up
```

Isso irá:
- Fazer build do projeto
- Criar container
- Fazer deploy
- Iniciar o servidor

## Passo 6: Obter URL de Deploy

```bash
railway domain
```

Ou:
```bash
railway status
```

Você receberá uma URL como:
```
https://exodus-scraping-worker.up.railway.app
```

## Passo 7: Testar Health Check

```bash
curl https://exodus-scraping-worker.up.railway.app/health
```

Resposta esperada:
```json
{
  "status": "healthy",
  "timestamp": "2024-01-08T12:00:00.000Z",
  "services": {
    "mcp_playwright": true,
    "redis": true,
    "anthropic_api_key": true
  }
}
```

## Passo 8: Configurar no Exodus

Agora você precisa registrar essa integração no Supabase do Exodus:

### SQL Migration:

```sql
-- Adicionar provider_type (se ainda não existir)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type WHERE typname = 'integration_provider_type'
  ) THEN
    CREATE TYPE integration_provider_type AS ENUM (
      'whatsapp', 'ai_model', 'tts', 'storage', 'web_scraping'
    );
  ELSE
    ALTER TYPE integration_provider_type ADD VALUE IF NOT EXISTS 'web_scraping';
  END IF;
END$$;

-- Inserir integração
INSERT INTO integrations (
  business_id,
  provider_type,
  service,
  credentials,
  status,
  hash
) VALUES (
  'YOUR_BUSINESS_ID',  -- ← Substituir pelo ID do seu business
  'web_scraping',
  'exodus_worker',
  jsonb_build_object(
    'url', 'https://exodus-scraping-worker.up.railway.app',
    'api_key', 'sk_exodus_worker_...',  -- ← Mesmo API_KEY do Railway
    'timeout', 120000
  ),
  'active',
  md5(random()::text || clock_timestamp()::text)::uuid
);
```

## Monitoramento

### Logs em Tempo Real:

```bash
railway logs
```

### Métricas:

Acesse o dashboard do Railway:
- CPU usage
- Memory usage
- Request count
- Error rate

### Restart Manual:

```bash
railway restart
```

## Troubleshooting

### Deploy falhou

```bash
# Ver logs de build
railway logs --build

# Tentar novamente
railway up --detach
```

### MCP Playwright não conecta

Verifique os logs:
```bash
railway logs | grep -i "mcp"
```

Pode ser que `npx` precise de permissões. Tente adicionar ao `package.json`:
```json
{
  "scripts": {
    "postinstall": "npx -y @playwright/mcp-server --version"
  }
}
```

### Redis connection timeout

Verifique se `REDIS_URL` está correto:
```bash
railway variables
```

Para testar localmente primeiro:
```bash
redis-cli -u "YOUR_REDIS_URL" PING
```

### Timeout em scraping

Aumente `timeout` na requisição ou ajuste `MAX_ITERATIONS` em `src/services/scraping-agent.ts`

## Custos Estimados

Railway oferece:
- **Starter Plan**: $5/mês (500h de execução)
- **Developer Plan**: $20/mês (uso ilimitado)

Para este Worker:
- ~10-20 MB RAM em idle
- ~50-100 MB RAM durante scraping
- CPU mínimo

**Estimativa**: $5-10/mês

## Rollback

Se algo der errado, você pode fazer rollback:

```bash
# Ver deploys anteriores
railway history

# Fazer rollback para deployment específico
railway rollback <deployment-id>
```

## Alternativas ao Railway

Se preferir outra plataforma:

### Render:
```bash
# render.yaml já está configurado
git push render main
```

### Fly.io:
```bash
fly launch
fly deploy
```

### DigitalOcean App Platform:
- Import do GitHub
- Configurar variáveis no dashboard
- Deploy automático

## Próximos Passos

Depois do deploy:

1. ✅ Testar endpoint `/health`
2. ✅ Registrar integração no Supabase
3. ✅ Criar Edge Function `web_scraping` no Exodus
4. ✅ Testar scraping via journey
5. ✅ Monitorar logs e performance

---

**Dúvidas?** Consulte o README.md ou abra uma issue!
