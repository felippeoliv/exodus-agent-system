# Claude Code Configuration - Exodus Platform

Este diretório contém toda a configuração do Claude Code para o projeto Exodus.

## 📁 Estrutura

```
.claude/
├── settings.json                    # Permissões compartilhadas (versionado)
├── settings.local.json              # Permissões pessoais (gitignored)
├── README.md                        # Este arquivo
│
├── agents/                          # Subagents especializados
│   ├── edge-function-builder.md    # Criação de Edge Functions
│   ├── journey-orchestrator.md     # Sistema de journeys
│   ├── database-architect.md       # Design de banco de dados
│   ├── integration-tester.md       # Testes de integração
│   ├── code-optimizer.md           # Otimização de código
│   ├── exodus-prompt-engineer.md   # Otimização de prompts
│   ├── exodus-content-writer.md    # Conteúdo marketing
│   └── exodus-agent-manager.md     # Gerenciamento de agents
│
├── skills/                          # Skills reutilizáveis
│   ├── exodus-edge-function-generator/
│   ├── migration-generator/
│   ├── journey-step-creator/
│   └── integration-test-generator/
│
├── rules/                           # Regras contextuais
│   ├── edge-functions.md           # Padrões para Edge Functions
│   ├── migrations.md               # Padrões para SQL migrations
│   └── typescript.md               # Padrões TypeScript/Deno
│
└── commands/                        # Slash commands
    ├── deploy.md                   # /deploy <function>
    ├── new-function.md             # /new-function <name>
    ├── new-migration.md            # /new-migration <name>
    ├── test-function.md            # /test-function <name>
    └── check.md                    # /check (quality check)
```

## 🤖 Agents Disponíveis

### 1. edge-function-builder

**Quando usar:** Criar ou modificar Supabase Edge Functions

**Especialidades:**
- Boilerplate com padrões Exodus
- CORS e validação
- Structured logging
- Type safety
- Journey tool support

**Exemplo de uso:**
```
@edge-function-builder create a function to add tags to contacts
```

---

### 2. journey-orchestrator

**Quando usar:** Trabalhar com o sistema de journeys (enrollment, scheduling, actions)

**Especialidades:**
- Journey system architecture
- Variable resolution ({{variables}})
- Scheduling logic
- Retry patterns
- Monitoring journeys

**Exemplo de uso:**
```
@journey-orchestrator create a welcome series journey with 3 steps
```

---

### 3. database-architect

**Quando usar:** Design de schema, migrations, indexes, RLS policies

**Especialidades:**
- PostgreSQL schema design
- Idempotent migrations
- Index optimization
- RLS policies
- Query optimization

**Exemplo de uso:**
```
@database-architect create a table for contact notes with RLS
```

---

### 4. integration-tester

**Quando usar:** Testar Edge Functions, APIs, workflows

**Especialidades:**
- curl commands
- Test data setup
- Validation queries
- Performance testing
- Debugging

**Exemplo de uso:**
```
@integration-tester create tests for the web_scraping function
```

---

### 5. code-optimizer

**Quando usar:** Refatorar código, melhorar performance, enforçar best practices

**Especialidades:**
- Code refactoring
- Performance optimization
- Type safety
- Pattern extraction
- Code smell detection

**Exemplo de uso:**
```
@code-optimizer refactor this function to be more maintainable
```

---

## 🎯 Skills Disponíveis

### 1. exodus-edge-function-generator

Gera Edge Functions completas seguindo padrões Exodus.

**Output:** Arquivo TypeScript com CORS, logging, validation, error handling

---

### 2. migration-generator

Gera migrations idempotentes com indexes, RLS, triggers.

**Output:** Arquivo SQL com migration timestamp naming

---

### 3. journey-step-creator

Cria configurações de journey steps com variable resolution.

**Output:** JSON array de steps com action_type, action_config, scheduling

---

### 4. integration-test-generator

Gera scripts de teste, curl commands, validation queries.

**Output:** Bash scripts, SQL queries, test data setup

---

## 🚀 Como Usar

### Invocar um Agent

Use `@agent-name` seguido da sua solicitação:

```
@edge-function-builder create a function to send WhatsApp messages
```

```
@database-architect add a migration to create contact_notes table
```

```
@journey-orchestrator help me debug why actions aren't executing
```

### Usar uma Skill

Skills são invocadas automaticamente pelos agents quando apropriado, mas você pode referenciá-las diretamente:

```
Use the exodus-edge-function-generator skill to create a new function
```

### Combinar Agents e Skills

```
@edge-function-builder use the exodus-edge-function-generator skill to create
a function that scrapes web pages
```

---

## 📚 Workflows Comuns

### 1. Criar Nova Feature (Edge Function + Migration)

```bash
# Passo 1: Criar migration
@database-architect create table for feature_requests with business_id, contact_id, description

# Passo 2: Criar Edge Function
@edge-function-builder create function to save feature requests

# Passo 3: Criar testes
@integration-tester create tests for the feature-requests function
```

---

### 2. Implementar Journey

