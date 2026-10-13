FROM node:22-slim AS base
RUN npm install -g npm@11
WORKDIR /app

FROM base AS build
COPY package*.json ./
# package-lock.json is optional (it may be gitignored): reproducible install when present
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build \
    && npx esbuild scripts/seed.ts --bundle --platform=node --format=esm --packages=external --outfile=seed.mjs --log-level=warning

FROM base AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/seed.mjs ./seed.mjs
USER node
EXPOSE 3000
CMD ["node", "server.js"]
