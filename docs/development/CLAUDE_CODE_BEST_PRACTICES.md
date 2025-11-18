# Claude Code Best Practices - Evitando Erros de Validação CI/CD

Este documento contém práticas recomendadas para evitar erros comuns em GitHub Actions, especialmente relacionados a lint e formatação.

## 🚨 Problemas Comuns e Soluções

### 1. Variáveis Não Utilizadas

**Problema:**
```typescript
const { data: prepareData, error: prepareError } = await supabase.functions.invoke(...);
// ❌ Error: `prepareData` is never used
```

**Soluções:**

**Opção 1 - Prefixar com underscore:**
```typescript
const { data: _prepareData, error: prepareError } = await supabase.functions.invoke(...);
// ✅ O prefixo _ indica intencionalmente que não será usado
```

**Opção 2 - Omitir completamente:**
```typescript
const { error: prepareError } = await supabase.functions.invoke(...);
// ✅ Não desestrutura o `data` se não vai usar
```

### 2. Imports Não Utilizados

**Problema:**
```typescript
import pg from "npm:pg@8.13.1";
const { Pool } = pg;
// ❌ Error: `Pool` is never used
```

**Solução:**
```typescript
// ✅ Remove o import completamente se não for mais necessário
// (após migração para PostgresSaver)
```

**Regra Geral:**
- Sempre remova imports não utilizados imediatamente
- Use o editor para detectar imports cinzas/acinzentados
- Revise imports após refatorações

### 3. Parâmetros de Função Não Utilizados

**Problema:**
```typescript
function processData(param1: string, param2: number) {
  return param1; // param2 nunca usado
  // ❌ Error: `param2` is never used
}
```

**Soluções:**

**Opção 1 - Prefixar com underscore:**
```typescript
function processData(param1: string, _param2: number) {
  return param1;
}
```

**Opção 2 - Usar deno-lint-ignore:**
```typescript
// deno-lint-ignore no-unused-vars
function processData(param1: string, param2: number) {
  return param1;
}
```

## ✅ Checklist Antes de Commitar

### 1. Executar Testes Localmente

```bash
# Lint
deno lint supabase/functions/

# Format check
deno fmt --check supabase/functions/

# Type check (se aplicável)
deno check supabase/functions/**/*.ts
```

### 2. Auto-fix Quando Possível

```bash
# Auto-format
deno fmt supabase/functions/

# Algumas regras de lint podem ser auto-fixadas
deno lint --fix supabase/functions/
```

### 3. Revisar Mudanças no Git

```bash
# Ver diff antes de commitar
git diff

# Verificar arquivos staged
git status
```

## 🔧 Configuração do Deno

### deno.json (Root)

```json
{
  "tasks": {
    "lint": "deno lint supabase/functions/",
    "fmt": "deno fmt supabase/functions/",
    "fmt:check": "deno fmt --check supabase/functions/",
    "test": "deno test --allow-all supabase/functions/"
  },
  "lint": {
    "files": {
      "include": ["supabase/functions/"]
    },
    "rules": {
      "tags": ["recommended"]
    }
  },
  "fmt": {
    "files": {
      "include": ["supabase/functions/"]
    },
    "options": {
      "useTabs": false,
      "lineWidth": 100,
      "indentWidth": 2,
      "semiColons": true,
      "singleQuote": true,
      "proseWrap": "preserve"
    }
  }
}
```

### Ignorar Regras Específicas (Quando Necessário)

No topo do arquivo `.ts`:
```typescript
// deno-lint-ignore-file no-unused-vars no-explicit-any
```

Em linha específica:
```typescript
// deno-lint-ignore no-unused-vars
const unusedVar = "needed for future use";
```

## 📚 Padrões de Código LangChain/Supabase

### 1. Sempre Use Imports NPM com Versão

```typescript
// ✅ Correto
import { ChatOpenAI } from "npm:@langchain/openai@1.1.2";

// ❌ Evite
import { ChatOpenAI } from "npm:@langchain/openai";
```

### 2. Desestruturação Intencional

```typescript
// ✅ Bom - usa ambos
const { data, error } = await supabase.functions.invoke(...);
if (error) throw error;
return data;

// ✅ Bom - ignora data intencionalmente
const { error } = await supabase.functions.invoke(...);

// ❌ Ruim - declara mas não usa
const { data, error } = await supabase.functions.invoke(...);
// ... nunca usa `data`
```

### 3. Validação de Parâmetros

```typescript
// ✅ Sempre valide arrays antes de mapear
function createTools(enabledTools: string[], ...) {
  if (!enabledTools || !Array.isArray(enabledTools)) {
    return [];
  }

  return enabledTools.map(...);
}
```

## 🎯 Workflow de Desenvolvimento

### Ciclo Ideal

1. **Escrever código**
2. **Rodar `deno fmt`** para formatar automaticamente
3. **Rodar `deno lint`** para verificar problemas
4. **Rodar `deno check`** para verificar tipos
5. **Revisar diff com `git diff`**
6. **Commit e push**

### Atalhos Úteis

Adicione ao seu `package.json` ou crie aliases:

```bash
# .bashrc ou .zshrc
alias dfmt="deno fmt supabase/functions/"
alias dlint="deno lint supabase/functions/"
alias dcheck="deno check supabase/functions/**/*.ts"
```

## 🐛 Debugging Erros de CI/CD

### Quando GitHub Actions Falha

1. **Verifique os logs no GitHub Actions**
2. **Rode o mesmo comando localmente:**
   ```bash
   deno lint supabase/functions/
   deno fmt --check supabase/functions/
   ```
3. **Compare saídas** - o erro local deve ser idêntico ao CI

### Erro: "import map not found"

**Causa:** Referência a `import_map.json` inexistente

**Solução:**
```json
// deno.json - REMOVER esta linha:
"importMap": "./supabase/functions/import_map.json"

// E adicionar imports inline:
"imports": {
  "std/": "https://deno.land/std@0.168.0/",
  "@supabase/supabase-js": "https://esm.sh/@supabase/supabase-js@2"
}
```

### Erro: "max_tokens not supported"

**Causa:** Versão desatualizada do `@langchain/openai`

**Solução:**
```typescript
// Atualizar para versão >= 1.1.2
import { ChatOpenAI } from "npm:@langchain/openai@1.1.2";
```

## 🎓 Recursos Adicionais

- [Deno Lint Rules](https://lint.deno.land/)
- [Deno Style Guide](https://deno.land/manual/references/contributing/style_guide)
- [LangChain.js Documentation](https://js.langchain.com/docs/)
- [Supabase Edge Functions](https://supabase.com/docs/guides/functions)

## 📋 Template de Checklist para PRs

Antes de abrir PR, verificar:

- [ ] `deno fmt` executado
- [ ] `deno lint` sem erros
- [ ] `deno check` sem erros de tipo
- [ ] Sem variáveis não utilizadas
- [ ] Sem imports não utilizados
- [ ] Testes locais passando (se houver)
- [ ] README/docs atualizados (se necessário)

---

**Última atualização:** 2025-01-18
**Autor:** Desenvolvimento Exodus Agent System
