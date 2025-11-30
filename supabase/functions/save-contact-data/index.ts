// =============================================================================
// TOOL: save-contact-data - Salva dados estruturados no contact_data
//
// Comportamento por data_type:
// - qualification, sales_diagnosis: UPSERT (um por contato, atualiza se existir)
// - support_ticket: UPSERT por sessão (um por sessão)
// - session_summary, interaction_log: APPEND (histórico, sempre cria novo)
// =============================================================================

import { serve } from "std/http/server.ts";
import { logger } from "../_shared/logger.ts";
import { supabase } from "../_shared/supabase.ts";

// Tipos que devem fazer UPSERT (um registro por contato)
const UPSERT_BY_CONTACT_TYPES = ["qualification", "sales_diagnosis"];

// Tipos que devem fazer UPSERT por sessão (um registro por sessão)
const UPSERT_BY_SESSION_TYPES = ["support_ticket"];

// Tipos que sempre criam novo registro (histórico)
const APPEND_TYPES = ["session_summary", "interaction_log"];

interface SaveContactDataRequest {
  contact_id: string;
  agent_id: string;
  session_id?: string; // Opcional, para upsert por sessão
  data_type: string; // 'qualification', 'sales_diagnosis', 'support_ticket', etc
  data: Record<string, unknown>;
}

serve(async (req) => {
  const start = performance.now();

  try {
    // CORS
    if (req.method === "OPTIONS") {
      return new Response("ok", {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers":
            "authorization, x-client-info, apikey, content-type",
        },
      });
    }

    const body: SaveContactDataRequest = await req.json();

    // Validações
    if (!body.contact_id || !body.agent_id || !body.data_type || !body.data) {
      return new Response(
        JSON.stringify({
          success: false,
          error:
            "Missing required fields: contact_id, agent_id, data_type, data",
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const logCtx = {
      contactId: body.contact_id,
      agentId: body.agent_id,
      data: {
        dataType: body.data_type,
      },
    };

    // Determinar comportamento baseado no data_type
    const isUpsertByContact = UPSERT_BY_CONTACT_TYPES.includes(body.data_type);
    const isUpsertBySession = UPSERT_BY_SESSION_TYPES.includes(body.data_type);
    const isAppend = APPEND_TYPES.includes(body.data_type) ||
      (!isUpsertByContact && !isUpsertBySession);

    logger.info("Saving contact data", {
      ...logCtx,
      data: {
        ...logCtx.data,
        mode: isAppend
          ? "append"
          : isUpsertBySession
          ? "upsert_session"
          : "upsert_contact",
      },
    });

    let data;
    let wasUpdated = false;

    if (isAppend) {
      // Modo APPEND: sempre cria novo registro (histórico)
      const { data: insertedData, error } = await supabase
        .from("contact_data")
        .insert({
          contact_id: body.contact_id,
          agent_id: body.agent_id,
          data_type: body.data_type,
          data: body.data,
        })
        .select()
        .single();

      if (error) throw error;
      data = insertedData;
    } else {
      // Modo UPSERT: atualiza se já existe
      // Construir query de busca
      let query = supabase
        .from("contact_data")
        .select("id, data")
        .eq("contact_id", body.contact_id)
        .eq("data_type", body.data_type);

      // Se é upsert por sessão, filtrar também por session_id nos dados
      // (não temos coluna session_id, mas podemos usar o campo data)
      if (isUpsertBySession && body.session_id) {
        // Buscar registro que tenha o mesmo session_id no data
        query = query.contains("data", { session_id: body.session_id });
      }

      const { data: existingData } = await query
        .order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (existingData) {
        // Merge dados existentes com novos (novos sobrescrevem)
        const mergedData = {
          ...existingData.data,
          ...body.data,
          _updated_at: new Date().toISOString(),
        };

        const { data: updatedData, error } = await supabase
          .from("contact_data")
          .update({
            data: mergedData,
            agent_id: body.agent_id, // Atualiza quem modificou por último
          })
          .eq("id", existingData.id)
          .select()
          .single();

        if (error) throw error;
        data = updatedData;
        wasUpdated = true;

        logger.info("Contact data merged with existing", {
          ...logCtx,
          data: { ...logCtx.data, existingId: existingData.id },
        });
      } else {
        // Não existe, criar novo
        // Para upsert por sessão, incluir session_id nos dados
        const dataToSave = isUpsertBySession && body.session_id
          ? { ...body.data, session_id: body.session_id }
          : body.data;

        const { data: insertedData, error } = await supabase
          .from("contact_data")
          .insert({
            contact_id: body.contact_id,
            agent_id: body.agent_id,
            data_type: body.data_type,
            data: dataToSave,
          })
          .select()
          .single();

        if (error) throw error;
        data = insertedData;
      }
    }

    logger.success("Contact data saved", {
      ...logCtx,
      data: {
        ...logCtx.data,
        recordId: data.id,
        wasUpdated,
      },
    });

    const elapsed = Math.round(performance.now() - start);

    return new Response(
      JSON.stringify({
        success: true,
        id: data.id,
        data_type: data.data_type,
        was_updated: wasUpdated,
        created_at: data.created_at,
        message: wasUpdated
          ? `${data.data_type} atualizado com sucesso`
          : `${data.data_type} salvo com sucesso`,
        elapsed_ms: elapsed,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;
    logger.error("Failed to save contact data", { error: errorMessage });

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
        stack: errorStack,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});
