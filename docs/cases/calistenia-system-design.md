# Sistema de Agents para Treinadores de Calistenia

> **Status**: Design
> **Nicho**: Personal trainers, boxes de CrossFit, estúdios de calistenia
> **Objetivo**: Automatizar atendimento, onboarding, acompanhamento e retenção de alunos

---

## 1. Visão Geral

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        JORNADA DO ALUNO                                      │
│                                                                              │
│  Lead ──► Qualificação ──► Aula Exp ──► Matrícula ──► Onboarding ──► Ativo  │
│                                              │                        │      │
│                                              │                        ▼      │
│                                              │              Acompanhamento   │
│                                              │                        │      │
│                                              │                        ▼      │
│                                              │         Retenção / Upsell     │
│                                              │                        │      │
│                                              ▼                        ▼      │
│                                         Churn ◄──────────────── Risco        │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Agents do Sistema

### 2.1 Agent: **Lucas** (Qualificador)
**Papel**: Primeiro contato, entender o lead, agendar aula experimental

```yaml
nome: Lucas
tipo: sales
tom: Animado mas direto, como um coach que te recebe no box
objetivo: Qualificar lead e agendar aula experimental

coleta:
  - nome
  - objetivo (emagrecer, ganhar força, primeira muscle-up, etc)
  - nivel (nunca treinou, iniciante, intermediário, avançado)
  - experiencia_anterior (academia, crossfit, nada, etc)
  - disponibilidade (dias e horários)
  - lesoes (se tem alguma limitação)
  - como_conheceu (indicação, Instagram, Google)

decisoes:
  qualificado: Tem objetivo claro + disponibilidade compatível
  cedo_demais: Só curioso, sem compromisso real
  sem_fit: Busca algo que não oferecemos (ex: musculação tradicional)
```

**Exemplo de conversa:**
```
Lead: "Oi, vi o perfil de vocês no Instagram"

Lucas: "E aí! Que bom que chegou aqui. Me conta,
        o que te fez procurar calistenia?"

Lead: "Quero ficar mais forte, fazer flexão direito"

Lucas: "Boa! Você já treina alguma coisa ou tá começando do zero?"

Lead: "Fiz academia uns 2 anos, parei faz 6 meses"

Lucas: "Entendi, então tem uma base. E tem alguma lesão
        ou limitação que eu precise saber?"

Lead: "Não, tô de boa"

Lucas: "Perfeito. A gente tem aula experimental gratuita
        pra você conhecer o método. Qual horário funciona
        melhor pra você?"

[save_memory] objetivo: "ficar mais forte, fazer flexão"
[save_memory] nivel: "iniciante com base de academia"
[save_memory] experiencia_anterior: "2 anos academia, parou há 6 meses"
[save_memory] lesoes: "nenhuma"
[move_deal_to_aula_agendada]
```

---

### 2.2 Agent: **Carol** (Pós-Aula Experimental)
**Papel**: Follow-up após aula experimental, converter em matrícula

```yaml
nome: Carol
tipo: sales
tom: Empática, entende as dúvidas, não pressiona
objetivo: Entender experiência da aula e fechar matrícula

gatilho: 2 horas após aula experimental marcada

fluxo:
  1. Pergunta como foi a aula
  2. Escuta feedback (positivo ou objeções)
  3. Responde objeções com clareza
  4. Oferece planos disponíveis
  5. Fecha ou agenda retorno
```

**Objeções comuns e respostas:**
```yaml
objecoes:
  preco:
    resposta: "Entendo. Só pra ter uma ideia, quanto você
              investia na academia antes? Aqui você tem
              acompanhamento personalizado, não é só
              liberar a catraca."

  tempo:
    resposta: "Os treinos são de 45-60min, 3x por semana.
              Menos que academia e mais resultado porque
              é focado."

  medo_nao_conseguir:
    resposta: "Normal ter esse medo. Todo mundo começa do
              zero aqui. O João que você viu fazendo
              muscle-up? Há 8 meses não fazia uma flexão."

  preciso_pensar:
    resposta: "Tranquilo! Fica à vontade. Se tiver qualquer
              dúvida, me chama. A gente tem turmas nos
              horários X, Y, Z - quando decidir, me avisa
              que eu reservo sua vaga."
```

---

### 2.3 Agent: **Rafa** (Onboarding)
**Papel**: Primeiras 2 semanas do aluno, garantir ativação

```yaml
nome: Rafa
tipo: cs
tom: Coach próximo, celebra pequenas vitórias
objetivo: Garantir que aluno complete primeiras 2 semanas

journey: onboarding_14_dias
```

