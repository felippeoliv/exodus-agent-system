# 📋 Sistema de Cotação Automática de Licitações

## 🎯 Visão Geral

Sistema SaaS para automatizar o processo de cotação de itens em editais de licitação, utilizando IA e web scraping para buscar os melhores preços em múltiplos marketplaces.

### Problema Resolvido

Empresas que participam de licitações públicas precisam cotar **centenas de itens** manualmente, buscando preços em diferentes fornecedores. Este processo:
- ⏰ Consome **horas/dias** de trabalho manual
- 💰 Aumenta risco de **preços não competitivos**
- 📊 Dificulta **análise comparativa** de fornecedores
- 🔄 Precisa ser **repetido** para cada novo edital

### Solução

Automação completa do processo:
1. **Upload de PDF** do edital
2. **Extração automática** de itens (IA)
3. **Busca paralela** em múltiplos marketplaces
4. **Análise de preços** e recomendações
5. **Geração de planilha** de cotação

---

## 🏗️ Arquitetura Técnica

### Stack Tecnológica

**Backend**:
- **Supabase**: Database (PostgreSQL) + Edge Functions + Storage
- **Worker-Server**: Node.js + Express + TypeScript
- **LLM**: Google Gemini 2.0 Flash (custo/benefício)
- **Web Scraping**: Puppeteer MCP (headless browser)
- **Queue**: Upstash Redis (job queue assíncrono)
- **Deploy**: Railway (worker) + Supabase Cloud

**IA/ML**:
- Extração de dados estruturados de PDF
- Normalização de descrições de produtos
- Análise de relevância de resultados
- Score de confiabilidade de fornecedores

### Fluxo de Dados

```
┌─────────────────────────────────────────────────────────────┐
│  1. UPLOAD DO EDITAL (PDF)                                   │
│     Cliente faz upload via Edge Function                     │
└────────────────┬────────────────────────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────────────────────────┐
│  2. EDGE FUNCTION: upload-edital                             │
│     • Valida PDF e cliente_id                                │
│     • Salva PDF no Supabase Storage                          │
│     • Cria registro na tabela "editais" (status: pending)    │
│     • Chama Worker-Server: POST /jobs/process-edital         │
│     • Retorna: { edital_id, job_id, status: "pending" }      │
└────────────────┬────────────────────────────────────────────┘
                 │
                 ▼ HTTP POST
┌─────────────────────────────────────────────────────────────┐
│  3. WORKER-SERVER (Railway)                                  │
│     Endpoint: POST /jobs/cotacao-edital                      │
│     Auth: Bearer token (WORKER_API_KEY)                      │
│                                                               │
│  🤖 UM ÚNICO AGENT: Cotação Licitações                       │
│     (Gemini 2.0 Flash + Puppeteer MCP + Supabase Client)    │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ PASSO 1: Extrair itens do PDF                       │   │
│  │                                                      │   │
│  │ puppeteer_navigate(pdf_url)                         │   │
│  │ puppeteer_screenshot() → cada página                │   │
│  │ Gemini Vision analisa screenshots:                  │   │
│  │   → Identifica tabela de itens                      │   │
│  │   → Extrai: item_numero, descrição, qtd, unidade    │   │
│  │   → Normaliza descrição                             │   │
│  │                                                      │   │
│  │ supabase.from('itens_edital').insert(...)           │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ PASSO 2: Para CADA item extraído                    │   │
│  │                                                      │   │
│  │ A. Google Shopping                                   │   │
│  │    puppeteer_navigate(google.com/search?tbm=shop)   │   │
│  │    puppeteer_evaluate() → extrai top 3 preços       │   │
│  │                                                      │   │
│  │ B. Mercado Livre                                     │   │
│  │    puppeteer_navigate(mercadolivre.com.br/...)      │   │
│  │    puppeteer_evaluate() → extrai top 3 preços       │   │
│  │                                                      │   │
│  │ C. Amazon (opcional)                                 │   │
│  │    puppeteer_navigate(amazon.com.br/...)            │   │
│  │    puppeteer_evaluate() → extrai top 3 preços       │   │
│  │                                                      │   │
│  │ supabase.from('cotacoes').insert(...)               │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ PASSO 3: Consolidação                               │   │
│  │                                                      │   │
│  │ supabase.from('editais').update({                   │   │
│  │   status: 'completed',                              │   │
│  │   total_itens: X,                                   │   │
│  │   valor_total_estimado: Y                           │   │
│  │ })                                                  │   │
│  │                                                      │   │
│  │ (Opcional) POST webhook_url (callback externo)      │   │
│  └─────────────────────────────────────────────────────┘   │
└────────────────┬────────────────────────────────────────────┘
                 │
                 ▼ Worker escreve direto no Supabase
┌─────────────────────────────────────────────────────────────┐
│  4. CONSULTA DE RESULTADOS                                   │
│     Cliente usa Supabase REST API diretamente:               │
│                                                               │
│     GET /rest/v1/editais?id=eq.{uuid}                        │
│     GET /rest/v1/cotacoes?item_id=eq.{uuid}&order=preco_unitario│
│     GET /rest/v1/itens_edital?edital_id=eq.{uuid}            │
│                                                               │
│     Protegido por RLS (Row Level Security)                   │
│     Auth: Bearer {user_token}                                │
└─────────────────────────────────────────────────────────────┘
```

