# Agents - Sistema de Agentes Standalone

## 🚧 Planejamento

Esta pasta conterá o novo sistema de agents standalone, migrando a lógica atual do n8n para código versionado.

## 🎯 Motivação

### Problemas do n8n como brain:

- ❌ Prompts não versionados
- ❌ Difícil de testar automaticamente
- ❌ Coupling com UI visual
- ❌ Harder debugging
- ❌ Sem type safety nos tools

### Benefícios da migração:

- ✅ Prompts em código (versionamento Git)
- ✅ Testing automatizado (unit + integration)
- ✅ Type-safe tools e schemas
- ✅ Hot-reload de configurações
- ✅ Melhor observabilidade
- ✅ Performance otimizada

## 📐 Arquitetura Proposta

```
agents/
├── core/                    # Engine de agents
│   ├── orchestrator.ts     # Gerencia lifecycle dos agents
│   ├── context.ts          # Context management
│   └── tools.ts            # Tool calling framework
├── prompts/                # System prompts versionados
│   ├── lead-qualifier.md
│   ├── customer-support.md
│   └── sales-closer.md
├── tools/                  # Ferramentas disponíveis
│   ├── crm.ts
│   ├── search.ts
│   └── calendar.ts
├── agents/                 # Definição de agents
│   ├── lead-qualifier.ts
│   ├── customer-support.ts
│   └── sales-closer.ts
├── config/                 # Configurações
│   └── agents.yaml
└── tests/                  # Testes
    └── agents.test.ts
```

## 🔄 Migração

### Fase 1 - Coexistência

- Manter n8n funcionando
- Criar novo sistema em paralelo
- Agents podem escolher qual brain usar

### Fase 2 - Migração Gradual

- Migrar agent por agent
- Comparar resultados (n8n vs code)
- Ajustar prompts e tools

### Fase 3 - Deprecação

- n8n apenas para casos especiais
- Sistema de code como padrão

## 🛠️ Stack

- **Runtime**: Deno 2.x
- **LLM Framework**: TBD (LangChain / Vercel AI SDK / custom)
- **Config**: YAML + TypeScript
- **Testing**: Deno test

## 📊 Integração

### Com Edge Functions

```typescript
// Exemplo de integração
import { orchestrator } from '../agents/core/orchestrator.ts';

// process-message.ts
const response = await orchestrator.run({
  agentId: session.agent_id,
  context: {
    contact,
    session,
    messages: previousMessages,
  },
  input: normalizedMessage,
});
```

### Com Database

- Mesmas tabelas Supabase
- Mesmos helpers (`_shared/`)
- Zero breaking changes

---

_Sprint 2 - Em planejamento. Contribuições bem-vindas após kickoff._
