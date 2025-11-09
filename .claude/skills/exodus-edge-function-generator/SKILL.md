---
name: exodus-edge-function-generator
description: Generates complete Supabase Edge Functions following Exodus patterns and best practices. Creates function boilerplate with CORS, logging, validation, type safety, and standardized responses.
allowed-tools: Write, Read, Edit, Bash
---

# Exodus Edge Function Generator

This skill generates production-ready Supabase Edge Functions following Exodus platform patterns.

## Usage

When user requests creating a new Edge Function or tool, use this skill to:

1. Generate function boilerplate with all required patterns
2. Create proper TypeScript interfaces
3. Set up CORS handling
4. Add structured logging
5. Implement validation
6. Add journey tool support (if requested)

## Pattern

Generate functions following this exact structure:

```typescript
// =============================================================================
// {FUNCTION_NAME} - {Brief description}
// =============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { logger } from "../_shared/logger.ts";
import type { Database } from "../_shared/types/database.types.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface RequestPayload {
  // Define specific fields for this function
  business_id: string;
  // Add other required fields
}

serve(async (req) => {
  // CORS handling
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const start = performance.now();

  try {
    // Parse request
    const body: RequestPayload = await req.json();

    // Validation
    if (!body.business_id) {
      return new Response(
        JSON.stringify({ success: false, error: "Missing business_id" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Logging context
    const logCtx = {
      businessId: body.business_id,
    };

    logger.info("Starting operation", logCtx);

    // Supabase client
    const supabase = createClient<Database>(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // TODO: Implement business logic here

    const elapsed = performance.now() - start;
    logger.success("Operation completed", { ...logCtx, elapsed_ms: elapsed });

    return new Response(
      JSON.stringify({ success: true, data: {} }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error("Operation failed", { error: errorMessage });

    return new Response(
      JSON.stringify({ success: false, error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
```

## Journey Tool Support

If the function is a journey tool, add variable resolution:

```typescript
import { resolveVariables, type JourneyVariableContext } from "../_shared/journey-helper.ts";

// After fetching necessary data (contact, deal, agent, business)
if (body.action_config) {
  const context: JourneyVariableContext = {
    contact: contactData,
    deal: dealData,
    agent: agentData,
    business: businessData,
  };

  const resolvedConfigString = resolveVariables(
    JSON.stringify(body.action_config),
    context
  );
  const resolvedConfig = JSON.parse(resolvedConfigString);

  // Use resolvedConfig for the operation
}
```

## Checklist

Generated function must have:

- [ ] Header comment with function name and description
- [ ] CORS headers and OPTIONS handling
- [ ] RequestPayload interface
- [ ] Input validation
- [ ] Structured logging with logCtx
- [ ] Performance measurement (start/elapsed)
- [ ] Supabase client setup
- [ ] Try-catch error handling
- [ ] Standardized response format: `{ success: boolean, data?, error? }`
- [ ] No `any` types
- [ ] No hardcoded values (use Deno.env.get)

## Example Usage

**User:** "Create an Edge Function to add tags to contacts"

**Generated:**
- File: `supabase/functions/add-contact-tag/index.ts`
- Interface: `RequestPayload` with `contact_id`, `tag_name`, `business_id`
- Validation: Check required fields
- Logic: Find or create tag, create contact_tags entry
- Response: Return success with tag data

## Testing

After generation, create test commands:

```bash
# Test locally
curl -X POST http://localhost:54321/functions/v1/{function-name} \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer SERVICE_ROLE_KEY" \
  -d '{
    "business_id": "test-id",
    "field1": "value1"
  }'
```

## Notes

- Always follow Exodus naming conventions (kebab-case for function names)
- Import types from `_shared/types/`
- Use logger with emoji indicators (ℹ️ ✅ ⚠️ ❌)
- Keep functions focused on single responsibility
- Extract complex logic to `_shared/` helpers if needed
