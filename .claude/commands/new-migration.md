---
description: Criar nova migration de banco de dados
argument-hint: <migration-name>
allowed-tools: Bash(supabase migration new:*), Write, Read
---

## Criar Nova Migration: $ARGUMENTS

### Comando

```bash
supabase migration new $ARGUMENTS
```

### Template SQL

```sql
-- =============================================================================
-- Migration: $ARGUMENTS
-- Created: [DATA]
-- =============================================================================

-- Criar tabela (exemplo)
CREATE TABLE IF NOT EXISTS table_name (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  -- Campos específicos aqui
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_table_name_business_id
  ON table_name(business_id);

-- RLS
ALTER TABLE table_name ENABLE ROW LEVEL SECURITY;

-- Trigger updated_at
CREATE TRIGGER trigger_table_name_updated_at
  BEFORE UPDATE ON table_name
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();
```

### Checklist

- [ ] Nome descritivo em snake_case
- [ ] Operações idempotentes (IF NOT EXISTS)
- [ ] Índices para foreign keys
- [ ] RLS habilitado se necessário
- [ ] Trigger de updated_at
