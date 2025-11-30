-- =============================================================================
-- Migration: Adiciona constraint para garantir 1 deal open por contact+agent
-- =============================================================================
-- Regra de negócio:
--   - Apenas 1 deal com status='open' por combinação contact_id + agent_id
--   - Deals won/lost não contam (podem existir múltiplos históricos)
--   - Isso permite criar novo deal quando o anterior foi fechado
-- =============================================================================

-- Partial unique index: só aplica para deals com status='open'
CREATE UNIQUE INDEX IF NOT EXISTS idx_deals_unique_open_per_contact_agent
ON deals (contact_id, agent_id)
WHERE status = 'open';

-- Comentário explicativo
COMMENT ON INDEX idx_deals_unique_open_per_contact_agent IS
'Garante que cada contato tenha no máximo 1 deal aberto por agent. Deals won/lost não são afetados.';