```bash
# Passo 1: Desenhar journey
@journey-orchestrator create a follow-up sequence with 3 messages over 7 days

# Passo 2: Criar ferramentas necessárias
@edge-function-builder create any missing action types

# Passo 3: Testar journey
@integration-tester create tests for journey enrollment
```

---

### 3. Otimizar Performance

```bash
# Passo 1: Identificar bottlenecks
@integration-tester run performance tests on send-message function

# Passo 2: Otimizar código
@code-optimizer refactor send-message to reduce database queries

# Passo 3: Otimizar queries
@database-architect add indexes to improve query performance
```

---

### 4. Debug de Produção

```bash
# Passo 1: Investigar logs
@integration-tester show me how to debug failed scheduled_actions

# Passo 2: Verificar dados
@database-architect write queries to check journey progress

# Passo 3: Testar fix
@integration-tester create test to reproduce the issue
```

---

## 🎨 Melhores Práticas

### Quando Usar Agents

✅ **Use agents para:**
- Criar novos componentes (functions, migrations, journeys)
- Debugging específico de domínio
- Otimizações complexas
- Trabalho que requer conhecimento profundo do sistema

❌ **Não use agents para:**
- Perguntas simples
- Edições triviais
- Contexto que já está na conversa principal

### Quando Usar Skills

✅ **Use skills para:**
- Gerar boilerplate repetitivo
- Aplicar padrões consistentes
- Criar artefatos padronizados

❌ **Não use skills para:**
- Lógica de negócio customizada
- Decisões arquiteturais
- Análise de código

### Combinando Agents e Skills

**Exemplo perfeito:**
```
@edge-function-builder use exodus-edge-function-generator to create
a function for updating deal stages, then use integration-test-generator
to create comprehensive tests
```

---

## 🔧 Configuração

Os agents e skills já estão configurados e prontos para uso. Não é necessário setup adicional.

### Verificar Instalação

```bash
# Listar agents
ls .claude/agents/

# Listar skills
ls .claude/skills/
```

### Atualizar Agents/Skills

Para modificar um agent ou skill, edite o arquivo `.md` correspondente:

```bash
# Editar agent
code .claude/agents/edge-function-builder.md

# Editar skill
code .claude/skills/exodus-edge-function-generator/SKILL.md
```

---

## 📖 Documentação Adicional

### Agents

Cada agent tem sua própria documentação inline:
- **Frontmatter YAML:** name, description, tools, model
- **Corpo:** Instruções detalhadas, padrões, workflows

### Skills

Cada skill tem documentação em `SKILL.md`:
- **Frontmatter YAML:** name, description, allowed-tools
- **Corpo:** Usage, patterns, examples, checklist

### Exodus Platform

Consulte também:
- `docs/WORKFLOW-SETUP.md` - Workflows gerais
- `docs/architecture/` - Arquitetura do sistema
- `.claude/agents/*.md` - Documentação de cada agent

---

## 🎯 Objetivo

Este sistema de agents e skills foi criado para:

1. **Velocidade** - Gerar código boilerplate instantaneamente
2. **Qualidade** - Enforçar padrões e best practices
3. **Consistência** - Manter código uniforme em todo codebase
4. **Produtividade** - Focar em lógica de negócio, não em boilerplate
5. **Manutenibilidade** - Código bem estruturado e documentado

---

## 🤝 Contribuindo

Para adicionar novos agents ou skills:

### Criar Novo Agent

1. Criar arquivo em `.claude/agents/novo-agent.md`
2. Adicionar YAML frontmatter:
   ```yaml
   ---
   name: novo-agent
   description: Descrição do agent
   tools: Read, Write, Edit, Bash
   model: sonnet
   ---
   ```
3. Escrever instruções detalhadas no corpo
4. Documentar no README

### Criar Nova Skill

1. Criar diretório em `.claude/skills/nova-skill/`
2. Criar `SKILL.md` com frontmatter:
   ```yaml
   ---
   name: nova-skill
   description: Descrição da skill
   allowed-tools: Write, Read
   ---
   ```
3. Documentar padrões, exemplos, checklist
4. Atualizar README

---

## 📝 Notas

- Agents são **especializados por domínio** (Edge Functions, Database, etc.)
- Skills são **especializadas por tarefa** (gerar código, migrations, etc.)
- Agents podem usar múltiplas skills
- Skills são reutilizáveis entre agents
- Todos seguem padrões Exodus rigorosamente

---

## 🎓 Aprendizado

**Para aprender mais sobre agents e skills:**
- [Claude Code Docs - Agents](https://code.claude.com/docs/en/agents)
- [Claude Code Docs - Skills](https://code.claude.com/docs/en/skills)

**Para aprender sobre Exodus:**
- Leia os agents - eles contêm toda a documentação do sistema
- Consulte `docs/architecture/` para arquitetura
- Use `@journey-orchestrator` para entender journeys
- Use `@database-architect` para entender schema

---

**Versão:** 1.0.0
**Última atualização:** 2025-11-08
**Compatível com:** Claude Code, Exodus Platform
