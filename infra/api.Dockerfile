# API de Cauce (NestJS). Contexto de build: la raíz del repo.
FROM node:24-alpine

WORKDIR /app

# Primero los manifiestos, para que la capa de dependencias se reutilice entre builds.
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contrato/package.json packages/contrato/
COPY packages/motor/package.json packages/motor/
RUN npm ci --workspace @cauce/api --include-workspace-root --no-audit --no-fund

COPY tsconfig.base.json ./
COPY packages packages
COPY apps/api apps/api
# La limpieza de datos, la detección de alertas, las plantillas de avisos y la ficha para la familia son las mismas
# del front (ver los referencia.ts de apps/api/src/cleaning, alerts y sheets).
COPY apps/web/src/carga apps/web/src/carga
COPY apps/web/src/avisos apps/web/src/avisos
COPY apps/web/src/ficha apps/web/src/ficha
COPY data/sample data/sample

ENV NODE_ENV=production \
    PUERTO=8787 \
    HOST=0.0.0.0 \
    CARPETA_SAMPLE=/app/data/sample

# HOST=0.0.0.0 solo dentro de la red de Docker: el compose no publica este puerto.
USER node
WORKDIR /app/apps/api
EXPOSE 8787
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8787/api/v1/salud || exit 1

CMD ["node", "--import", "tsx", "src/main.ts"]
