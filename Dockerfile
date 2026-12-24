# Multi-stage production Dockerfile (ready for Google Cloud Run + Cloud SQL)
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
COPY server ./server
COPY db ./db
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server/index.js"]
