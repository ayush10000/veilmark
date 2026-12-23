# SPDX-License-Identifier: Apache-2.0
FROM node:24-alpine AS node
FROM alpine:latest
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates libstdc++ \
 && addgroup -g 1000 node && adduser -D -u 1000 -G node node
COPY --from=node /usr/local/bin/node /usr/local/bin/node
RUN node --version
WORKDIR /app
ENV NODE_ENV=production
COPY LICENSE index.mjs ./
COPY public/veilmark.js ./public/
COPY proxy/*.mjs proxy/context-model.json proxy/context-model.sha256 ./proxy/
USER node
HEALTHCHECK --interval=15s --timeout=4s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/healthz',{signal:AbortSignal.timeout(2500)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
ENTRYPOINT ["node","proxy/start.mjs"]
