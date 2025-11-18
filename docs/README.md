# 📚 Exodus Agent System - Documentação

Documentação completa do sistema Exodus, organizada por categoria para facilitar navegação e manutenção.

## 📁 Estrutura de Pastas

### 🏗️ `/architecture` - Arquitetura e Design Técnico

Documentos sobre a arquitetura do sistema, decisões de design, e propostas técnicas.

**Principais Documentos:**
- **`LANGCHAIN_ARCHITECTURE_PROPOSAL.md`** - Proposta completa de arquitetura usando LangChain/LangGraph
- **`WEB_SCRAPING_AGENT_EXAMPLE.md`** - Implementação de agent especialista em web scraping
- **`LANGCHAIN_FINAL_ARCHITECTURE.md`** - Arquitetura final aprovada do sistema
- **`UNIVERSAL_TOOLS_REFERENCE.md`** - Referência de todas as tools universais disponíveis
- **`ARCHITECTURE.md`** - Visão geral da arquitetura do sistema
- **`ai-memory-system.md`** - Sistema de memória para agents AI
- **`tool.md`** - Documentação sobre ferramentas e integrações
- **`web-scraping-integration-guide.md`** - Guia de integração de web scraping
- **`web-scraping-system-plan.md`** - Planejamento do sistema de web scraping

**Quando usar:**
- Entender decisões arquiteturais
- Implementar novos agents
- Adicionar novas tools ao sistema
- Estudar padrões e estruturas

---

### 💼 `/business` - Documentação de Negócio

Documentos relacionados a marketing, produto, identidade visual e pitches.

**Principais Documentos:**
- **`marketing.md`** - Estratégia de marketing e posicionamento
- **`produto.md`** - Descrição completa do produto
- **`exodus.md`** - Overview do projeto Exodus
- **`identidade-visual.md`** - Guia de identidade visual e branding
- **`design-system.md`** - Sistema de design e componentes
- **`pilot.md`** - Documentação do programa piloto
- **`pitch-early-stage.md`** - Pitch para early stage
- **`pitch-early-stage-presentation.html`** - Apresentação em HTML
- **`pitch-exodus-ods-CORRECTED.html`** - Pitch focado em ODS
- **`Edital de Santander X Award Brazil _ Semana Global do Empreendedorismo – Startups.docx.pdf`** - Edital Santander X

**Quando usar:**
- Preparar pitches e apresentações
- Revisar estratégia de produto
- Consultar guidelines de design
- Entender posicionamento de mercado

---

### 👨‍💻 `/development` - Desenvolvimento e Práticas

Guias e práticas recomendadas para desenvolvimento.

**Principais Documentos:**
- **`CLAUDE_CODE_BEST_PRACTICES.md`** - Práticas recomendadas para evitar erros de CI/CD
- **`WORKFLOW-SETUP.md`** - Setup de workflow de desenvolvimento

**Quando usar:**
- Configurar ambiente de desenvolvimento
- Evitar erros comuns de lint/format
- Entender workflow de desenvolvimento
- Antes de fazer commits (checklist)

---

### 🔄 `/migration` - Migração e Deploy

Documentos relacionados à migração de n8n para LangChain e processos de deploy.

**Principais Documentos:**
- **`DEPLOY_LANGCHAIN_MIGRATION.md`** - Guia de deploy da migração para LangChain
- **`LANGCHAIN_MIGRATION_GUIDE.md`** - Guia completo de migração
- **`MIGRATION_SUMMARY.md`** - Resumo do processo de migração
- **`N8N_WORKFLOW_ANALYSIS.md`** - Análise dos workflows do n8n para migração

**Quando usar:**
- Entender processo de migração n8n → LangChain
- Planejar deploys de novas features
- Revisar decisões de migração
- Troubleshooting de problemas de migração

---

### 📋 `/specs` - Especificações e APIs

Especificações técnicas, schemas OpenAPI, e documentação de APIs externas.

**Principais Documentos:**
- **`uazapi-openapi-spec.yaml`** - Especificação OpenAPI da UAZapi
- **`PROJETO-COTACAO-LICITACOES.md`** - Especificação do projeto de cotações e licitações

**Quando usar:**
- Integrar com APIs externas
- Consultar schemas e contratos
- Revisar especificações de projetos

---

## 🔍 Guia Rápido de Navegação

### "Quero entender como o sistema funciona"
→ Comece por `/architecture/ARCHITECTURE.md` e depois `/architecture/LANGCHAIN_ARCHITECTURE_PROPOSAL.md`

### "Quero implementar um novo agent"
→ Veja `/architecture/LANGCHAIN_ARCHITECTURE_PROPOSAL.md` e `/architecture/WEB_SCRAPING_AGENT_EXAMPLE.md`

### "Preciso evitar erros no CI/CD"
→ Consulte `/development/CLAUDE_CODE_BEST_PRACTICES.md`

### "Vou fazer deploy de uma migração"
→ Siga `/migration/DEPLOY_LANGCHAIN_MIGRATION.md`

### "Preciso preparar um pitch"
→ Veja `/business/pitch-early-stage.md` e apresentações em HTML

### "Quero integrar uma API externa"
→ Consulte `/specs/` para schemas e especificações

---

## 📝 Convenções

### Nomenclatura de Arquivos
- **MAIÚSCULAS.md** - Documentos técnicos principais (ARCHITECTURE, MIGRATION, etc)
- **minusculas.md** - Documentos de contexto e suporte (produto, marketing, etc)
- **kebab-case.md** - Documentos específicos (web-scraping-integration-guide.md)

### Organização
- Cada pasta tem seu README.md explicando o conteúdo
- Documentos relacionados ficam na mesma pasta
- Versionamento através de commits (não criar v1, v2, etc)

---

## 🛠️ Manutenção

### Adicionando Novos Documentos

1. Identifique a categoria correta
2. Use nomenclatura consistente
3. Adicione referência neste README se for documento principal
4. Mantenha histórico através de commits

### Atualizando Documentação

- Sempre commite mudanças com mensagens claras
- Use branches para mudanças grandes
- Revise links internos ao mover arquivos
- Mantenha este README.md atualizado

---

**Última atualização:** 2025-01-18
**Mantido por:** Desenvolvimento Exodus Agent System
