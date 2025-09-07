# Multi-stage build for Next.js application
FROM node:18-alpine AS base

# ---------------------------
# deps stage
# ---------------------------
FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --only=production --legacy-peer-deps

# ---------------------------
# builder stage
# ---------------------------
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# System deps for PDF/native modules during build
RUN apk add --no-cache \
    python3 make g++ cairo-dev jpeg-dev pango-dev musl-dev \
    giflib-dev pixman-dev pangomm-dev libjpeg-turbo-dev freetype-dev

# Install dev deps and build
RUN npm ci --legacy-peer-deps

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---------------------------
# runner stage
# ---------------------------
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Non-root user
RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# Public assets
COPY --from=builder /app/public ./public

# Next.js output (standalone)
RUN mkdir .next && chown nextjs:nodejs .next
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Runtime system deps (if your PDF/native code needs them at runtime)
RUN apk add --no-cache \
    python3 make g++ cairo-dev jpeg-dev pango-dev musl-dev \
    giflib-dev pixman-dev pangomm-dev libjpeg-turbo-dev freetype-dev

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Health check (ensure /api/health exists; else change to "/" or another path)
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

# Start Next.js standalone server (server.js is provided by standalone output)
CMD ["node", "server.js"]