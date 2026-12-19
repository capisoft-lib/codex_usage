FROM node:22.24.0-alpine3.24@sha256:c61d3350ca158f233d0089b94230c2225bbad04cf25d7c7b9f7dd1a113ff8a75 AS ui-build

WORKDIR /build
COPY public ./public
COPY scripts ./scripts
COPY src/cli-locale.mjs ./src/cli-locale.mjs
RUN node scripts/build-dashboard-ui.mjs

FROM node:22.24.0-alpine3.24@sha256:c61d3350ca158f233d0089b94230c2225bbad04cf25d7c7b9f7dd1a113ff8a75 AS runtime-files

# Assemble a minimal Alpine root with a real APK inventory for SBOMs and
# branch-specific audits. Only the Node binary comes from the Node installation.
RUN apk --root /runtime --initdb --no-cache --no-scripts \
      --keys-dir /etc/apk/keys --repositories-file /etc/apk/repositories \
      add alpine-baselayout-data alpine-release apk-tools ca-certificates-bundle \
          libatomic libstdc++ 'musl>=1.2.6-r3' 'libcrypto3>=3.5.10-r0' 'libssl3>=3.5.10-r0' \
    && cp /etc/passwd /etc/group /runtime/etc/ \
    && mkdir -p /runtime/tmp /runtime/home/node /runtime/app-cache \
       /runtime/codex-data/sessions /runtime/codex-data/archived_sessions \
    && chmod 1777 /runtime/tmp \
    && touch /runtime/codex-data/session_index.jsonl \
    && chown -R node:node /runtime/home/node /runtime/app-cache /runtime/codex-data

FROM scratch AS runtime
COPY --from=runtime-files /runtime/ /
COPY --from=runtime-files /usr/local/bin/node /usr/local/bin/node

LABEL org.opencontainers.image.source="https://github.com/capisoft-lib/codex_usage" \
      org.opencontainers.image.documentation="https://github.com/capisoft-lib/codex_usage#readme" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later" \
      org.opencontainers.image.title="Local Usage Dashboard for Codex" \
      org.opencontainers.image.description="Independent local dashboard for Codex usage, token activity, and cost estimates" \
      org.opencontainers.image.version="1.8.5"

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4317 \
    CODEX_SOURCE_MODE=scoped \
    CODEX_SESSIONS_PATH=/codex-data/sessions \
    CODEX_ARCHIVED_SESSIONS_PATH=/codex-data/archived_sessions \
    CODEX_SESSION_INDEX_PATH=/codex-data/session_index.jsonl \
    SNAPSHOT_PATH=/app-cache/usage-snapshot.json \
    REFRESH_INTERVAL_MS=60000

WORKDIR /app

COPY --chown=node:node package.json agent.mjs LICENSE ./
COPY --chown=node:node src ./src
COPY --chown=node:node sites-hub/drizzle ./sites-hub/drizzle
# Both entrypoints import shared modules from the source layout. Keep the full
# module set so headless agents do not lose transitive imports as features grow.
COPY --from=ui-build --chown=node:node /build/dist/dashboard/*.js ./public/
COPY --from=ui-build --chown=node:node /build/dist/dashboard/*-LICENSE.txt ./public/

USER node

FROM runtime AS agent

HEALTHCHECK NONE
CMD ["node", "agent.mjs"]

FROM runtime AS dashboard

COPY --chown=node:node server.mjs ./
COPY --from=ui-build --chown=node:node /build/dist/dashboard ./dist/dashboard

EXPOSE 4317

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4317/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
