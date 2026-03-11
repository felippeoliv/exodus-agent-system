// =============================================================================
// DASHBOARD-RELATOS - Dashboard HTML para visualizar relatos de campo
// =============================================================================

import "@supabase/functions-js/edge-runtime.d.ts";
import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";
import { CORS_HEADERS } from "../_shared/utils/cors.ts";

// =============================================================================
// TYPES
// =============================================================================

interface RelatoValue {
  local: string;
  tema: string[];
  sentimento: "positivo" | "negativo" | "neutro";
  urgencia?: "urgente" | "atenção" | "atencao" | "normal";
  resumo: string;
  quantidade_pessoas?: string;
  contexto_adicional?: string;
  agente_campo: string;
  data_coleta: string;
}

interface Relato {
  id: string;
  key: string;
  value: RelatoValue;
  created_at: string;
  contact_id: string;
}

interface Agregacoes {
  total: number;
  porSentimento: Record<string, number>;
  porTema: Record<string, number>;
  porUrgencia: Record<string, number>;
  porLocal: Record<string, number>;
  porAgente: Record<string, number>;
}

// =============================================================================
// HELPERS
// =============================================================================

function normalizeUrgencia(urgencia?: string): string {
  if (!urgencia) return "normal";
  const u = urgencia.toLowerCase().normalize("NFD").replace(
    /[\u0300-\u036f]/g,
    "",
  );
  if (u === "urgente") return "urgente";
  if (u === "atencao" || u === "atenção") return "atencao";
  return "normal";
}

