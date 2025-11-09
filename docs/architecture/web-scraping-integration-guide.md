# Guia de Integração - Web Scraping System

Este guia mostra como integrar o sistema de web scraping completo no Exodus.

## Arquitetura

```
WhatsApp Client
      ↓
Exodus (Edge Functions)
      ↓
web_scraping Edge Function
      ↓
Worker Server (Railway)
      ↓
Claude SDK + MCP Playwright
```

## Passo 1: Deploy do Worker Server

### 1.1 Configurar Variáveis de Ambiente

No Railway, configure:

```bash
ANTHROPIC_API_KEY=sk-ant-api03-...
API_KEY=sk_exodus_worker_[RANDOM_STRING]  # Gere uma chave única
REDIS_URL=redis://default:[PASSWORD]@[HOST]:[PORT]  # Use o Redis do Exodus
NODE_ENV=production
PORT=3000
LOG_LEVEL=info
```

### 1.2 Deploy

```bash
cd worker-server
railway init
railway up
```

Anote a URL do deploy: `https://exodus-scraping-worker.up.railway.app`

### 1.3 Verificar Health Check

```bash
curl https://exodus-scraping-worker.up.railway.app/health
```

Deve retornar:
```json
{
  "status": "healthy",
  "services": {
    "mcp_playwright": true,
    "redis": true,
    "anthropic_api_key": true
  }
}
```

## Passo 2: Aplicar Migration no Supabase

Execute a migration que adiciona o tipo `web_scraping`:

```bash
supabase db push
```

Ou aplique manualmente via SQL Editor:

```sql
-- Já está em: supabase/migrations/20251108220944_add_web_scraping_integration_type.sql
ALTER TYPE integration_provider_type ADD VALUE IF NOT EXISTS 'web_scraping';
```

## Passo 3: Registrar Integração

Insira a integração do Worker Server na tabela `integrations`:

```sql
INSERT INTO integrations (
  business_id,
  provider_type,
  service,
  credentials,
  status,
  hash
) VALUES (
  'YOUR_BUSINESS_ID',  -- ← Substituir
  'web_scraping',
  'exodus_worker',
  jsonb_build_object(
    'url', 'https://exodus-scraping-worker.up.railway.app',
    'api_key', 'sk_exodus_worker_[RANDOM_STRING]',  -- ← Mesmo do Railway
    'timeout', 120000
  ),
  'active',
  md5(random()::text || clock_timestamp()::text)::uuid
)
RETURNING id;
```

**Ou use configuração global** (sem business_id específico):

Configure as variáveis de ambiente no Supabase:

```bash
WORKER_SERVER_URL=https://exodus-scraping-worker.up.railway.app
WORKER_SERVER_API_KEY=sk_exodus_worker_[RANDOM_STRING]
```

## Passo 4: Deploy da Edge Function

```bash
supabase functions deploy web_scraping --no-verify-jwt
```

A flag `--no-verify-jwt` permite chamadas internas sem autenticação JWT.

## Passo 5: Testar

### Teste direto da Edge Function:

```bash
curl -X POST https://gooksjffofqzxjpzdicb.supabase.co/functions/v1/web_scraping \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_SERVICE_ROLE_KEY" \
  -d '{
    "task": "Get the title of the Hacker News homepage",
    "url": "https://news.ycombinator.com"
  }'
```

**Resposta esperada:**
```json
{
  "success": true,
  "data": {
    "success": true,
    "data": {
      "title": "Hacker News"
    },
    "metadata": {
      "pages_visited": 1,
      "execution_time_ms": 45320,
      "iterations": 3
    }
  },
  "cached": false
}
```

### Teste via Journey:

Crie uma journey com o action type `web_scraping`:

```sql
INSERT INTO journeys (
  business_id,
  name,
  description,
  trigger_type,
  trigger_config,
  steps,
  status
) VALUES (
  'YOUR_BUSINESS_ID',
  'Cotação Automática de Preços',
  'Busca preços de produtos automaticamente',
  'scheduled',
  jsonb_build_object(
    'schedule', '0 9 * * *',  -- Todo dia às 9h
    'timezone', 'America/Sao_Paulo'
  ),
  jsonb_build_array(
    jsonb_build_object(
      'action_type', 'web_scraping',
      'action_config', jsonb_build_object(
        'task', 'Buscar preços de notebook Dell Inspiron 15 no Mercado Livre e retornar os 3 melhores preços',
        'url', 'https://www.mercadolivre.com.br',
        'timeout', 120000
      )
    )
  ),
  'active'
);
```

