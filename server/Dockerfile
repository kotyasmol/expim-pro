FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY server/*.mjs ./server/
COPY src/catalog.ts src/ledger.ts src/book.ts src/database.ts src/integration.ts src/journal.ts ./src/
COPY sql ./sql
COPY docs/solution.html ./docs/
COPY dist/index.html ./dist/
ENV HOST=0.0.0.0 PORT=3010 SECURE_COOKIES=1 EXPIM_DB=/data/demo.sqlite
USER node
CMD ["node","server/start.mjs"]
