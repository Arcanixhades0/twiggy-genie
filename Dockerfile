FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && mkdir /data && chown node:node /data
COPY *.js ./
COPY public public
COPY data data
USER node
ENV HOST=0.0.0.0 PORT=3000 DB_PATH=/data/twiggy.sqlite
EXPOSE 3000
CMD ["node","server.js"]
