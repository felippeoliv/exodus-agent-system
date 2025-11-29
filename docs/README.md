# Documentacao do Exodus Agent System

## Estrutura

```
docs/
├── architecture/           # Arquitetura tecnica
│   ├── ARCHITECTURE.md     # Visao geral da arquitetura
│   ├── UNIVERSAL_TOOLS_REFERENCE.md  # Referencia das tools
│   ├── ADR/                # Architecture Decision Records
│   │   ├── 001-langchain-migration.md
│   │   ├── 002-universal-tools.md
│   │   └── 003-prompts-table-config.md
│   └── (outros arquivos de referencia)
├── business/               # Documentacao de negocio
│   ├── produto.md          # Descricao do produto
│   ├── marketing.md        # Estrategia de marketing
│   └── (pitches e apresentacoes)
├── development/            # Guias de desenvolvimento
│   ├── CLAUDE_CODE_BEST_PRACTICES.md
│   └── WORKFLOW-SETUP.md
├── migration/              # Guias de migracao (historico)
│   ├── LANGCHAIN_MIGRATION_GUIDE.md
│   ├── MIGRATION_SUMMARY.md
│   └── DEPLOY_LANGCHAIN_MIGRATION.md
├── specs/                  # Especificacoes de APIs
│   └── uazapi-openapi-spec.yaml
└── ANALISE_REESTRUTURACAO_EXODUS.md  # Analise completa do projeto
```

## Guia Rapido

### Entender a arquitetura
1. Comece por [architecture/ARCHITECTURE.md](architecture/ARCHITECTURE.md)
2. Veja as decisoes em [architecture/ADR/](architecture/ADR/)

### Implementar um novo agent
1. Leia [architecture/ARCHITECTURE.md](architecture/ARCHITECTURE.md) - secao "Configuracao de Agents"
2. Consulte [architecture/UNIVERSAL_TOOLS_REFERENCE.md](architecture/UNIVERSAL_TOOLS_REFERENCE.md)
3. Insira config na tabela `prompts`

### Evitar erros no CI/CD
Consulte [development/CLAUDE_CODE_BEST_PRACTICES.md](development/CLAUDE_CODE_BEST_PRACTICES.md)

### Entender a migracao LangChain
Veja [migration/MIGRATION_SUMMARY.md](migration/MIGRATION_SUMMARY.md)

### Analise completa do projeto
Veja [ANALISE_REESTRUTURACAO_EXODUS.md](ANALISE_REESTRUTURACAO_EXODUS.md)

## Documentos por Categoria

### Arquitetura (Essenciais)

| Documento | Descricao |
|-----------|-----------|
| [ARCHITECTURE.md](architecture/ARCHITECTURE.md) | Visao geral da arquitetura atual |
| [UNIVERSAL_TOOLS_REFERENCE.md](architecture/UNIVERSAL_TOOLS_REFERENCE.md) | Referencia das tools universais |
| [ADR/](architecture/ADR/) | Decisoes arquiteturais documentadas |

### Migracao (Historico)

| Documento | Descricao |
|-----------|-----------|
| [MIGRATION_SUMMARY.md](migration/MIGRATION_SUMMARY.md) | Resumo da migracao n8n -> LangChain |
| [LANGCHAIN_MIGRATION_GUIDE.md](migration/LANGCHAIN_MIGRATION_GUIDE.md) | Guia completo de migracao |
| [DEPLOY_LANGCHAIN_MIGRATION.md](migration/DEPLOY_LANGCHAIN_MIGRATION.md) | Guia de deploy |

### Desenvolvimento

| Documento | Descricao |
|-----------|-----------|
| [CLAUDE_CODE_BEST_PRACTICES.md](development/CLAUDE_CODE_BEST_PRACTICES.md) | Boas praticas para CI/CD |
| [WORKFLOW-SETUP.md](development/WORKFLOW-SETUP.md) | Setup de ambiente |

### Negocio

| Documento | Descricao |
|-----------|-----------|
| [produto.md](business/produto.md) | Descricao do produto |
| [marketing.md](business/marketing.md) | Estrategia de marketing |

## Convencoes

### Nomenclatura
- `MAIUSCULAS.md` - Documentos tecnicos principais
- `minusculas.md` - Documentos de contexto
- `kebab-case.md` - Documentos especificos

### Idioma
- Codigo e nomes tecnicos: Ingles
- Documentacao descritiva: Portugues (sem acentos para compatibilidade)

---

**Ultima atualizacao:** 2025-11-29
