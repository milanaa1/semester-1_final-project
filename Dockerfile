FROM node:22.22.2-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22.22.2-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_FILE=/app/.runtime/cinema.json
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/data/seed.json ./data/seed.json
COPY --from=build /app/src/domain/rules.mjs ./src/domain/rules.mjs
EXPOSE 3000
CMD ["node", "server/index.mjs"]
