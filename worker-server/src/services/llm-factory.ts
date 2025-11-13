import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { ChatAnthropic } from "@langchain/anthropic";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";
import { log } from "../utils/logger.js";

export type LLMProvider = "anthropic" | "google" | "openai" | "groq";

export interface LLMConfig {
  provider: LLMProvider;
  model: string;
  temperature?: number;
  maxTokens?: number;
}

/**
 * Factory para criar instâncias de LLM baseado no provider configurado
 *
 * Suporta:
 * - Anthropic (Claude)
 * - Google (Gemini)
 * - OpenAI (GPT)
 * - Groq (Llama, Mixtral)
 */
export function createLLM(config: LLMConfig): BaseChatModel {
  const { provider, model, temperature = 0.7, maxTokens = 4096 } = config;

  log.info("Creating LLM instance", { provider, model, temperature, maxTokens });

  switch (provider) {
    case "anthropic":
      return new ChatAnthropic({
        modelName: model,
        temperature,
        maxTokens,
        apiKey: process.env.ANTHROPIC_API_KEY,
      });

    case "google":
      return new ChatGoogleGenerativeAI({
        modelName: model,
        temperature,
        maxOutputTokens: maxTokens,
        apiKey: process.env.GOOGLE_API_KEY,
      }) as any; // Type assertion to avoid recursive type error

    case "openai":
      return new ChatOpenAI({
        modelName: model,
        temperature,
        maxTokens,
        openAIApiKey: process.env.OPENAI_API_KEY,
      }) as any; // Type assertion to avoid recursive type error

    case "groq":
      return new ChatOpenAI({
        modelName: model,
        temperature,
        maxTokens,
        openAIApiKey: process.env.GROQ_API_KEY,
        configuration: {
          baseURL: "https://api.groq.com/openai/v1",
        },
      }) as any; // Type assertion to avoid recursive type error

    default:
      throw new Error(`Unsupported LLM provider: ${provider}`);
  }
}

/**
 * Cria LLM a partir de variáveis de ambiente
 */
export function createLLMFromEnv(): BaseChatModel {
  const provider = (process.env.LLM_PROVIDER || "google") as LLMProvider;
  const model = process.env.LLM_MODEL || getDefaultModel(provider);
  const temperature = process.env.LLM_TEMPERATURE
    ? parseFloat(process.env.LLM_TEMPERATURE)
    : 0.7;
  const maxTokens = process.env.LLM_MAX_TOKENS
    ? parseInt(process.env.LLM_MAX_TOKENS)
    : 4096;

  return createLLM({ provider, model, temperature, maxTokens });
}

/**
 * Retorna modelo padrão para cada provider
 */
function getDefaultModel(provider: LLMProvider): string {
  const defaults: Record<LLMProvider, string> = {
    anthropic: "claude-sonnet-4-5-20250929",
    google: "gemini-2.5-pro-exp-0827",
    openai: "gpt-4o",
    groq: "llama-3.1-70b-versatile",
  };

  return defaults[provider];
}

/**
 * Estima custo aproximado por 1M tokens para cada modelo
 * Usado para logging e monitoramento
 */
export function estimateCost(provider: LLMProvider, model: string): {
  inputCostPer1M: number;
  outputCostPer1M: number;
} {
  // Valores aproximados (atualizar conforme pricing oficial)
  const costs: Record<string, { inputCostPer1M: number; outputCostPer1M: number }> = {
    // Anthropic
    "claude-sonnet-4-5-20250929": { inputCostPer1M: 3.0, outputCostPer1M: 15.0 },
    "claude-3-5-sonnet-20241022": { inputCostPer1M: 3.0, outputCostPer1M: 15.0 },
    "claude-3-haiku-20240307": { inputCostPer1M: 0.25, outputCostPer1M: 1.25 },

    // Google
    "gemini-2.5-pro-exp-0827": { inputCostPer1M: 0.0, outputCostPer1M: 0.0 }, // Free during preview
    "gemini-2.0-flash-exp": { inputCostPer1M: 0.0, outputCostPer1M: 0.0 }, // Free
    "gemini-1.5-pro": { inputCostPer1M: 1.25, outputCostPer1M: 5.0 },
    "gemini-1.5-flash": { inputCostPer1M: 0.075, outputCostPer1M: 0.3 },

    // OpenAI
    "gpt-4o": { inputCostPer1M: 2.5, outputCostPer1M: 10.0 },
    "gpt-4o-mini": { inputCostPer1M: 0.15, outputCostPer1M: 0.6 },

    // Groq (free tier com rate limits)
    "llama-3.1-70b-versatile": { inputCostPer1M: 0.0, outputCostPer1M: 0.0 },
    "mixtral-8x7b-32768": { inputCostPer1M: 0.0, outputCostPer1M: 0.0 },
  };

  return costs[model] || { inputCostPer1M: 0, outputCostPer1M: 0 };
}
