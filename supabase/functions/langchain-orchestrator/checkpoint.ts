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
//
// Cleanup uses the `clean_checkpoint` RPC (single transaction) with a
// graceful fallback to 3 sequential DELETEs for environments where the
// migration has not yet been applied.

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
 * Deletes all checkpoint data for a thread_id via a single PostgreSQL
 * transaction (clean_checkpoint RPC). Falls back to 3 sequential DELETEs
 * when the RPC function does not exist yet (graceful migration path).
 */
export async function cleanCorruptedCheckpoint(
  threadId: string,
): Promise<void> {
  const { error: rpcErr } = await supabase.rpc("clean_checkpoint", {
    p_thread_id: threadId,
  });

  if (!rpcErr) {
    return;
  }

  // The RPC function may not exist if the migration hasn't been applied yet.
  // PGRST202 = function not found; fall back to individual DELETEs.
  const isNotFound = rpcErr.code === "PGRST202" ||
    rpcErr.message.toLowerCase().includes("could not find the function");

  if (!isNotFound) {
    logger.warn("clean_checkpoint RPC failed", {
      error: rpcErr.message,
      data: { threadId },
    });
    return;
  }

  logger.warn(
    "clean_checkpoint RPC not found — falling back to sequential deletes",
    { data: { threadId } },
  );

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
