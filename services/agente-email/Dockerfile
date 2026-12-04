# Agente email AMG: worker + API su Railway.
FROM node:24-slim
ENV NODE_ENV=production TZ=Europe/Rome
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
COPY campioni ./campioni
USER node
EXPOSE 8080
CMD ["node", "--experimental-strip-types", "--disable-warning=ExperimentalWarning", "src/main.ts"]
