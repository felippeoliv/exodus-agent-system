# Use Microsoft's official Playwright image with Ubuntu 24.04 LTS
FROM mcr.microsoft.com/playwright:v1.56.1-noble

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY tsconfig.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY src ./src

# Build TypeScript
RUN npm run build

# Remove dev dependencies to reduce image size
RUN npm prune --production

# Install Playwright browsers (Chromium specifically for MCP)
# This ensures browsers are available at runtime
RUN npx playwright install chromium --with-deps

# Verify installation
RUN npx playwright install-deps chromium

# Set environment variables for headless operation
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
ENV DISPLAY=:99
ENV DEBIAN_FRONTEND=noninteractive

# Install and configure Xvfb for virtual display
RUN apt-get update && apt-get install -y xvfb && rm -rf /var/lib/apt/lists/*

# Create startup script that runs Xvfb and the server
RUN echo '#!/bin/bash\nXvfb :99 -screen 0 1920x1080x24 -ac +extension GLX +render -noreset &\nnode dist/server.js' > /start.sh && chmod +x /start.sh

# Expose port
EXPOSE 3000

# Use --init flag to prevent zombie processes
# Use --ipc=host when running: docker run --init --ipc=host
CMD ["/start.sh"]
