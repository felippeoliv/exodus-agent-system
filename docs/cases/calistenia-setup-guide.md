# Guia de Setup - Sistema Calistenia

> **Status**: Pronto para uso
> **Data**: 2025-12-13
> **Migrations**: 3 arquivos criados

---

## Visão Geral

Este guia explica como configurar a estrutura base do sistema de calistenia no Exodus. As migrations criam:

1. **Pipeline Comercial** com 7 stages
2. **Sistema de Tags** (28 tags em 4 categorias)
3. **4 Journeys** com 15 steps no total

**IMPORTANTE**: Estas migrations criam apenas a **estrutura de dados**. Os prompts dos agentes (Lucas, Carol, Rafa, Dani, Léo) devem ser criados separadamente.

---

## Migrations Criadas

### 1. `20251213140000_create_calistenia_pipeline.sql`

Cria pipeline "Calistenia" com 7 stages:

```
Lead Novo → Qualificado → Aula Agendada → Aula Realizada → Negociando → Fechado/Perdido
```

**Características:**
- Idempotente (pode rodar múltiplas vezes)
- Usa primeiro business encontrado
- Não sobrescreve se já existir

### 2. `20251213140001_create_calistenia_tags.sql`

Cria 28 tags organizadas em 4 categorias:

#### Engajamento (6 tags)
- `engajado` - Verde
- `atencao` - Amarelo
- `risco_churn` - Vermelho
- `risco_alto` - Vermelho escuro
- `churned` - Cinza
- `reativado` - Roxo

#### Nível Técnico (5 tags)
- `nivel_zero` - Cinza claro
- `nivel_iniciante` - Azul claro
- `nivel_intermediario` - Azul
- `nivel_avancado` - Azul escuro
- `nivel_elite` - Violeta

#### Comercial (9 tags)
- `lead_novo`
- `lead_qualificado`
- `aula_experimental_agendada`
- `aula_experimental_feita`
- `matriculado`
- `plano_basico`
- `plano_premium`
- `upsell_potencial`
- `indicador`

#### Interesses (6 tags)
- `interesse_nutricao`
- `interesse_personal`
- `interesse_competicao`
- `interesse_skills`
- `interesse_emagrecimento`
- `interesse_hipertrofia`

**Características:**
- Constraint único: `business_id + slug`
- Cores definidas para UI
- Descrições para cada tag

### 3. `20251213140002_create_calistenia_journeys.sql`

Cria 4 journeys completas:

#### Journey 1: Onboarding 14 Dias (5 steps)
- **Trigger**: `tag_added: matriculado`
- **Objetivo**: Ativar aluno nas primeiras 2 semanas
- **Steps**:
  - Day 0 (09h): Boas-vindas
  - Day 1 (19h): Pós primeiro treino
  - Day 3 (10h): Check de adaptação
  - Day 7 (09h): Marco de 1 semana
  - Day 14 (09h): Transição para acompanhamento

#### Journey 2: Acompanhamento Contínuo (3 steps recorrentes)
- **Trigger**: Manual (iniciada após onboarding)
- **Objetivo**: Manter engajamento e detectar riscos
- **Steps**:
  - A cada 7 dias (09h): Check-in semanal
  - A cada 30 dias (10h): Celebração mensal
  - A cada 90 dias (14h): NPS e feedback

#### Journey 3: Recuperação de Aluno (4 steps)
- **Trigger**: `tag_added: risco_churn`
- **Objetivo**: Reativar antes de perder
- **Steps**:
  - Day 0 (10h): Entender situação (sem cobrança)
  - Day 2 (15h): Segunda tentativa
  - Day 5 (11h): Última tentativa
  - Day 7 (09h): Escalar para humano (tag: risco_alto)

#### Journey 4: Reativação Ex-Aluno (2 steps)
- **Trigger**: Manual ou automação após 30 dias de churn
- **Objetivo**: Trazer de volta quem saiu
- **Steps**:
  - Day 0 (10h): Reconexão casual
  - Day 3 (14h): Oferta para quem parou

---

## Como Aplicar as Migrations

### Opção 1: Via Supabase CLI (Local)

```bash
cd /c/Users/felps/OneDrive/Documentos/Projetos/my-workspace/exodus-agent-system

# Aplicar todas de uma vez
supabase db push

# Ou aplicar uma por vez
supabase migration up --target 20251213140000
supabase migration up --target 20251213140001
supabase migration up --target 20251213140002
```

### Opção 2: Via MCP Tool (Claude Code)

```typescript
// Migration 1: Pipeline
mcp__supabase-exodus__apply_migration({
  name: "create_calistenia_pipeline",
  query: "-- conteúdo do arquivo SQL --"
})

// Migration 2: Tags
mcp__supabase-exodus__apply_migration({
  name: "create_calistenia_tags",
  query: "-- conteúdo do arquivo SQL --"
})

// Migration 3: Journeys
mcp__supabase-exodus__apply_migration({
  name: "create_calistenia_journeys",
  query: "-- conteúdo do arquivo SQL --"
})
```

### Opção 3: Via Supabase Dashboard

1. Acesse Supabase Dashboard → SQL Editor
2. Cole o conteúdo de cada migration
3. Execute em ordem (pipeline → tags → journeys)

---

## Verificação Pós-Setup

### 1. Verificar Pipeline

```sql
SELECT p.name, s.name as stage, s.sort_order
FROM pipelines p
JOIN stages s ON s.pipeline_id = p.id
WHERE p.name = 'Calistenia'
ORDER BY s.sort_order;
```

**Resultado esperado**: 7 stages ordenadas

### 2. Verificar Tags

