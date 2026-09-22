FROM node:24-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 APP_CONTAINER_PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S unityfund && adduser -S unityfund -G unityfund
COPY --from=builder --chown=unityfund:unityfund /app/.next/standalone ./
COPY --from=builder --chown=unityfund:unityfund /app/.next/static ./.next/static
COPY --from=builder --chown=unityfund:unityfund /app/public ./public
RUN mkdir -p /app/.data && chown unityfund:unityfund /app/.data
USER unityfund
EXPOSE 3000
CMD ["sh", "-c", "PORT=$APP_CONTAINER_PORT node server.js"]