## Passo 6: Integrar com Agente (Opcional)

Se quiser que o agente do WhatsApp possa fazer scraping conversacional, adicione a tool ao system message do agente:

```typescript
// No código do agente (ou n8n)
const tools = [
  {
    name: "web_scraping",
    description: "Faz web scraping de sites para buscar informações, preços, dados públicos, etc.",
    input_schema: {
      type: "object",
      properties: {
        task: {
          type: "string",
          description: "Descrição do que fazer (ex: 'Buscar preços de iPhone 15 Pro no Mercado Livre')"
        },
        url: {
          type: "string",
          description: "URL inicial (opcional)"
        }
      },
      required: ["task"]
    }
  }
];

// Implementação da tool
async function callWebScraping(params: { task: string; url?: string }) {
  const response = await fetch(
    `${supabaseUrl}/functions/v1/web_scraping`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${serviceRoleKey}`
      },
      body: JSON.stringify(params)
    }
  );

  return await response.json();
}
```

## Casos de Uso

### 1. Cotação de Preços (Journey Agendada)

```json
{
  "action_type": "web_scraping",
  "action_config": {
    "task": "Buscar preços de {{deal.metadata.item_name}} no Google Shopping e retornar JSON estruturado com: [{name, price, supplier, url}]",
    "timeout": 180000
  }
}
```

### 2. Monitoramento de Licitações

```json
{
  "action_type": "web_scraping",
  "action_config": {
    "task": "Acessar ComprasNet e buscar licitações de TI publicadas hoje",
    "url": "https://www.comprasnet.gov.br",
    "timeout": 300000
  }
}
```

### 3. Scraping Conversacional (via Agente)

**Cliente:** "Quanto custa iPhone 15 Pro no Mercado Livre?"

**Agente usa tool:**
```json
{
  "task": "Buscar preços de iPhone 15 Pro no Mercado Livre e retornar os 3 menores preços com nome do produto, preço e link",
  "url": "https://www.mercadolivre.com.br"
}
```

## Monitoramento

### Ver logs do Worker Server:

```bash
railway logs
```

### Ver logs da Edge Function:

```bash
supabase functions logs web_scraping
```

### Métricas no Railway:

- CPU/Memory usage
- Request count
- Error rate
- Response time

## Custos Estimados

### Railway (Worker Server):
- **Starter Plan**: $5/mês (500h execução)
- **Developer Plan**: $20/mês (ilimitado)

### Anthropic API (Claude):
- **Input**: ~$3/milhão tokens
- **Output**: ~$15/milhão tokens
- **Estimativa**: $20-50/mês (depende do volume)

### Redis (Upstash):
- Já incluído no Exodus

**Total estimado: $25-70/mês**

## Troubleshooting

### Worker Server não responde

```bash
# Verificar logs
railway logs

# Restart
railway restart

# Verificar health
curl https://exodus-scraping-worker.up.railway.app/health
```

### Edge Function timeout

- Aumente o timeout na chamada: `"timeout": 180000` (3 min)
- Verifique se Worker Server está saudável
- Verifique logs: `supabase functions logs web_scraping`

### MCP Playwright falha

- Verifique logs do Worker: `railway logs | grep -i "mcp"`
- Teste localmente primeiro (ver `worker-server/TEST.md`)
- Sites podem bloquear Playwright (teste com sites simples primeiro)

### Cache não funciona

- Verifique se `REDIS_URL` está correto
- Teste Redis: `redis-cli -u "REDIS_URL" PING`
- Verifique logs do Worker

## Próximos Passos

Após integração:

1. ✅ Testar scraping simples (Hacker News)
2. ✅ Testar scraping real (Mercado Livre, Google Shopping)
3. ✅ Criar journeys de cotação
4. ✅ Monitorar performance e ajustar timeouts
5. ✅ Implementar retry logic se necessário

## Referências

- `worker-server/README.md` - Documentação completa do Worker
- `worker-server/DEPLOY.md` - Guia de deploy Railway
- `worker-server/TEST.md` - Testes locais
- `docs/architecture/web-scraping-system-plan.md` - Planejamento completo
