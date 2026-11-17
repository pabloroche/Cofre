# Cofre — backend (API Node + Express)
# Contexto de build: la raiz del repo.
# En EasyPanel, en el servicio backend, pon Dockerfile Path = backend/Dockerfile.
# Si lo dejas en el valor por defecto (Dockerfile) te construirá el frontend.
# La API aplica sola db/init.sql al arrancar (idempotente).
FROM node:20-alpine AS app
WORKDIR /app
ENV NODE_ENV=production
COPY backend/package.json backend/package-lock.json* ./
RUN npm install --omit=dev
COPY backend/index.js ./
COPY db ./db
EXPOSE 3000
CMD ["node", "index.js"]
