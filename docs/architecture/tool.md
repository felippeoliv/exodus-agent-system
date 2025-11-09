Olá Claude Code,

Preciso da sua ajuda para planejar uma implementação importante no Exodus. Você tem acesso ao contexto completo do projeto via MCP, então pode analisar a arquitetura atual e me dar um plano detalhado.

## CONTEXTO

Quero implementar um sistema de **web scraping agentico** no Exodus que funcione da seguinte forma:

### Arquitetura Proposta:

1. **Tool no Exodus** (Edge Function do Supabase)
   - Agentes do Exodus podem chamar `web_scraping` tool
   - Essa tool faz HTTP request pro Worker Server

2. **Worker Server** (Node.js no Railway/Render)
   - Servidor dedicado rodando 24/7
   - Usa Claude SDK conectado ao MCP Playwright da Microsoft
   - Tem um "agente especialista em scraping" que:
     - Recebe tarefa de scraping descrita em linguagem natural
     - Usa ferramentas do Playwright (navigate, click, evaluate, etc)
     - Retorna dados estruturados em JSON

3. **MCP Playwright Server**
   - Roda via stdio no Worker Server
   - Expõe ferramentas do Playwright pro Claude usar
   - GitHub: https://github.com/microsoft/playwright-mcp

### Fluxo Completo:
```
Cliente → WhatsApp → Agente Exodus
                    ↓ precisa fazer scraping
                    ↓ chama tool: web_scraping
Edge Function → HTTP POST → Worker Server
                           ↓ Claude SDK + MCP Playwright
                           ↓ navega, extrai dados
                           ↓ retorna JSON estruturado
Edge Function ← resultado ← Worker Server
                    ↓
Agente Exodus → continua conversa com cliente
```

### Caso de Uso Principal:

**Agente de Cotação de Licitações**
- Cliente envia PDF do edital ou lista itens manualmente
- Agente extrai itens que precisam ser cotados
- Para cada item, chama `web_scraping` pra buscar preços em portais (Google Shopping, ComprasNet, etc)
- Compila relatório comparativo e retorna pro cliente

---

## O QUE PRECISO QUE VOCÊ FAÇA

Por favor, analise o código atual do Exodus (via MCP) e crie um **plano de implementação robusto** que inclua:

### 1. Análise do Estado Atual
- Como está estruturado o sistema de tools/ferramentas no Exodus hoje?
- Onde ficam as Edge Functions?
- Como são registradas e chamadas as tools pelos agentes?
- Qual a estrutura de comunicação com serviços externos?
- Existem patterns estabelecidos que eu devo seguir?

### 2. Plano de Implementação Detalhado

**Para a Tool do Exodus:**
- Onde criar a Edge Function `web_scraping`?
- Como registrá-la no sistema de tools?
- Como fazer a chamada HTTP pro Worker Server de forma robusta?
- Tratamento de erros, timeouts, retry logic?
- Como armazenar/gerenciar a URL do Worker Server?

**Para o Worker Server:**
- Estrutura de pastas/arquivos recomendada
- Como implementar o agente especialista com Claude SDK?
- Conexão com MCP Playwright via stdio
- Loop de tool calling (Claude chama tools → executa via MCP → retorna resultado → continua)
- Sistema de autenticação entre Exodus e Worker
- Logs, monitoramento, error handling
- Como fazer deploy (Railway? Render? Docker?)

**Para Integrações:**
- Como os agentes do Exodus vão descobrir e usar essa tool?
- Precisa de configuração adicional no sistema de jornadas?
- Como lidar com scraping que demora (jobs assíncronos)?
- Cache de resultados recentes?

### 3. Código de Referência

Se possível, mostre:
- Exemplo de uma tool existente no Exodus que eu possa usar como referência
- Estrutura atual das Edge Functions
- Como é o fluxo de registro de tools
- Patterns de comunicação HTTP com serviços externos

### 4. Considerações Técnicas

- **Performance:** Como lidar com scraping que pode demorar 30s-2min?
- **Escalabilidade:** Worker server único vs múltiplas instâncias?
- **Confiabilidade:** O que fazer se Worker Server cair?
- **Custos:** Railway/Render vs outras alternativas?
- **Segurança:** Autenticação, rate limiting, validação de inputs?

### 5. Checklist de Implementação

Crie uma checklist ordenada, do tipo:
- [ ] Passo 1: Criar estrutura do Worker Server
- [ ] Passo 2: Implementar conexão MCP Playwright
- [ ] Passo 3: ...

Com estimativa de tempo e dependências entre passos.

---

## PERGUNTAS ESPECÍFICAS

1. **Existem outros serviços externos que o Exodus já se comunica?** Se sim, como está implementado? Posso seguir o mesmo pattern?

2. **Sistema de jornadas:** Como integrar scraping assíncrono com o fluxo de jornadas? Cliente pode estar numa jornada enquanto scraping processa em background?

3. **Redis/Fila:** Você acha que deveria usar uma fila (Redis) entre Exodus e Worker, ou HTTP request/response direto é suficiente pro MVP?

4. **Multitenancy:** Como garantir que dados de scraping de um tenant não vazem pra outro?

5. **MCP:** Já existe algum MCP server rodando no Exodus? Posso aproveitar infraestrutura existente?

---

## OUTPUT ESPERADO

Um documento markdown estruturado com:

1. **Análise do Código Atual** (baseado no que você vê via MCP)
2. **Arquitetura Detalhada** (diagramas em texto/mermaid se possível)
3. **Plano de Implementação Passo-a-Passo**
4. **Código de Referência/Exemplos**
5. **Checklist Executável**
6. **Riscos e Mitigações**
7. **Próximos Passos Imediatos**

Pode fazer perguntas de volta se precisar de mais contexto. Quero que esse plano seja robusto o suficiente pra eu começar a implementar hoje mesmo.

Obrigado!