---

## 💾 Database Schema

### Tabelas Principais

#### `editais`
Armazena informações de cada edital processado.

```sql
CREATE TABLE editais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id UUID REFERENCES clientes(id), -- Multi-tenant

  -- Dados do edital
  numero_edital TEXT,
  orgao TEXT,
  modalidade TEXT, -- pregão, tomada de preços, etc
  data_abertura DATE,

  -- Arquivo
  pdf_url TEXT NOT NULL,
  pdf_bucket_path TEXT,

  -- Processamento
  status TEXT DEFAULT 'pending',
    -- pending | processing | completed | error
  total_itens INTEGER DEFAULT 0,
  itens_processados INTEGER DEFAULT 0,

  -- Resultados
  valor_total_estimado DECIMAL,
  melhor_marketplace TEXT,

  -- Metadata
  metadata JSONB DEFAULT '{}',
  error_message TEXT,

  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX idx_editais_cliente ON editais(cliente_id);
CREATE INDEX idx_editais_status ON editais(status);
CREATE INDEX idx_editais_created ON editais(created_at DESC);
```

#### `itens_edital`
Itens extraídos de cada edital.

```sql
CREATE TABLE itens_edital (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edital_id UUID REFERENCES editais(id) ON DELETE CASCADE,

  -- Dados originais do edital
  item_numero INTEGER NOT NULL,
  descricao_original TEXT NOT NULL,
  quantidade DECIMAL NOT NULL,
  unidade TEXT NOT NULL, -- un, cx, kg, etc

  -- Dados processados por IA
  descricao_normalizada TEXT,
  categoria TEXT, -- eletronicos, escritorio, limpeza, etc
  palavras_chave TEXT[], -- para busca

  -- Metadata
  metadata JSONB DEFAULT '{}',

  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_itens_edital ON itens_edital(edital_id);
CREATE INDEX idx_itens_categoria ON itens_edital(categoria);
```

#### `cotacoes`
Cotações encontradas para cada item.

```sql
CREATE TABLE cotacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID REFERENCES itens_edital(id) ON DELETE CASCADE,

  -- Dados do produto encontrado
  titulo_produto TEXT NOT NULL,
  descricao_produto TEXT,

  -- Preços
  preco_unitario DECIMAL NOT NULL,
  preco_total DECIMAL NOT NULL, -- unitário * quantidade

  -- Fornecedor
  marketplace TEXT NOT NULL, -- google, mercadolivre, amazon, b2w
  nome_loja TEXT,
  url_produto TEXT NOT NULL,
  url_loja TEXT,

  -- Qualidade
  relevancia_score DECIMAL DEFAULT 0.5, -- 0-1 (quão relevante é)
  confiabilidade_score DECIMAL DEFAULT 0.5, -- 0-1 (confiança no seller)

  -- Disponibilidade
  em_estoque BOOLEAN DEFAULT true,
  prazo_entrega_dias INTEGER,
  frete_gratis BOOLEAN DEFAULT false,

  -- Metadata
  metadata JSONB DEFAULT '{}',

  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_cotacoes_item ON cotacoes(item_id);
CREATE INDEX idx_cotacoes_marketplace ON cotacoes(marketplace);
CREATE INDEX idx_cotacoes_preco ON cotacoes(preco_unitario);
```

