-- =============================================================================
-- Migration: Create Calistenia Tags System
-- Created: 2025-12-13
-- Description: Creates tags for calistenia/CrossFit automation system.
--              Categories: engajamento, nivel, comercial, interesses
-- =============================================================================

DO $$
DECLARE
  v_business_id UUID;
BEGIN
  -- Get first business
  SELECT id INTO v_business_id FROM businesses LIMIT 1;

  IF v_business_id IS NULL THEN
    RAISE EXCEPTION 'No business found. Please create a business first.';
  END IF;

  -- -----------------------------------------------------------------------------
  -- CATEGORY: Engajamento (Engagement Status)
  -- -----------------------------------------------------------------------------

  -- engajado
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Engajado',
    'engajado',
    'engajamento',
    '#10B981', -- green
    'Treina regularmente, responde check-ins'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- atenção
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Atenção',
    'atencao',
    'engajamento',
    '#F59E0B', -- amber
    'Reduziu frequência nas últimas 2 semanas'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- risco_churn
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Risco Churn',
    'risco_churn',
    'engajamento',
    '#EF4444', -- red
    'Não treinou semana passada'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- risco_alto
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Risco Alto',
    'risco_alto',
    'engajamento',
    '#DC2626', -- dark red
    'Sem resposta há 7+ dias'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- churned
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Churned',
    'churned',
    'engajamento',
    '#6B7280', -- gray
    'Cancelou ou sumiu'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- reativado
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Reativado',
    'reativado',
    'engajamento',
    '#8B5CF6', -- purple
    'Voltou após período inativo'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- -----------------------------------------------------------------------------
  -- CATEGORY: Nível Técnico
  -- -----------------------------------------------------------------------------

  -- nivel_zero
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Nível Zero',
    'nivel_zero',
    'nivel',
    '#F3F4F6', -- light gray
    'Nunca treinou'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- nivel_iniciante
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Nível Iniciante',
    'nivel_iniciante',
    'nivel',
    '#DBEAFE', -- light blue
    'Consegue movimentos básicos'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- nivel_intermediario
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Nível Intermediário',
    'nivel_intermediario',
    'nivel',
    '#3B82F6', -- blue
    'Domina básicos, aprende intermediários'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- nivel_avancado
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Nível Avançado',
    'nivel_avancado',
    'nivel',
    '#1D4ED8', -- dark blue
    'Skills avançados (muscle-up, handstand)'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- nivel_elite
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Nível Elite',
    'nivel_elite',
    'nivel',
    '#7C3AED', -- violet
    'Pode dar aula'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- -----------------------------------------------------------------------------
  -- CATEGORY: Comercial (Sales Status)
  -- -----------------------------------------------------------------------------

  -- lead_novo
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Lead Novo',
    'lead_novo',
    'comercial',
    '#E5E7EB', -- light gray
    'Primeiro contato'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- lead_qualificado
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Lead Qualificado',
    'lead_qualificado',
    'comercial',
    '#60A5FA', -- lighter blue
    'Tem fit, objetivo claro, disponibilidade'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- aula_experimental_agendada
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Aula Experimental Agendada',
    'aula_experimental_agendada',
    'comercial',
    '#3B82F6', -- blue
    'Aula experimental marcada'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- aula_experimental_feita
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Aula Experimental Feita',
    'aula_experimental_feita',
    'comercial',
    '#2563EB', -- darker blue
    'Fez aula experimental'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- matriculado
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Matriculado',
    'matriculado',
    'comercial',
    '#10B981', -- green
    'Fechou matrícula'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- plano_basico
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Plano Básico',
    'plano_basico',
    'comercial',
    '#6B7280', -- gray
    'Plano básico/mensal'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- plano_premium
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Plano Premium',
    'plano_premium',
    'comercial',
    '#F59E0B', -- amber/gold
    'Plano premium/ilimitado'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- upsell_potencial
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Upsell Potencial',
    'upsell_potencial',
    'comercial',
    '#EC4899', -- pink
    'Potencial para upgrade'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- indicador
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Indicador',
    'indicador',
    'comercial',
    '#8B5CF6', -- purple
    'Trouxe outros alunos'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- -----------------------------------------------------------------------------
  -- CATEGORY: Interesses (Interests)
  -- -----------------------------------------------------------------------------

  -- interesse_nutricao
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Interesse Nutrição',
    'interesse_nutricao',
    'interesses',
    '#84CC16', -- lime
    'Demonstrou interesse em nutrição/dieta'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- interesse_personal
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Interesse Personal',
    'interesse_personal',
    'interesses',
    '#06B6D4', -- cyan
    'Demonstrou interesse em personal/mentoria'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- interesse_competicao
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Interesse Competição',
    'interesse_competicao',
    'interesses',
    '#F97316', -- orange
    'Interesse em competições/campeonatos'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- interesse_skills
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Interesse Skills',
    'interesse_skills',
    'interesses',
    '#A855F7', -- purple
    'Interesse em skills avançados (muscle-up, handstand)'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- interesse_emagrecimento
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Interesse Emagrecimento',
    'interesse_emagrecimento',
    'interesses',
    '#EF4444', -- red
    'Objetivo principal é emagrecer'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  -- interesse_hipertrofia
  INSERT INTO tags (business_id, name, slug, category, color, description)
  VALUES (
    v_business_id,
    'Interesse Hipertrofia',
    'interesse_hipertrofia',
    'interesses',
    '#0EA5E9', -- sky blue
    'Objetivo principal é ganhar massa muscular'
  )
  ON CONFLICT (business_id, slug) DO NOTHING;

  RAISE NOTICE 'Calistenia tags created successfully';

END $$;

-- -----------------------------------------------------------------------------
-- Add unique constraint for slug per business (if not exists)
-- -----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tags_business_id_slug_unique'
  ) THEN
    ALTER TABLE tags
      ADD CONSTRAINT tags_business_id_slug_unique
      UNIQUE (business_id, slug);
  END IF;
END $$;
