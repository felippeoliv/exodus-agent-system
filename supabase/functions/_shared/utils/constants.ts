// =============================================================================
// CONSTANTS - Centralized magic numbers and configuration defaults
// =============================================================================

/** Maximum messages the orchestrator will process per turn */
export const MAX_MESSAGES_PER_TURN = 10;

/** Default delay between sequential messages in seconds */
export const DEFAULT_MESSAGE_DELAY_SECONDS = 1;

/** Maximum inline media size in bytes (20MB) */
export const MAX_INLINE_SIZE_BYTES = 20 * 1024 * 1024;

/** Session lock expiry in seconds (for Redis-based locking) */
export const SESSION_LOCK_EXPIRY_SECONDS = 120;

/** Maximum wait time for polling operations in ms (5 minutes) */
export const MAX_POLL_WAIT_MS = 300_000;

/** Default session timeout in minutes */
export const DEFAULT_SESSION_TIMEOUT_MINUTES = 30;

/** Default memory window (number of messages for LangChain context) */
export const DEFAULT_MEMORY_WINDOW = 20;

/** Maximum retry attempts for external API calls */
export const DEFAULT_MAX_RETRIES = 3;

/** Default retry delay in ms */
export const DEFAULT_RETRY_DELAY_MS = 1000;
