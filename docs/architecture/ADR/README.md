# Architecture Decision Records (ADR)

Este diretorio contem os registros de decisoes arquiteturais do projeto Exodus.

## O que e um ADR?

Um ADR documenta uma decisao arquitetural significativa, incluindo:
- **Contexto** - Por que a decisao foi necessaria
- **Decisao** - O que foi decidido
- **Consequencias** - Impactos positivos e negativos

## Lista de ADRs

| ADR | Titulo | Status | Data |
|-----|--------|--------|------|
| [001](001-langchain-migration.md) | Migracao de n8n para LangChain | Aceito | Jan/2025 |
| [002](002-universal-tools.md) | Tools Universais | Aceito | Jan/2025 |
| [003](003-prompts-table-config.md) | Configuracao na tabela `prompts` | Aceito | Jan/2025 |

## Status Possiveis

- **Proposto** - Em discussao
- **Aceito** - Aprovado e implementado
- **Depreciado** - Substituido por outra decisao
- **Rejeitado** - Nao implementado

## Como Adicionar um Novo ADR

1. Crie arquivo `XXX-titulo-em-kebab-case.md`
2. Use o template abaixo
3. Adicione na lista acima

### Template

```markdown
# ADR XXX: Titulo

## Status

**Proposto** / **Aceito** / **Depreciado** / **Rejeitado**

## Contexto

[Descreva o problema ou necessidade]

## Decisao

[Descreva a decisao tomada]

## Consequencias

### Positivas
- [beneficio 1]
- [beneficio 2]

### Negativas
- [desvantagem 1]
- [desvantagem 2]

### Mitigacoes
- [como mitigar desvantagens]

## Referencias

- [links relevantes]
```
