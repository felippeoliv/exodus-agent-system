# Railway Deployment Configuration

## Project Settings

### Source Configuration
- **Root Directory**: `/worker-server`
- **Watch Paths**: `worker-server/**`

### Build Configuration
- **Builder**: Dockerfile
- **Dockerfile Path**: `worker-server/Dockerfile` (or `Dockerfile` if root is set)
- **Build Command**: Auto-detected

## Environment Variables

Configure these in Railway's Variables section:

```bash
# Required - Anthropic API
ANTHROPIC_API_KEY=sk-ant-api03-your-key-here

# Required - Upstash Redis (for caching)
UPSTASH_REDIS_URL=https://your-redis.upstash.io
UPSTASH_REDIS_TOKEN=your-upstash-token-here

# Required - Authentication
API_KEY=sk_exodus_worker_your_secret_key_here

# Optional - Logging
LOG_LEVEL=info
NODE_ENV=production

# Auto-set by Railway (do not override)
# PORT=<dynamic>
```

## Networking

- **Public Networking**: Enabled
- **Port**: Railway automatically sets the `PORT` environment variable
- **Health Check Path**: `/health`
- **Health Check Timeout**: `30` seconds
- **Health Check Interval**: `30` seconds

## Deploy Settings

- **Restart Policy**: `on-failure`
- **Start Command**: Auto-detected from Dockerfile (`CMD ["node", "dist/server.js"]`)

## Resource Requirements

### Recommended Plan
- **Memory**: **2 GB minimum** (Chrome/Puppeteer is memory-intensive)
- **CPU**: **2 vCPUs** recommended (for efficient browser operations)
- **Disk**: 512 MB should be sufficient

### Why These Resources?
- Puppeteer/Chrome requires significant memory to run
- Each scraping task spawns a browser instance
- Mutex system ensures only one browser runs at a time, but resource headroom is important

## Monitoring

### Key Metrics to Watch
1. **Memory Usage**: Should stay under 80% during scraping
2. **Response Time**: `/health` should respond within 1 second
3. **Error Rate**: Monitor 500 errors in logs

### Important Log Messages
- ✅ `Worker Server listening on port X` - Server started successfully
- ✅ `MCP Puppeteer client connected` - Browser client initialized
- ✅ `Scraping completed` - Task finished successfully
- ❌ `Tool puppeteer_navigate failed` - Browser/Chrome issues
- ❌ `Mutex timeout` - Scraping task took too long

## Deployment Checklist

Before deploying:
- [ ] All environment variables set in Railway
- [ ] Upstash Redis is accessible (test connection)
- [ ] API_KEY is strong and secure
- [ ] Health check endpoint configured
- [ ] Minimum 2GB RAM allocated
- [ ] Root directory set to `/worker-server` (if monorepo)

## Token Rate Limiting

The worker server implements **intelligent token rate limiting** to respect Anthropic API limits:

### Limits
- **30,000 tokens per minute** (Anthropic API limit)
- **85% safety margin** (uses only 25,500 tokens/min to be safe)

### How It Works

1. **Pre-Request Check**: Before each Claude API call, checks if enough tokens are available
2. **Automatic Pausing**: If near limit, waits until tokens become available
3. **Request Rejection**: Rejects new requests if >90% of limit used (prioritizes completing ongoing tasks)
4. **Token Tracking**: Records actual token usage from API responses

### Priority System

```
Token Usage < 70%  → ✅ Accept all requests
Token Usage 70-90% → ⚠️  Accept requests but log warnings
Token Usage > 90%  → 🛑 Reject NEW requests (complete ongoing ones)
```

This ensures:
- ✅ No API rate limit errors (429)
- ✅ Ongoing scraping tasks complete successfully
- ✅ Fair distribution of resources
- ✅ Automatic recovery after 1 minute

### Monitoring

**Check token usage** (requires API_KEY):
```bash
GET /monitoring/tokens
```

