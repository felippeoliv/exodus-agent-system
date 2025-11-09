---
name: migration-generator
description: Generates idempotent PostgreSQL migrations for Supabase following best practices. Creates migrations with proper naming, indexes, RLS policies, and constraints.
allowed-tools: Write, Read, Edit, Bash, Glob, Grep
---

# Migration Generator

This skill generates production-ready PostgreSQL migrations for the Exodus platform.

## Usage

When user requests database schema changes, use this skill to:

1. Generate migration file with proper timestamp naming
2. Create idempotent SQL operations
3. Add indexes for foreign keys and query optimization
4. Set up RLS policies for security
5. Add triggers for updated_at columns
6. Include documentation comments

## Naming Convention

```
YYYYMMDDHHMMSS_descriptive_name.sql
```

Example:
```
20251108143022_add_web_scraping_integration_type.sql
20251108150530_create_contact_notes_table.sql
```

## Pattern for Creating Tables

```sql
-- Create table with idempotent check
CREATE TABLE IF NOT EXISTS table_name (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,

  -- Core columns
  name TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'active',
  metadata JSONB DEFAULT '{}'::JSONB,

  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,

  -- Constraints
  CONSTRAINT valid_status CHECK (status IN ('active', 'inactive', 'archived'))
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_table_name_business_id
ON table_name(business_id);

CREATE INDEX IF NOT EXISTS idx_table_name_status
ON table_name(status)
WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_table_name_metadata_gin
ON table_name USING GIN(metadata);

-- RLS policies
ALTER TABLE table_name ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role has full access"
ON table_name
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

CREATE POLICY "Users can access own business data"
ON table_name
FOR ALL
TO authenticated
USING (business_id IN (
  SELECT id FROM businesses WHERE owner_id = auth.uid()
))
WITH CHECK (business_id IN (
  SELECT id FROM businesses WHERE owner_id = auth.uid()
));

-- Trigger for updated_at
CREATE TRIGGER update_table_name_updated_at
BEFORE UPDATE ON table_name
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- Documentation
COMMENT ON TABLE table_name IS 'Description of what this table stores';
COMMENT ON COLUMN table_name.metadata IS 'Custom JSONB data for flexible fields';
```

## Pattern for Adding Columns

```sql
-- Add column idempotently
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'existing_table'
    AND column_name = 'new_column'
  ) THEN
    ALTER TABLE existing_table
    ADD COLUMN new_column TEXT;
  END IF;
END$$;

-- Add index if needed
CREATE INDEX IF NOT EXISTS idx_existing_table_new_column
ON existing_table(new_column);

-- Add comment
COMMENT ON COLUMN existing_table.new_column IS 'Description of column purpose';
```

## Pattern for Enum Types

```sql
-- Add value to existing enum
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_type_name') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum
      WHERE enumtypid = 'enum_type_name'::regtype
      AND enumlabel = 'new_value'
    ) THEN
      ALTER TYPE enum_type_name ADD VALUE 'new_value';
    END IF;
  ELSE
    -- Create new enum if doesn't exist
    CREATE TYPE enum_type_name AS ENUM ('value1', 'value2', 'new_value');
  END IF;
END$$;

-- Add comment
COMMENT ON TYPE enum_type_name IS 'Description of enum purpose';
```

## Pattern for Junction Tables (Many-to-Many)

```sql
-- Create junction table
CREATE TABLE IF NOT EXISTS entity1_entity2 (
  entity1_id UUID NOT NULL REFERENCES entity1(id) ON DELETE CASCADE,
  entity2_id UUID NOT NULL REFERENCES entity2(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,

  PRIMARY KEY (entity1_id, entity2_id)
);

-- Indexes for both directions
CREATE INDEX IF NOT EXISTS idx_entity1_entity2_entity1
ON entity1_entity2(entity1_id);

CREATE INDEX IF NOT EXISTS idx_entity1_entity2_entity2
ON entity1_entity2(entity2_id);

-- RLS
ALTER TABLE entity1_entity2 ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role has full access"
ON entity1_entity2
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

-- Documentation
COMMENT ON TABLE entity1_entity2 IS 'Junction table linking entity1 and entity2';
```

## Common Index Patterns

