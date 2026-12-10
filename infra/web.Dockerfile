# Front de Cauce servido por nginx, que además reenvía /api a la API. Contexto de build: la raíz del repo.
FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contrato/package.json packages/contrato/
COPY packages/motor/package.json packages/motor/
RUN npm ci --workspace @cauce/web --include-workspace-root --no-audit --no-fund

COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
# La vista "Cargar datos" ofrece el sample del reto como archivos de ejemplo para descargar.
COPY data/sample data/sample

# real: el front llama a /api/v1. mock: datos de ejemplo, sin API.
ARG VITE_API=real
ENV VITE_API=$VITE_API
# Número de WhatsApp para suscribirse a las alertas desde la consulta pública (vacío: sin el botón).
ARG VITE_WHATSAPP_ALERTAS=
ENV VITE_WHATSAPP_ALERTAS=$VITE_WHATSAPP_ALERTAS
RUN npm run build -w @cauce/web

FROM nginx:alpine
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
# Logo de los correos en PNG (Gmail no muestra SVG): queda en <URL_WEB>/correo/logo.png.
COPY infra/correo /usr/share/nginx/html/correo
EXPOSE 80
