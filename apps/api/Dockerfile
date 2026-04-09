FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY apps/api/package.json apps/api/package.json
RUN npm install

COPY . .
RUN npm run build -w apps/api

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY apps/api/package.json apps/api/package.json
RUN npm install --omit=dev

COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/data ./apps/api/data
COPY --from=builder /app/apps/api/uploads ./apps/api/uploads

WORKDIR /app/apps/api

EXPOSE 4000

CMD ["node", "dist/index.js"]
