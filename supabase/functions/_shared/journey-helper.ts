// =============================================================================
// JOURNEY HELPER - Utilitários para sistema de journeys
// =============================================================================

import type {
  AgentJourneyStep,
  JourneyVariableContext,
  ScheduleMode,
} from "@/types";
import { logger } from "./logger.ts";

// Tipos locais para metadata (evita dependências circulares)
type ContactMetadata = Record<string, unknown>;
type DealMetadata = Record<string, unknown>;
type SessionMetadata = Record<string, unknown>;

/**
 * Resolve variáveis dinâmicas em um template string
 * Sintaxe: {{path.to.value}}
 *
 * Exemplos:
 * - "{{contact.name}}" → "João Silva"
 * - "{{deal.custom_fields.budget}}" → "50000"
 * - "{{env.TWILIO_TOKEN}}" → "abc123xyz"
 *
 * @param template String com variáveis {{...}}
 * @param context Objeto com dados disponíveis (contact, agent, deal, etc)
 * @returns String com variáveis substituídas
 */
export function resolveVariables(
  template: string,
  context: JourneyVariableContext,
): string {
  return template.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
    const value = path
      .trim()
      .split(".")
      .reduce((obj: JourneyVariableContext | unknown, key: string): unknown => {
        if (obj && typeof obj === "object" && key in obj) {
          return (obj as Record<string, unknown>)[key];
        }
        return undefined;
      }, context as JourneyVariableContext | unknown);

    // Se valor não encontrado, mantém a variável original
    return value !== undefined && value !== null ? String(value) : match;
  });
}

/**
 * Resolve variáveis em um objeto JSON profundamente
 * Usado para processar action_config antes de chamar tools
 *
 * @param obj Objeto com possíveis variáveis {{...}}
 * @param context Contexto de variáveis
 * @returns Objeto com variáveis resolvidas
 */
export function resolveObjectVariables(
  obj: Record<string, unknown>,
  context: JourneyVariableContext,
): Record<string, unknown> {
  const resolved: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === "string") {
      resolved[key] = resolveVariables(value, context);
    } else if (
      typeof value === "object" && value !== null && !Array.isArray(value)
    ) {
      resolved[key] = resolveObjectVariables(
        value as Record<string, unknown>,
        context,
      );
    } else if (Array.isArray(value)) {
      resolved[key] = value.map((item) =>
        typeof item === "string"
          ? resolveVariables(item, context)
          : typeof item === "object" && item !== null
          ? resolveObjectVariables(item as Record<string, unknown>, context)
          : item
      );
    } else {
      resolved[key] = value;
    }
  }

  return resolved;
}

/**
 * Constrói contexto de variáveis a partir de entidades do banco
 *
 * @param params Entidades do banco (contact, agent, etc)
 * @returns Contexto formatado para resolveVariables()
 */
export function buildVariableContext(params: {
  contact: {
    id: string;
    name?: string;
    phone: string;
    email?: string;
    custom_fields?: ContactMetadata;
  };
  agent: {
    id: string;
    name: string;
  };
  business: {
    id: string;
    name: string;
  };
  deal?: {
    id: string;
    title?: string;
    value?: number;
    status: string;
    custom_fields?: DealMetadata;
  } | null;
  session?: {
    id: string;
    metadata?: SessionMetadata;
  } | null;
  journey?: {
    id: string;
    name: string;
  } | null;
  envWhitelist?: Record<string, string>;
}): JourneyVariableContext {
  return {
    contact: {
      id: params.contact.id,
      name: params.contact.name,
      phone: params.contact.phone,
      email: params.contact.email,
      custom_fields: params.contact.custom_fields || ({} as ContactMetadata),
    },
    agent: {
      id: params.agent.id,
      name: params.agent.name,
    },
    business: {
      id: params.business.id,
      name: params.business.name,
    },
    deal: params.deal
      ? {
        id: params.deal.id,
        status: params.deal.status,
        custom_fields: params.deal.custom_fields || {},
      }
      : undefined,
    session: params.session
      ? {
        id: params.session.id,
        metadata: params.session.metadata || {},
      }
      : undefined,
    journey: params.journey
      ? {
        id: params.journey.id,
        name: params.journey.name,
      }
      : undefined,
    env: params.envWhitelist || {},
  };
}

