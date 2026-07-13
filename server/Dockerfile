# Imagen simple para levantar el backend en Fly.io / Railway / Render.
# Copia todo el monorepo (server + shared) porque el server importa
# ../shared por path relativo.
FROM node:20-slim

WORKDIR /app
COPY shared ./shared
COPY server ./server

WORKDIR /app/server
RUN npm install --omit=dev && npm install tsx typescript

ENV PORT=2567
EXPOSE 2567

CMD ["npx", "tsx", "src/index.ts"]
