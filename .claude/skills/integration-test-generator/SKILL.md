---
name: integration-test-generator
description: Generates comprehensive test scripts and commands for Edge Functions, API integrations, and end-to-end workflows. Creates curl commands, test data, and validation steps.
allowed-tools: Write, Read, Bash
---

# Integration Test Generator

This skill generates test scripts and commands for the Exodus platform.

## Usage

When user requests testing Edge Functions or integrations, use this skill to:

1. Generate curl commands for local and production testing
2. Create test data (contacts, journeys, integrations)
3. Build test scripts for automated testing
4. Provide validation queries to verify results
5. Include debugging commands

## curl Command Patterns

### Local Testing (Supabase CLI)

```bash
# Basic POST request
curl -X POST http://localhost:54321/functions/v1/{function-name} \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $(supabase status | grep 'service_role' | awk '{print $4}')" \
  -d '{
    "field1": "value1",
    "field2": "value2"
  }'

# With anon key
curl -X POST http://localhost:54321/functions/v1/{function-name} \
  -H "Content-Type: application/json" \
  -H "apikey: $(supabase status | grep 'anon key' | awk '{print $3}')" \
  -d '{"test": "data"}'

# OPTIONS request (CORS check)
curl -X OPTIONS http://localhost:54321/functions/v1/{function-name} \
  -H "Access-Control-Request-Method: POST" \
  -H "Origin: http://localhost:3000" \
  -v
```

### Production Testing

```bash
# Production endpoint
curl -X POST https://{PROJECT_REF}.supabase.co/functions/v1/{function-name} \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer {ANON_KEY}" \
  -d '{
    "field1": "value1"
  }'

# With service role key (for testing)
curl -X POST https://{PROJECT_REF}.supabase.co/functions/v1/{function-name} \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer {SERVICE_ROLE_KEY}" \
  -d '{"test": "data"}'
```

## Test Case Patterns

### 1. Success Cases

```bash
# Valid request
echo "Testing: Valid request"
curl -s -X POST http://localhost:54321/functions/v1/send-message \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer SERVICE_ROLE_KEY" \
  -d '{
    "contact_id": "550e8400-e29b-41d4-a716-446655440000",
    "business_id": "550e8400-e29b-41d4-a716-446655440001",
    "message": "Test message"
  }' | jq .

# Expected: { "success": true, "data": {...} }
```

### 2. Validation Error Cases

```bash
# Missing required field
echo "Testing: Missing required field"
curl -s -X POST http://localhost:54321/functions/v1/send-message \
  -H "Content-Type: application/json" \
  -d '{"contact_id": "123"}' | jq .

# Expected: { "success": false, "error": "Missing business_id" }

# Invalid field type
echo "Testing: Invalid field type"
curl -s -X POST http://localhost:54321/functions/v1/send-message \
  -H "Content-Type: application/json" \
  -d '{"contact_id": 123, "message": "test"}' | jq .

# Expected: 400 or validation error

# Invalid UUID format
echo "Testing: Invalid UUID"
curl -s -X POST http://localhost:54321/functions/v1/send-message \
  -H "Content-Type: application/json" \
  -d '{"contact_id": "not-a-uuid", "message": "test"}' | jq .

# Expected: Error response
```

### 3. Resource Not Found Cases

```bash
# Non-existent resource
echo "Testing: Non-existent contact"
curl -s -X POST http://localhost:54321/functions/v1/send-message \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer SERVICE_ROLE_KEY" \
  -d '{
    "contact_id": "00000000-0000-0000-0000-000000000000",
    "business_id": "550e8400-e29b-41d4-a716-446655440001",
    "message": "test"
  }' | jq .

# Expected: { "success": false, "error": "Contact not found" }
```

## Test Data Setup

### SQL for Test Data

