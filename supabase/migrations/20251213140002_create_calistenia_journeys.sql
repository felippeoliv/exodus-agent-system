-- =============================================================================
-- Migration: Create Calistenia Journeys
-- Created: 2025-12-13
-- Description: Creates 4 journeys for calistenia system:
--              1. onboarding_14_dias (matricula -> ativacao)
--              2. acompanhamento_continuo (check-ins semanais)
--              3. recuperacao_aluno (risco churn)
--              4. reativacao_ex_aluno (reativar churned)
-- =============================================================================

DO $$
DECLARE
  v_business_id UUID;
  v_agent_id UUID;
  v_integration_id UUID;

  -- Journey IDs
  v_journey_onboarding_id UUID;
  v_journey_acompanhamento_id UUID;
  v_journey_recuperacao_id UUID;
  v_journey_reativacao_id UUID;
BEGIN
  -- Get first business
  SELECT id INTO v_business_id FROM businesses LIMIT 1;

  IF v_business_id IS NULL THEN
    RAISE EXCEPTION 'No business found. Please create a business first.';
  END IF;

  -- Get first agent (will be used as template - can be changed later)
  SELECT id INTO v_agent_id FROM agents WHERE business_id = v_business_id LIMIT 1;

  IF v_agent_id IS NULL THEN
    RAISE NOTICE 'No agent found. Creating journeys without agent_id (must be configured later).';
    -- We'll create journeys without agent_id and they can be cloned per agent later
  END IF;

  -- Get first integration
  SELECT id INTO v_integration_id FROM integrations WHERE business_id = v_business_id LIMIT 1;

  IF v_integration_id IS NULL THEN
    RAISE NOTICE 'No integration found. Creating journeys without integration_id (must be configured later).';
  END IF;

  -- =============================================================================
  -- JOURNEY 1: Onboarding 14 Dias
  -- =============================================================================

  -- Create journey
  INSERT INTO agent_journeys (
    agent_id,
    name,
    description,
    trigger_type,
    trigger_config,
    behavior_config,
    status
  )
  VALUES (
    v_agent_id,
    'Onboarding 14 Dias',
    'Journey de ativação para novos alunos. Acompanha primeiras 2 semanas para garantir engajamento e reduzir churn precoce.',
    'tag_added',
    jsonb_build_object(
      'tag_slug', 'matriculado',
      'tag_name', 'Matriculado'
    ),
    jsonb_build_object(
      'pause_on_reply', false,
      'cancel_on_keyword', null
    ),
    'active'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_journey_onboarding_id;

  -- If journey already exists, get its ID
  IF v_journey_onboarding_id IS NULL THEN
    SELECT id INTO v_journey_onboarding_id
    FROM agent_journeys
    WHERE name = 'Onboarding 14 Dias' AND agent_id = v_agent_id;

    RAISE NOTICE 'Journey Onboarding 14 Dias already exists with id: %', v_journey_onboarding_id;
  ELSE
    RAISE NOTICE 'Journey Onboarding 14 Dias created with id: %', v_journey_onboarding_id;
  END IF;

  -- Create steps for Onboarding
  IF v_journey_onboarding_id IS NOT NULL THEN
    -- Day 0: Boas-vindas
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context
    )
    VALUES (
      v_journey_onboarding_id,
      1,
      0,
      '09:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Dar boas-vindas ao novo aluno, explicar como funciona o onboarding e confirmar data do primeiro treino',
      jsonb_build_object(
        'tone', 'animado e acolhedor',
        'action', 'confirmar primeiro treino'
      )
    )
    ON CONFLICT DO NOTHING;

    -- Day 1: Pós primeiro treino
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context,
      constraints
    )
    VALUES (
      v_journey_onboarding_id,
      2,
      1,
      '19:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Perguntar como foi o primeiro treino e dar dicas sobre recuperação muscular (hidratação, descanso)',
      jsonb_build_object(
        'tone', 'coach próximo',
        'collect', ARRAY['feedback_primeiro_treino', 'dificuldades_iniciais']
      ),
      ARRAY['Manter mensagem curta e motivadora', 'Se resposta negativa, tranquilizar que é normal']
    )
    ON CONFLICT DO NOTHING;

    -- Day 3: Check de adaptação
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context
    )
    VALUES (
      v_journey_onboarding_id,
      3,
      3,
      '10:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Verificar como está a adaptação (dor muscular) e motivar para próximo treino',
      jsonb_build_object(
        'tone', 'motivador',
        'action', 'confirmar próximo treino'
      )
    )
    ON CONFLICT DO NOTHING;

    -- Day 7: Marco de 1 semana
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context
    )
    VALUES (
      v_journey_onboarding_id,
      4,
      7,
      '09:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Celebrar uma semana de treino, coletar feedback sobre evolução percebida e identificar desafios',
      jsonb_build_object(
        'tone', 'celebrativo',
        'collect', ARRAY['evolucao_percebida', 'desafios_semana_1'],
        'save_memory', true
      )
    )
    ON CONFLICT DO NOTHING;

    -- Day 14: Transição para acompanhamento
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context,
      constraints
    )
    VALUES (
      v_journey_onboarding_id,
      5,
      14,
      '09:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Celebrar 2 semanas, coletar o que está sendo mais desafiador e o que está curtindo mais. Informar que continuará acompanhamento semanal.',
      jsonb_build_object(
        'tone', 'celebrativo e informativo',
        'collect', ARRAY['desafio_principal', 'parte_favorita'],
        'save_memory', true,
        'next_journey', 'acompanhamento_continuo'
      ),
      ARRAY['Deixar claro que acompanhamento continua', 'Reforçar conquistas até aqui']
    )
    ON CONFLICT DO NOTHING;
  END IF;

  -- =============================================================================
  -- JOURNEY 2: Acompanhamento Contínuo
  -- =============================================================================

  INSERT INTO agent_journeys (
    agent_id,
    name,
    description,
    trigger_type,
    trigger_config,
    behavior_config,
    status
  )
  VALUES (
    v_agent_id,
    'Acompanhamento Contínuo',
    'Check-ins semanais e mensais para manter engajamento, detectar riscos de churn e celebrar evolução',
    'manual',
    jsonb_build_object(
      'note', 'Iniciada automaticamente após fim do onboarding ou manualmente via API'
    ),
    jsonb_build_object(
      'pause_on_reply', false,
      'cancel_on_keyword', null,
      'recurring', true
    ),
    'active'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_journey_acompanhamento_id;

  IF v_journey_acompanhamento_id IS NULL THEN
    SELECT id INTO v_journey_acompanhamento_id
    FROM agent_journeys
    WHERE name = 'Acompanhamento Contínuo' AND agent_id = v_agent_id;

    RAISE NOTICE 'Journey Acompanhamento Contínuo already exists with id: %', v_journey_acompanhamento_id;
  ELSE
    RAISE NOTICE 'Journey Acompanhamento Contínuo created with id: %', v_journey_acompanhamento_id;
  END IF;

  -- Create steps for Acompanhamento
  IF v_journey_acompanhamento_id IS NOT NULL THEN
    -- Toda segunda: Check-in semanal
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context,
      constraints
    )
    VALUES (
      v_journey_acompanhamento_id,
      1,
      7, -- Recorrência semanal (a cada 7 dias)
      '09:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Perguntar como foi a semana de treino, identificar padrão de frequência e detectar sinais de risco (treinou menos, não treinou, sem resposta)',
      jsonb_build_object(
        'tone', 'amigo que treina junto',
        'analyze', ARRAY['frequencia_semanal', 'sinais_de_risco'],
        'actions', jsonb_build_object(
          'treinou_normal', 'add_tag: engajado',
          'treinou_menos', 'add_tag: atencao',
          'nao_treinou', 'add_tag: risco_churn, start_journey: recuperacao_aluno'
        )
      ),
      ARRAY['Não cobrar, apenas entender', 'Se risco identificado, agir imediatamente']
    )
    ON CONFLICT DO NOTHING;

    -- Dia 15 de cada mês: Celebração mensal
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context
    )
    VALUES (
      v_journey_acompanhamento_id,
      2,
      30, -- Recorrência mensal (a cada 30 dias)
      '10:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Celebrar evolução do último mês, reconhecer conquistas e perguntar próximo objetivo',
      jsonb_build_object(
        'tone', 'celebrativo',
        'collect', ARRAY['evolucao_ultimo_mes', 'proximo_objetivo'],
        'save_memory', true
      )
    )
    ON CONFLICT DO NOTHING;

    -- A cada 90 dias: NPS e feedback
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context
    )
    VALUES (
      v_journey_acompanhamento_id,
      3,
      90, -- Recorrência trimestral
      '14:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Coletar NPS (0-10) e feedback geral sobre experiência. Identificar pontos de melhoria.',
      jsonb_build_object(
        'tone', 'consultor genuíno',
        'collect', ARRAY['nps_score', 'feedback_geral'],
        'save_memory', true
      )
    )
    ON CONFLICT DO NOTHING;
  END IF;

  -- =============================================================================
  -- JOURNEY 3: Recuperação de Aluno
  -- =============================================================================

  INSERT INTO agent_journeys (
    agent_id,
    name,
    description,
    trigger_type,
    trigger_config,
    behavior_config,
    status
  )
  VALUES (
    v_agent_id,
    'Recuperação de Aluno',
    'Journey de retenção ativada quando aluno demonstra risco de churn (tag risco_churn)',
    'tag_added',
    jsonb_build_object(
      'tag_slug', 'risco_churn',
      'tag_name', 'Risco Churn'
    ),
    jsonb_build_object(
      'pause_on_reply', true,
      'cancel_on_keyword', null
    ),
    'active'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_journey_recuperacao_id;

  IF v_journey_recuperacao_id IS NULL THEN
    SELECT id INTO v_journey_recuperacao_id
    FROM agent_journeys
    WHERE name = 'Recuperação de Aluno' AND agent_id = v_agent_id;

    RAISE NOTICE 'Journey Recuperação de Aluno already exists with id: %', v_journey_recuperacao_id;
  ELSE
    RAISE NOTICE 'Journey Recuperação de Aluno created with id: %', v_journey_recuperacao_id;
  END IF;

  -- Create steps for Recuperação
  IF v_journey_recuperacao_id IS NOT NULL THEN
    -- Day 0: Entender situação (sem cobrança)
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context,
      constraints
    )
    VALUES (
      v_journey_recuperacao_id,
      1,
      0,
      '10:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Entender o que está travando o aluno, sem cobrança. Oferecer ajuda genuína se for algo que pode ser resolvido.',
      jsonb_build_object(
        'tone', 'empático e sem pressão',
        'collect', ARRAY['motivo_ausencia', 'como_podemos_ajudar'],
        'save_memory', true
      ),
      ARRAY['Zero cobrança', 'Focar em entender', 'Se responder, pausar journey']
    )
    ON CONFLICT DO NOTHING;

    -- Day 2: Segunda tentativa (se sem resposta)
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context,
      constraints
    )
    VALUES (
      v_journey_recuperacao_id,
      2,
      2,
      '15:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Segunda tentativa de contato, reforçando que está disponível quando quiser conversar',
      jsonb_build_object(
        'tone', 'leve e disponível',
        'condition', 'sem_resposta_step_1'
      ),
      ARRAY['Mensagem curta', 'Deixar porta aberta', 'Não insistir demais']
    )
    ON CONFLICT DO NOTHING;

    -- Day 5: Última tentativa via mensagem
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context,
      constraints
    )
    VALUES (
      v_journey_recuperacao_id,
      3,
      5,
      '11:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Última tentativa via WhatsApp antes de escalar para humano',
      jsonb_build_object(
        'tone', 'direto mas amigável',
        'condition', 'sem_resposta_step_2'
      ),
      ARRAY['Mensagem final', 'Reforçar que a porta está aberta']
    )
    ON CONFLICT DO NOTHING;

    -- Day 7: Escalar para humano
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context
    )
    VALUES (
      v_journey_recuperacao_id,
      4,
      7,
      '09:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Adicionar tag risco_alto e notificar operador humano para ligação/intervenção manual',
      jsonb_build_object(
        'condition', 'sem_resposta_step_3',
        'action', 'add_tag: risco_alto, notify_human'
      )
    )
    ON CONFLICT DO NOTHING;
  END IF;

  -- =============================================================================
  -- JOURNEY 4: Reativação Ex-Aluno
  -- =============================================================================

  INSERT INTO agent_journeys (
    agent_id,
    name,
    description,
    trigger_type,
    trigger_config,
    behavior_config,
    status
  )
  VALUES (
    v_agent_id,
    'Reativação Ex-Aluno',
    'Journey para reativar ex-alunos que churnou. Acionada manualmente ou automaticamente 30 dias após churn.',
    'manual',
    jsonb_build_object(
      'note', 'Pode ser acionada manualmente ou via automação após 30 dias de churn'
    ),
    jsonb_build_object(
      'pause_on_reply', true,
      'cancel_on_keyword', null
    ),
    'active'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_journey_reativacao_id;

  IF v_journey_reativacao_id IS NULL THEN
    SELECT id INTO v_journey_reativacao_id
    FROM agent_journeys
    WHERE name = 'Reativação Ex-Aluno' AND agent_id = v_agent_id;

    RAISE NOTICE 'Journey Reativação Ex-Aluno already exists with id: %', v_journey_reativacao_id;
  ELSE
    RAISE NOTICE 'Journey Reativação Ex-Aluno created with id: %', v_journey_reativacao_id;
  END IF;

  -- Create steps for Reativação
  IF v_journey_reativacao_id IS NOT NULL THEN
    -- Day 0: Reconexão casual
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context,
      constraints
    )
    VALUES (
      v_journey_reativacao_id,
      1,
      0,
      '10:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Fazer contato casual, lembrando do aluno e perguntando como estão os treinos (sem assumir que parou)',
      jsonb_build_object(
        'tone', 'amigo que não vê há tempo',
        'approach', 'casual e genuíno'
      ),
      ARRAY['Não mencionar que saiu', 'Tom leve e amigável', 'Deixar espaço para resposta']
    )
    ON CONFLICT DO NOTHING;

    -- Day 3: Oferta para quem parou
    INSERT INTO agent_journey_steps (
      journey_id,
      step,
      day,
      time,
      timezone,
      integration_id,
      objective,
      context,
      constraints
    )
    VALUES (
      v_journey_reativacao_id,
      2,
      3,
      '14:00:00',
      'America/Sao_Paulo',
      v_integration_id,
      'Se respondeu que está parado, oferecer condição especial para ex-alunos. Se respondeu que está treinando, celebrar e encerrar.',
      jsonb_build_object(
        'tone', 'consultor',
        'condition_parado', 'oferecer condição especial',
        'condition_treinando', 'celebrar e finalizar'
      ),
      ARRAY['Só oferecer se demonstrou interesse', 'Não pressionar']
    )
    ON CONFLICT DO NOTHING;
  END IF;

  RAISE NOTICE 'All Calistenia journeys created successfully';

END $$;

-- -----------------------------------------------------------------------------
-- Add indexes for journey lookups
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_agent_journeys_trigger_type
  ON agent_journeys(trigger_type);

CREATE INDEX IF NOT EXISTS idx_agent_journeys_status
  ON agent_journeys(status);

CREATE INDEX IF NOT EXISTS idx_agent_journey_steps_day_time
  ON agent_journey_steps(day, time);
