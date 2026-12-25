FROM node:24-slim
WORKDIR /app
COPY --chown=node:node package.json server.mjs service.mjs gemini.mjs ./
COPY --chown=node:node public ./public
RUN mkdir -p /data && chown node:node /data
ENV HOST=0.0.0.0 PORT=4173 DB_PATH=/data/rally.sqlite
USER node
EXPOSE 4173
CMD ["node", "server.mjs"]
