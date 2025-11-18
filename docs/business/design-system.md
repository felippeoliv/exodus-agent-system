# 📐 Design System - Exodus Platform

## 🎨 Paleta de Cores

### Cores Principais
```css
/* Background Principal */
--background: #111111 (HSL: 0 0% 8%)

/* Texto Principal */
--foreground: #FFFFFF (HSL: 0 0% 100%)

/* Cards e Superfícies */
--card: #1A1A1A (HSL: 0 0% 10%)
--card-foreground: #FFFFFF

/* Primária (Branco) */
--primary: #FFFFFF
--primary-foreground: #111111

/* Secundária e Muted */
--secondary: #403E43 (HSL: 240 5% 25%)
--muted: #403E43
--muted-foreground: #CCCCCC (HSL: 0 0% 80%)

/* Bordas e Inputs */
--border: #403E43 (HSL: 240 5% 25%)
--input: #403E43

/* Accent */
--accent: #FFFFFF
--accent-foreground: #111111
```

### Cores da Marca (exodus)
```css
--exodus-dark: #222222
--exodus-beige: #FFFFFF
--exodus-gray: #403E43
--exodus-light: #F1F1F1
--exodus-muted: #8A898C
```

## 🔤 Tipografia

### Fontes
```css
/* Fonte Principal */
font-family: 'Montserrat', sans-serif
Pesos disponíveis: 200, 300, 400, 500, 700

/* Fonte Mono (Código/Tech) */
font-family: 'Space Mono', 'JetBrains Mono', monospace
Pesos disponíveis: 400, 500, 700
```

### Hierarquia de Títulos
```css
h1, h2, h3, h4, h5, h6 {
  font-family: Montserrat;
  font-weight: 300 (light);
  letter-spacing: 0.1em (widest);
  color: #FFFFFF;
}

/* Hero Title */
h1: text-4xl md:text-7xl (2.25rem / 4.5rem)
font-weight: light (300)

/* Section Titles */
h2: text-3xl md:text-5xl
font-weight: light (300)

/* Card Titles */
h3: text-base md:text-xl
font-weight: light (300)
```

### Texto Corpo
```css
/* Parágrafo Principal */
font-size: text-lg md:text-xl (1.125rem / 1.25rem)
color: rgba(255, 255, 255, 0.8)
font-weight: light (300)

/* Texto Secundário */
font-size: text-xs md:text-base (0.75rem / 1rem)
color: #D1D5DB (gray-300)
font-weight: light (300)
```

### Espaçamento de Letras
```css
/* Global */
letter-spacing: 0.05em (wider)

/* Títulos */
letter-spacing: 0.1em (widest)

/* Botões */
letter-spacing: 0.05em (wider)
```

## 📦 Componentes

### Botões

#### CTA Button (Primary)
```css
.cta-button {
  padding: 0.75rem 2rem (md: 2rem);
  background: #FFFFFF;
  color: #111111;
  border-radius: 0.125rem (rounded-sm);
  letter-spacing: 0.05em;
  font-weight: 300 (light);
  transition: all 300ms;
}

.cta-button:hover {
  background: rgba(255, 255, 255, 0.9);
}
```

#### CTA Button Outline (Secondary)
```css
.cta-button-outline {
  padding: 0.75rem 2rem (md: 2rem);
  border: 1px solid #FFFFFF;
  color: #FFFFFF;
  background: transparent;
  border-radius: 0.125rem (rounded-sm);
  letter-spacing: 0.05em;
  font-weight: 300 (light);
  transition: all 300ms;
}

.cta-button-outline:hover {
  background: rgba(255, 255, 255, 0.1);
}
```

### Cards

#### Tech Card (Feature Cards)
```css
.tech-card {
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(17, 17, 17, 0.3);
  border-radius: 0.125rem (rounded-sm);
  padding: 0.75rem md:1rem;
  transition: all 300ms;
}

.tech-card:hover {
  border-color: rgba(255, 255, 255, 0.4);
  background: rgba(17, 17, 17, 0.4);
}
```

#### Hacker Terminal (Cards Especiais)
```css
.hacker-terminal {
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(17, 17, 17, 0.5);
  border-radius: 0.125rem (rounded-sm);
  padding: 1rem md:1.5rem;
}
```

### Navbar
```css
/* Estado Normal */
background: transparent;
transition: all 300ms;

/* Estado Scrolled */
background: rgba(34, 34, 34, 0.9);
backdrop-filter: blur(12px);
border-bottom: 1px solid rgba(255, 255, 255, 0.1);

/* Links */
color: #FFFFFF;
transition: colors 200ms;

/* Links Hover */
color: rgba(255, 255, 255, 0.8);
```

## ✨ Animações

### Typing Effect
```css
@keyframes typing {
  0% { width: 0 }
  100% { width: 100% }
}

animation: typing 3.5s steps(40, end);
```