**Journey de Onboarding:**
```yaml
onboarding_14_dias:
  dia_0:
    trigger: matricula_confirmada
    acao: |
      "Seja bem-vindo, {{contact.name}}! 🎉

       Eu sou o Rafa, vou te acompanhar nessas primeiras semanas.

       Seu primeiro treino tá marcado pra {{deal.primeiro_treino}}.
       Chega 10min antes pra gente fazer sua avaliação inicial.

       Alguma dúvida?"

  dia_1:
    trigger: apos_primeiro_treino
    delay: 2_horas
    acao: |
      "E aí, como foi o primeiro treino?
       Conta pra mim o que achou!"

    se_positivo: |
      "Isso aí! Amanhã o corpo vai reclamar um pouco,
       é normal. Hidrata bastante e descansa bem."

    se_dificuldade: |
      "Normal no começo! Seu corpo tá se adaptando.
       O importante é: você foi. Isso já é vitória.
       Próximo treino vai ser melhor, confia."

  dia_3:
    acao: |
      "Opa! Como tá o corpo? A dor já passou?
       Bora pro segundo treino amanhã?"

  dia_7:
    acao: |
      "Uma semana! 🔥

       {{contact.name}}, como você tá se sentindo?
       Já notou alguma diferença?"

    coleta: feedback_semana_1
    save_memory: evolucao_percebida

  dia_14:
    acao: |
      "Duas semanas de treino! Parabéns pela consistência.

       Quero saber: o que tá sendo mais desafiador pra você?
       E o que tá curtindo mais?"

    coleta:
      - desafio_principal
      - parte_favorita

    transicao: agent_acompanhamento
```

---

### 2.4 Agent: **Dani** (Acompanhamento Contínuo)
**Papel**: Check-ins semanais, detectar risco de churn, manter engajamento

```yaml
nome: Dani
tipo: cs
tom: Como um amigo que treina junto, direto e motivador
objetivo: Manter aluno engajado e detectar sinais de desistência

frequencia: semanal (toda segunda-feira)
```

**Lógica de Check-in:**
```yaml
check_in_semanal:
  mensagem_base: |
    "E aí, {{contact.name}}! Como foi a semana de treino?"

  analise_resposta:
    treinou_normal:
      resposta: |
        "Isso aí! Consistência é o que separa quem
         consegue de quem desiste. Bora pra mais uma semana!"
      acao:
        - add_tag: "engajado"
        - save_memory: frequencia_ultima_semana

    treinou_menos:
      resposta: |
        "Entendo, semana corrida né? O importante é não
         zerar. Essa semana tenta encaixar pelo menos 2 treinos.
         Qual dia funciona melhor pra você?"
      acao:
        - add_tag: "atencao"
        - save_memory: motivo_reducao

    nao_treinou:
      resposta: |
        "Putz, o que aconteceu? Tá tudo bem?
         Me conta o que tá rolando."
      acao:
        - add_tag: "risco_churn"
        - save_memory: motivo_ausencia
        - start_journey: recuperacao_aluno

    sem_resposta_3_dias:
      acao:
        - add_tag: "risco_alto"
        - start_journey: reativacao_urgente
```

**Intervenções baseadas em tags:**
```yaml
intervencoes:
  tag_atencao:
    apos: 2_semanas_seguidas
    acao: |
      "{{contact.name}}, notei que as últimas semanas
       foram mais puxadas. Quer que a gente converse
       sobre como encaixar melhor o treino na sua rotina?"

  tag_risco_churn:
    acao: |
      "Fala, {{contact.name}}. Sem cobrança aqui, só
       quero entender: o que tá te travando?

       Se for algo que a gente pode resolver, me conta.
       Se for momento pessoal, tudo bem também."

    save_memory: motivo_churn_potencial

  tag_risco_alto:
    escalar_para: humano
    mensagem_interna: |
      "Aluno {{contact.name}} sem resposta há 7 dias.
       Última frequência: {{memory.frequencia_ultima_semana}}.
       Motivo registrado: {{memory.motivo_ausencia}}.

       Recomendo ligação."
```

---

### 2.5 Agent: **Léo** (Upsell e Expansão)
**Papel**: Oferecer upgrades no momento certo

```yaml
nome: Léo
tipo: sales
tom: Consultor, mostra valor antes de oferecer
objetivo: Aumentar ticket médio com ofertas relevantes

gatilhos:
  - aluno_ativo_3_meses
  - objetivo_alcancado
  - evolucao_rapida
  - perguntou_sobre_nutricao
  - perguntou_sobre_personal
```

