# Cofre — backend (API Node + Express)
# Contexto de build: la carpeta backend/.
# EasyPanel usa como contexto la carpeta donde está el Dockerfile, NO la
# raíz del repo. Por eso aquí las rutas van sin el prefijo "backend/".
# En EasyPanel, en el servicio backend, Dockerfile Path = backend/Dockerfile.
# La API aplica sola db/init.sql al arrancar (idempotente).
FROM node:20-alpine AS app
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY index.js ./
COPY db ./db
EXPOSE 3000
CMD ["node", "index.js"]
