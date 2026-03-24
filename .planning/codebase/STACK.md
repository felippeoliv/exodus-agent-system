# Technology Stack

**Analysis Date:** 2026-03-24

## Languages

**Primary:**
- TypeScript - Full codebase, Edge Functions, tools, orchestration
- PL/pgSQL - Database stored procedures and migrations
- SQL - PostgreSQL schema definitions and queries

**Secondary:**
- Bash - CI/CD scripts, testing utilities
- JSON - Configuration files (deno.json, package.json)

## Runtime

**Environment:**
- Deno 2.x (via Supabase Edge Functions runtime)
- Edge runtime: Cloudflare Workers-compatible
- Global serverless deployment via Supabase

**Package Manager:**
- Deno native module resolution (no npm/pnpm)
- Import maps in `deno.json` for aliases and versioned dependencies
- Lockfile: Present (`supabase/functions/deno.lock`)

## Frameworks & Core Dependencies

**AI & LLM Orchestration:**
- LangChain 0.3.x (@langchain/*) - Core framework for agent orchestration
  - @langchain/openai 0.3.14 - OpenAI integration
  - @langchain/anthropic 0.3.12 - Anthropic Claude integration
  - @langchain/groq 0.1.2 - Groq LLM integration
  - @langchain/google-genai 0.1.5 - Google Gemini integration
  - @langchain/langgraph 0.2.45 - Agent graph execution and state management
  - @langchain/langgraph-checkpoint-postgres 0.0.1 - Persistent memory with PostgreSQL

**Database & ORM:**
- Supabase JavaScript Client (@supabase/supabase-js) v2 - PostgreSQL + Auth + Storage
- PostgreSQL 17 (via Supabase)
- LangChain PostgresSaver - Checkpoint persistence for agent memory

**Caching & Messaging:**
- Upstash Redis (@upstash/redis) 1.31.6 - Serverless Redis client for message buffering

**Validation:**
- Zod 3.23.8 - TypeScript-first schema validation

**Standard Library:**
- Deno std 0.168.0+ - HTTP, file system, flags parsing

## Key Runtime Modules

### HTTP & Server
```typescript
// From std/http/server.ts
serve() function for edge function handlers
```

### HTTP Client
- Native `fetch()` API (Deno) for external API calls
- Used for: OpenAI, Anthropic, Groq, Google, webhooks, media downloads

## Configuration

**Environment Variables:**
- `SUPABASE_URL` - Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` - Supabase service role key for backend operations
- `OPENAI_API_KEY` - OpenAI API key (fallback; preferably from database)
- `ANTHROPIC_API_KEY` - Anthropic API key (fallback; preferably from database)
- `GROQ_API_KEY` - Groq API key (fallback; preferably from database)
- `GOOGLE_API_KEY` - Google Generative AI key (fallback; preferably from database)
- `UPSTASH_REDIS_URL` - Upstash Redis connection string
- `UPSTASH_REDIS_TOKEN` - Upstash Redis authentication token
- `POSTGRES_CONNECTION_STRING` - Direct PostgreSQL connection for LangChain checkpointer (when needed)

**Build Configuration:**
- `deno.json` - Global Deno configuration with import maps and formatter settings
- `supabase/functions/deno.json` - Functions-specific configuration with dependencies
- `.github/workflows/lint.yml` - CI/CD for code quality

**Supabase Configuration:**
- `supabase.json` - Supabase project configuration (if present, typically not committed)
- `supabase/config.toml` - Local Supabase configuration

## Formatter & Linter

**Code Formatting:**
- `deno fmt` - Built-in formatter with config in deno.json
  - 100-character line width
  - 2-space indentation
  - Single quotes disabled (use double quotes)
  - Semicolons enabled

**Linting:**
- `deno lint` - Built-in linter
  - Rules: recommended set
  - Lint scope: `supabase/functions/` directory
  - Type checking: `deno check` for TypeScript compilation

## Scripts & Tasks

```bash
# From deno.json tasks
deno task lint              # Run linter
deno task fmt               # Format code
deno task fmt:check         # Check formatting without changes
deno task test              # Run all tests with all permissions
deno task test:prod         # Production tests via run-tests.ts
deno task test:prod:verbose # Production tests with verbose output
```

## Type System

**TypeScript Configuration:**
- `strict: true` - Strict type checking enabled
- Compiler libs: `deno.ns`, `dom` - Full Deno API + DOM for Edge Functions
- No `any` types allowed (enforced by conventions)
- Generic types imported via `import type` syntax

## Platform Requirements

**Development:**
- Deno 2.x installed locally
- Supabase CLI for local development
- PostgreSQL 17 (via Supabase local)
- Redis (via Upstash or local)

**Production:**
- Supabase project (multi-region)
- PostgreSQL 17 with LangChain checkpoint tables
- Upstash Redis serverless instance
- External API credentials: OpenAI, Anthropic, Groq, Google (stored in database)

**Deployment:**
- Supabase Edge Functions (global distribution)
- GitHub Actions for CI/CD
- No container runtime required (serverless)

---

*Stack analysis: 2026-03-24*