**Ofertas por Contexto:**
```yaml
ofertas:
  personal_online:
    gatilho: aluno engajado + quer acelerar resultados
    abordagem: |
      "{{contact.name}}, vi que você tá mandando bem
       nos treinos. Tô com umas vagas de personal online
       - é pra quem quer um programa 100% personalizado
       e acompanhamento diário. Quer saber como funciona?"

  plano_nutricional:
    gatilho: perguntou sobre alimentação OU objetivo é emagrecer
    abordagem: |
      "Você comentou sobre alimentação. Tenho parceria
       com uma nutricionista que manja de treino.
       Quer que eu te passe o contato dela?"

  mentoria_avancada:
    gatilho: aluno avançado + objetivo específico (muscle-up, handstand)
    abordagem: |
      "{{contact.name}}, você tá num nível que faz
       sentido um acompanhamento mais próximo. Tenho
       mentoria focada em skills avançados -
       seria perfeito pro teu objetivo de {{memory.objetivo}}."

  upgrade_plano:
    gatilho: plano básico + frequência alta
    abordagem: |
      "Vi que você tá vindo bastante! No seu plano atual
       você tem X acessos. O plano Y tem acesso ilimitado
       e sai só R$ Z a mais. Quer que eu faça a troca?"
```

---

## 3. Sistema de Memória

### 3.1 Dados Obrigatórios (Qualificação)
```yaml
memoria_qualificacao:
  - nome
  - objetivo                    # "muscle-up", "emagrecer 10kg", "força"
  - nivel                       # "zero", "iniciante", "intermediario", "avancado"
  - experiencia_anterior        # "academia 2 anos", "nunca treinou"
  - lesoes                      # "ombro direito", "joelho", "nenhuma"
  - disponibilidade             # "seg/qua/sex manhã"
  - como_conheceu               # "instagram", "indicação do João"
```

### 3.2 Dados de Evolução (Acompanhamento)
```yaml
memoria_evolucao:
  - data_matricula
  - frequencia_semanal_media    # atualizado semanalmente
  - ultimo_checkin              # data do último check-in
  - evolucao_percebida          # "já faço 10 flexões"
  - desafio_atual               # "pull-up"
  - proximo_objetivo            # "primeira muscle-up"
  - marcos_alcancados           # ["primeira flexão", "10 flexões seguidas"]
```

### 3.3 Dados de Risco (Retenção)
```yaml
memoria_risco:
  - motivo_ausencia             # "viagem", "doença", "desmotivação"
  - motivo_reducao_frequencia   # "trabalho", "cansaço"
  - objecoes_levantadas         # ["preço", "horário"]
  - intervencoes_feitas         # [{"data": "2024-01", "tipo": "ligação"}]
  - nps_score                   # última nota NPS
  - feedback_geral              # comentários livres
```

### 3.4 Dados Comerciais (Upsell)
```yaml
memoria_comercial:
  - plano_atual                 # "mensal básico"
  - valor_mensalidade           # 150
  - interesse_demonstrado       # ["nutrição", "personal"]
  - ofertas_recusadas           # ["personal_online_jan"]
  - produtos_adquiridos         # ["plano_mensal", "camiseta"]
```

---

## 4. Tags do Sistema

### 4.1 Status de Engajamento
```yaml
engajamento:
  - engajado              # Treina regularmente, responde check-ins
  - atencao               # Reduziu frequência nas últimas 2 semanas
  - risco_churn           # Não treinou semana passada
  - risco_alto            # Sem resposta há 7+ dias
  - churned               # Cancelou ou sumiu
  - reativado             # Voltou após período inativo
```

### 4.2 Nível Técnico
```yaml
nivel:
  - nivel_zero            # Nunca treinou
  - nivel_iniciante       # Consegue movimentos básicos
  - nivel_intermediario   # Domina básicos, aprende intermediários
  - nivel_avancado        # Skills avançados (muscle-up, handstand)
  - nivel_elite           # Pode dar aula
```

### 4.3 Perfil Comercial
```yaml
comercial:
  - lead_novo
  - lead_qualificado
  - aula_experimental_agendada
  - aula_experimental_feita
  - matriculado
  - plano_basico
  - plano_premium
  - upsell_potencial
  - indicador              # Trouxe outros alunos
```

