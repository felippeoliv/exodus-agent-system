# Use official Puppeteer image with Chrome pre-installed
# This image is based on Node.js and includes all dependencies
FROM ghcr.io/puppeteer/puppeteer:23.11.0

# Switch to root to install dependencies
USER root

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

# Set environment variables for Puppeteer
# Point to the pre-installed Chrome in the Docker image
# Chrome is installed at /home/pptruser/.cache/puppeteer by the base image
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV PUPPETEER_CACHE_DIR=/home/pptruser/.cache/puppeteer

# Expose port (Railway will set PORT env var dynamically)
EXPOSE 3000
ENV PORT=3000

# Run as non-root user (pptruser is created by the base image)
USER pptruser

# Start the server directly (no Xvfb needed - Puppeteer handles headless)
CMD ["node", "dist/server.js"]
