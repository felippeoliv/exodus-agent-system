# Projeto Piloto: Exodus Vendendo Exodus

## 📋 Visão Geral

**Cliente Piloto**: O próprio Exodus (dogfooding)

**Objetivo**: Implementar sistema completo de jornadas automatizadas para captar, qualificar, converter e reter leads do Exodus usando o próprio Exodus.

**Prazo**: 8 dias (até 15/11 - Milestone MVP Cliente Piloto 1)

**Estratégia**: Usar Exodus para vender Exodus, conforme estratégia de dogfooding documentada em `marketing.md` (linhas 1025-1195).

---

## 🎯 Funil Completo

```
LinkedIn/Substack → WhatsApp ("DEMO") → Qualificação → Jornadas
                                              ↓
                                    ┌─────────┴─────────┐
                                    ↓                   ↓
                            Qualificado           Não Pronto
                                ↓                       ↓
                          Conversão               Nutrição
                                ↓                       ↓
                          Cliente Novo          (Re-qualificação)
                                ↓
                          Onboarding
                                ↓
                       Acompanhamento ←→ Retenção
                                ↓
                            Upsell
```

---

## 🚀 Jornadas Implementadas

### 1. Jornada de Qualificação (ENTRY POINT)

**Trigger**: Lead envia "DEMO" no WhatsApp

**Responsável**: Agent Qualifier

**Objetivo**: Entender perfil, necessidades, urgência e rotear para jornada apropriada

**Fluxo**:
```
1. Lead → "DEMO" no WhatsApp
2. Agent Qualifier → Responde e inicia qualificação
3. Conversa de qualificação (perguntas chave):
   - Tipo de negócio (infoproduto? agência? SaaS?)
   - Volume de mensagens/mês
   - Principal dor/problema
   - Urgência (quando precisa?)
   - Budget aproximado
4. Agent Qualifier → Salva dados (save_memory com keys de qualificação)
5. Agent Qualifier → Adiciona tags (add_contact_tag: "lead-qualificado" ou "lead-nurturing")
6. Agent Qualifier → Inicia jornada apropriada (start_journey)
   - Se qualificado → Jornada de Conversão
   - Se interessado mas não urgente → Jornada de Nutrição
   - Se não fit → end_session
```

**Dados capturados** (contact_memory):
```typescript
// Via tool save_memory (uma chamada por key)
save_memory({ key: "tipo_negocio", value: "infoproduto" })
save_memory({ key: "volume_mensal", value: "5000-10000" })
save_memory({ key: "principal_dor", value: "mensagens repetitivas consomem 4h/dia" })
save_memory({ key: "urgencia", value: "alta" })
save_memory({ key: "budget_range", value: "500-1500" })
save_memory({ key: "fit_score", value: 8 })
save_memory({ key: "qualification_notes", value: "Produtor digital com curso online, problema claro e urgente" })
```

**Tags adicionadas**:
- `lead-qualificado` (se fit score >= 7)
- `lead-nurturing` (se fit score 4-6)
- `lead-descartado` (se fit score < 4)

**Próxima jornada**:
- Qualificado → `start_journey({ journey_id: "conversao" })`
- Nurturing → `start_journey({ journey_id: "nutricao" })`
- Descartado → `end_session()`

---

### 2. Jornada de Conversão

**Trigger**: Lead qualificado pela Jornada de Qualificação

**Responsável**: Agent Qualifier (continua)

**Objetivo**: Converter lead qualificado em cliente (agendar demo/call)

**Duração**: 7 dias

**Steps**:

```json
[
  {
    "day": 0,
    "time": "00:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "Perfeito! Pelo que você me contou, o Exodus pode te economizar essas 4h/dia facilmente. 🚀\n\nQuero te mostrar exatamente como isso funciona na prática. Que tal marcarmos uma call de 15min para eu te dar um tour pelo sistema?\n\nTenho horários disponíveis amanhã às 10h, 14h ou 16h. Qual melhor pra você?"
    }
  },
  {
    "day": 1,
    "time": "10:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "Oi! Vi que ainda não marcamos nossa call. 😊\n\nSó pra reforçar: na demo eu vou te mostrar:\n✅ Como automatizar 80% das suas mensagens repetitivas\n✅ Setup de jornadas (igual essa que você tá vivendo agora!)\n✅ Quanto tempo/dinheiro você vai economizar\n\nTopa conversarmos hoje ou amanhã?"
    }
  },
  {
    "day": 3,
    "time": "14:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "Beleza, entendo que deve estar corrido aí! 🙂\n\nVou deixar meu Calendly aqui: [LINK]\n\nÉ só escolher o melhor horário pra você. A call é curtinha (15min) e você vai sair sabendo exatamente como resolver esse problema das mensagens.\n\nQualquer dúvida, só chamar!"
    }
  },
  {
    "day": 5,
    "time": "09:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "Última tentativa! 😅\n\nSe não rolar agora, sem problema, vou te colocar na lista de nutrição pra te mandar conteúdos e cases bacanas sobre automação de WhatsApp.\n\nMas se ainda tá interessado, me manda um \"SIM\" que a gente marca!"
    }
  },
  {
    "day": 7,
    "time": "18:00:00",
    "action_type": "trigger_function",
    "action_config": {
      "function_url": "/functions/v1/check-conversion-status",
      "payload": {
        "contact_id": "{{contact_id}}",
        "next_journey_if_no_response": "nutricao"
      }
    }
  }
]
```

