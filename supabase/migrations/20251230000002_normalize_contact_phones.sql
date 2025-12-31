-- =============================================================================
-- Migration: Normalize contact phone numbers to E.164 format
-- =============================================================================
-- Deletes duplicate contacts without + (keeps the one with +)
-- Then adds + prefix to remaining phones
-- =============================================================================

-- Step 1: Delete all data related to contacts without + that have a duplicate with +
-- First, get the IDs of contacts to delete
DELETE FROM chat_histories WHERE contact_id IN (
  SELECT c_without.id
  FROM contacts c_without
  JOIN contacts c_with ON c_with.business_id = c_without.business_id
    AND c_with.phone = '+' || c_without.phone
  WHERE c_without.phone NOT LIKE '+%'
);

DELETE FROM scheduled_actions WHERE contact_id IN (
  SELECT c_without.id
  FROM contacts c_without
  JOIN contacts c_with ON c_with.business_id = c_without.business_id
    AND c_with.phone = '+' || c_without.phone
  WHERE c_without.phone NOT LIKE '+%'
);

DELETE FROM contact_journeys WHERE contact_id IN (
  SELECT c_without.id
  FROM contacts c_without
  JOIN contacts c_with ON c_with.business_id = c_without.business_id
    AND c_with.phone = '+' || c_without.phone
  WHERE c_without.phone NOT LIKE '+%'
);

DELETE FROM contact_memory WHERE contact_id IN (
  SELECT c_without.id
  FROM contacts c_without
  JOIN contacts c_with ON c_with.business_id = c_without.business_id
    AND c_with.phone = '+' || c_without.phone
  WHERE c_without.phone NOT LIKE '+%'
);

DELETE FROM contact_tags WHERE contact_id IN (
  SELECT c_without.id
  FROM contacts c_without
  JOIN contacts c_with ON c_with.business_id = c_without.business_id
    AND c_with.phone = '+' || c_without.phone
  WHERE c_without.phone NOT LIKE '+%'
);

DELETE FROM deals WHERE contact_id IN (
  SELECT c_without.id
  FROM contacts c_without
  JOIN contacts c_with ON c_with.business_id = c_without.business_id
    AND c_with.phone = '+' || c_without.phone
  WHERE c_without.phone NOT LIKE '+%'
);

DELETE FROM messages WHERE contact_id IN (
  SELECT c_without.id
  FROM contacts c_without
  JOIN contacts c_with ON c_with.business_id = c_without.business_id
    AND c_with.phone = '+' || c_without.phone
  WHERE c_without.phone NOT LIKE '+%'
);

DELETE FROM sessions WHERE contact_id IN (
  SELECT c_without.id
  FROM contacts c_without
  JOIN contacts c_with ON c_with.business_id = c_without.business_id
    AND c_with.phone = '+' || c_without.phone
  WHERE c_without.phone NOT LIKE '+%'
);

-- Now delete the duplicate contacts (without +)
DELETE FROM contacts WHERE id IN (
  SELECT c_without.id
  FROM contacts c_without
  JOIN contacts c_with ON c_with.business_id = c_without.business_id
    AND c_with.phone = '+' || c_without.phone
  WHERE c_without.phone NOT LIKE '+%'
);

-- Step 2: Update remaining contacts that don't have + (no duplicates)
UPDATE contacts
SET phone = '+' || phone, updated_at = now()
WHERE phone IS NOT NULL AND phone != '' AND phone NOT LIKE '+%';

-- Step 3: Create trigger to auto-normalize phone on insert/update
CREATE OR REPLACE FUNCTION normalize_phone_number()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.phone IS NOT NULL AND NEW.phone != '' AND NEW.phone NOT LIKE '+%' THEN
    NEW.phone := '+' || NEW.phone;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_normalize_contact_phone ON contacts;
CREATE TRIGGER trg_normalize_contact_phone
  BEFORE INSERT OR UPDATE OF phone ON contacts
  FOR EACH ROW
  EXECUTE FUNCTION normalize_phone_number();