#### `clientes` (Multi-tenant)
Permite múltiplos clientes usando o mesmo sistema.

```sql
CREATE TABLE clientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Identificação
  nome TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,

  -- Plano
  plano TEXT DEFAULT 'free', -- free, basic, pro, enterprise
  creditos_mensais INTEGER DEFAULT 10,
  creditos_usados INTEGER DEFAULT 0,

  -- Config
  marketplaces_ativos TEXT[] DEFAULT ARRAY['google', 'mercadolivre'],
  webhook_url TEXT,

  -- Status
  ativo BOOLEAN DEFAULT true,

  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
```

#### `jobs` (Background processing)
Rastreamento de jobs assíncronos.

```sql
CREATE TABLE jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Tipo de job
  type TEXT NOT NULL, -- extract_edital, scrape_item, etc

  -- Referências
  edital_id UUID REFERENCES editais(id) ON DELETE CASCADE,
  cliente_id UUID REFERENCES clientes(id),

  -- Status
  status TEXT DEFAULT 'pending',
    -- pending | processing | completed | failed

  -- Dados
  input JSONB,
  result JSONB,
  error_message TEXT,

  -- Retry
  retries INTEGER DEFAULT 0,
  max_retries INTEGER DEFAULT 3,

  -- Performance
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  duration_ms INTEGER,

  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_jobs_status ON jobs(status);
CREATE INDEX idx_jobs_edital ON jobs(edital_id);
CREATE INDEX idx_jobs_type ON jobs(type);
```

---

## 🔌 APIs e Endpoints

### Edge Functions (Supabase)

**Apenas 1 Edge Function necessária:**

#### `POST /functions/v1/upload-edital`
Processa upload e inicia job de extração.

**Request**:
```json
{
  "numero_edital": "001/2025",
  "orgao": "Prefeitura XYZ",
  "pdf_url": "https://...", // URL pública
  // OU
  "pdf_base64": "data:application/pdf;base64,..." // Upload direto
}
```

**Response**:
```json
{
  "success": true,
  "data": {
    "edital_id": "uuid",
    "status": "pending",
    "storage_path": "editais/uuid/edital.pdf"
  }
}
```

---

### Supabase REST API (Auto-gerada)

**Cliente acessa direto, sem Edge Functions intermediárias:**

#### Listar editais do cliente autenticado
```bash
GET https://{project}.supabase.co/rest/v1/editais?select=*&order=created_at.desc
Headers:
  Authorization: Bearer {user_jwt}
  apikey: {anon_key}
```

#### Buscar edital específico com itens e cotações
```bash
GET /rest/v1/editais?id=eq.{uuid}&select=*,itens_edital(*,cotacoes(*))
```

**Response**:
```json
{
  "id": "uuid",
  "numero_edital": "001/2025",
  "status": "completed",
  "total_itens": 45,
  "valor_total_estimado": 125430.50,
  "itens_edital": [
    {
      "id": "uuid",
      "item_numero": 1,
      "descricao": "Caneta esferográfica azul",
      "quantidade": 1000,
      "cotacoes": [
        {
          "marketplace": "mercadolivre",
          "preco_unitario": 0.89,
          "preco_total": 890.00,
          "url": "https://..."
        }
      ]
    }
  ]
}
```

#### Filtrar cotações por marketplace
```bash
GET /rest/v1/cotacoes?marketplace=eq.mercadolivre&order=preco_unitario.asc
```

---

### Worker-Server Endpoints

#### `POST /jobs/cotacao-edital`
Endpoint chamado pela Edge Function para processar edital.

**Auth**: Bearer token (WORKER_API_KEY configurado no .env)

**Request**:
```json
{
  "edital_id": "uuid",
  "pdf_url": "https://xxx.supabase.co/storage/v1/object/public/editais/uuid.pdf",
  "project": "cotacoes", // identifica qual projeto Supabase usar
  "config": {
    "marketplaces": ["google", "mercadolivre", "amazon"],
    "max_cotacoes_por_item": 3,
    "timeout_per_item_seconds": 30
  }
}
```

**Response**:
```json
{
  "success": true,
  "job_id": "uuid",
  "status": "pending",
  "message": "Job enqueued. Check status at GET /jobs/:job_id"
}
```