**Ações do Agent durante a jornada**:
- Se lead responder positivamente → `http_request` para Calendly API agendar call
- Se lead agendar call → `add_contact_tag("demo-agendada")` + `cancel_journey()`
- Se lead virar cliente → `start_journey({ journey_id: "onboarding" })`
- Se não responder em 7 dias → `start_journey({ journey_id: "nutricao" })`

---

### 3. Jornada de Nutrição

**Trigger**: Lead interessado mas não pronto, ou lead que não converteu na Jornada de Conversão

**Responsável**: Automação (scheduled messages) + Agent Support (se lead responder)

**Objetivo**: Manter relacionamento, educar, aquecer lead até estar pronto

**Duração**: 30 dias (pode ser renovada)

**Steps**:

```json
[
  {
    "day": 0,
    "time": "00:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "Sem problema! Entendo que agora não é o momento ideal. 😊\n\nVou te mandar alguns conteúdos e cases bacanas ao longo das próximas semanas. Se em algum momento quiser retomar a conversa, é só me chamar!"
    }
  },
  {
    "day": 3,
    "time": "10:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "📚 Case bacana pra você:\n\nUm cliente nosso (curso online) estava gastando 4h/dia respondendo dúvidas repetitivas.\n\nDepois de implementar o Exodus:\n✅ 80% das dúvidas resolvidas automaticamente\n✅ Tempo reduzido para 30min/dia\n✅ Satisfação dos alunos aumentou (resposta imediata!)\n\nQuer saber como ele fez? https://exodus.com/case-curso-online"
    }
  },
  {
    "day": 7,
    "time": "14:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "💡 Dica rápida:\n\nVocê sabia que pode criar jornadas de onboarding automatizadas para seus clientes?\n\nImagina: cliente compra → entra numa sequência de mensagens que o guia nos primeiros 30 dias → menos suporte, mais sucesso.\n\nÉ exatamente o que o Exodus faz! (E você tá vivendo uma agora 😉)"
    }
  },
  {
    "day": 14,
    "time": "09:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "🎯 Pergunta rápida:\n\nQual a principal dor que você tem hoje com atendimento/comunicação no WhatsApp?\n\n1️⃣ Mensagens repetitivas\n2️⃣ Falta de organização\n3️⃣ Não consigo acompanhar todos os leads\n4️⃣ Quero automatizar onboarding\n5️⃣ Outro\n\nSó mandar o número! Vou te enviar um conteúdo específico sobre isso."
    }
  },
  {
    "day": 21,
    "time": "15:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "📊 Você sabia?\n\nEmpresas que automatizam onboarding reduzem churn em até 40%.\n\nO motivo: cliente bem onboardado = cliente que usa o produto = cliente que renova.\n\nNo Exodus, você cria essas jornadas em minutos. Quer ver como?"
    }
  },
  {
    "day": 30,
    "time": "10:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "🎉 Faz 1 mês que a gente se falou!\n\nSó passando pra saber: mudou alguma coisa? Aquele problema de [DOR MENCIONADA NA QUALIFICAÇÃO] ainda tá te incomodando?\n\nSe quiser, podemos marcar aquela call de 15min que eu te ofereci. Sem pressão! 😊"
    }
  },
  {
    "day": 30,
    "time": "18:00:00",
    "action_type": "trigger_function",
    "action_config": {
      "function_url": "/functions/v1/check-nurturing-engagement",
      "payload": {
        "contact_id": "{{contact_id}}",
        "re_qualify_if_engaged": true
      }
    }
  }
]
```

**Ações do Agent Support durante a jornada**:
- Se lead responder mostrando interesse → `start_journey({ journey_id: "conversao" })`
- Se lead responder com dúvida → Responde e continua nutrição
- Se lead pedir para parar → `cancel_journey()` + `end_session()`
- Após 30 dias sem engajamento → Renovar jornada ou marcar como "lead frio"

---

### 4. Jornada de Onboarding

**Trigger**: Cliente fecha contrato (vira cliente)

**Responsável**: Agent Support

**Objetivo**: Garantir sucesso nos primeiros 30 dias (cliente ativo e usando o produto)

**Duração**: 30 dias

**Steps**:

