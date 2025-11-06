// =============================================================================
// API TYPES - Tipos auxiliares para APIs e respostas
// =============================================================================

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface RetryConfig {
  maxRetries: number;
  delayMs: number;
  backoff?: boolean;
}
