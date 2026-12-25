FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY tsconfig.json tsconfig.server.json vite.config.ts vitest.config.ts ./
COPY src ./src
COPY tests ./tests
COPY scripts/docker-entrypoint.sh ./scripts/docker-entrypoint.sh

RUN sed -i 's/\r$//' ./scripts/docker-entrypoint.sh && chmod +x ./scripts/docker-entrypoint.sh
RUN npm run build

EXPOSE 3000

ENTRYPOINT ["./scripts/docker-entrypoint.sh"]
