# Pitch Deck - Exodus Agent System

**Formato:** 1920x1080px (16:9)
**Identidade Visual:** Ver `identidade-visual.md`
**Data:** 07/01/2025
**Versão:** Early Stage v1.0 - Motor de Relacionamento

---

## 🎯 ESTRUTURA DO PITCH (Ordem de Impacto)

1. O QUE FAZEMOS (Hook - Motor de Relacionamento)
2. PROBLEMA REAL (Jornada interrompida)
3. INSIGHT (Low-code não escala)
4. SOLUÇÃO (Como funciona)
5. TIME (Quem está construindo)
6. TRAÇÃO (O que já aconteceu)
7. MERCADO (Oportunidade)
8. PEDIDO (O que precisamos)

---

## 📄 SLIDE 1: O QUE FAZEMOS

### Layout

- Fundo: `#000000`
- Título com borda branca esquerda (8px)
- Centralizado verticalmente

### Conteúdo

**Título Principal (H1, Bold, Branco, Borda Esquerda):**

```
Exodus Agent System
```

**Subtítulo (1.8rem, #aaaaaa):**

```
Motor de Relacionamento com IA
```

---

**Duas frases simples (2rem, #ffffff):**

```
Acompanhamos a jornada completa do cliente com sua empresa.
Do primeiro contato até renovação.

Qualificação → Onboarding → Engajamento → Ofertas → Retenção
```

---

**Box Conceitual (#0a0a0a, borda #333333):**

```
💡 O MOTOR DE RELACIONAMENTO:

Não é só um chatbot que responde dúvidas.
É um sistema que acompanha cada etapa:

▸ Qualifica leads antes da venda
▸ Faz onboarding de quem comprou
▸ Engaja clientes inativos
▸ Oferece upsells no momento certo
▸ Reduz churn com acompanhamento ativo

Resultado: Clientes usam mais, compram mais, cancelam menos.
```

---

**Rodapé (1.3rem, #888888):**

```
Pitch Early Stage | Janeiro 2025
```

---

## 📄 SLIDE 2: PROBLEMA REAL

### Layout

- Fundo: `#000000`
- Split screen conceitual (60% problema, 40% padrão)

### Conteúdo

**Título (H2, Borda branca):**

```
🔍 O Problema: A Jornada Interrompida
```

---

**Coluna Esquerda - O Desperdício (highlight box #ff4444):**

```
⚠️ O QUE ACONTECE HOJE:

ANTES DA VENDA:
▸ Leads se perdem na qualificação
▸ 90% nunca viram clientes

DEPOIS DA VENDA:
▸ Cliente compra e... some
▸ Não usa o produto direito
▸ Cancela em 3-6 meses
▸ Zero cross-sell/upsell

O problema não é só converter.
É fazer o cliente ficar e crescer.
```

---

**Coluna Direita - Onde Acontece:**

```
MERCADOS AFETADOS:

• Previdência privada
  (onboarding complexo, churn alto)

• Mentorias digitais
  (engajamento crítico, abandono comum)

• Escritórios de advocacia
  (qualificação + acompanhamento de processos)

• Recrutamento (Walljobs)
  (coleta de dados + follow-up de estagiários)

• Academias, escolas, consultorias...
```

---

**Box de Destaque (fundo #111111):**

```
🎯 O PADRÃO:

Todo negócio que precisa acompanhar
a jornada do cliente no WhatsApp.

Não só vender. Fazer usar. Fazer renovar.
```

---

## 📄 SLIDE 3: INSIGHT

### Layout

- Fundo: `#000000`
- Duas colunas: "Solução óbvia" vs "O que descobri"

### Conteúdo

**Título (H2, Borda branca):**

```
💡 O Insight: Low-Code Não Escala
```

---

**Coluna Esquerda - O Senso Comum (highlight box #ffaa00):**

```
⚠️ SOLUÇÃO ÓBVIA:

"Vamos usar N8n para automatizar!"

Parece perfeito:
▸ Visual e intuitivo
▸ Conecta APIs facilmente
▸ Sem código

MAS...
```

---

**Coluna Direita - A Realidade (highlight box #00ff00):**

```
✓ O QUE DESCOBRI:

Para agentes de IA complexos:

❌ N8n executa bloco por bloco
   (lento para 1000+ conversas simultâneas)

❌ Logs limitados
   (impossível debugar falhas em produção)

❌ Sem controle fino de memória
   (agente "esquece" contexto crítico)

❌ Jornadas complexas ficam inviáveis
   (muitos blocos = impossível manter)

✓ Código direto no Supabase Edge Functions:
   5x mais rápido, logs completos, controle total
```

---

**Box de Destaque (fundo #111111, texto #00ff00):**

```
🎯 INSIGHT CENTRAL:

Low-code é ótimo para prototipar.
Mas para Motor de Relacionamento em produção?
Você precisa de código.

(E de uma arquitetura que foi pensada para isso)
```

---

## 📄 SLIDE 4: SOLUÇÃO

### Layout

- Fundo: `#000000`
- Diagrama central + features laterais

### Conteúdo

**Título (H2, Borda branca):**

```
🚀 Como Exodus Funciona
```

---

**Diagrama Central (ASCII art, fonte mono, #e0e0e0):**

```
WhatsApp → Evolution API
     ↓
[Exodus Core]
├── Memória Persistente (Supabase)
├── Agente IA (Claude + MCP)
├── Motor de Jornadas
└── Actions (Email, Calendar, CRM...)
     ↓
5 Jornadas Automatizadas
```

---

**Grid 3 colunas - As 5 Jornadas:**

**Coluna 1:**

```
1️⃣ QUALIFICAÇÃO
   Lead entra → Agente qualifica
   → Só passa leads prontos

2️⃣ ONBOARDING
   Cliente comprou → Agente ensina
   → Garante que use o produto
```

**Coluna 2:**

```
3️⃣ ENGAJAMENTO
   Cliente sumiu → Agente reativa
   → Recupera antes de cancelar

4️⃣ OFERTAS
   Momento certo → Agente oferta
   → Upsell/cross-sell contextual
```

**Coluna 3:**

```
5️⃣ RENOVAÇÃO
   Fim do período → Agente antecipa
   → Reduz churn, aumenta LTV
```

---

**Features Técnicas (bullets, 1.3rem):**

```
🧠 Claude Code + MCP
   IA com acesso direto a ferramentas reais

📚 Memória Infinita
   Cada conversa vira contexto permanente

⚡ Edge Functions
   Execução rápida e escalável

🔍 Logs Completos
   Debug de qualquer interação
```

---

**Highlight Box (borda #00ff00):**

```
✓ O Diferencial:

Não é chatbot. Não é automação simples.
É Motor de Relacionamento completo.

O agente sabe onde o cliente está na jornada
e age de acordo.
```

---

## 📄 SLIDE 5: TIME

### Layout

- Fundo: `#000000`
- Foto + bio à esquerda, experiência à direita

### Conteúdo

**Título (H2, Borda branca):**

```
👤 Quem Está Construindo
```

---

**Nome + Posição (2.5rem, bold, #ffffff):**

```
Felippe Oliveira
Founder & Solo Developer
```

---

**Bio Rápida (1.5rem, #e0e0e0):**

```
▸ Bolsista Santander X Award (2024)
  Núcleo de Empreendedorismo da USP

▸ Último semestre da faculdade → trancado
  Para focar 100% no produto

▸ 1 ano mergulhado em IA + automação
  (N8n, Claude Code, MCP, Supabase)
```

---

**Experiência Direta (highlight box #0a0a0a):**

```
🛠️ EXPERIÊNCIA DE CAMPO:

Implementei Motores de Relacionamento para:

• Previdência privada
  (onboarding de novos clientes)

• Mentorias digitais
  (engajamento e redução de churn)

• Escritório de advocacia
  (qualificação + acompanhamento)

• Walljobs (em negociação)
  (contato com estagiários no processo de contratação)

Todos começaram em N8n.
Todos migraram para minha arquitetura.

Por quê? Porque vi na prática onde low-code falha.
```

---

**Highlight Box (borda #00ff00):**

```
✓ Vantagem de Solo Founder:

Cada linha de código foi escrita por quem sentiu a dor.
Zero camadas entre problema → solução.
```

---

## 📄 SLIDE 6: TRAÇÃO

### Layout

- Fundo: `#000000`
- Timeline horizontal + dados laterais

### Conteúdo

**Título (H2, Borda branca):**

```
📈 Nossa Jornada (2024-2025)
```

---

**Timeline Horizontal:**

```
Jan/2024
🎓 Bolsa Santander
   Núcleo USP
   Foco: Treinadores + Alunos

↓

Mar-Jun/2024
🔄 Primeiros Clientes
   Implementação de agentes
   (previdência, mentorias, advocacia)

↓

Ago/2024
💡 Pivot Crítico
   De "treinadores + alunos"
   Para "Motor de Relacionamento universal"

↓

Nov/2024
⚡ Migração para Código
   Limites do N8n ficam óbvios
   Construção da arquitetura própria

↓

Jan/2025
🚀 Exodus Agent System
   Motor completo
   Pronto para escalar
```

---

**Box de Métricas Atuais (highlight #0a0a0a):**

```
📊 ONDE ESTAMOS HOJE:

▸ 3 clientes ativos (white label)
▸ ~500 conversas/semana processadas
▸ Arquitetura estável em produção
▸ MRR inicial: R$ 3.500

▸ Todos os clientes estão migrando
  de N8n → Exodus (validação do insight)

▸ Em negociação: Walljobs
  (contratação de estagiários)
```

---

**Highlight Box (borda #00ff00):**

```
✓ Lição Aprendida:

Começamos resolvendo para treinadores.
Descobrimos que o problema é universal:

"Qualquer negócio que precisa acompanhar
a jornada completa do cliente no WhatsApp."

Do lead até a renovação.
```

---

## 📄 SLIDE 7: MERCADO

### Layout

- Fundo: `#000000`
- Dados de mercado + cálculo de oportunidade

### Conteúdo

**Título (H2, Borda branca):**

```
🌎 Tamanho da Oportunidade
```

---

**Posicionamento (1.8rem, #e0e0e0):**

```
Somos um FORNECEDOR de Motores de Relacionamento.

White label para empresas que precisam
acompanhar jornadas no WhatsApp.
```

---

**Mercados Validados (4 cards):**

**Card 1 - Imobiliárias:**

```
🏢 IMOBILIÁRIAS

Brasil: ~50.000 corretores ativos
Problema: Leads perdidos + sem pós-venda

Com Exodus:
▸ Qualificação automatizada
▸ Follow-up pós-venda
▸ Indicações ativas

Valor: R$ 300-600/mês por corretor
```

**Card 2 - Educação:**

```
📚 EDUCAÇÃO DIGITAL

Mentorias + cursos online
Problema: Churn altíssimo (60-70%)

Com Exodus:
▸ Onboarding estruturado
▸ Engajamento contínuo
▸ Redução de 30-40% no churn

Valor: R$ 500-1.500/mês por negócio
```

**Card 3 - Serviços Profissionais:**

```
⚖️ ADVOCACIA + CONSULTORIA

Problema: Qualificação manual + acompanhamento

Com Exodus:
▸ Triagem automática
▸ Updates de processos
▸ Retenção de clientes

Valor: R$ 400-1.000/mês por escritório
```

**Card 4 - Recrutamento:**

```
💼 RECRUTAMENTO

Exemplo: Walljobs (em negociação)
Problema: Coleta de dados + follow-up manual

Com Exodus:
▸ Contato automatizado com candidatos
▸ Coleta de dados otimizada
▸ Acompanhamento estruturado

Mercado: Centenas de plataformas de RH
```

---

**Conta Simples (highlight box #111111, texto #00ff00):**

```
🎯 CONTA DE PADARIA:

Imagine 1.000 empresas usando Exodus (white label):

▸ Ticket médio: R$ 500/mês por empresa
▸ MRR: R$ 500.000
▸ ARR: R$ 6.000.000

Isso é:
• Menos de 2% dos corretores do Brasil
• Menos de 1% das escolas/mentorias digitais
• Uma fração dos escritórios de advocacia

O mercado endereçável é MUITO maior.
```

---

**Box Final (borda #00ff00):**

```
✓ DIFERENCIAL:

Não competimos com N8n ou Make.
Somos a solução para quem JÁ descobriu
que low-code não resolve.

Nosso mercado são as primeiras 10.000 empresas
que vão sentir essa dor nos próximos 24 meses.
```

---

## 📄 SLIDE 8: O PEDIDO

### Layout

- Fundo: `#000000`
- Centralizado, call-to-action claro

### Conteúdo

**Título (H2, Borda branca):**

```
🤝 O Que Estamos Propondo
```

---

**Proposta Clara (2rem, #ffffff):**

```
Integração com seu projeto de agentes para corretores.
```

---

**O Que Isso Significa (1.5rem, #e0e0e0):**

```
CENÁRIO 1: Geração de Vídeos
↳ Exodus qualifica o lead
↳ Seu agente gera vídeo personalizado
↳ Exodus envia e acompanha resposta
↳ Corretor recebe lead quente + vídeo pronto

CENÁRIO 2: Prospecção Ativa
↳ Seu agente identifica oportunidades
↳ Exodus inicia conversa e qualifica
↳ Corretor recebe agendamento confirmado

CENÁRIO 3: Pós-Venda Completo
↳ Corretor fecha negócio
↳ Exodus assume jornada de relacionamento
↳ Follow-ups, indicações, cross-sell automáticos
↳ Retenção de longo prazo
```

---

**Por Que Faz Sentido (highlight box #0a0a0a):**

```
🎯 SINERGIA ÓBVIA:

Vocês → Criação de conteúdo inteligente (vídeos, copy)
Nós → Motor de Relacionamento escalável

Juntos → Solução completa end-to-end
         do lead frio até renovação/indicação
```

---

**O Que Precisamos (bullets, 1.5rem):**

```
✓ Testar integração com 1 corretor piloto
  (podemos usar um dos meus clientes)

✓ Definir stack técnica
  (APIs, webhooks, formato de dados)

✓ Validar produto conjunto
  (30-45 dias para MVP integrado)
```

---

**Highlight Box Final (borda #00ff00, grande):**

```
🚀 PRÓXIMO PASSO:

Reunião técnica de 1h para mapear:
  • Onde sua solução termina
  • Onde Exodus começa
  • Como ficaria o fluxo completo

Objetivo: Sair com roadmap de 30 dias.
```

---

**Rodapé (1.3rem, #888888, centralizado):**

```
Felippe Oliveira
[email] | [telefone] | [LinkedIn]

Exodus Agent System | Janeiro 2025
```

---

## 🎨 INSTRUÇÕES DE CRIAÇÃO

### Ferramentas Recomendadas

1. **Figma** (preferência) - Controle total, grátis, exporta fácil
2. **Google Slides** - Rápido, 16:9 nativo, compartilhável
3. **Pitch.com** - Feito para startups, templates prontos
4. **Canva** - Mais visual, bom para quem não é designer

### Aplicar Identidade Visual

**Todas as especificações estão em `identidade-visual.md`:**

- Cores EXATAS (hex codes)
- Tipografia (Montserrat + tamanhos)
- Elementos visuais (bullets, boxes, code blocks)
- Espaçamento e padding

### Slides Críticos (ordem de prioridade)

1. **SLIDE 1** - "Motor de Relacionamento" tem que ficar claro
2. **SLIDE 2** - Problema NÃO é só lead perdido, é jornada interrompida
3. **SLIDE 3** - O insight é seu diferencial, caprichem
4. **SLIDE 4** - As 5 jornadas devem ser evidentes
5. **SLIDE 8** - Call-to-action tem que ser óbvio

### Dicas de Apresentação

**Timing ideal: 8-10 minutos**

- Slide 1: 1min (Motor de Relacionamento = hook)
- Slide 2: 1.5min (problema completo, não só leads)
- Slide 3: 2min (insight é ouro, explore)
- Slide 4: 2min (as 5 jornadas são o core)
- Slide 5: 1min (credibilidade)
- Slide 6: 1min (validação)
- Slide 7: 1min (oportunidade)
- Slide 8: 1min (próximo passo claro)

**Tom da apresentação:**

- Técnico mas acessível
- Confiante mas humilde
- Dados + storytelling
- "Eu vi isso acontecer" > "Eu acho que"

### Checklist Antes de Apresentar

- [ ] "Motor de Relacionamento" está claro desde o slide 1
- [ ] As 5 jornadas estão evidentes (não só qualificação)
- [ ] Casos reais mencionados (previdência, mentorias, advocacia, Walljobs)
- [ ] Identidade visual 100% aplicada
- [ ] Todos os números conferidos
- [ ] Diagrama do Slide 4 é auto-explicativo
- [ ] Slide 8 tem call-to-action óbvio
- [ ] Contato no último slide
- [ ] Testado em tela 1920x1080
- [ ] PDF backup (caso apresentação online falhe)

---

**Criado em:** 07/01/2025
**Versão:** 1.0 - Motor de Relacionamento
**Próxima revisão:** Após feedback da primeira apresentação
