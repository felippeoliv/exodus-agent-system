import { logger } from "../_shared/core/logger.ts";
import { supabase } from "../_shared/core/supabase.ts";

// =============================================================================
// CHECKPOINT CORRUPTION HANDLER
// =============================================================================
// LangGraph persists tool_use + tool_result pairs in checkpoints. If a tool
// fails mid-execution (timeout, HTTP error), the checkpoint may contain
// tool_use blocks without matching tool_result blocks. Subsequent invocations
// with the same thread_id will fail with INVALID_TOOL_RESULTS from the API.
//
// This helper detects and cleans corrupted checkpoints by deleting all
// checkpoint data for the affected thread_id, allowing a fresh start.

/**
 * Detects if an error is caused by corrupted checkpoint (orphaned tool_use)
 */
export function isCorruptedCheckpointError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    (msg.includes("tool_use") && msg.includes("tool_result")) ||
    msg.includes("INVALID_TOOL_RESULTS") ||
    msg.includes("tool_use` ids were found without")
  );
}

/**
 * Deletes all checkpoint data for a thread_id, allowing a fresh conversation.
 * Deletion order: writes -> blobs -> checkpoints (respects implicit FK ordering).
 */
export async function cleanCorruptedCheckpoint(
  threadId: string,
): Promise<void> {
  const { error: writesErr } = await supabase
    .from("checkpoint_writes")
    .delete()
    .eq("thread_id", threadId);

  if (writesErr) {
    logger.warn("Failed to clean checkpoint_writes", {
      error: writesErr.message,
      data: { threadId },
    });
  }

  const { error: blobsErr } = await supabase
    .from("checkpoint_blobs")
    .delete()
    .eq("thread_id", threadId);

  if (blobsErr) {
    logger.warn("Failed to clean checkpoint_blobs", {
      error: blobsErr.message,
      data: { threadId },
    });
  }

  const { error: checkpointsErr } = await supabase
    .from("checkpoints")
    .delete()
    .eq("thread_id", threadId);

  if (checkpointsErr) {
    logger.warn("Failed to clean checkpoints", {
      error: checkpointsErr.message,
      data: { threadId },
    });
  }
}
