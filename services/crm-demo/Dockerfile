# CRM dimostrativo (API compatibile Supabase) per collaudare l'agente email
# senza toccare il database reale. Contesto di build: radice del repository.
FROM node:24-slim
ENV NODE_ENV=production TZ=Europe/Rome
WORKDIR /app
RUN npm init -y >/dev/null && npm i --no-audit --no-fund postgres@3.4.10
COPY supabase/migrations ./supabase/migrations
COPY drizzle/migrations ./drizzle/migrations
COPY services/crm-demo ./services/crm-demo
ENV MIGRAZIONI_DIR=/app
USER node
EXPOSE 8080
CMD ["node", "services/crm-demo/avvio.cjs"]
