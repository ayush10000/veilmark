# SPDX-License-Identifier: Apache-2.0
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY LICENSE index.mjs ./
COPY public/veilmark.js ./public/
COPY proxy/*.mjs ./proxy/
USER node
HEALTHCHECK --interval=15s --timeout=4s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/healthz',{signal:AbortSignal.timeout(2500)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
ENTRYPOINT ["node","proxy/start.mjs"]
