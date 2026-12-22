FROM node:22-alpine AS builder

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci || npm install

COPY frontend/ ./

ARG VITE_API_BASE_URL=/api
ARG VITE_APP_NAME=PensionSetu
ARG VITE_DEMO_MODE_ENABLED=false
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_APP_NAME=$VITE_APP_NAME
ENV VITE_DEMO_MODE_ENABLED=$VITE_DEMO_MODE_ENABLED

RUN npm run build

FROM nginx:1.27-alpine

COPY infrastructure/docker/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=5s --retries=5 CMD wget -qO- http://127.0.0.1:80/healthz || exit 1
