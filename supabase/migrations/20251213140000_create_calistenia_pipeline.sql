-- =============================================================================
-- Migration: Create Calistenia Pipeline with Stages
-- Created: 2025-12-13
-- Description: Creates pipeline "Calistenia" with 7 sales stages for
--              personal trainers/CrossFit boxes automation system.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- STEP 1: Create Pipeline
-- -----------------------------------------------------------------------------

DO $$
DECLARE
  v_business_id UUID;
  v_pipeline_id UUID;
  v_stage_lead_novo_id UUID;
  v_stage_qualificado_id UUID;
  v_stage_aula_agendada_id UUID;
  v_stage_aula_realizada_id UUID;
  v_stage_negociando_id UUID;
  v_stage_fechado_id UUID;
  v_stage_perdido_id UUID;
BEGIN
  -- Get first business (idempotent - only creates if not exists)
  SELECT id INTO v_business_id FROM businesses LIMIT 1;

  IF v_business_id IS NULL THEN
    RAISE EXCEPTION 'No business found. Please create a business first.';
  END IF;

  -- Check if pipeline already exists
  SELECT id INTO v_pipeline_id
  FROM pipelines
  WHERE business_id = v_business_id
    AND name = 'Calistenia';

  -- Create pipeline if it doesn't exist
  IF v_pipeline_id IS NULL THEN
    INSERT INTO pipelines (business_id, name, description)
    VALUES (
      v_business_id,
      'Calistenia',
      'Pipeline de vendas para personal trainers, boxes de CrossFit e estúdios de calistenia. Cobre desde captação até matrícula.'
    )
    RETURNING id INTO v_pipeline_id;

    RAISE NOTICE 'Pipeline Calistenia created with id: %', v_pipeline_id;
  ELSE
    RAISE NOTICE 'Pipeline Calistenia already exists with id: %', v_pipeline_id;
  END IF;

  -- -----------------------------------------------------------------------------
  -- STEP 2: Create Stages (only if they don't exist)
  -- -----------------------------------------------------------------------------

  -- Stage 1: Lead Novo
  SELECT id INTO v_stage_lead_novo_id
  FROM stages
  WHERE pipeline_id = v_pipeline_id AND name = 'Lead Novo';

  IF v_stage_lead_novo_id IS NULL THEN
    INSERT INTO stages (pipeline_id, name, sort_order)
    VALUES (v_pipeline_id, 'Lead Novo', 1)
    RETURNING id INTO v_stage_lead_novo_id;
  END IF;

  -- Stage 2: Qualificado
  SELECT id INTO v_stage_qualificado_id
  FROM stages
  WHERE pipeline_id = v_pipeline_id AND name = 'Qualificado';

  IF v_stage_qualificado_id IS NULL THEN
    INSERT INTO stages (pipeline_id, name, sort_order)
    VALUES (v_pipeline_id, 'Qualificado', 2)
    RETURNING id INTO v_stage_qualificado_id;
  END IF;

  -- Stage 3: Aula Agendada
  SELECT id INTO v_stage_aula_agendada_id
  FROM stages
  WHERE pipeline_id = v_pipeline_id AND name = 'Aula Agendada';

  IF v_stage_aula_agendada_id IS NULL THEN
    INSERT INTO stages (pipeline_id, name, sort_order)
    VALUES (v_pipeline_id, 'Aula Agendada', 3)
    RETURNING id INTO v_stage_aula_agendada_id;
  END IF;

  -- Stage 4: Aula Realizada
  SELECT id INTO v_stage_aula_realizada_id
  FROM stages
  WHERE pipeline_id = v_pipeline_id AND name = 'Aula Realizada';

  IF v_stage_aula_realizada_id IS NULL THEN
    INSERT INTO stages (pipeline_id, name, sort_order)
    VALUES (v_pipeline_id, 'Aula Realizada', 4)
    RETURNING id INTO v_stage_aula_realizada_id;
  END IF;

  -- Stage 5: Negociando
  SELECT id INTO v_stage_negociando_id
  FROM stages
  WHERE pipeline_id = v_pipeline_id AND name = 'Negociando';

  IF v_stage_negociando_id IS NULL THEN
    INSERT INTO stages (pipeline_id, name, sort_order)
    VALUES (v_pipeline_id, 'Negociando', 5)
    RETURNING id INTO v_stage_negociando_id;
  END IF;

  -- Stage 6: Fechado
  SELECT id INTO v_stage_fechado_id
  FROM stages
  WHERE pipeline_id = v_pipeline_id AND name = 'Fechado';

  IF v_stage_fechado_id IS NULL THEN
    INSERT INTO stages (pipeline_id, name, sort_order)
    VALUES (v_pipeline_id, 'Fechado', 6)
    RETURNING id INTO v_stage_fechado_id;
  END IF;

  -- Stage 7: Perdido
  SELECT id INTO v_stage_perdido_id
  FROM stages
  WHERE pipeline_id = v_pipeline_id AND name = 'Perdido';

  IF v_stage_perdido_id IS NULL THEN
    INSERT INTO stages (pipeline_id, name, sort_order)
    VALUES (v_pipeline_id, 'Perdido', 7)
    RETURNING id INTO v_stage_perdido_id;
  END IF;

  RAISE NOTICE 'Pipeline Calistenia stages created successfully';

END $$;

-- -----------------------------------------------------------------------------
-- STEP 3: Add Comments for Documentation
-- -----------------------------------------------------------------------------

COMMENT ON TABLE pipelines IS 'Sales pipelines for organizing deals. Each business can have multiple pipelines for different products/services.';
COMMENT ON TABLE stages IS 'Stages within a pipeline. Defines the journey from lead to closed deal.';