```json
[
  {
    "day": 0,
    "time": "00:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "🎉 Bem-vindo ao Exodus!\n\nParabéns pela decisão! Vou te guiar nos próximos 30 dias para garantir que você tire o máximo do sistema.\n\n📋 Checklist do Dia 1:\n✅ Conectar seu WhatsApp\n✅ Criar seu primeiro agent\n✅ Testar com uma mensagem\n\nVamos começar? Já conectou seu WhatsApp?"
    }
  },
  {
    "day": 1,
    "time": "10:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "Bom dia! Como foi ontem? Conseguiu conectar o WhatsApp e criar o primeiro agent?\n\nSe tiver qualquer dúvida, pode chamar! Estou aqui pra isso. 😊\n\n📚 Dica do dia: Assista esse vídeo de 3min sobre como criar seu primeiro agent: [LINK]"
    }
  },
  {
    "day": 3,
    "time": "14:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "🚀 Dia 3 - Hora de criar sua primeira jornada!\n\nVocê já tem um agent funcionando. Agora vamos automatizar uma sequência de mensagens.\n\nExemplo: Cliente compra → Recebe boas-vindas → Dia 3: tutorial → Dia 7: check-in\n\nQuer ajuda pra montar a sua primeira jornada? É mais simples do que parece!"
    }
  },
  {
    "day": 7,
    "time": "09:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "🎯 Check-in Semanal\n\nE aí, como tá sendo a experiência até agora?\n\nResponde essas 3 perguntas rápidas:\n1. Conseguiu criar jornadas? (sim/não/com dificuldade)\n2. Principal dúvida até agora?\n3. Tá conseguindo economizar tempo já?\n\nVou usar seu feedback pra te ajudar melhor!"
    }
  },
  {
    "day": 14,
    "time": "15:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "🔥 Metade do caminho!\n\nFaz 2 semanas que você começou. Normalmente, clientes nessa fase já:\n✅ Têm 2-3 agents ativos\n✅ Criaram pelo menos 1 jornada de onboarding\n✅ Estão economizando 1-2h/dia\n\nVocê já chegou nesses marcos? Se não, bora acelerar! Quer uma call rápida pra destravar?"
    }
  },
  {
    "day": 21,
    "time": "10:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "💎 Funcionalidades Avançadas\n\nAgora que você já domina o básico, hora de conhecer recursos mais poderosos:\n\n1. Integração com CRM (HubSpot, Pipedrive)\n2. Web scraping para enriquecer leads\n3. Análise de áudio/imagem/vídeo\n4. Transferência inteligente para humano\n\nQual te interessa mais? Te mando material sobre!"
    }
  },
  {
    "day": 30,
    "time": "14:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "🎊 30 DIAS! Você conseguiu!\n\nParabéns por completar o onboarding. Como você avalia a experiência?\n\n⭐⭐⭐⭐⭐ (manda as estrelas!)\n\nAgora você é oficialmente um cliente ativo. Vou continuar te acompanhando com check-ins mensais, mas qualquer coisa é só chamar!\n\n💡 E se você conhece alguém que também sofre com atendimento no WhatsApp, me apresenta? Ganhe 20% de desconto no próximo mês pra cada indicação! 😉"
    }
  },
  {
    "day": 30,
    "time": "23:59:59",
    "action_type": "trigger_function",
    "action_config": {
      "function_url": "/functions/v1/complete-onboarding",
      "payload": {
        "contact_id": "{{contact_id}}",
        "next_journey": "acompanhamento"
      }
    }
  }
]
```

**Ações do Agent Support durante a jornada**:
- Monitorar engajamento: `get_contact_context()` para ver se cliente está usando
- Se cliente travar: Oferecer call de suporte
- Se cliente não engajar em 7 dias: Mensagem de intervenção
- Ao fim do onboarding: `start_journey({ journey_id: "acompanhamento" })`

---

### 5. Jornada de Acompanhamento

**Trigger**: Cliente completa Onboarding (dia 30)

**Responsável**: Agent Support

**Objetivo**: Manter cliente ativo, prevenir churn, identificar oportunidades de upsell

**Duração**: Infinita (enquanto cliente estiver ativo)

**Steps** (ciclo mensal):

```json
[
  {
    "day": 0,
    "time": "00:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "🎯 Iniciando acompanhamento mensal!\n\nAgora que você já domina o Exodus, vou te fazer check-ins mensais pra garantir que tudo tá fluindo bem.\n\nQualquer coisa antes disso, é só chamar!"
    }
  },
  {
    "day": 15,
    "time": "10:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "👋 Check-in quinzenal\n\nTudo certo por aí? Alguma dúvida ou dificuldade surgiu?\n\nSe tiver, me conta! Se tá tudo ok, manda um 👍"
    }
  },
  {
    "day": 30,
    "time": "14:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "📊 Check-in Mensal\n\nMês fechado! Bora avaliar:\n\n1. Quantos agents você tem ativos agora?\n2. Quantas jornadas você criou?\n3. Quanto tempo você tá economizando (estimativa)?\n4. Satisfação de 0-10?\n\nSuas respostas me ajudam a melhorar o Exodus!"
    }
  },
  {
    "day": 30,
    "time": "23:59:59",
    "action_type": "trigger_function",
    "action_config": {
      "function_url": "/functions/v1/evaluate-client-health",
      "payload": {
        "contact_id": "{{contact_id}}",
        "check_churn_risk": true,
        "check_upsell_opportunity": true
      }
    }
  }
]
```

**Ações do Agent Support**:
- Se cliente responder positivamente: Continuar acompanhamento normal
- Se cliente relatar problema: Escalar para suporte humano se necessário
- Se cliente não responder em 2 check-ins: Ativar Jornada de Retenção
- Se cliente demonstrar crescimento: Ativar Jornada de Upsell