/**
 * Calcula timestamp UTC para agendamento de ação
 *
 * @param day Dias após início da journey (0 = hoje)
 * @param time Horário desejado (ex: "08:00:00")
 * @param timezone IANA timezone (ex: "America/Sao_Paulo")
 * @param baseDate Data/hora de referência (default: now)
 * @returns ISO string UTC
 */
export function calculateScheduledTime(
  day: number,
  time: string,
  timezone: string,
  baseDate?: Date,
): string {
  const base = baseDate || new Date();

  // Resolve the target calendar date in the desired timezone.
  // We use Intl to find what date it is "now" (baseDate) in the target timezone,
  // then add `day` days to that calendar date.
  const baseDateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const baseParts = baseDateFormatter.formatToParts(base);
  const basePartsObj: Record<string, string> = {};
  baseParts.forEach((p) => {
    if (p.type !== "literal") basePartsObj[p.type] = p.value;
  });

  const baseCalendarDate = new Date(
    `${basePartsObj.year}-${basePartsObj.month}-${basePartsObj.day}T00:00:00Z`,
  );
  baseCalendarDate.setUTCDate(baseCalendarDate.getUTCDate() + day);

  const targetYear = baseCalendarDate.getUTCFullYear();
  const targetMonth = String(baseCalendarDate.getUTCMonth() + 1).padStart(
    2,
    "0",
  );
  const targetDay = String(baseCalendarDate.getUTCDate()).padStart(2, "0");

  // Parse time (HH:MM:SS)
  const [hours, minutes, seconds = 0] = time.split(":").map(Number);

  // Strategy: We want to find the UTC instant that corresponds to
  // "targetYear-targetMonth-targetDay hours:minutes:seconds" in the given timezone.
  //
  // We use a binary-search-like approach via Intl.DateTimeFormat:
  // 1. Start with a UTC guess assuming the local time IS UTC.
  // 2. Format that guess in the target timezone to see what local time it maps to.
  // 3. Compute the difference and adjust.
  //
  // This correctly handles DST transitions and all IANA timezones.

  const targetLocalStr = `${targetYear}-${targetMonth}-${targetDay}T${
    String(hours).padStart(2, "0")
  }:${String(minutes).padStart(2, "0")}:${
    String(seconds).padStart(2, "0")
  }Z`;

  try {
    // First guess: treat desired local time as UTC
    const guessUTC = new Date(targetLocalStr);

    // Format the guess in the target timezone to see what local time we get
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });

    const parts = formatter.formatToParts(guessUTC);
    const pObj: Record<string, string> = {};
    parts.forEach((p) => {
      if (p.type !== "literal") pObj[p.type] = p.value;
    });

    // What local time did our UTC guess produce in the target timezone?
    const actualLocalStr =
      `${pObj.year}-${pObj.month}-${pObj.day}T${pObj.hour}:${pObj.minute}:${pObj.second}Z`;
    const actualLocal = new Date(actualLocalStr);

    // The offset is: actualLocal - guessUTC (in ms)
    // To get the correct UTC, we subtract this offset from the guess.
    const offsetMs = actualLocal.getTime() - guessUTC.getTime();
    const correctedUTC = new Date(guessUTC.getTime() - offsetMs);

    return correctedUTC.toISOString();
  } catch (error) {
    // Fallback: assume UTC if timezone is invalid
    logger.warn(`Invalid timezone ${timezone}, falling back to UTC`, {
      error: String(error),
    });
    return new Date(targetLocalStr).toISOString();
  }
}

/**
 * Valida se action_config tem todas as variáveis necessárias
 * Retorna array de variáveis faltantes
 *
 * @param config Objeto action_config
 * @param context Contexto de variáveis disponíveis
 * @returns Array de variáveis não resolvidas (ex: ["deal.value", "contact.email"])
 */
export function validateVariables(
  config: Record<string, unknown>,
  context: JourneyVariableContext,
): string[] {
  const missingVars: Set<string> = new Set();

  function checkValue(value: unknown): void {
    if (typeof value === "string") {
      const matches = value.matchAll(/\{\{([^}]+)\}\}/g);
      for (const match of matches) {
        const path = match[1].trim();
        const resolved = path.split(".").reduce(
          (obj: JourneyVariableContext | unknown, key: string): unknown =>
            obj && typeof obj === "object" && key in obj
              ? (obj as Record<string, unknown>)[key]
              : undefined,
          context as JourneyVariableContext | unknown,
        );
        if (resolved === undefined || resolved === null) {
          missingVars.add(path);
        }
      }
    } else if (typeof value === "object" && value !== null) {
      if (Array.isArray(value)) {
        value.forEach(checkValue);
      } else {
        Object.values(value as Record<string, unknown>).forEach(checkValue);
      }
    }
  }

  checkValue(config);
  return Array.from(missingVars);
}

