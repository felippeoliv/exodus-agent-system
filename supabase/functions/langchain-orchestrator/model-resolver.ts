// deno-lint-ignore-file no-import-prefix

import { supabase } from "../_shared/core/supabase.ts";
import { ChatOpenAI } from "npm:@langchain/openai@0.3.14";
import { ChatAnthropic } from "npm:@langchain/anthropic@0.3.12";
import { ChatGroq } from "npm:@langchain/groq@0.1.2";
import { ChatGoogleGenerativeAI } from "npm:@langchain/google-genai@0.1.5";
import { BaseChatModel } from "npm:@langchain/core@0.3.13/language_models/chat_models";
import type { PromptConfig } from "./types.ts";

// =============================================================================
// AI INTEGRATIONS LOADER
// =============================================================================

export interface AIIntegrations {
  openaiKey?: string;
  anthropicKey?: string;
  groqKey?: string;
  googleKey?: string;
}

/**
 * Busca API keys das integracoes de IA do business
 * Prioriza credenciais do banco sobre variaveis de ambiente
 */
export async function getAIIntegrations(
  businessId: string,
): Promise<AIIntegrations> {
  const { data: integrations } = await supabase
    .from("integrations")
    .select("service, credentials")
    .eq("business_id", businessId)
    .eq("provider_type", "ai_model")
    .eq("status", "active");

  const result: AIIntegrations = {};

  // Busca do banco primeiro
  for (const integration of integrations || []) {
    const apiKey = integration.credentials?.api_key;
    if (!apiKey) continue;

    switch (integration.service) {
      case "openai":
        result.openaiKey = apiKey;
        break;
      case "anthropic":
        result.anthropicKey = apiKey;
        break;
      case "groq":
        result.groqKey = apiKey;
        break;
      case "google":
        result.googleKey = apiKey;
        break;
    }
  }

  // Fallback para variaveis de ambiente se nao encontrar no banco
  if (!result.openaiKey) result.openaiKey = Deno.env.get("OPENAI_API_KEY");
  if (!result.anthropicKey) {
    result.anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
  }
  if (!result.groqKey) result.groqKey = Deno.env.get("GROQ_API_KEY");
  if (!result.googleKey) result.googleKey = Deno.env.get("GOOGLE_API_KEY");

  return result;
}

// =============================================================================
// CREATE LLM
// =============================================================================

export function createLLM(
  config: PromptConfig,
  aiKeys: AIIntegrations,
): BaseChatModel {
  const baseConfig = {
    model: config.model,
    temperature: config.temperature,
    maxCompletionTokens: config.max_tokens,
    topP: config.top_p,
    frequencyPenalty: config.frequency_penalty,
    presencePenalty: config.presence_penalty,
  };

  switch (config.provider) {
    case "openai":
      if (!aiKeys.openaiKey) {
        throw new Error("OpenAI API key not configured");
      }
      return new ChatOpenAI({
        ...baseConfig,
        apiKey: aiKeys.openaiKey,
      }) as unknown as BaseChatModel;

    case "anthropic": {
      if (!aiKeys.anthropicKey) {
        throw new Error("Anthropic API key not configured");
      }
      const anthropicLLM = new ChatAnthropic({
        model: config.model,
        temperature: config.temperature,
        maxTokens: config.max_tokens,
        apiKey: aiKeys.anthropicKey,
      });
      // ChatAnthropic defaults topP/topK to -1 which Anthropic API rejects.
      // Override after instantiation to prevent sending invalid values.
      (anthropicLLM as unknown as Record<string, unknown>).topP = undefined;
      (anthropicLLM as unknown as Record<string, unknown>).topK = undefined;
      return anthropicLLM as unknown as BaseChatModel;
    }

    case "groq":
      if (!aiKeys.groqKey) {
        throw new Error("Groq API key not configured");
      }
      return new ChatGroq({
        ...baseConfig,
        apiKey: aiKeys.groqKey,
      }) as unknown as BaseChatModel;

    case "google":
      if (!aiKeys.googleKey) {
        throw new Error("Google API key not configured");
      }
      return new ChatGoogleGenerativeAI({
        ...baseConfig,
        apiKey: aiKeys.googleKey,
      }) as unknown as BaseChatModel;

    default:
      throw new Error(`Unknown provider: ${config.provider}`);
  }
}
