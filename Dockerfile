# Production Dockerfile for Mockup Studio (Full-Stack + Headless Chromium for Cloud Run)
FROM mcr.microsoft.com/playwright:v1.50.0-noble

WORKDIR /app

# Install production and build dependencies
COPY package.json package-lock.json* ./
RUN npm ci

# Copy application source
COPY . .

# Build frontend (dist/) and bundled Express server (server.js)
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["npm", "run", "start"]