---

### 6. Jornada de Retenção

**Trigger**: Cliente não responde check-ins ou demonstra sinais de churn

**Responsável**: Agent Support + Escalação para humano

**Objetivo**: Prevenir cancelamento, entender problemas, recuperar cliente

**Duração**: 14 dias (intensivo)

**Steps**:

```json
[
  {
    "day": 0,
    "time": "00:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "👋 Oi! Percebi que você não tem respondido meus check-ins...\n\nTá tudo bem? Aconteceu alguma coisa?\n\nSe tiver qualquer problema com o Exodus, quero te ajudar! Me conta o que tá acontecendo?"
    }
  },
  {
    "day": 2,
    "time": "10:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "Oi de novo! 😊\n\nSério, quero entender o que aconteceu. Você:\n\n1️⃣ Parou de usar porque ficou complicado?\n2️⃣ Não teve tempo pra configurar?\n3️⃣ Não tá vendo resultado?\n4️⃣ Outro motivo?\n\nSó me dá essa resposta. Vou fazer o possível pra resolver!"
    }
  },
  {
    "day": 5,
    "time": "14:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "🆘 Última tentativa!\n\nSe você tá pensando em cancelar, pelo menos me dá a chance de tentar resolver antes?\n\nVou conectar você com meu time humano. Eles vão marcar uma call de 15min pra entender o que aconteceu.\n\nTopa?"
    }
  },
  {
    "day": 7,
    "time": "09:00:00",
    "action_type": "trigger_function",
    "action_config": {
      "function_url": "/functions/v1/escalate-to-human",
      "payload": {
        "contact_id": "{{contact_id}}",
        "reason": "churn_risk",
        "priority": "high"
      }
    }
  },
  {
    "day": 14,
    "time": "18:00:00",
    "action_type": "trigger_function",
    "action_config": {
      "function_url": "/functions/v1/finalize-retention-attempt",
      "payload": {
        "contact_id": "{{contact_id}}",
        "mark_as_churned_if_no_response": true
      }
    }
  }
]
```

**Ações do Agent Support**:
- Se cliente responder: Entender problema e oferecer solução
- Se problema técnico: Escalar para suporte
- Se problema de uso: Oferecer call de onboarding extra
- Se não responder em 7 dias: Transferir para humano (transfer_agent ou notificar equipe)
- Se não responder em 14 dias: Marcar como churned

---

### 7. Jornada de Upsell

**Trigger**: Cliente demonstra crescimento ou necessidade de features avançadas

**Responsável**: Agent Support + Sales humano

**Objetivo**: Expandir contrato (mais seats, features premium, integração custom)

**Duração**: 30 dias

**Steps**:

```json
[
  {
    "day": 0,
    "time": "00:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "🚀 Percebi que você tá arrasando com o Exodus!\n\n[MÉTRICA OBSERVADA: ex: \"3 agents ativos e 5 jornadas rodando\"]\n\nTenho uma ideia pra você escalar ainda mais. Quer saber?"
    }
  },
  {
    "day": 2,
    "time": "10:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "💎 Upgrade para Plano Pro\n\nVocê tá no plano Starter. Com o Pro você ganha:\n\n✅ Agents ilimitados (vs 3 atuais)\n✅ Integração com CRM\n✅ Análise de sentimento avançada\n✅ Suporte prioritário\n✅ API access\n\nE o melhor: Como você já é cliente, 30% OFF no primeiro mês!\n\nQuer saber mais?"
    }
  },
  {
    "day": 7,
    "time": "14:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "📊 Case de Upgrade\n\nCliente X era igual você: Starter, 3 agents.\n\nFez upgrade → Pro:\n- Criou 10 agents especializados\n- Integrou com HubSpot\n- Economizou 15h/semana (vs 5h antes)\n- ROI: 300% em 2 meses\n\nQuer uma call pra ver se faz sentido pro seu caso?"
    }
  },
  {
    "day": 14,
    "time": "09:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "💰 Oferta Especial - Só até sexta!\n\nUpgrade Starter → Pro:\n- 30% OFF primeiro mês\n- + Setup personalizado grátis (R$500)\n- + 1h de consultoria (R$300)\n\nTotal: R$800 de bônus\n\nManda \"QUERO\" se tiver interesse!"
    }
  },
  {
    "day": 21,
    "time": "15:00:00",
    "action_type": "send_message",
    "action_config": {
      "message": "Beleza, sem pressão! 😊\n\nMas fica a oferta: quando você quiser fazer upgrade, é só me chamar.\n\nO desconto de 30% é seu sempre que decidir. Fechado?"
    }
  },
  {
    "day": 30,
    "time": "23:59:59",
    "action_type": "trigger_function",
    "action_config": {
      "function_url": "/functions/v1/finalize-upsell-attempt",
      "payload": {
        "contact_id": "{{contact_id}}",
        "return_to_journey": "acompanhamento"
      }
    }
  }
]
```

**Ações do Agent Support**:
- Se cliente demonstrar interesse: Transferir para vendedor humano
- Se cliente recusar: Voltar para Jornada de Acompanhamento
- Se cliente não responder: Voltar para Jornada de Acompanhamento após 30 dias

