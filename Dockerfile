FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY index.html tsconfig.json ./
COPY src ./src
COPY public ./public
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY api.mjs authelia.mjs server.mjs expenses.mjs maintenance.mjs upstream.mjs ./
COPY licenses ./licenses
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
