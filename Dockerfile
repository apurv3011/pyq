# One image, one process: the API serves the built web app. (Not built in the authoring sandbox - test locally.)
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/pyq.db
COPY --from=build /app /app
VOLUME /data
EXPOSE 3000
CMD ["sh", "-c", "node --disable-warning=ExperimentalWarning apps/api/scripts/import.mjs && node --disable-warning=ExperimentalWarning apps/api/src/server.js"]