**O que o Worker faz**:
1. Cria job na fila Redis
2. Background worker processa:
   - UM agent com Puppeteer + Gemini
   - Extrai PDF → cotações → salva no Supabase
3. Atualiza status do edital no Supabase

---

## 🤖 Agent Único: Cotação de Licitações

**Tecnologia**: Gemini 2.0 Flash + Puppeteer MCP + Supabase Client

### Sistema Prompt

```
Você é um especialista em cotação de licitações públicas.

MISSÃO: Receber PDF de edital, extrair itens e cotar preços nos melhores marketplaces.

FERRAMENTAS DISPONÍVEIS:
1. puppeteer_navigate - navegar URLs
2. puppeteer_screenshot - tirar screenshots
3. puppeteer_evaluate - executar JavaScript
4. puppeteer_click - clicar em elementos
5. Supabase Client (via code execution) - salvar dados

FLUXO COMPLETO:

FASE 1: EXTRAÇÃO DO PDF
1. Navegue até o PDF: {pdf_url}
2. Tire screenshot de cada página do PDF
3. Para cada screenshot, use Gemini Vision para:
   - Identificar tabela de itens
   - Extrair: item_numero, descricao, quantidade, unidade
   - Normalizar descrição (remover caps lock, termos genéricos)
4. Salvar cada item em itens_edital via Supabase

FASE 2: COTAÇÃO (para cada item)
1. Google Shopping:
   - Navegue: google.com/search?q={descricao}&tbm=shop
   - Execute JS para extrair top 3 resultados
   - Campos: titulo, preco_unitario, loja, url

2. Mercado Livre:
   - Navegue: mercadolivre.com.br/{descricao}
   - Execute JS para extrair top 3 resultados
   - Filtrar: frete grátis, vendedores confiáveis

3. Amazon (opcional):
   - Navegue: amazon.com.br/s?k={descricao}
   - Execute JS para extrair top 3 resultados

4. Para cada cotação encontrada:
   - Calcular relevancia_score (0-1) comparando descrição buscada vs encontrada
   - Salvar em tabela 'cotacoes' via Supabase

FASE 3: FINALIZAÇÃO
1. Calcular valor_total_estimado (soma dos menores preços)
2. Atualizar edital:
   - status = 'completed'
   - total_itens = X
   - valor_total_estimado = Y

IMPORTANTE:
- Use Supabase Service Key fornecido nas env vars
- Sempre retorne JSON estruturado ao final
- Se erro, tente alternativas antes de falhar
- Log de progresso a cada fase
```

### Exemplo de Execução

```typescript
// Agent recebe:
const input = {
  edital_id: "uuid",
  pdf_url: "https://storage.supabase.co/editais/001.pdf",
  supabase_url: "https://xxx.supabase.co",
  supabase_key: "eyJ..."
};

// Agent executa autonomamente:
// 1. puppeteer_navigate(pdf_url)
// 2. puppeteer_screenshot() → extrai itens
// 3. Para cada item:
//    - puppeteer_navigate(google shopping)
//    - puppeteer_navigate(mercadolivre)
//    - supabase.insert(cotacoes)
// 4. supabase.update(edital)

// Retorna:
{
  "success": true,
  "edital_id": "uuid",
  "total_itens": 45,
  "total_cotacoes": 135, // 3 por item
  "valor_total_estimado": 125430.50,
  "execution_time_ms": 180000 // 3 min
}
```

---

## 💰 Modelo de Negócio SaaS

### Planos de Assinatura

| Plano | Preço/mês | Editais | Itens/Edital | Marketplaces | Suporte |
|-------|-----------|---------|--------------|--------------|---------|
| **Free** | R$ 0 | 3 | 50 | Google + ML | Email |
| **Basic** | R$ 97 | 20 | 200 | Todos | Email |
| **Pro** | R$ 297 | 100 | 500 | Todos + API | Priority |
| **Enterprise** | Custom | Ilimitado | Ilimitado | Custom | Dedicado |

### Custos Operacionais (estimativa)

**Infraestrutura** (por 1000 editais/mês):
- Supabase Pro: R$ 125/mês
- Railway Worker (2GB): R$ 100/mês
- Upstash Redis: R$ 50/mês
- **Total Infra**: ~R$ 275/mês

