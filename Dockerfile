FROM node:24-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG APP_NAME=""
ARG APP_BASE_PATH=""
ARG NEXT_PUBLIC_BASE_PATH=${APP_BASE_PATH}
ENV NEXT_TELEMETRY_DISABLED=1 APP_NAME=${APP_NAME} APP_BASE_PATH=${APP_BASE_PATH} NEXT_PUBLIC_BASE_PATH=${NEXT_PUBLIC_BASE_PATH}
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ARG APP_NAME=""
ARG APP_BASE_PATH=""
ARG NEXT_PUBLIC_BASE_PATH=${APP_BASE_PATH}
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 APP_CONTAINER_PORT=3000 HOSTNAME=0.0.0.0 APP_NAME=${APP_NAME} APP_BASE_PATH=${APP_BASE_PATH} NEXT_PUBLIC_BASE_PATH=${NEXT_PUBLIC_BASE_PATH}
RUN addgroup -S unityfund && adduser -S unityfund -G unityfund
COPY --from=builder --chown=unityfund:unityfund /app/.next/standalone ./
COPY --from=builder --chown=unityfund:unityfund /app/.next/static ./.next/static
COPY --from=builder --chown=unityfund:unityfund /app/public ./public
RUN mkdir -p /app/.data && chown unityfund:unityfund /app/.data
USER unityfund
EXPOSE 3000
CMD ["sh", "-c", "PORT=$APP_CONTAINER_PORT node server.js"]
