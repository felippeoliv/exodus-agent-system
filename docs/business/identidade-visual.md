# Identidade Visual - Exodus Agent System

**Versão:** 1.0
**Data:** 07/01/2025
**Baseado em:** HTMLs de Treinamento (arquitetura, claude-code, github-team)

---

## 🎨 Paleta de Cores

### Backgrounds

- `#000000` - Preto puro (background principal)
- `#0a0a0a` - Preto mais claro (boxes/containers)
- `#111111` - Preto quase puro (code blocks)
- `#1a1a1a` - Cinza escuríssimo (headers de tabelas)

### Texto

- `#ffffff` - Branco (títulos e destaques)
- `#e0e0e0` - Branco suave (corpo de texto)
- `#cccccc` - Cinza claro (H3)
- `#aaaaaa` - Cinza médio (subtítulos)
- `#888888` - Cinza (metadados)
- `#666666` - Cinza escuro (desabilitado)

### Bordas

- `#333333` - Cinza escuro (bordas de boxes)

### Cores Semânticas

- `#00ff00` - Verde neon (sucesso/positivo)
- `#ffaa00` - Laranja (warning/atenção)
- `#ff4444` - Vermelho (erro/problema)

### Regras de Aplicação

- **Sem gradientes coloridos** - apenas preto, branco e cores semânticas
- Usar cores semânticas apenas para feedback de estado
- Manter alto contraste para legibilidade

---

## 📝 Tipografia

### Fonte Principal

**Montserrat** (Google Fonts)

- Light (300) - corpo de texto
- Regular (400) - texto normal
- Bold (700) - títulos e destaques

### Escala de Tamanhos

- **H1:** `4rem` (64px) - Títulos principais
- **H2:** `3rem` (48px) - Títulos de seção
- **H3:** `2rem` (32px) - Subtítulos
- **Corpo:** `1.3rem` (20.8px) - Parágrafos e listas
- **Subtítulo:** `1.8rem` (28.8px) - Descrições
- **Code:** `1.1rem` (17.6px) - Blocos de código

### Estilo de Títulos

**H1:**

- Borda esquerda branca de `8px`
- Padding esquerdo de `30px`
- Line-height: `1.2`

**H2:**

- Borda esquerda branca de `6px`
- Padding esquerdo de `20px`
- Line-height: `1.2`

### Fonte de Código

`Courier New, monospace`

---

## 🔲 Elementos Visuais

### Bullets de Listas

- Caractere: `▸` (triângulo branco)
- Estilo: Bold
- Cor: `#ffffff`

### Emojis Semânticos

**Estados:**

- ✓ (sucesso) - cor `#00ff00`
- ✗ (erro) - cor `#ff4444`
- ⚠ (warning) - cor `#ffaa00`

**Contextuais:**

- 🚀 (lançamento/deploy)
- 💡 (ideias/insights)
- ⚡ (performance/velocidade)
- 🧠 (inteligência/contexto)
- 🔍 (busca/análise)
- 🎯 (objetivo/meta)
- 🤝 (colaboração)
- 📚 (documentação)

### Boxes/Containers

```css
background: #0a0a0a;
border: 2px solid #333333;
padding: 25px; /* ou 30px para boxes maiores */
border-radius: 0; /* sem bordas arredondadas */
```

### Highlight Boxes (Destaque Lateral)

```css
background: #0a0a0a;
border-left: 4px solid [cor-semantica];
padding: 20px 30px;
```

**Cores por contexto:**

- Verde `#00ff00` = sucesso/confirmação
- Laranja `#ffaa00` = warning/atenção
- Vermelho `#ff4444` = erro/problema

### Code Blocks

```css
background: #111111;
border: 2px solid #333333;
padding: 20px;
font-family: 'Courier New', monospace;
font-size: 1.1rem;
line-height: 1.6;
overflow-x: auto;
color: #e0e0e0;
```

### Botões de Navegação

**Estado Padrão:**

```css
background: #ffffff;
color: #000000;
padding: 15px 40px;
font-family: 'Montserrat', sans-serif;
font-weight: 700;
font-size: 1rem;
border: none;
cursor: pointer;
```

**Estado Hover:**

```css
background: #cccccc;
```

**Estado Disabled:**

```css
background: #333333;
color: #666666;
cursor: not-allowed;
```

---

## 🎬 Animações

### FadeIn

```css
@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateX(20px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

/* Aplicação */
animation: fadeIn 0.5s ease-in-out;
```

### Transições

- Duration padrão: `0.5s`
- Timing function: `ease-in-out`
- Evitar transições muito rápidas (<0.2s) ou lentas (>1s)

---

## 📐 Layout e Espaçamento

### Grid e Containers

- **Max-width conteúdo:** `1200px`
- **Padding lateral:** `40px` (desktop) / `20px` (mobile)
- **Gap entre elementos:** `30px` (padrão)

### Espaçamento Vertical

- **Entre seções:** `60px`
- **Entre elementos relacionados:** `20px`
- **Entre parágrafos:** `15px`

### Responsividade

```css
/* Mobile */
@media (max-width: 768px) {
  h1 {
    font-size: 2.5rem;
  }
  h2 {
    font-size: 2rem;
  }
  h3 {
    font-size: 1.5rem;
  }
  body {
    font-size: 1.1rem;
  }
}
```

---

## 📚 Referências Visuais

### Arquivos de Treinamento

Para ver a identidade visual em ação, consulte:

1. `supersdr-v2/docs/training/arquitetura-training-presentation.html`
2. `supersdr-v2/docs/training/claude-code-training-presentation.html`
3. `supersdr-v2/docs/training/github-team-training-presentation.html`

**Dica:** Abra qualquer um desses arquivos no navegador para ter referência visual exata ao aplicar a identidade.

---

## ✅ Checklist de Aplicação

Ao criar novos materiais, verifique:

- [ ] Paleta de cores respeitada (sem cores fora da identidade)
- [ ] Tipografia Montserrat aplicada corretamente
- [ ] Tamanhos de fonte seguem a escala definida
- [ ] Títulos com borda lateral branca
- [ ] Elementos visuais (bullets, emojis) consistentes
- [ ] Code blocks com background e fonte corretos
- [ ] Boxes e containers com bordas `#333333`
- [ ] Cores semânticas usadas apenas para estados
- [ ] Alto contraste mantido (WCAG AA no mínimo)
- [ ] Espaçamento e padding padronizados
- [ ] Animações suaves (0.5s ease-in-out)
- [ ] Sem gradientes coloridos
- [ ] Minimalismo e legibilidade priorizados

---

## 🎯 Filosofia da Identidade

### Princípios

1. **Minimalismo** - Apenas o essencial
2. **Legibilidade** - Alto contraste sempre
3. **Consistência** - Mesmos padrões em todos os materiais
4. **Profissionalismo** - Sério mas acessível
5. **Técnico** - Código e terminal como inspiração

### O que Evitar

- ❌ Gradientes coloridos complexos
- ❌ Múltiplas fontes diferentes
- ❌ Cores fora da paleta definida
- ❌ Bordas arredondadas excessivas
- ❌ Animações muito longas (>1s)
- ❌ Baixo contraste
- ❌ Overuse de emojis

### O que Priorizar

- ✅ Preto e branco como base
- ✅ Cores semânticas para feedback
- ✅ Espaçamento generoso
- ✅ Tipografia clara e hierárquica
- ✅ Elementos com propósito
- ✅ Código bem formatado
- ✅ Consistência visual

---

**Mantido por:** [Seu Nome]
**Última atualização:** 07/01/2025
**Versão:** 1.0
