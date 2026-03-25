CREATE OR REPLACE FUNCTION clean_checkpoint(p_thread_id TEXT)
RETURNS void AS $$
BEGIN
  DELETE FROM checkpoint_writes WHERE thread_id = p_thread_id;
  DELETE FROM checkpoint_blobs WHERE thread_id = p_thread_id;
  DELETE FROM checkpoints WHERE thread_id = p_thread_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