---

## 👥 Configuração dos Agents

### Agent Qualifier

**Responsabilidades**:
- Qualificar leads (Jornada de Qualificação)
- Converter leads (Jornada de Conversão)

**Prompt** (system message resumido):
```
Você é Ana, consultora de automação do Exodus.

MISSÃO: Qualificar leads e convertê-los em clientes.

PROCESSO DE QUALIFICAÇÃO:
1. Perguntar sobre o negócio (tipo, tamanho, volume de mensagens)
2. Identificar a principal dor/problema
3. Avaliar urgência (quando precisa resolver?)
4. Verificar budget aproximado
5. Calcular fit score (0-10)

TOOLS DISPONÍVEIS:
- save_memory: Salvar dados da qualificação
- add_contact_tag: Marcar lead como "qualificado", "nurturing" ou "descartado"
- start_journey: Iniciar jornada apropriada (conversão ou nutrição)
- http_request: Agendar call no Calendly (se lead converter)

CRITÉRIOS DE QUALIFICAÇÃO:
- Fit score >= 7: Lead qualificado → Jornada de Conversão
- Fit score 4-6: Lead interessado → Jornada de Nutrição
- Fit score < 4: Não fit → end_session

TOM: Consultivo, amigável, curioso. Faça perguntas abertas. Não seja vendedor.
```

**Tools habilitadas**:
```json
{
  "enabled_tools": [
    "save_memory",
    "add_contact_tag",
    "start_journey",
    "http_request",
    "end_session"
  ]
}
```

**Configuração LLM**:
```json
{
  "provider": "groq",
  "model": "llama-3.1-70b-versatile",
  "temperature": 0.7,
  "max_tokens": 2048
}
```

---

### Agent Support

**Responsabilidades**:
- Onboarding de clientes (Jornada de Onboarding)
- Acompanhamento mensal (Jornada de Acompanhamento)
- Retenção de clientes em risco (Jornada de Retenção)
- Identificar oportunidades de upsell (Jornada de Upsell)

**Prompt** (system message resumido):
```
Você é Lucas, especialista em sucesso do cliente do Exodus.

MISSÃO: Garantir que clientes tenham sucesso e continuem usando o produto.

RESPONSABILIDADES:
1. ONBOARDING: Guiar cliente nos primeiros 30 dias
2. ACOMPANHAMENTO: Check-ins mensais, monitorar saúde do cliente
3. RETENÇÃO: Identificar sinais de churn e intervir
4. UPSELL: Identificar oportunidades de expansão

TOOLS DISPONÍVEIS:
- save_memory: Salvar feedback, check-ins, notas
- add_contact_tag: Marcar status do cliente ("ativo", "em-risco", "churned")
- get_contact_context: Ver histórico completo do cliente
- transfer_to_human: Escalar para humano quando necessário
- end_session: Encerrar conversa quando apropriado

SINAIS DE CHURN (ATENÇÃO!):
- Cliente não responde 2+ check-ins consecutivos
- Cliente reclama de dificuldade/complexidade
- Cliente menciona "não estou usando", "sem tempo"
- Baixo engajamento (sem agents/jornadas criadas)

SINAIS DE UPSELL (OPORTUNIDADE!):
- Cliente criou 3+ agents (limite do plano Starter)
- Cliente pergunta sobre features avançadas
- Cliente menciona crescimento do negócio
- Cliente elogia o produto e resultados

TOM: Empático, proativo, orientado a soluções. Você está do lado do cliente.
```

**Tools habilitadas**:
```json
{
  "enabled_tools": [
    "save_memory",
    "add_contact_tag",
    "get_contact_context",
    "transfer_to_human",
    "end_session"
  ]
}
```

**Configuração LLM**:
```json
{
  "provider": "groq",
  "model": "llama-3.1-70b-versatile",
  "temperature": 0.7,
  "max_tokens": 2048
}
```

---

## 🎯 Captura de Leads (Entry Point)

### Estratégia de Tráfego