**APIs/LLM** (por edital médio de 100 itens):
- Gemini Flash (extração): ~$0.01
- Gemini Flash (análise): ~$0.05
- Puppeteer scraping: R$ 0 (próprio)
- **Total por edital**: ~R$ 0.30

**Margem**:
- Cliente Basic (R$ 97): 20 editais = R$ 4.85/edital
- Custo: R$ 0.30/edital
- **Margem bruta**: ~94%

---

## 🚀 Roadmap de Desenvolvimento

### Fase 1: MVP Backend (3-4 dias) ✅ PRIORIDADE

**Entregas**:
- ✅ Database schema (migrations)
- ✅ Edge Functions (upload, consulta)
- ✅ Worker-Server (agents + scraping)
- ✅ Integração: Google Shopping + Mercado Livre
- ✅ API completa funcionando
- ✅ Deploy em produção

**Tecnologias**:
- Supabase (novo projeto)
- Worker-Server (já existe, adaptar)
- Gemini 2.0 Flash
- Puppeteer MCP

---

### Fase 2: Dashboard Admin (2-3 dias)

**Features**:
- Upload de PDF drag-and-drop
- Lista de editais processados
- Visualização de cotações por item
- Comparação de marketplaces
- Export para Excel

**Stack**:
- Next.js 14 + App Router
- Tailwind CSS + shadcn/ui
- Supabase Auth
- React Query

---

### Fase 3: Features Avançadas (futuro)

- 🔔 Notificações em tempo real (WebSocket)
- 📊 Dashboard de analytics
- 🤝 Colaboração em equipe
- 🔗 Integração com ERP
- 🤖 API pública para terceiros
- 📱 App mobile (React Native)

---

## 🎯 Próximos Passos AGORA

### 1. Criar novo projeto Supabase
```bash
# Criar pasta do projeto
mkdir -p projects/cotacao-licitacoes/supabase

# Inicializar Supabase
cd projects/cotacao-licitacoes
supabase init

# Linkar com projeto remoto (criar no dashboard antes)
supabase link --project-ref [PROJECT_ID]
```

### 2. Criar migrations
```sql
-- Ver schema completo acima
-- Arquivos em: projects/cotacao-licitacoes/supabase/migrations/
```

### 3. Adaptar Worker-Server
```typescript
// Adicionar suporte multi-projeto
// Agents específicos: pdf-extractor, cotacao-scraper
// Ver estrutura de pastas acima
```

### 4. Criar Edge Functions
```typescript
// upload-edital
// consultar-cotacoes
// export-excel
```

---

## 📊 Métricas de Sucesso

**Performance**:
- ⏱️ Tempo de processamento: < 5min para 100 itens
- 🎯 Precisão de extração: > 95%
- 💰 Economia média: 15-30% vs cotação manual
- 📈 Disponibilidade: 99.5% uptime

**Negócio**:
- 👥 Clientes pagantes: 50 no primeiro mês
- 💵 MRR: R$ 10.000 (meta 3 meses)
- 📊 Churn: < 5%
- ⭐ NPS: > 50

---

## 🤝 Proposta Comercial para o Cliente

### O que ele recebe PRONTO:

1. **Sistema completo funcionando**
   - Upload de editais (API)
   - Processamento automático
   - Consulta de cotações

2. **Infraestrutura configurada**
   - Supabase (database + storage)
   - Worker em produção (Railway)
   - Monitoramento e logs

3. **Documentação técnica**
   - APIs documentadas
   - Guia de uso
   - Exemplos de integração

### Modelo de Parceria Proposta:

**Opção A - Licenciamento**:
- Pagamento único: R$ 15.000
- Código-fonte incluído
- Suporte por 3 meses
- Ele gerencia infraestrutura

**Opção B - SaaS White-label** ✅ RECOMENDADO:
- Setup inicial: R$ 5.000
- Mensalidade: R$ 1.500/mês (até 500 editais)
- Nós gerenciamos tudo
- Ele revende com sua marca
- Split de receita: 70% dele, 30% nosso em vendas extras

**Opção C - Revenue Share**:
- Setup: R$ 0
- 40% da receita para nós
- Nós bancamos infraestrutura
- Risco compartilhado

---

## 📞 Contato e Suporte

**Desenvolvimento**: Felipe (você)
**Email**: [seu email]
**GitHub**: [seu repo]

---

**Última atualização**: 12/01/2025
**Versão**: 1.0.0