```sql
-- Create test business
INSERT INTO businesses (id, name, timezone)
VALUES (
  '550e8400-e29b-41d4-a716-446655440001',
  'Test Business',
  'America/Sao_Paulo'
)
ON CONFLICT (id) DO NOTHING
RETURNING id, name;

-- Create test contact
INSERT INTO contacts (
  id,
  business_id,
  name,
  phone,
  metadata
) VALUES (
  '550e8400-e29b-41d4-a716-446655440000',
  '550e8400-e29b-41d4-a716-446655440001',
  'Test Contact',
  '5511999999999',
  '{"test": true}'::jsonb
)
ON CONFLICT (id) DO NOTHING
RETURNING id, name;

-- Create test integration
INSERT INTO integrations (
  id,
  business_id,
  provider_type,
  service,
  credentials,
  status,
  hash
) VALUES (
  '550e8400-e29b-41d4-a716-446655440002',
  '550e8400-e29b-41d4-a716-446655440001',
  'whatsapp',
  'evolution',
  '{"instance_name": "test", "api_key": "test123"}'::jsonb,
  'active',
  md5(random()::text)::uuid
)
ON CONFLICT (id) DO NOTHING
RETURNING id, service;

-- Create test journey
INSERT INTO journeys (
  id,
  business_id,
  name,
  description,
  trigger_type,
  steps,
  status
) VALUES (
  '550e8400-e29b-41d4-a716-446655440003',
  '550e8400-e29b-41d4-a716-446655440001',
  'Test Journey',
  'Integration test journey',
  'manual',
  '[
    {
      "action_type": "send-message",
      "action_config": {"message": "Hello {{contact.name}}!"},
      "delay_days": 0
    }
  ]'::jsonb,
  'active'
)
ON CONFLICT (id) DO NOTHING
RETURNING id, name;
```

## Automated Test Script Template

```bash
#!/bin/bash
# test-{function-name}.sh

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
FUNCTION_NAME="{function-name}"
BASE_URL="http://localhost:54321/functions/v1"
SERVICE_ROLE_KEY=$(supabase status 2>/dev/null | grep 'service_role key' | awk '{print $4}')

if [ -z "$SERVICE_ROLE_KEY" ]; then
  echo -e "${RED}Error: Supabase not running. Run 'supabase start' first${NC}"
  exit 1
fi

echo "🧪 Testing ${FUNCTION_NAME}"
echo "================================"

# Test 1: Valid request
echo -e "\n${YELLOW}Test 1: Valid request${NC}"
RESPONSE=$(curl -s -X POST "${BASE_URL}/${FUNCTION_NAME}" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ${SERVICE_ROLE_KEY}" \
  -d '{
    "field1": "value1",
    "field2": "value2"
  }')

if echo "$RESPONSE" | jq -e '.success == true' > /dev/null 2>&1; then
  echo -e "${GREEN}✅ PASS${NC}"
else
  echo -e "${RED}❌ FAIL${NC}"
  echo "$RESPONSE" | jq .
  exit 1
fi

# Test 2: Missing required field
echo -e "\n${YELLOW}Test 2: Missing required field${NC}"
RESPONSE=$(curl -s -X POST "${BASE_URL}/${FUNCTION_NAME}" \
  -H "Content-Type: application/json" \
  -d '{}')

if echo "$RESPONSE" | jq -e '.success == false' > /dev/null 2>&1; then
  echo -e "${GREEN}✅ PASS${NC}"
else
  echo -e "${RED}❌ FAIL - Should return error for missing field${NC}"
  echo "$RESPONSE" | jq .
  exit 1
fi

# Test 3: CORS check
echo -e "\n${YELLOW}Test 3: CORS headers${NC}"
HEADERS=$(curl -s -I -X OPTIONS "${BASE_URL}/${FUNCTION_NAME}" \
  -H "Access-Control-Request-Method: POST")

if echo "$HEADERS" | grep -q "Access-Control-Allow-Origin"; then
  echo -e "${GREEN}✅ PASS${NC}"
else
  echo -e "${RED}❌ FAIL - Missing CORS headers${NC}"
  echo "$HEADERS"
  exit 1
fi

# Summary
echo -e "\n================================"
echo -e "${GREEN}✨ All tests passed!${NC}"
```

## Validation Queries

### After Edge Function Execution

```sql
-- Check message was saved
SELECT
  id,
  content,
  role,
  created_at
FROM messages
WHERE contact_id = '550e8400-e29b-41d4-a716-446655440000'
ORDER BY created_at DESC
LIMIT 5;

-- Check session was created/updated
SELECT
  id,
  status,
  last_message_at,
  updated_at
FROM sessions
WHERE contact_id = '550e8400-e29b-41d4-a716-446655440000'
AND status = 'active';

-- Check scheduled_actions created
SELECT
  id,
  action_type,
  scheduled_for,
  status,
  action_config
FROM scheduled_actions
WHERE contact_id = '550e8400-e29b-41d4-a716-446655440000'
ORDER BY scheduled_for;

-- Check contact_journey enrollment
SELECT
  cj.id,
  cj.current_step_index,
  cj.status,
  j.name as journey_name
FROM contact_journeys cj
JOIN journeys j ON j.id = cj.journey_id
WHERE cj.contact_id = '550e8400-e29b-41d4-a716-446655440000';
```

