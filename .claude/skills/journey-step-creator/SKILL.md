---
name: journey-step-creator
description: Creates journey step configurations with proper action types, variable resolution, scheduling, and retry logic. Helps build multi-step automated workflows.
allowed-tools: Read, Write, Edit, Grep
---

# Journey Step Creator

This skill generates journey step configurations for the Exodus journey system.

## Usage

When user requests creating journey workflows, use this skill to:

1. Design journey steps with proper action types
2. Configure variable resolution with `{{variable}}` syntax
3. Set up scheduling (delay_days, time_of_day)
4. Define conditions (future feature)
5. Ensure steps work together as a cohesive workflow

## Journey Step Structure

```typescript
{
  action_type: string;        // Edge Function name (e.g., "send-message")
  action_config: object;      // Parameters for the tool (supports {{variables}})
  delay_days?: number;        // Days to wait before executing (default: 0)
  time_of_day?: string;       // "HH:MM" format (default: "09:00")
  conditions?: object;        // Future: conditional execution
}
```

## Available Action Types

Common Edge Functions that can be used as journey actions:

- `send-message` - Send WhatsApp message
- `add-contact-tag` - Tag a contact
- `remove-contact-tag` - Remove tag from contact
- `save-contact-data` - Update contact metadata
- `update-deal` - Change deal pipeline stage
- `http-request` - Generic HTTP call
- `web_scraping` - Web scraping via Worker Server
- `transfer-agent` - Transfer to different agent

## Variable Resolution

Variables use `{{path.to.value}}` syntax:

### Available Paths

**Contact variables:**
- `{{contact.id}}` - Contact UUID
- `{{contact.name}}` - Contact name
- `{{contact.phone}}` - Contact phone number
- `{{contact.metadata.KEY}}` - Custom contact metadata field

**Deal variables:**
- `{{deal.id}}` - Deal UUID
- `{{deal.value}}` - Deal monetary value
- `{{deal.metadata.KEY}}` - Custom deal metadata field

**Agent variables:**
- `{{agent.id}}` - Agent UUID
- `{{agent.name}}` - Agent name

**Business variables:**
- `{{business.id}}` - Business UUID
- `{{business.name}}` - Business name
- `{{business.timezone}}` - Business timezone

### Example

```json
{
  "action_type": "send-message",
  "action_config": {
    "message": "Hello {{contact.name}}! Your deal for {{deal.metadata.item_name}} worth R$ {{deal.value}} is being processed.",
    "integration_id": "{{business.default_integration_id}}"
  }
}
```

At runtime, this resolves to:
```
"Hello John! Your deal for Notebook Dell worth R$ 5000 is being processed."
```

## Scheduling Logic

### delay_days

Number of days to wait from enrollment or previous step:

- `0` - Execute immediately (or at specified time_of_day today)
- `1` - Execute tomorrow
- `7` - Execute in one week

### time_of_day

Time to execute in "HH:MM" 24-hour format:

- `"09:00"` - 9 AM (default if not specified)
- `"14:30"` - 2:30 PM
- `"18:00"` - 6 PM

**Important:** Time is in the business's timezone (default: America/Sao_Paulo)

### Examples

```json
{
  "delay_days": 0,
  "time_of_day": "10:00"
}
// Executes today at 10 AM (if enrolled before 10 AM)
// Or tomorrow at 10 AM (if enrolled after 10 AM)

{
  "delay_days": 1,
  "time_of_day": "09:00"
}
// Executes tomorrow at 9 AM

{
  "delay_days": 7,
  "time_of_day": "15:00"
}
// Executes in 7 days at 3 PM
```

## Common Journey Patterns

### 1. Welcome Series

```json
{
  "name": "Welcome Series",
  "trigger_type": "manual",
  "steps": [
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Welcome to {{business.name}}, {{contact.name}}! 👋",
        "integration_id": "{{business.default_integration_id}}"
      },
      "delay_days": 0,
      "time_of_day": "09:00"
    },
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Here's how to get started with our service..."
      },
      "delay_days": 1,
      "time_of_day": "10:00"
    },
    {
      "action_type": "add-contact-tag",
      "action_config": {
        "tag_name": "onboarded"
      },
      "delay_days": 3
    }
  ]
}
```

### 2. Price Monitoring Journey

```json
{
  "name": "Daily Price Check",
  "trigger_type": "scheduled",
  "trigger_config": {
    "schedule": "0 9 * * *",
    "timezone": "America/Sao_Paulo"
  },
  "steps": [
    {
      "action_type": "web_scraping",
      "action_config": {
        "task": "Check price of {{deal.metadata.item_name}} on Mercado Livre and return the lowest price",
        "url": "https://www.mercadolivre.com.br",
        "timeout": 120000
      },
      "delay_days": 0,
      "time_of_day": "09:00"
    },
    {
      "action_type": "save-contact-data",
      "action_config": {
        "metadata": {
          "last_price_check": "{{scraping_result}}"
        }
      },
      "delay_days": 0,
      "time_of_day": "09:30"
    },
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Price update for {{deal.metadata.item_name}}: {{scraping_result}}"
      },
      "delay_days": 0,
      "time_of_day": "10:00"
    }
  ]
}
```

### 3. Follow-up Sequence

