# Cofre — frontend (React + Vite, servido con nginx)
# Esta es una COPIA de frontend/Dockerfile, puesta en la raíz porque
# EasyPanel busca por defecto un archivo llamado "Dockerfile" en la raíz
# del repo. Si cambias uno, cambia el otro: tienen que ser iguales.
# Contexto de build: la raiz del repo.
# VITE_API_URL es una variable DE BUILD: se fija aqui (arg) porque Vite
# la incrusta en el JS compilado. En EasyPanel ponla como build arg
# con la URL publica del servicio backend (ver README.md).
FROM node:20-alpine AS build
WORKDIR /app
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install
COPY frontend/ ./
RUN npm run build

FROM nginx:alpine AS app
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