function formatDate(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

function calcularAgregacoes(relatos: Relato[]): Agregacoes {
  const agregacoes: Agregacoes = {
    total: relatos.length,
    porSentimento: { positivo: 0, negativo: 0, neutro: 0 },
    porTema: {},
    porUrgencia: { urgente: 0, atencao: 0, normal: 0 },
    porLocal: {},
    porAgente: {},
  };

  for (const relato of relatos) {
    const v = relato.value;

    // Sentimento
    if (v.sentimento) {
      agregacoes.porSentimento[v.sentimento] =
        (agregacoes.porSentimento[v.sentimento] || 0) + 1;
    }

    // Temas
    const temas = Array.isArray(v.tema) ? v.tema : [v.tema];
    for (const tema of temas) {
      if (tema) {
        agregacoes.porTema[tema] = (agregacoes.porTema[tema] || 0) + 1;
      }
    }

    // Urgencia
    const urg = normalizeUrgencia(v.urgencia);
    agregacoes.porUrgencia[urg] = (agregacoes.porUrgencia[urg] || 0) + 1;

    // Local
    if (v.local) {
      agregacoes.porLocal[v.local] = (agregacoes.porLocal[v.local] || 0) + 1;
    }

    // Agente
    if (v.agente_campo) {
      agregacoes.porAgente[v.agente_campo] =
        (agregacoes.porAgente[v.agente_campo] || 0) + 1;
    }
  }

  return agregacoes;
}

// =============================================================================
// HTML GENERATOR
// =============================================================================

function gerarHTML(
  relatos: Relato[],
  agregacoes: Agregacoes,
  _businessId: string,
): string {
  const urgentesCount = agregacoes.porUrgencia["urgente"] || 0;
  const atencaoCount = agregacoes.porUrgencia["atencao"] || 0;

  // Sort relatos by date desc
  const relatosOrdenados = [...relatos].sort((a, b) => {
    const dateA = new Date(a.value.data_coleta || a.created_at);
    const dateB = new Date(b.value.data_coleta || b.created_at);
    return dateB.getTime() - dateA.getTime();
  });

  // Generate tema options
  const temasUnicos = Object.keys(agregacoes.porTema).sort();
  const temasOptions = temasUnicos
    .map((t) => `<option value="${t}">${t} (${agregacoes.porTema[t]})</option>`)
    .join("");

  // Generate local options
  const locaisUnicos = Object.keys(agregacoes.porLocal).sort();
  const locaisOptions = locaisUnicos
    .map((l) =>
      `<option value="${l}">${l} (${agregacoes.porLocal[l]})</option>`
    )
    .join("");

  // Generate relatos HTML
  const relatosHTML = relatosOrdenados
    .map((r) => {
      const v = r.value;
      const urg = normalizeUrgencia(v.urgencia);
      const urgClass = urg === "urgente"
        ? "border-red-500 bg-red-50"
        : urg === "atencao"
        ? "border-yellow-500 bg-yellow-50"
        : "border-gray-200 bg-white";
      const urgBadge = urg === "urgente"
        ? '<span class="px-2 py-1 text-xs font-bold bg-red-500 text-white rounded">URGENTE</span>'
        : urg === "atencao"
        ? '<span class="px-2 py-1 text-xs font-bold bg-yellow-500 text-white rounded">ATENÇÃO</span>'
        : "";
      const sentBadge = v.sentimento === "positivo"
        ? '<span class="px-2 py-1 text-xs bg-green-100 text-green-800 rounded">Positivo</span>'
        : v.sentimento === "negativo"
        ? '<span class="px-2 py-1 text-xs bg-red-100 text-red-800 rounded">Negativo</span>'
        : '<span class="px-2 py-1 text-xs bg-gray-100 text-gray-800 rounded">Neutro</span>';
      const temas = Array.isArray(v.tema) ? v.tema : [v.tema];
      const temasHTML = temas
        .filter(Boolean)
        .map((t) =>
          `<span class="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded">${t}</span>`
        )
        .join(" ");

      return `
        <div class="relato-card border-l-4 ${urgClass} p-4 rounded-lg shadow-sm mb-4"
             data-tema="${temas.join(",")}"
             data-local="${v.local || ""}"
             data-sentimento="${v.sentimento || ""}"
             data-urgencia="${urg}">
          <div class="flex flex-wrap items-center gap-2 mb-2">
            ${urgBadge}
            ${sentBadge}
            ${temasHTML}
          </div>
          <p class="text-gray-800 font-medium mb-2">${
        v.resumo || "Sem resumo"
      }</p>
          <div class="text-sm text-gray-600 space-y-1">
            <p><strong>Local:</strong> ${v.local || "Não informado"}</p>
            <p><strong>Agente:</strong> ${v.agente_campo || "Desconhecido"}</p>
            ${
        v.quantidade_pessoas
          ? `<p><strong>Pessoas:</strong> ${v.quantidade_pessoas}</p>`
          : ""
      }
            ${
        v.contexto_adicional
          ? `<p><strong>Contexto:</strong> ${v.contexto_adicional}</p>`
          : ""
      }
            <p class="text-gray-400 text-xs mt-2">${
        formatDate(v.data_coleta || r.created_at)
      }</p>
          </div>
        </div>
      `;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Dashboard Relatos de Campo</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    .hidden-card { display: none !important; }
  </style>
</head>
<body class="bg-gray-100 min-h-screen">
  <!-- Header -->
  <header class="bg-gradient-to-r from-blue-600 to-blue-800 text-white py-6 px-4 shadow-lg">
    <div class="max-w-6xl mx-auto">
      <h1 class="text-2xl md:text-3xl font-bold">Dashboard Relatos de Campo</h1>
      <p class="text-blue-100 mt-1">Atualizado em ${
    formatDate(new Date().toISOString())
  }</p>
    </div>
  </header>

  <main class="max-w-6xl mx-auto px-4 py-6">
    <!-- Cards de Resumo -->
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
      <div class="bg-white rounded-xl shadow p-4 text-center">
        <p class="text-3xl md:text-4xl font-bold text-blue-600">${agregacoes.total}</p>
        <p class="text-gray-600 text-sm">Total de Relatos</p>
      </div>
      <div class="bg-white rounded-xl shadow p-4 text-center">
        <p class="text-3xl md:text-4xl font-bold text-red-600">${urgentesCount}</p>
        <p class="text-gray-600 text-sm">Urgentes</p>
      </div>
      <div class="bg-white rounded-xl shadow p-4 text-center">
        <p class="text-3xl md:text-4xl font-bold text-yellow-600">${atencaoCount}</p>
        <p class="text-gray-600 text-sm">Atenção</p>
      </div>
      <div class="bg-white rounded-xl shadow p-4 text-center">
        <p class="text-3xl md:text-4xl font-bold text-gray-600">${
    Object.keys(agregacoes.porAgente).length
  }</p>
        <p class="text-gray-600 text-sm">Agentes Ativos</p>
      </div>
    </div>

    <!-- Cards de Sentimento -->
    <div class="grid grid-cols-3 gap-4 mb-6">
      <div class="bg-green-50 border border-green-200 rounded-xl p-4 text-center">
        <p class="text-2xl md:text-3xl font-bold text-green-600">${
    agregacoes.porSentimento["positivo"] || 0
  }</p>
        <p class="text-green-700 text-sm">Positivos</p>
      </div>
      <div class="bg-red-50 border border-red-200 rounded-xl p-4 text-center">
        <p class="text-2xl md:text-3xl font-bold text-red-600">${
    agregacoes.porSentimento["negativo"] || 0
  }</p>
        <p class="text-red-700 text-sm">Negativos</p>
      </div>
      <div class="bg-gray-50 border border-gray-200 rounded-xl p-4 text-center">
        <p class="text-2xl md:text-3xl font-bold text-gray-600">${
    agregacoes.porSentimento["neutro"] || 0
  }</p>
        <p class="text-gray-700 text-sm">Neutros</p>
      </div>
    </div>

    <!-- Temas mais frequentes -->
    <div class="bg-white rounded-xl shadow p-4 mb-6">
      <h2 class="text-lg font-bold text-gray-800 mb-3">Temas Mais Frequentes</h2>
      <div class="flex flex-wrap gap-2">
        ${
    Object.entries(agregacoes.porTema)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(
        ([tema, count]) =>
          `<span class="px-3 py-2 bg-blue-100 text-blue-800 rounded-full text-sm font-medium">${tema} <span class="font-bold">(${count})</span></span>`,
      )
      .join("")
  }
      </div>
    </div>

    <!-- Filtros -->
    <div class="bg-white rounded-xl shadow p-4 mb-6">
      <h2 class="text-lg font-bold text-gray-800 mb-3">Filtros</h2>
      <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div>
          <label class="block text-sm text-gray-600 mb-1">Tema</label>
          <select id="filtroTema" class="w-full border rounded-lg px-3 py-2 text-sm">
            <option value="">Todos</option>
            ${temasOptions}
          </select>
        </div>
        <div>
          <label class="block text-sm text-gray-600 mb-1">Local</label>
          <select id="filtroLocal" class="w-full border rounded-lg px-3 py-2 text-sm">
            <option value="">Todos</option>
            ${locaisOptions}
          </select>
        </div>
        <div>
          <label class="block text-sm text-gray-600 mb-1">Sentimento</label>
          <select id="filtroSentimento" class="w-full border rounded-lg px-3 py-2 text-sm">
            <option value="">Todos</option>
            <option value="positivo">Positivo (${
    agregacoes.porSentimento["positivo"] || 0
  })</option>
            <option value="negativo">Negativo (${
    agregacoes.porSentimento["negativo"] || 0
  })</option>
            <option value="neutro">Neutro (${
    agregacoes.porSentimento["neutro"] || 0
  })</option>
          </select>
        </div>
        <div>
          <label class="block text-sm text-gray-600 mb-1">Urgência</label>
          <select id="filtroUrgencia" class="w-full border rounded-lg px-3 py-2 text-sm">
            <option value="">Todas</option>
            <option value="urgente">Urgente (${
    agregacoes.porUrgencia["urgente"] || 0
  })</option>
            <option value="atencao">Atenção (${
    agregacoes.porUrgencia["atencao"] || 0
  })</option>
            <option value="normal">Normal (${
    agregacoes.porUrgencia["normal"] || 0
  })</option>
          </select>
        </div>
      </div>
      <div class="mt-3">
        <button onclick="limparFiltros()" class="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg text-sm hover:bg-gray-300">
          Limpar Filtros
        </button>
      </div>
    </div>

    <!-- Lista de Relatos -->
    <div class="bg-white rounded-xl shadow p-4">
      <h2 class="text-lg font-bold text-gray-800 mb-4">
        Relatos <span id="contadorFiltrados" class="text-gray-500 font-normal">(${relatos.length})</span>
      </h2>
      <div id="listaRelatos">
        ${
    relatosHTML ||
    '<p class="text-gray-500 text-center py-8">Nenhum relato encontrado.</p>'
  }
      </div>
    </div>
  </main>

  <!-- Footer -->
  <footer class="bg-gray-800 text-gray-400 py-4 px-4 mt-8">
    <div class="max-w-6xl mx-auto text-center text-sm">
      <p>Exodus Agent System - Dashboard de Relatos de Campo</p>
    </div>
  </footer>

  <script>
    function aplicarFiltros() {
      const tema = document.getElementById('filtroTema').value.toLowerCase();
      const local = document.getElementById('filtroLocal').value.toLowerCase();
      const sentimento = document.getElementById('filtroSentimento').value.toLowerCase();
      const urgencia = document.getElementById('filtroUrgencia').value.toLowerCase();

      const cards = document.querySelectorAll('.relato-card');
      let visiveis = 0;

      cards.forEach(card => {
        const cardTema = (card.dataset.tema || '').toLowerCase();
        const cardLocal = (card.dataset.local || '').toLowerCase();
        const cardSentimento = (card.dataset.sentimento || '').toLowerCase();
        const cardUrgencia = (card.dataset.urgencia || '').toLowerCase();

        const matchTema = !tema || cardTema.includes(tema);
        const matchLocal = !local || cardLocal.includes(local);
        const matchSentimento = !sentimento || cardSentimento === sentimento;
        const matchUrgencia = !urgencia || cardUrgencia === urgencia;

        if (matchTema && matchLocal && matchSentimento && matchUrgencia) {
          card.classList.remove('hidden-card');
          visiveis++;
        } else {
          card.classList.add('hidden-card');
        }
      });

      document.getElementById('contadorFiltrados').textContent = '(' + visiveis + ')';
    }

    function limparFiltros() {
      document.getElementById('filtroTema').value = '';
      document.getElementById('filtroLocal').value = '';
      document.getElementById('filtroSentimento').value = '';
      document.getElementById('filtroUrgencia').value = '';
      aplicarFiltros();
    }

    // Event listeners
    document.getElementById('filtroTema').addEventListener('change', aplicarFiltros);
    document.getElementById('filtroLocal').addEventListener('change', aplicarFiltros);
    document.getElementById('filtroSentimento').addEventListener('change', aplicarFiltros);
    document.getElementById('filtroUrgencia').addEventListener('change', aplicarFiltros);

    // Auto-refresh every 5 minutes
    setTimeout(() => location.reload(), 5 * 60 * 1000);
  </script>
</body>
</html>`;
}

function gerarHTMLErro(mensagem: string): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Erro - Dashboard Relatos</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-gray-100 min-h-screen flex items-center justify-center">
  <div class="bg-white rounded-xl shadow-lg p-8 max-w-md text-center">
    <div class="text-red-500 text-6xl mb-4">⚠️</div>
    <h1 class="text-2xl font-bold text-gray-800 mb-2">Erro</h1>
    <p class="text-gray-600">${mensagem}</p>
    <a href="javascript:location.reload()" class="inline-block mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
      Tentar Novamente
    </a>
  </div>
</body>
</html>`;
}

// =============================================================================
// MAIN HANDLER
// =============================================================================

Deno.serve(async (req) => {
  // CORS for preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  const start = performance.now();

  try {
    // Parse query params
    const url = new URL(req.url);
    const businessId = url.searchParams.get("business_id");
    const token = url.searchParams.get("token");

    // Validate required params
    if (!businessId) {
      return new Response(
        gerarHTMLErro("Parâmetro business_id é obrigatório"),
        {
          status: 400,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            ...CORS_HEADERS,
          },
        },
      );
    }

    // Simple token validation (optional - can be enhanced)
    const expectedToken = Deno.env.get("DASHBOARD_TOKEN");
    if (expectedToken && token !== expectedToken) {
      return new Response(gerarHTMLErro("Token inválido ou não fornecido"), {
        status: 401,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          ...CORS_HEADERS,
        },
      });
    }

    const logCtx = { businessId };
    logger.info("Dashboard request", logCtx);

    // Fetch relatos from contact_memory
    const { data: relatos, error } = await supabase
      .from("contact_memory")
      .select("id, key, value, created_at, contact_id")
      .eq("business_id", businessId)
      .like("key", "relato_%")
      .order("created_at", { ascending: false });

    if (error) {
      logger.error("Database error", { ...logCtx, error: error.message });
      return new Response(
        gerarHTMLErro("Erro ao buscar relatos: " + error.message),
        {
          status: 500,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            ...CORS_HEADERS,
          },
        },
      );
    }

    // Type cast and filter valid relatos
    const relatosValidos = (relatos || []).filter((r) => {
      const v = r.value as RelatoValue;
      return v && (v.local || v.resumo || v.tema);
    }) as Relato[];

    // Calculate aggregations
    const agregacoes = calcularAgregacoes(relatosValidos);

    // Generate HTML
    const html = gerarHTML(relatosValidos, agregacoes, businessId);

    const elapsed = Math.round(performance.now() - start);
    logger.success(
      `Dashboard generated in ${elapsed}ms with ${relatosValidos.length} relatos`,
      logCtx,
    );

    return new Response(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8", ...CORS_HEADERS },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Unexpected error", { error: errorMessage });

    return new Response(gerarHTMLErro("Erro inesperado: " + errorMessage), {
      status: 500,
      headers: { "Content-Type": "text/html; charset=utf-8", ...CORS_HEADERS },
    });
  }
});