### Cursor Blink
```css
@keyframes blink {
  0%, 100% { border-color: transparent; }
  50% { border-color: #FFFFFF; }
}

.typed-cursor {
  border-right: 2px solid white;
  animation: blink 1s step-end infinite;
}
```

### Fade In
```css
@keyframes fade-in {
  0% {
    opacity: 0;
    transform: translateY(10px);
  }
  100% {
    opacity: 1;
    transform: translateY(0);
  }
}

animation: fade-in 0.5s ease-out;
```

### Float
```css
@keyframes float {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-10px); }
}

.animate-float {
  animation: float 4s ease-in-out infinite;
}
```

### Hover Scale
```css
.hover-scale {
  transition: transform 300ms;
}

.hover-scale:hover {
  transform: scale(1.05);
}
```

### Animated Border (Underline)
```css
.animated-border::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 0;
  width: 0;
  height: 2px;
  background: #FFFFFF;
  transition: all 300ms;
}

.animated-border:hover::after {
  width: 100%;
}
```

### Pulse Ring
```css
@keyframes pulse-ring {
  0% {
    transform: scale(0.8);
    opacity: 0.8;
  }
  100% {
    transform: scale(1.5);
    opacity: 0;
  }
}

.animate-pulse-ring {
  animation: pulse-ring 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
}
```

### Reveal on Scroll
```css
.reveal-on-scroll {
  opacity: 0;
  transform: translateY(20px);
  transition: opacity 0.8s ease, transform 0.8s ease;
}

.reveal-on-scroll.revealed {
  opacity: 1;
  transform: translateY(0);
}
```

## 📐 Layout e Espaçamento

### Container
```css
container {
  max-width: 1400px (2xl);
  padding: 2rem;
  margin: 0 auto;
}
```

### Section Padding
```css
.section-padding {
  padding-top: 3rem md:6rem;
  padding-bottom: 3rem md:6rem;
}
```

### Border Radius
```css
--radius: 0.3rem;

/* Variações */
rounded-lg: var(--radius) = 0.3rem
rounded-md: calc(var(--radius) - 2px) = 0.1rem
rounded-sm: calc(var(--radius) - 4px) = 0.05rem
```

### Grid Systems
```css
/* 2 Colunas */
grid-cols-1 md:grid-cols-2
gap: 1rem md:1.5rem

/* 3 Colunas */
grid-cols-1 md:grid-cols-2 lg:grid-cols-3
gap: 1rem md:1.5rem

/* 4 Colunas */
grid-cols-1 sm:grid-cols-2 lg:grid-cols-4
gap: 1rem md:1.5rem
```

## 🎭 Efeitos e Interações

### Hover Glow
```css
.hover-glow {
  transition: all 300ms;
}

.hover-glow:hover {
  box-shadow: 0 0 15px rgba(255, 255, 255, 0.5);
}
```

### Text Gradient
```css
.text-gradient {
  background: linear-gradient(to right, #FFFFFF, #D1D5DB, #FFFFFF);
  background-clip: text;
  -webkit-background-clip: text;
  color: transparent;
}
```

### Backdrop Blur
```css
backdrop-filter: blur(12px);
-webkit-backdrop-filter: blur(12px);
```

## 📱 Responsividade

### Breakpoints
```css
/* Mobile First */
sm: 640px
md: 768px
lg: 1024px
xl: 1280px
2xl: 1400px
```

### Padrões Responsivos
```css
/* Texto */
text-4xl md:text-7xl
text-lg md:text-xl
text-xs md:text-base

/* Padding */
px-4 md:px-8
py-12 md:py-24
p-3 md:p-4

/* Icons */
h-6 w-6 md:h-8 md:w-8

/* Gap */
gap-4 md:gap-8
space-x-4 md:space-x-10
```

## 🌐 Elementos Globais

### Body
```css
body {
  background: #111111;
  color: #FFFFFF;
  font-family: 'Montserrat', sans-serif;
  -webkit-font-smoothing: antialiased;
  letter-spacing: 0.05em;
}
```

### Scroll Behavior
```css
html {
  scroll-behavior: smooth;
  scroll-padding-top: 80px;
}
```

## 🎯 Princípios de Design

1. **Minimalismo**: Uso de espaços em branco generosos
2. **Alto Contraste**: Preto profundo (#111111) vs Branco puro (#FFFFFF)
3. **Tipografia Leve**: Preferência por font-weight 300 (light)
4. **Bordas Sutis**: rgba(255, 255, 255, 0.2) para divisões suaves
5. **Animações Suaves**: Transições de 300ms em geral
6. **Tech Aesthetic**: Fontes mono para elementos técnicos
7. **Mobile First**: Design responsivo começando pelo mobile

---