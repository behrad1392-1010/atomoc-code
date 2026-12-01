FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=4000

WORKDIR /app

# ابستنیها را ابتدا کپی میکنیم تا لایه npm ci کش شود
COPY backend/package.json backend/package-lock.json ./backend/
RUN cd backend && npm ci --omit=dev --no-audit --no-fund

# سپس بقیه کدها
COPY backend ./backend
COPY index.html ./index.html
COPY assets ./assets

EXPOSE 4000

CMD ["node", "backend/server.js"]