```sql
-- Single column index
CREATE INDEX IF NOT EXISTS idx_table_column
ON table_name(column_name);

-- Composite index (order matters!)
CREATE INDEX IF NOT EXISTS idx_table_col1_col2
ON table_name(col1, col2);

-- Partial index (only index rows matching condition)
CREATE INDEX IF NOT EXISTS idx_table_active_status
ON table_name(status)
WHERE status = 'active';

-- Covering index (include additional columns)
CREATE INDEX IF NOT EXISTS idx_table_business_status
ON table_name(business_id, status)
INCLUDE (name, created_at);

-- JSONB GIN index
CREATE INDEX IF NOT EXISTS idx_table_metadata_gin
ON table_name USING GIN(metadata);

-- JSONB specific path index
CREATE INDEX IF NOT EXISTS idx_table_metadata_company
ON table_name USING GIN ((metadata -> 'company'));

-- Full-text search index
CREATE INDEX IF NOT EXISTS idx_table_name_fts
ON table_name USING GIN(to_tsvector('english', name));
```

## RLS Policy Patterns

```sql
-- Business isolation (most common in Exodus)
CREATE POLICY "Users access own business data"
ON table_name
FOR ALL
TO authenticated
USING (business_id IN (
  SELECT id FROM businesses WHERE owner_id = auth.uid()
));

-- Read-only for specific role
CREATE POLICY "Public read access"
ON table_name
FOR SELECT
TO anon
USING (status = 'published');

-- Different rules for SELECT vs INSERT/UPDATE
CREATE POLICY "Anyone can read active items"
ON table_name
FOR SELECT
USING (status = 'active');

CREATE POLICY "Only owners can modify"
ON table_name
FOR UPDATE
TO authenticated
USING (business_id IN (
  SELECT id FROM businesses WHERE owner_id = auth.uid()
))
WITH CHECK (business_id IN (
  SELECT id FROM businesses WHERE owner_id = auth.uid()
));

-- Service role bypass (always include)
CREATE POLICY "Service role has full access"
ON table_name
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);
```

## Migration Testing

After generating migration, include test commands:

```bash
# Apply migration locally
supabase db reset  # Reset local DB
supabase db push   # Apply all migrations

# Verify in psql
supabase db psql

# Check table was created
\d table_name

# Check indexes
\di table_name*

# Check RLS policies
\d table_name

# Test RLS
SET ROLE authenticated;
SELECT * FROM table_name;  -- Should respect RLS
```

## Checklist

Generated migration must have:

- [ ] Timestamp in filename (YYYYMMDDHHMMSS)
- [ ] Descriptive name in filename
- [ ] Idempotent operations (IF NOT EXISTS, DO blocks)
- [ ] Primary key on tables (usually UUID)
- [ ] created_at and updated_at columns
- [ ] Foreign keys with ON DELETE behavior
- [ ] Indexes for foreign keys
- [ ] Indexes for frequently queried columns
- [ ] RLS enabled on tables
- [ ] RLS policy for service_role
- [ ] RLS policy for authenticated users
- [ ] updated_at trigger
- [ ] Comments for documentation
- [ ] No breaking changes without migration path

## Example Usage

**User:** "Create a table to store contact notes"

**Generated:** `supabase/migrations/20251108150530_create_contact_notes_table.sql`

```sql
-- Create contact_notes table
CREATE TABLE IF NOT EXISTS contact_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_contact_notes_contact_id
ON contact_notes(contact_id);

CREATE INDEX IF NOT EXISTS idx_contact_notes_business_id
ON contact_notes(business_id);

CREATE INDEX IF NOT EXISTS idx_contact_notes_created_at
ON contact_notes(created_at DESC);

-- RLS
ALTER TABLE contact_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role has full access"
ON contact_notes FOR ALL TO service_role
USING (true) WITH CHECK (true);

CREATE POLICY "Users can manage own business notes"
ON contact_notes FOR ALL TO authenticated
USING (business_id IN (
  SELECT id FROM businesses WHERE owner_id = auth.uid()
))
WITH CHECK (business_id IN (
  SELECT id FROM businesses WHERE owner_id = auth.uid()
));

-- Trigger
CREATE TRIGGER update_contact_notes_updated_at
BEFORE UPDATE ON contact_notes
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- Comments
COMMENT ON TABLE contact_notes IS 'Notes associated with contacts';
COMMENT ON COLUMN contact_notes.content IS 'Note text content';
```

## Notes

- Always use UUID for primary keys
- Always include created_at and updated_at
- Always enable RLS on new tables
- Always index foreign keys
- Use JSONB for flexible metadata
- Use CHECK constraints for validation
- Document with COMMENT ON statements
- Test migrations locally before deploying
