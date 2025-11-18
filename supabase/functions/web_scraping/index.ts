// deno-lint-ignore-file no-import-prefix no-explicit-any

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface ScrapingRequest {
  task: string;
  url?: string;
  timeout?: number;
  cache_ttl?: number;
  business_id?: string;
}

interface ScrapingResponse {
  success: boolean;
  data?: any;
  error?: string;
  cached?: boolean;
  execution_time_ms?: number;
}

serve(async (req) => {
  // Handle CORS
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Parse request body
    const body: ScrapingRequest = await req.json();
    const { task, url, timeout = 120000, cache_ttl = 3600, business_id } = body;

    // Validação básica
    if (!task || task.length < 10) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Task description too short (minimum 10 characters)",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (task.length > 500) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Task description too long (maximum 500 characters)",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Buscar integração do Worker Server
    let workerUrl: string;
    let workerApiKey: string;

    if (business_id) {
      // Buscar integração específica do business
      const { data: integration, error: integrationError } = await supabase
        .from("integrations")
        .select("credentials")
        .eq("business_id", business_id)
        .eq("provider_type", "web_scraping")
        .eq("status", "active")
        .single();

      if (integrationError || !integration) {
        return new Response(
          JSON.stringify({
            success: false,
            error: "Web scraping integration not found or inactive",
          }),
          {
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      workerUrl = integration.credentials.url;
      workerApiKey = integration.credentials.api_key;
    } else {
      // Usar Worker Server padrão das variáveis de ambiente
      workerUrl = Deno.env.get("WORKER_SERVER_URL") || "";
      workerApiKey = Deno.env.get("WORKER_SERVER_API_KEY") || "";

      if (!workerUrl || !workerApiKey) {
        return new Response(
          JSON.stringify({
            success: false,
            error: "Worker Server not configured",
          }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
    }

    // Chamar Worker Server
    const startTime = Date.now();

    const workerResponse = await fetch(`${workerUrl}/scrape`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": workerApiKey,
      },
      body: JSON.stringify({
        task,
        url,
        timeout,
        cache_ttl,
      }),
    });

    const executionTime = Date.now() - startTime;

    if (!workerResponse.ok) {
      const errorData = await workerResponse.json();
      console.error("Worker Server error:", errorData);

      return new Response(
        JSON.stringify({
          success: false,
          error: errorData.error || "Worker Server request failed",
          execution_time_ms: executionTime,
        }),
        {
          status: workerResponse.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const result: ScrapingResponse = await workerResponse.json();

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error in web_scraping function:", error);

    const errorMessage = error instanceof Error
      ? error.message
      : "Internal server error";

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
