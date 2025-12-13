---
paths: supabase/migrations/**/*.sql
---

# Database Migrations Standards

## Naming Convention

```
YYYYMMDDHHMMSS_description_in_snake_case.sql
```

Exemplo: `20250113143000_add_contact_notes_table.sql`

## Estrutura Obrigatória

```sql
-- =============================================================================
-- Migration: description
-- Created: YYYY-MM-DD
-- =============================================================================

-- Sempre usar IF NOT EXISTS / IF EXISTS para idempotência

-- Criar tabela
CREATE TABLE IF NOT EXISTS table_name (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_table_name_business_id
  ON table_name(business_id);

-- RLS
ALTER TABLE table_name ENABLE ROW LEVEL SECURITY;

CREATE POLICY "policy_name" ON table_name
  FOR ALL
  USING (business_id = current_setting('app.current_business_id')::UUID);

-- Trigger para updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_updated_at
  BEFORE UPDATE ON table_name
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();
```

## Regras

1. SEMPRE usar `IF NOT EXISTS` / `IF EXISTS` para idempotência
2. SEMPRE incluir `business_id` com foreign key para `businesses`
3. SEMPRE incluir `created_at` e `updated_at`
4. SEMPRE adicionar índices para foreign keys
5. SEMPRE habilitar RLS em tabelas com dados sensíveis
6. SEMPRE usar `UUID` para primary keys
7. NUNCA usar `SERIAL` ou `BIGSERIAL` para IDs

## Tipos Comuns

```sql
-- Timestamps
TIMESTAMPTZ NOT NULL DEFAULT NOW()

-- UUIDs
UUID PRIMARY KEY DEFAULT gen_random_uuid()

-- Foreign Keys
business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE

-- JSON
metadata JSONB DEFAULT '{}'::JSONB

-- Enums (criar antes de usar)
CREATE TYPE status_type AS ENUM ('active', 'inactive', 'archived');
```

## Checklist

- [ ] Nome do arquivo segue convenção
- [ ] Header comment presente
- [ ] Todas as operações são idempotentes
- [ ] Índices criados para queries frequentes
- [ ] RLS habilitado se necessário
- [ ] Trigger de updated_at presente
- [ ] Testado localmente antes de deploy
