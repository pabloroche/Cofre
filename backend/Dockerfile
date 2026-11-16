# Cofre — backend (API Node + Express)
# Contexto de build: la raiz del repo (EasyPanel: Dockerfile path = backend/Dockerfile).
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
