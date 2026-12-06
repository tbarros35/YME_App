# Multi-stage Dockerfile for YME Frontend
FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# NGINX Production Stage
FROM nginx:1.27-alpine

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/cloudflare-realip.conf /etc/nginx/conf.d/00-cloudflare-realip.conf
COPY nginx/snippets /etc/nginx/snippets
COPY nginx/ssl.conf.template /etc/nginx/ssl.conf.template
COPY nginx/40-enable-ssl.sh /docker-entrypoint.d/40-enable-ssl.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/40-enable-ssl.sh && chmod +x /docker-entrypoint.d/40-enable-ssl.sh

EXPOSE 80 443

HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