```json
{
  "name": "Sales Follow-up",
  "trigger_type": "manual",
  "steps": [
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Thanks for your interest in {{deal.metadata.item_name}}!"
      },
      "delay_days": 0
    },
    {
      "action_type": "add-contact-tag",
      "action_config": {
        "tag_name": "follow-up-sent"
      },
      "delay_days": 0
    },
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Do you have any questions about the product?"
      },
      "delay_days": 2,
      "time_of_day": "14:00"
    },
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Final reminder - special offer ends soon! 🎉"
      },
      "delay_days": 5,
      "time_of_day": "10:00"
    },
    {
      "action_type": "update-deal",
      "action_config": {
        "stage": "closed-lost"
      },
      "delay_days": 7,
      "time_of_day": "09:00"
    }
  ]
}
```

### 4. Data Collection Journey

```json
{
  "name": "Customer Survey",
  "trigger_type": "manual",
  "steps": [
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Hi {{contact.name}}! We'd love your feedback. What did you think of our service?"
      },
      "delay_days": 1
    },
    {
      "action_type": "save-contact-data",
      "action_config": {
        "metadata": {
          "survey_sent_at": "{{now}}"
        }
      },
      "delay_days": 1
    },
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Quick reminder - we'd appreciate your feedback! 🙏"
      },
      "delay_days": 3
    },
    {
      "action_type": "add-contact-tag",
      "action_config": {
        "tag_name": "survey-completed"
      },
      "delay_days": 7
    }
  ]
}
```

### 5. Multi-Stage Sales Process

```json
{
  "name": "Enterprise Sales Process",
  "trigger_type": "manual",
  "steps": [
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Welcome to our enterprise sales process, {{contact.name}}!"
      },
      "delay_days": 0
    },
    {
      "action_type": "update-deal",
      "action_config": {
        "stage": "qualification"
      },
      "delay_days": 0
    },
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Let's schedule a discovery call. What time works for you?"
      },
      "delay_days": 1
    },
    {
      "action_type": "update-deal",
      "action_config": {
        "stage": "proposal"
      },
      "delay_days": 7
    },
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Here's your custom proposal for {{deal.metadata.item_name}}"
      },
      "delay_days": 7,
      "time_of_day": "14:00"
    },
    {
      "action_type": "send-message",
      "action_config": {
        "message": "Following up on the proposal we sent. Any questions?"
      },
      "delay_days": 10
    },
    {
      "action_type": "transfer-agent",
      "action_config": {
        "target_agent_id": "{{business.sales_manager_agent_id}}"
      },
      "delay_days": 14
    }
  ]
}
```

## Best Practices

### Step Design

1. **Keep steps focused** - Each step should do one thing
2. **Use meaningful messages** - Clear, actionable content
3. **Provide value early** - First message should provide immediate value
4. **Don't spam** - Space out messages appropriately
5. **Tag for tracking** - Use tags to track journey progress

### Variable Usage

1. **Test variables exist** - Verify data exists before enrolling
2. **Use fallbacks** - Consider what happens if variable is missing
3. **Keep it simple** - Avoid deeply nested variable paths
4. **Document custom metadata** - Make it clear what variables are expected

### Scheduling

1. **Respect timezones** - Messages at appropriate times
2. **Avoid weekends** - Unless relevant to business
3. **Consider business hours** - 9 AM - 6 PM usually safe
4. **Don't rush** - Give users time to respond
5. **Max 7 days delay** - Users may forget context after a week

### Error Handling

1. **Monitor retry count** - Actions failing repeatedly indicate config issues
2. **Check logs** - Use `supabase functions logs process-scheduled-actions`
3. **Test variables** - Ensure all variables resolve correctly
4. **Have fallbacks** - Critical steps should have fallback actions

## Checklist

Journey step must have:

- [ ] Valid action_type (existing Edge Function)
- [ ] Proper action_config (matches function's expected input)
- [ ] Variables use correct syntax: `{{path.to.value}}`
- [ ] delay_days is reasonable (0-7 typically)
- [ ] time_of_day is valid 24-hour format "HH:MM"
- [ ] Steps provide clear value to user
- [ ] Steps don't spam (appropriate spacing)
- [ ] Tags used for tracking
- [ ] Variables are documented
- [ ] Tested with real data

## Example Usage

**User:** "Create a journey to send welcome message, collect feedback after 3 days, and send thank you after 7 days"

**Generated Steps:**

```json
[
  {
    "action_type": "send-message",
    "action_config": {
      "message": "Welcome to {{business.name}}, {{contact.name}}! We're excited to have you. 🎉"
    },
    "delay_days": 0,
    "time_of_day": "09:00"
  },
  {
    "action_type": "add-contact-tag",
    "action_config": {
      "tag_name": "welcome-sent"
    },
    "delay_days": 0
  },
  {
    "action_type": "send-message",
    "action_config": {
      "message": "Hi {{contact.name}}! How has your experience been so far? We'd love your feedback."
    },
    "delay_days": 3,
    "time_of_day": "14:00"
  },
  {
    "action_type": "send-message",
    "action_config": {
      "message": "Thank you for being part of our community, {{contact.name}}! 🙏"
    },
    "delay_days": 7,
    "time_of_day": "10:00"
  },
  {
    "action_type": "add-contact-tag",
    "action_config": {
      "tag_name": "journey-completed"
    },
    "delay_days": 7
  }
]
```

## Notes

- Steps execute in order (current_step_index)
- Failed actions retry up to 3 times
- Cancelled journeys delete pending scheduled_actions
- Journey system runs on 1-minute cron (process-scheduled-actions)
- All times stored in UTC, converted from business timezone