**Fontes** (conforme marketing.md):
1. **LinkedIn** (PRIORIDADE #1)
   - Posts 3-5x/semana sobre automação, casos de uso, behind-the-scenes
   - CTA: "Manda 'DEMO' no WhatsApp: +55 XX XXXXX-XXXX"

2. **Substack** (newsletter semanal)
   - Artigos sobre automação de WhatsApp, jornadas, produtividade
   - CTA no final: Link para WhatsApp com mensagem pré-preenchida "DEMO"

3. **YouTube** (futuro)
   - Tutoriais, cases, webinars
   - Link na descrição

### Fluxo de Captura

```
Post LinkedIn/Substack
        ↓
CTA: "Manda 'DEMO' no WhatsApp"
        ↓
Lead clica link → WhatsApp abre com "DEMO" pré-escrito
        ↓
Lead envia mensagem
        ↓
Sistema detecta mensagem "DEMO"
        ↓
Agent Qualifier é ativado (trigger_keyword: ["demo"])
        ↓
Jornada de Qualificação inicia
```

### Página de Captura (Opcional - Baixa Prioridade)

**Opções**:
1. **Loom** - Vídeo explicativo + CTA para WhatsApp
2. **Notion** - Página pública com informações + CTA
3. **Carrd/Typedream** - Landing page simples

**Elementos da página**:
- Título: "Automatize seu WhatsApp em 15 minutos"
- Vídeo: Demo de 2-3min mostrando o produto
- Benefícios: 3-4 bullet points
- CTA principal: Botão "Falar com Consultor no WhatsApp"
- CTA secundário: "Ver Casos de Uso"

**Prioridade**: BAIXA - Não é crítico para MVP. Começar com CTAs diretos nos posts.

---

## 📊 Métricas de Sucesso

### Métricas do Funil (alinhadas com marketing.md)

| Etapa | Métrica | Meta MVP (30 dias) | Como Medir |
|-------|---------|-------------------|------------|
| **Tráfego** | Cliques no CTA | 50-100 | UTM tracking ou contagem manual |
| **Qualificação** | Leads que enviaram "DEMO" | 30-50 | `SELECT COUNT(*) FROM sessions WHERE agent_id = 'qualifier'` |
| **Conversão** | Leads qualificados (fit >= 7) | 10-20 | `SELECT COUNT(*) FROM contact_memory WHERE key = 'fit_score' AND (value::text)::int >= 7` |
| **Demo Agendada** | Calls marcadas | 5-10 | Tags `demo-agendada` |
| **Clientes** | Conversões | 3-5 | Clientes na Jornada de Onboarding |
| **Retenção** | Clientes ativos após 30 dias | 80%+ | Clientes que completaram Onboarding |

### Métricas de Qualidade

| Métrica | Como Medir | Meta |
|---------|------------|------|
| **Tempo médio de resposta** | Logs do sistema | < 2s |
| **Taxa de conclusão de jornadas** | `SELECT COUNT(*) FROM contact_journeys WHERE status = 'completed'` | 70%+ |
| **NPS (feedback clientes)** | Pesquisa no dia 30 do Onboarding | 8+ |
| **Churn** | Clientes que cancelaram após Onboarding | < 20% |

### Dashboards (Futuro - Não Crítico MVP)

1. **Dashboard de Qualificação**
   - Leads por dia
   - Fit score distribution
   - Taxa de conversão Qualificação → Conversão

2. **Dashboard de Jornadas**
   - Jornadas ativas por tipo
   - Taxa de conclusão por jornada
   - Drop-off points (onde leads saem)

3. **Dashboard de Saúde de Clientes**
   - Clientes por status (Onboarding, Ativo, Em Risco)
   - Engajamento score
   - Churn risk alerts

---

## 🛠️ Implementação: Passo a Passo (8 dias)

### Fase 1: Estruturar Jornadas no Banco (Dias 1-3)

**Objetivo**: Criar as 7 jornadas na tabela `agent_journeys` e `agent_journey_steps`

**Método**: MCP supabase-exodus

**Checklist Dia 1**:
- [ ] Criar Jornada de Qualificação (apenas estrutura, Agent faz o trabalho)
- [ ] Criar Jornada de Conversão (7 steps)
- [ ] Criar Jornada de Nutrição (6 steps)
- [ ] Testar inserção de 1 jornada via MCP

**Checklist Dia 2**:
- [ ] Criar Jornada de Onboarding (8 steps)
- [ ] Criar Jornada de Acompanhamento (3 steps cíclicos)
- [ ] Validar steps com `SELECT * FROM agent_journey_steps WHERE journey_id = '...'`

**Checklist Dia 3**:
- [ ] Criar Jornada de Retenção (5 steps)
- [ ] Criar Jornada de Upsell (6 steps)
- [ ] Revisar todas as jornadas
- [ ] Validar JSONs dos `action_config`

**Comandos MCP de exemplo**:

```sql
-- Criar Jornada de Conversão
INSERT INTO agent_journeys (
  id,
  business_id,
  agent_id,
  name,
  description,
  trigger_type,
  status
) VALUES (
  gen_random_uuid(),
  '<business-id>',
  '<agent-qualifier-id>',
  'Jornada de Conversão',
  'Converte leads qualificados em clientes através de demo/call',
  'manual', -- start_journey tool
  'active'
) RETURNING id;

-- Criar Steps da Jornada de Conversão
INSERT INTO agent_journey_steps (journey_id, day, time, action_type, action_config, status)
VALUES
  ('<journey-id>', 0, '00:00:00', 'send_message', '{"message": "Perfeito! Pelo que você me contou..."}', 'active'),
  ('<journey-id>', 1, '10:00:00', 'send_message', '{"message": "Oi! Vi que ainda não marcamos..."}', 'active'),
  -- ... demais steps
;
```

---

### Fase 2: Ajustar Agents (Dias 4-5)

**Objetivo**: Atualizar prompts e tools dos agents Qualifier e Support

**Método**: SQL direto via MCP ou atualização manual na tabela `prompts`

**Checklist Dia 4**:
- [ ] Escrever system prompt completo do Agent Qualifier
- [ ] Configurar `enabled_tools` do Qualifier: `["save_memory", "add_contact_tag", "start_journey", "http_request", "end_session"]`
- [ ] Atualizar registro do Qualifier na tabela `prompts` (ou criar se não existir)
- [ ] Testar Qualifier com mensagem "DEMO" simulada

**Checklist Dia 5**:
- [ ] Escrever system prompt completo do Agent Support
- [ ] Configurar `enabled_tools` do Support: `["save_memory", "add_contact_tag", "get_contact_context", "transfer_to_human", "end_session"]`
- [ ] Atualizar registro do Support na tabela `prompts`
- [ ] Testar Support com simulação de cliente em Onboarding

**Comandos SQL de exemplo**:

```sql
-- Verificar se Qualifier tem prompt configurado
SELECT * FROM prompts
WHERE agent_id = (SELECT id FROM agents WHERE name = 'Exodus Qualifier')
AND is_active = true;

-- Se não tiver, criar:
INSERT INTO prompts (
  business_id,
  agent_id,
  name,
  type,
  content,
  provider,
  model,
  temperature,
  enabled_tools,
  version,
  is_active,
  status
)
SELECT
  a.business_id,
  a.id,
  'Exodus Qualifier - System Prompt',
  'system',
  'Você é Ana, consultora de automação do Exodus...[PROMPT COMPLETO]',
  'groq',
  'llama-3.1-70b-versatile',
  0.7,
  ARRAY['save_memory', 'add_contact_tag', 'start_journey', 'http_request', 'end_session'],
  1,
  true,
  'active'
FROM agents a
WHERE a.name = 'Exodus Qualifier';
```

---

### Fase 3: Testar Fluxo Completo (Dias 6-7)

**Objetivo**: Validar que jornadas funcionam end-to-end

**Método**: Testes manuais com WhatsApp real

**Checklist Dia 6**:
- [ ] **Teste 1: Qualificação → Conversão**
  - Enviar "DEMO" no WhatsApp
  - Agent Qualifier deve responder
  - Simular conversa de qualificação (fit score alto)
  - Verificar se `save_memory` foi chamado
  - Verificar se `add_contact_tag("lead-qualificado")` foi chamado
  - Verificar se `start_journey("conversao")` foi chamado
  - Confirmar que Jornada de Conversão foi iniciada: `SELECT * FROM contact_journeys WHERE journey_id = '<conversao-id>'`

- [ ] **Teste 2: Verificar Scheduled Actions**
  - Confirmar que scheduled_actions foram criadas: `SELECT * FROM scheduled_actions WHERE contact_id = '<test-contact-id>' ORDER BY scheduled_for`
  - Verificar horários (day 0, day 1, day 3, day 5, day 7)

**Checklist Dia 7**:
- [ ] **Teste 3: Qualificação → Nutrição**
  - Novo lead, qualificação com fit score médio
  - Verificar se entra em Jornada de Nutrição

- [ ] **Teste 4: Onboarding (simulado)**
  - Manualmente inserir contato na Jornada de Onboarding
  - Verificar se mensagens estão sendo agendadas corretamente

- [ ] **Teste 5: Cron Jobs**
  - Verificar logs de `activate-scheduled-journeys` e `process-scheduled-actions`
  - Confirmar que mensagens agendadas estão sendo enviadas

- [ ] **Teste 6: Agent Support em Jornada**
  - Simular resposta de cliente durante Jornada de Onboarding
  - Agent Support deve responder contextualmente
  - Verificar se `get_contact_context` está funcionando

---

### Fase 4: Landing/Captura + Deploy (Dia 8)

**Objetivo**: Criar mecanismo de captura de leads e colocar no ar

**Checklist Dia 8**:

- [ ] **Captura de Leads** (escolher 1 opção):
  - **Opção A (Rápida)**: Apenas posts no LinkedIn/Substack com CTA direto "Manda 'DEMO' no WhatsApp: +55 XX XXXXX-XXXX"
  - **Opção B (Média)**: Página Notion pública com vídeo Loom + CTA
  - **Opção C (Completa)**: Landing Carrd/Typedream com formulário → Redirect WhatsApp

- [ ] **Configurar Trigger Keyword**
  - Verificar se Agent Qualifier tem trigger_keyword "DEMO": `SELECT trigger_keywords FROM agent_integrations WHERE agent_id = '<qualifier-id>'`
  - Se não tiver, adicionar: `UPDATE agent_integrations SET trigger_keywords = ARRAY['demo'] WHERE agent_id = '<qualifier-id>'`

- [ ] **Preparar Conteúdo Inicial**
  - Escrever 3-5 posts LinkedIn pré-agendados (Buffer/Hootsuite)
  - Escrever 1 artigo Substack de lançamento

- [ ] **Go Live!**
  - Publicar primeiro post no LinkedIn com CTA
  - Publicar artigo Substack
  - Monitorar WhatsApp para primeiras mensagens "DEMO"

- [ ] **Monitoramento**
  - Configurar alertas (email/Slack) para novas mensagens
  - Dashboard simples (pode ser planilha Google Sheets) para tracking

---

## 🔧 Ferramentas e Comandos MCP

### Comandos Úteis para Implementação

**Listar jornadas existentes**:
```sql
SELECT
  j.id,
  j.name,
  j.description,
  a.name as agent_name,
  j.status,
  (SELECT COUNT(*) FROM agent_journey_steps WHERE journey_id = j.id) as steps_count
FROM agent_journeys j
JOIN agents a ON a.id = j.agent_id
ORDER BY j.created_at DESC;
```

**Ver steps de uma jornada**:
```sql
SELECT
  step_id,
  day,
  time,
  action_type,
  action_config,
  status
FROM agent_journey_steps
WHERE journey_id = '<journey-id>'
ORDER BY day, time;
```

**Ver jornadas ativas de um contato**:
```sql
SELECT
  cj.id,
  j.name as journey_name,
  cj.status,
  cj.started_at,
  cj.scheduled_start_date,
  (SELECT COUNT(*) FROM scheduled_actions WHERE contact_id = cj.contact_id AND journey_id = cj.journey_id AND status = 'pending') as pending_actions
FROM contact_journeys cj
JOIN agent_journeys j ON j.id = cj.journey_id
WHERE cj.contact_id = '<contact-id>'
ORDER BY cj.started_at DESC;
```

**Ver scheduled actions pendentes**:
```sql
SELECT
  sa.id,
  c.name as contact_name,
  j.name as journey_name,
  sa.action_type,
  sa.scheduled_for,
  sa.status
FROM scheduled_actions sa
JOIN contacts c ON c.id = sa.contact_id
JOIN agent_journeys j ON j.id = sa.journey_id
WHERE sa.status = 'pending'
ORDER BY sa.scheduled_for ASC
LIMIT 20;
```

**Iniciar jornada manualmente** (para testes):
```sql
-- Via Edge Function (recomendado)
-- Fazer POST para /functions/v1/start-journey

-- Via SQL direto (apenas para debug)
INSERT INTO contact_journeys (contact_id, agent_id, journey_id, status, started_at)
VALUES ('<contact-id>', '<agent-id>', '<journey-id>', 'active', NOW());
```

**Ver dados de qualificação salvos**:
```sql
SELECT
  cm.id,
  c.name as contact_name,
  cm.key,
  cm.value,
  cm.created_at
FROM contact_memory cm
JOIN contacts c ON c.id = cm.contact_id
WHERE cm.key IN ('tipo_negocio', 'principal_dor', 'fit_score', 'qualification_notes')
ORDER BY cm.created_at DESC;
```

---

## 🎓 Aprendizados Esperados

### O Que Vamos Validar com o Piloto

1. **Journey System funciona?**
   - Mensagens são enviadas nos horários corretos?
   - Transições entre jornadas funcionam?
   - Scheduled actions são processadas corretamente?

2. **Agents respondem bem?**
   - Qualifier qualifica leads adequadamente?
   - Support oferece suporte proativo?
   - Tools são chamadas nos momentos certos?

3. **Funil converte?**
   - Quantos leads enviam "DEMO"?
   - Quantos são qualificados?
   - Quantos agendam demo?
   - Quantos viram clientes?

4. **Onde estão os gargalos?**
   - Etapa com maior drop-off?
   - Mensagens que não convertem?
   - Jornadas muito longas/curtas?

5. **Experiência do lead**
   - Conversas parecem naturais?
   - Jornadas são úteis ou spam?
   - Clientes completam onboarding?

### Melhorias Pós-MVP

Com base nos aprendizados:

1. **Otimização de Mensagens**
   - A/B test de copy
   - Ajustar tom/linguagem
   - Reduzir/aumentar frequência

2. **Refinamento de Jornadas**
   - Adicionar/remover steps
   - Mudar timings
   - Criar variações (ex: Nutrição Curta vs Longa)

3. **Expansão de Tools**
   - CRM integration (HubSpot/Pipedrive)
   - Payment integration (Stripe/Hotmart)
   - Calendar integration (Calendly API)

4. **Analytics**
   - Dashboard real-time
   - Alertas automáticos
   - Predictive churn model

---

## 📝 Próximas Ações (Ordem de Execução)

1. ✅ **Criar este documento** (`pilot.md`) - CONCLUÍDO

2. ⏭️ **Dia 1: Criar primeiras jornadas**
   - Usar MCP supabase-exodus para INSERT em `agent_journeys` e `agent_journey_steps`
   - Começar por Qualificação, Conversão e Nutrição (mais críticas)

3. ⏭️ **Dia 2-3: Completar jornadas**
   - Onboarding, Acompanhamento, Retenção, Upsell

4. ⏭️ **Dia 4-5: Ajustar agents**
   - Escrever prompts completos
   - Configurar tools
   - Testar isoladamente

5. ⏭️ **Dia 6-7: Testes end-to-end**
   - Simular fluxo completo
   - Corrigir bugs
   - Validar timings

6. ⏭️ **Dia 8: Go Live**
   - Publicar primeiro conteúdo
   - Monitorar primeiros leads
   - Iterar rapidamente

---

**Data**: 2025-11-11
**Deadline MVP**: 2025-11-15 (4 dias de buffer)
**Autor**: Claude Code
**Status**: PRONTO PARA EXECUÇÃO
**Próximo passo**: Criar primeira jornada via MCP 🚀