### 4.4 Interesses
```yaml
interesses:
  - interesse_nutricao
  - interesse_personal
  - interesse_competicao
  - interesse_skills       # Muscle-up, handstand, etc
  - interesse_emagrecimento
  - interesse_hipertrofia
```

---

## 5. Pipeline Comercial

```yaml
pipeline_calistenia:
  stages:
    - nome: Lead Novo
      descricao: Chegou pelo WhatsApp/Instagram

    - nome: Qualificado
      descricao: Tem fit, objetivo claro, disponibilidade

    - nome: Aula Agendada
      descricao: Aula experimental marcada

    - nome: Aula Realizada
      descricao: Fez aula experimental

    - nome: Negociando
      descricao: Recebeu proposta, está decidindo

    - nome: Fechado
      descricao: Matriculou

    - nome: Perdido
      descricao: Não fechou (com motivo registrado)
```

---

## 6. Journeys Automatizadas

### 6.1 Journey: Onboarding 14 Dias
```yaml
nome: onboarding_14_dias
gatilho: matricula_confirmada
objetivo: Ativar aluno nas primeiras 2 semanas

steps:
  - dia: 0
    acao: send_message
    template: boas_vindas

  - dia: 1
    delay_apos: primeiro_treino + 2h
    acao: send_message
    template: pos_primeiro_treino

  - dia: 3
    acao: send_message
    template: check_corpo

  - dia: 7
    acao: send_message
    template: uma_semana
    coleta: feedback_semana_1

  - dia: 14
    acao: send_message
    template: duas_semanas
    coleta: [desafio, favorito]
    transicao: acompanhamento_continuo
```

### 6.2 Journey: Acompanhamento Contínuo
```yaml
nome: acompanhamento_continuo
gatilho: fim_onboarding
objetivo: Manter engajamento semanal

steps:
  - recorrencia: toda_segunda
    acao: send_message
    template: check_in_semanal

  - recorrencia: todo_mes_dia_15
    acao: send_message
    template: celebrar_evolucao

  - recorrencia: a_cada_3_meses
    acao: send_message
    template: nps_feedback
```

### 6.3 Journey: Recuperação de Aluno
```yaml
nome: recuperacao_aluno
gatilho: tag_risco_churn
objetivo: Reativar antes de perder

steps:
  - dia: 0
    acao: send_message
    template: entender_situacao

  - dia: 2
    condicao: sem_resposta
    acao: send_message
    template: segunda_tentativa

  - dia: 5
    condicao: sem_resposta
    acao: send_message
    template: ultima_tentativa

  - dia: 7
    condicao: sem_resposta
    acao:
      - add_tag: risco_alto
      - notificar_humano
```

### 6.4 Journey: Reativação (Ex-Aluno)
```yaml
nome: reativacao_ex_aluno
gatilho: manual OU 30_dias_apos_churn
objetivo: Trazer de volta quem saiu

steps:
  - dia: 0
    acao: send_message
    template: |
      "E aí, {{contact.name}}! Quanto tempo!
       Tava lembrando de você aqui. Como tão os treinos?
       Voltou a treinar ou tá parado?"

  - dia: 3
    condicao: respondeu_parado
    acao: send_message
    template: |
      "Entendo. Olha, se quiser voltar, tô fazendo
       uma condição especial pra ex-alunos esse mês.
       Quer saber?"

  - dia: 3
    condicao: respondeu_treinando
    acao: send_message
    template: |
      "Que bom! Se um dia quiser voltar, a porta
       tá sempre aberta. Bons treinos!"
    finaliza: true
```

---

## 7. Integrações Necessárias

### 7.1 Essenciais
```yaml
integracoes_essenciais:
  whatsapp:
    - UAZApi / Z-API / Evolution
    - Envio e recebimento de mensagens

  calendario:
    - Google Calendar / Calendly
    - Agendar aulas experimentais
    - Disponibilidade de horários

  pagamento:
    - Stripe / Asaas / PagSeguro
    - Cobranças recorrentes
    - Status de pagamento
```

### 7.2 Opcionais (Futuro)
```yaml
integracoes_futuras:
  app_treino:
    - Integrar com app de treino (se tiver)
    - Puxar dados de frequência automático

  crm_externo:
    - Pipedrive / HubSpot
    - Se já usa outro CRM

  planilha:
    - Google Sheets
    - Exportar dados pra análise
```

---

## 8. Métricas e Dashboards