/**
 * Extrai todas as variáveis usadas em um template
 *
 * @param template String com variáveis {{...}}
 * @returns Array de paths de variáveis (ex: ["contact.name", "deal.value"])
 */
export function extractVariables(template: string): string[] {
  const matches = template.matchAll(/\{\{([^}]+)\}\}/g);
  return Array.from(matches).map((match) => match[1].trim());
}

/**
 * Parâmetros para calcular o scheduled_for de um step
 */
export interface CalculateStepScheduleParams {
  step: AgentJourneyStep;
  journeyStartDate: Date;
  previousStepScheduledFor?: Date;
}

/**
 * Resultado do cálculo de agendamento
 */
export interface StepScheduleResult {
  scheduledFor: string; // ISO string UTC
  isImmediate: boolean; // Se true, pode ser executado inline
}

/**
 * Calcula o timestamp de agendamento para um step baseado em seu schedule_mode
 *
 * @param params Parâmetros incluindo step, data de início e step anterior
 * @returns Objeto com scheduledFor (ISO string) e flag isImmediate
 * @throws Error se step relativo não tiver referência anterior
 *
 * @example
 * // Step absoluto (dia 2 às 08:00)
 * calculateStepScheduledTime({ step: { schedule_mode: 'absolute', day: 2, time: '08:00:00' }, journeyStartDate })
 *
 * // Step imediato
 * calculateStepScheduledTime({ step: { schedule_mode: 'immediate' }, journeyStartDate })
 *
 * // Step 30min após anterior
 * calculateStepScheduledTime({ step: { schedule_mode: 'relative_previous', delay_minutes: 30 }, journeyStartDate, previousStepScheduledFor })
 */
export function calculateStepScheduledTime(
  params: CalculateStepScheduleParams,
): StepScheduleResult {
  const { step, journeyStartDate, previousStepScheduledFor } = params;
  const mode: ScheduleMode = step.schedule_mode || "absolute";

  switch (mode) {
    case "immediate": {
      // Executa imediatamente (agora)
      return {
        scheduledFor: new Date().toISOString(),
        isImmediate: true,
      };
    }

    case "relative_previous": {
      // Delay relativo ao step anterior
      if (!previousStepScheduledFor) {
        throw new Error(
          `Step ${step.step} has schedule_mode='relative_previous' but no previous step scheduled_for provided`,
        );
      }
      const delayMs = (step.delay_minutes || 0) * 60 * 1000;
      const scheduledFor = new Date(
        previousStepScheduledFor.getTime() + delayMs,
      );
      return {
        scheduledFor: scheduledFor.toISOString(),
        isImmediate: false,
      };
    }

    case "relative_start": {
      // Delay relativo ao início da journey
      const delayMs = (step.delay_minutes || 0) * 60 * 1000;
      const scheduledFor = new Date(journeyStartDate.getTime() + delayMs);
      return {
        scheduledFor: scheduledFor.toISOString(),
        isImmediate: false,
      };
    }

    case "absolute":
    default: {
      // Agendamento absoluto (comportamento legado)
      if (step.day === null || step.day === undefined || !step.time) {
        throw new Error(
          `Step ${step.step} has schedule_mode='absolute' but missing day or time`,
        );
      }
      const scheduledFor = calculateScheduledTime(
        step.day,
        step.time,
        step.timezone || "America/Sao_Paulo",
        journeyStartDate,
      );
      return {
        scheduledFor,
        isImmediate: false,
      };
    }
  }
}

/**
 * Calcula scheduled_for para todos os steps de uma journey
 * Retorna array na mesma ordem dos steps
 *
 * @param steps Lista de steps ordenados por step number
 * @param journeyStartDate Data de início da journey
 * @returns Array de StepScheduleResult na mesma ordem
 */
export function calculateAllStepsSchedule(
  steps: AgentJourneyStep[],
  journeyStartDate: Date,
): StepScheduleResult[] {
  const results: StepScheduleResult[] = [];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const previousScheduledFor = i > 0
      ? new Date(results[i - 1].scheduledFor)
      : undefined;

    const result = calculateStepScheduledTime({
      step,
      journeyStartDate,
      previousStepScheduledFor: previousScheduledFor,
    });

    results.push(result);
  }

  return results;
}