## Performance Testing

```bash
# Single request timing
time curl -s -X POST http://localhost:54321/functions/v1/{function-name} \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer SERVICE_ROLE_KEY" \
  -d '{"test": "data"}' > /dev/null

# Multiple requests (load test)
echo "Running 10 requests..."
for i in {1..10}; do
  (time curl -s -X POST http://localhost:54321/functions/v1/{function-name} \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer SERVICE_ROLE_KEY" \
    -d '{"test": "data"}' > /dev/null) 2>&1 | grep real
done

# Parallel requests
echo "Running 5 parallel requests..."
for i in {1..5}; do
  curl -s -X POST http://localhost:54321/functions/v1/{function-name} \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer SERVICE_ROLE_KEY" \
    -d '{"test": "data"}' &
done
wait
```

## Integration-Specific Tests

### Journey System

```bash
# Test journey enrollment
curl -X POST http://localhost:54321/functions/v1/start-journey \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer SERVICE_ROLE_KEY" \
  -d '{
    "contact_id": "550e8400-e29b-41d4-a716-446655440000",
    "journey_id": "550e8400-e29b-41d4-a716-446655440003",
    "business_id": "550e8400-e29b-41d4-a716-446655440001"
  }'

# Verify scheduled_actions created
echo "Checking scheduled actions..."
supabase db psql -c "
SELECT
  action_type,
  scheduled_for,
  status
FROM scheduled_actions
WHERE contact_id = '550e8400-e29b-41d4-a716-446655440000'
ORDER BY scheduled_for;
"

# Manually trigger action processor
curl -X POST http://localhost:54321/functions/v1/process-scheduled-actions \
  -H "Content-Type: application/json"
```

### Web Scraping

```bash
# Test Worker Server health
curl https://exodus-scraping-worker.up.railway.app/health | jq .

# Test scraping via Edge Function
curl -X POST http://localhost:54321/functions/v1/web_scraping \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer SERVICE_ROLE_KEY" \
  -d '{
    "task": "Get the title of https://example.com",
    "url": "https://example.com"
  }' | jq .

# Test caching (second request should be faster)
echo "First request (no cache):"
time curl -s -X POST http://localhost:54321/functions/v1/web_scraping \
  -H "Content-Type: application/json" \
  -d '{"task": "Get title", "url": "https://example.com"}' | jq -r '.cached'

echo "Second request (should be cached):"
time curl -s -X POST http://localhost:54321/functions/v1/web_scraping \
  -H "Content-Type: application/json" \
  -d '{"task": "Get title", "url": "https://example.com"}' | jq -r '.cached'
```

## Debugging Commands

```bash
# View function logs
supabase functions logs {function-name} --follow

# View recent errors only
supabase functions logs {function-name} | grep "❌"

# View performance metrics
supabase functions logs {function-name} | grep "elapsed_ms"

# Check database for errors
supabase db psql -c "
SELECT
  sa.id,
  sa.action_type,
  sa.error_message,
  sa.retry_count,
  c.name as contact_name
FROM scheduled_actions sa
JOIN contacts c ON c.id = sa.contact_id
WHERE sa.status = 'failed'
ORDER BY sa.scheduled_for DESC
LIMIT 10;
"

# Check Worker Server logs (Railway)
railway logs --tail 100
```

## Test Checklist

Generated test must include:

- [ ] Success case tests
- [ ] Validation error tests (missing fields, invalid types)
- [ ] Resource not found tests
- [ ] CORS verification
- [ ] Test data setup SQL
- [ ] Validation queries for results
- [ ] Performance timing
- [ ] Debugging commands
- [ ] Clear expected outcomes
- [ ] Automated test script (if appropriate)

## Example Usage

**User:** "Create tests for send-message Edge Function"

**Generated:**

1. **Test script:** `test-send-message.sh`
2. **Test data SQL:** Setup for business, contact, integration
3. **Success case:** Valid message send
4. **Error cases:** Missing fields, invalid UUIDs
5. **CORS test:** OPTIONS request
6. **Validation queries:** Check messages and sessions tables
7. **Performance test:** Timing multiple requests
8. **Debugging:** Log viewing commands

## Notes

- Always test locally before production
- Use consistent test UUIDs for repeatability
- Clean up test data after testing
- Monitor logs for unexpected errors
- Test both anon and service_role keys
- Verify CORS for browser-based clients
- Check RLS policies work correctly
- Test with realistic data volumes