```sql
SELECT category, COUNT(*) as total
FROM tags
WHERE business_id = (SELECT id FROM businesses LIMIT 1)
GROUP BY category
ORDER BY category;
```

**Resultado esperado**:
- comercial: 9
- engajamento: 6
- interesses: 6
- nivel: 5

### 3. Verificar Journeys

```sql
SELECT
  aj.name,
  aj.trigger_type,
  COUNT(ajs.id) as total_steps
FROM agent_journeys aj
LEFT JOIN agent_journey_steps ajs ON ajs.journey_id = aj.id
WHERE aj.name LIKE '%Calistenia%' OR aj.name IN (
  'Onboarding 14 Dias',
  'Acompanhamento Contínuo',
  'Recuperação de Aluno',
  'Reativação Ex-Aluno'
)
GROUP BY aj.id, aj.name, aj.trigger_type
ORDER BY aj.name;
```

**Resultado esperado**:
- Onboarding 14 Dias: 5 steps
- Acompanhamento Contínuo: 3 steps
- Recuperação de Aluno: 4 steps
- Reativação Ex-Aluno: 2 steps

---

## Próximos Passos

### 1. Criar Agents

Você precisará criar 5 agents com seus respectivos prompts:

```sql
-- Exemplo para Agent Lucas (Qualificador)
INSERT INTO agents (business_id, name, description, status)
VALUES (
  '{business_id}',
  'Lucas',
  'Agent qualificador - Primeiro contato, entender lead, agendar aula experimental',
  'active'
);

-- Criar prompt config para Lucas
INSERT INTO prompts (
  agent_id,
  provider,
  model,
  temperature,
  content,
  enabled_tools,
  status
)
VALUES (
  '{lucas_agent_id}',
  'openai',
  'gpt-4.1-mini',
  0.7,
  '-- PROMPT DO LUCAS (ver calistenia-system-design.md) --',
  ARRAY['save_memory', 'add_contact_tag', 'update_deal'],
  'active'
);
```

**Agents a criar:**
1. **Lucas** (Qualificador) - tipo: sales
2. **Carol** (Pós-Aula) - tipo: sales
3. **Rafa** (Onboarding) - tipo: cs
4. **Dani** (Acompanhamento) - tipo: cs
5. **Léo** (Upsell) - tipo: sales

### 2. Associar Agents com Pipeline

```sql
-- Associar Lucas com pipeline Calistenia
INSERT INTO agent_pipelines (agent_id, pipeline_id, is_default)
VALUES (
  '{lucas_agent_id}',
  (SELECT id FROM pipelines WHERE name = 'Calistenia'),
  true
);
```

### 3. Configurar Journeys por Agent

As journeys foram criadas com o primeiro agent encontrado. Você pode:

- **Opção A**: Atualizar `agent_id` das journeys existentes
- **Opção B**: Clonar journeys para cada agent específico
- **Opção C**: Usar o mesmo agent para todas (Rafa para onboarding, Dani para acompanhamento)

```sql
-- Atualizar journey Onboarding para agent Rafa
UPDATE agent_journeys
SET agent_id = '{rafa_agent_id}'
WHERE name = 'Onboarding 14 Dias';
```

### 4. Testar Fluxo Completo

1. Criar contato de teste
2. Adicionar tag `matriculado`
3. Verificar se journey "Onboarding 14 Dias" foi iniciada
4. Verificar `scheduled_actions` criadas

---

## Dados de Memória Importantes

O sistema usa `contact_memory` para salvar informações do aluno. Campos importantes (via tool `save_memory`):

### Qualificação
- `objetivo` - "muscle-up", "emagrecer 10kg"
- `nivel` - "zero", "iniciante", "intermediario", "avancado"
- `experiencia_anterior` - "academia 2 anos"
- `lesoes` - "ombro direito", "nenhuma"
- `disponibilidade` - "seg/qua/sex manhã"
- `como_conheceu` - "instagram", "indicação"

### Evolução
- `frequencia_semanal_media` - atualizado semanalmente
- `evolucao_percebida` - "já faço 10 flexões"
- `desafio_atual` - "pull-up"
- `proximo_objetivo` - "primeira muscle-up"
- `marcos_alcancados` - ["primeira flexão", "10 flexões seguidas"]

### Risco
- `motivo_ausencia` - "viagem", "doença"
- `motivo_reducao_frequencia` - "trabalho"
- `nps_score` - 0-10

### Comercial
- `plano_atual` - "mensal básico"
- `valor_mensalidade` - 150
- `interesse_demonstrado` - ["nutrição", "personal"]

---

## Troubleshooting

### Erro: "No business found"

```sql
-- Criar business primeiro
INSERT INTO businesses (name, status)
VALUES ('Meu Box Calistenia', 'active');
```

### Erro: "No integration found"

As journeys criam sem `integration_id` se não encontrar. Configure depois:

```sql
UPDATE agent_journey_steps
SET integration_id = '{sua_integration_id}'
WHERE integration_id IS NULL;
```

### Journeys não estão sendo acionadas

Verifique:
1. Journey está `status = 'active'`?
2. Trigger type está correto?
3. Tag trigger existe e slug está correto?
4. `process-scheduled-actions` está rodando (cron job)?

---

## Referências

- **Design completo**: `docs/cases/calistenia-system-design.md`
- **Arquitetura**: `docs/architecture/ARCHITECTURE.md`
- **Journeys**: `docs/architecture/DISCOVERY_OPERATORS_CONTEXTS.md`

---

**Criado por**: Claude Code (Exodus Agent Manager)
**Data**: 2025-12-13