Response:
```json
{
  "success": true,
  "stats": {
    "current_usage": 12450,
    "limit": 30000,
    "available": 17550,
    "percent_used": 41.5,
    "status": "healthy",
    "can_accept_request": true
  }
}
```

**Status values:**
- `healthy`: < 70% used
- `warning`: 70-85% used
- `critical`: > 85% used

## Timeout Configuration

The system has multiple timeout layers to handle long-running scraping tasks:

| Layer | Timeout | Purpose |
|-------|---------|---------|
| **Request Timeout** | 10 minutes (600s) | Maximum time for a single scraping task |
| **HTTP Server** | 11 minutes (660s) | HTTP connection timeout (must be > request timeout) |
| **Mutex Timeout** | 12 minutes (720s) | Maximum wait time for browser lock (prevents deadlocks) |

### Why Multiple Timeouts?

1. **Request Timeout (10 min)**: Controls how long a scraping task can run before being cancelled
2. **HTTP Server (11 min)**: Ensures the HTTP connection stays alive while scraping completes
3. **Mutex Timeout (12 min)**: Safety mechanism to prevent deadlocks if a request fails to release the browser lock

This layered approach allows:
- ✅ Complex scraping tasks with multiple page interactions
- ✅ Background processing without HTTP timeouts
- ✅ Automatic recovery from stuck requests
- ✅ Queue management when multiple requests arrive

## Troubleshooting

### Issue: "Browser not found" errors
**Solution**: Ensure the Puppeteer Docker base image is being used correctly. The recent fixes in this repo should resolve this.

### Issue: High memory usage
**Solution**:
- Increase Railway instance RAM to 4GB
- Check for browser instances not being cleaned up (check logs for mutex releases)

### Issue: Slow response times
**Solution**:
- Enable Redis caching (verify `UPSTASH_REDIS_URL` is set)
- Check cache hit rate in logs
- Consider upgrading to faster CPU plan

### Issue: 502 Bad Gateway
**Solution**:
- Check if health endpoint is responding (`GET /health`)
- Verify PORT environment variable is set
- Check Railway logs for startup errors

## API Usage

### Endpoints

**Health Check**
```bash
GET https://your-app.railway.app/health
```

**Scraping** (Protected - requires `API_KEY`)
```bash
POST https://your-app.railway.app/scrape
Headers:
  Content-Type: application/json
  Authorization: Bearer YOUR_API_KEY

Body:
{
  "task": "Get the title of the page",
  "url": "https://example.com",
  "timeout": 600000,  // 10 minutes (default), supports long scraping tasks
  "bypass_cache": false
}
```

**Clear Cache** (Protected)
```bash
POST https://your-app.railway.app/cache/clear
Headers:
  Authorization: Bearer YOUR_API_KEY
```

**Token Monitoring** (Protected)
```bash
GET https://your-app.railway.app/monitoring/tokens
Headers:
  Authorization: Bearer YOUR_API_KEY

Response:
{
  "success": true,
  "stats": {
    "current_usage": 12450,
    "limit": 30000,
    "available": 17550,
    "percent_used": 41.5,
    "status": "healthy",
    "can_accept_request": true
  }
}
```

**Enhanced Health Check** (Protected)
```bash
GET https://your-app.railway.app/monitoring/health
Headers:
  Authorization: Bearer YOUR_API_KEY

Response:
{
  "success": true,
  "status": "ok",
  "timestamp": "2025-11-09T18:30:00.000Z",
  "uptime": 3600,
  "tokens": {
    "current_usage": 12450,
    "limit": 30000,
    "percent_used": "41.5",
    "status": "healthy"
  }
}
```

## Next Steps After Deployment

1. Test health endpoint: `curl https://your-app.railway.app/health`
2. Test scraping with a simple task
3. Monitor logs for the first few requests
4. Set up Railway notifications for deployment failures
5. Configure auto-deployments from your git branch
