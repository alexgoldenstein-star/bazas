# Imagen simple para levantar el backend en Fly.io / Railway / Render.
# Copia todo el monorepo (server + shared) porque el server importa
# ../shared por path relativo.
FROM node:20-slim

# node:20-slim no trae git, y alguna dependencia transitiva de colyseus lo
# necesita durante "npm install" (si no esta, npm tira ENOENT "spawn git").
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY shared ./shared
COPY server ./server

WORKDIR /app/server
RUN npm install --omit=dev && npm install tsx typescript

ENV PORT=2567
EXPOSE 2567

CMD ["npx", "tsx", "src/index.ts"]