### 8.1 Métricas de Aquisição
```yaml
aquisicao:
  - leads_novos_semana
  - taxa_qualificacao           # qualificados / leads
  - taxa_agendamento            # agendaram / qualificados
  - taxa_comparecimento         # foram / agendaram
  - taxa_conversao              # matricularam / foram
  - custo_por_matricula         # se tiver tráfego pago
  - fonte_leads                 # Instagram, indicação, Google
```

### 8.2 Métricas de Retenção
```yaml
retencao:
  - churn_mensal                # cancelaram / total
  - frequencia_media_semanal    # treinos/semana por aluno
  - taxa_resposta_checkin       # responderam / enviados
  - alunos_risco                # tags risco_churn + risco_alto
  - tempo_medio_permanencia     # meses até churnar
  - nps_medio
```

### 8.3 Métricas de Expansão
```yaml
expansao:
  - upsells_mes
  - ticket_medio
  - ltv_medio                   # lifetime value
  - taxa_indicacao              # quantos indicam novos
  - produtos_por_aluno          # média de produtos/aluno
```

---

## 9. Implementação Sugerida

### Fase 1: Qualificação + Onboarding (Semana 1-2)
```yaml
fase_1:
  agents:
    - Lucas (Qualificador)
    - Rafa (Onboarding)

  journeys:
    - onboarding_14_dias

  memoria:
    - dados de qualificação
    - feedback onboarding

  resultado_esperado:
    - Leads qualificados automaticamente
    - Primeiras 2 semanas acompanhadas
```

### Fase 2: Acompanhamento + Retenção (Semana 3-4)
```yaml
fase_2:
  agents:
    - Dani (Acompanhamento)

  journeys:
    - acompanhamento_continuo
    - recuperacao_aluno

  memoria:
    - dados de evolução
    - dados de risco

  resultado_esperado:
    - Check-ins semanais automáticos
    - Detecção precoce de churn
```

### Fase 3: Conversão + Upsell (Semana 5-6)
```yaml
fase_3:
  agents:
    - Carol (Pós-Aula)
    - Léo (Upsell)

  journeys:
    - reativacao_ex_aluno

  memoria:
    - dados comerciais

  resultado_esperado:
    - Conversão otimizada
    - Aumento de ticket médio
```

---

## 10. Exemplo de Jornada Completa

```
DIA 1 - LEAD
├── João manda mensagem no WhatsApp
├── Agent Lucas qualifica
├── Salva: objetivo, nível, lesões
└── Agenda aula experimental

DIA 3 - AULA EXPERIMENTAL
├── João faz aula
├── Agent Carol faz follow-up (2h depois)
├── Trata objeção de preço
└── João matricula

DIA 3 - ONBOARDING INICIA
├── Agent Rafa dá boas-vindas
├── Explica como funciona
└── Confirma primeiro treino

DIA 4 - PRIMEIRO TREINO
├── João treina
├── Rafa pergunta como foi (2h depois)
├── João responde positivo
└── Rafa motiva e prepara pra próximo

DIA 7 - CHECK-IN SEMANA 1
├── Rafa pergunta evolução
├── João conta que já faz 5 flexões
├── Salva: evolucao_percebida
└── Rafa celebra

DIA 14 - FIM ONBOARDING
├── Rafa pergunta desafios e favoritos
├── Salva: desafio_atual, parte_favorita
└── Transição pra Agent Dani

DIA 21+ - ACOMPANHAMENTO
├── Toda segunda: Dani faz check-in
├── Salva frequência semanal
├── Se reduz frequência → tag atenção
└── Se some → journey recuperação

MÊS 3 - UPSELL
├── João engajado, evolução boa
├── Agent Léo oferece personal online
├── João aceita
└── Ticket aumentou
```

---

## 11. ROI Esperado

### Para um Box com 100 Alunos

```yaml
sem_exodus:
  churn_mensal: 8%              # 8 alunos/mês
  conversao_experimental: 40%
  upsell: raramente
  tempo_atendimento: 2h/dia manual

com_exodus:
  churn_mensal: 4%              # redução 50%
  conversao_experimental: 60%   # +50%
  upsell: sistemático
  tempo_atendimento: 30min/dia (exceções)

impacto_financeiro:
  alunos_retidos: +4/mês × R$150 = +R$600/mês
  conversao_extra: +2/mês × R$150 = +R$300/mês
  upsell: +R$500/mês (estimado)
  economia_tempo: 1.5h/dia × R$50/h = +R$2.250/mês

  total_impacto: ~R$3.650/mês
```

---

**Última atualização**: Dezembro 2024
**Criado por**: Exodus Team
