# Keep this tag equal to the @playwright/test version, so the bundled Chromium matches.
FROM mcr.microsoft.com/playwright:v1.64.1-noble AS build
WORKDIR /app
COPY . .
RUN npm ci --no-audit --no-fund && npm run build && npm prune --omit=dev --no-audit --no-fund

FROM mcr.microsoft.com/playwright:v1.64.1-noble
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/data
WORKDIR /app
COPY --from=build /app ./
RUN install -d -o pwuser -g pwuser -m 700 /data
USER pwuser
VOLUME /data
EXPOSE 3000 3100 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
  CMD ["node", "-e", "Promise.all(['4000/api/ready','3100/healthz'].map(p=>fetch('http://127.0.0.1:'+p).then(r=>{if(!r.ok)throw 1}))).catch(()=>process.exit(1))"]
CMD ["node", "scripts/serve.mjs"]
