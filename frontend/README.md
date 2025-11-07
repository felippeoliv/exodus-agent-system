# Frontend - Exodus Dashboard

## 🚧 Em Desenvolvimento

Esta pasta conterá o dashboard web do Exodus para gestão de:

- **Journeys**: Criar, editar e monitorar jornadas de automação
- **Contatos**: Visualizar e gerenciar base de contatos
- **Sessões**: Monitorar conversas ativas em tempo real
- **Analytics**: Métricas e KPIs do sistema
- **Deals**: Pipeline de vendas e oportunidades
- **Agents**: Configuração de agentes de IA

## 📋 Sprint 1 - MVP

Funcionalidades prioritárias:

1. **Gestão de Journeys**
   - [ ] Criar/editar journey (name, type, description)
   - [ ] Listar journey steps por `step_order`
   - [ ] Formulário de step (delay_days, send_time, step_type, title, body/prompt)

2. **Vincular Contatos**
   - [ ] Interface para adicionar contatos em journeys
   - [ ] Status tracking (active/completed/exited)

## 🛠️ Stack (A definir)

Opções sendo consideradas:

- React + Vite + TypeScript
- Next.js 14 (App Router)
- Svelte/SvelteKit
- Solid.js

## 🔗 Integração

- API: Supabase (REST + Realtime subscriptions)
- Auth: Supabase Auth
- Deploy: Vercel / Cloudflare Pages

---

_Para contribuir, aguarde definição final da stack e estrutura._
