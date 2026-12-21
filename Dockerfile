FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci && mkdir /data && chown node:node /data
COPY build.mjs ./
COPY ui ui
COPY *.js ./
COPY public public
RUN npm run build && npm prune --omit=dev
COPY data data
USER node
ENV HOST=0.0.0.0 PORT=3000 DB_PATH=/data/twiggy.sqlite
EXPOSE 3000
CMD ["node","server.js"]
