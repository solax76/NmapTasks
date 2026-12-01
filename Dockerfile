# syntax=docker/dockerfile:1
# Single image: the NmapTasks application + nmap compiled from source at a pinned version.

ARG NODE_IMAGE=node:22-bookworm-slim

############################
# 1. nmap build
############################
FROM debian:bookworm-slim AS nmap-build
ARG NMAP_VERSION=7.98
# SHA-256 of the official tarball (https://nmap.org/dist/sigs/). Update it when changing version,
# or pass it empty (--build-arg NMAP_SHA256=) to skip the check.
ARG NMAP_SHA256=ce847313eaae9e5c9f21708e42d2ab7b56c7e0eb8803729a3092f58886d897e6
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl bzip2 build-essential autoconf automake libtool pkg-config \
      libssl-dev libssh2-1-dev zlib1g-dev flex bison \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
# The tarball can be provided in vendor/ (offline build or slow mirror); otherwise it is downloaded.
RUN --mount=type=bind,source=vendor,target=/vendor \
    if [ -f "/vendor/nmap-${NMAP_VERSION}.tar.bz2" ]; then \
      cp "/vendor/nmap-${NMAP_VERSION}.tar.bz2" nmap.tar.bz2; \
    else \
      for i in 1 2 3 4 5 6 7 8 9 10; do \
        curl --http1.1 -fSL -C - --retry 5 --retry-all-errors --connect-timeout 30 \
          -o nmap.tar.bz2 "https://nmap.org/dist/nmap-${NMAP_VERSION}.tar.bz2" && break; \
        echo "Download interrupted, retrying ($i)..."; sleep 5; \
      done; \
    fi \
    && if [ -n "${NMAP_SHA256}" ]; then echo "${NMAP_SHA256}  nmap.tar.bz2" | sha256sum -c -; fi \
    && tar xjf nmap.tar.bz2 --strip-components=1 && rm nmap.tar.bz2
RUN ./configure --prefix=/opt/nmap \
      --without-zenmap --without-ndiff --without-ncat --without-nping \
      --with-libpcap=included --with-liblua=included --with-libpcre=included --with-liblinear=included \
      --with-openssl --with-libssh2 --with-libz \
    && make -j"$(nproc)" \
    && make install \
    && strip /opt/nmap/bin/nmap \
    && install -D -m 644 LICENSE /opt/nmap/share/doc/nmap/LICENSE \
    && /opt/nmap/bin/nmap --version

############################
# 2. Application build
############################
FROM ${NODE_IMAGE} AS app-build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY server server
COPY web web
RUN npm run build

# Server production dependencies only
FROM ${NODE_IMAGE} AS deps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --workspace server

############################
# Development target (docker-compose.dev.yml): nmap + Node with toolchain, sources mounted
############################
FROM node:22-bookworm AS dev
RUN apt-get update && apt-get install -y --no-install-recommends libcap2-bin && rm -rf /var/lib/apt/lists/*
COPY --from=nmap-build /opt/nmap /opt/nmap
RUN cp /opt/nmap/bin/nmap /opt/nmap/bin/nmap-unprivileged \
    && setcap cap_net_raw,cap_net_admin,cap_net_bind_service+eip /opt/nmap/bin/nmap \
    && mkdir -p /app/node_modules /data && chown -R node:node /app /data
ENV NMAP_PATH=/opt/nmap/bin/nmap NMAP_FALLBACK_PATH=/opt/nmap/bin/nmap-unprivileged DATA_DIR=/data
# Starts as root only to fix the ownership of /data, then drops to "node"
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/entrypoint.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
WORKDIR /app

############################
# 3. Final image (default target)
############################
FROM ${NODE_IMAGE}
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates libssl3 libssh2-1 zlib1g libcap2-bin \
    && rm -rf /var/lib/apt/lists/*

COPY --from=nmap-build /opt/nmap /opt/nmap
# Copy without capabilities, used when the container is started without cap_add
RUN cp /opt/nmap/bin/nmap /opt/nmap/bin/nmap-unprivileged \
    && setcap cap_net_raw,cap_net_admin,cap_net_bind_service+eip /opt/nmap/bin/nmap \
    && getcap /opt/nmap/bin/nmap

WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY --from=app-build /app/package.json ./
COPY --from=app-build /app/server/package.json server/
COPY --from=app-build /app/server/dist server/dist
COPY --from=app-build /app/web/dist web/dist
COPY LICENSE THIRD-PARTY-NOTICES.md ./

ENV NODE_ENV=production \
    NMAP_PATH=/opt/nmap/bin/nmap \
    NMAP_FALLBACK_PATH=/opt/nmap/bin/nmap-unprivileged \
    DATA_DIR=/data \
    WEB_DIST=/app/web/dist \
    PORT=8080 \
    HOST=0.0.0.0

RUN mkdir -p /data && chown node:node /data
VOLUME /data
# The container starts as root only to make /data (bind mount ./data) writable by "node",
# then the entrypoint drops to "node" before starting the server.
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/entrypoint.sh
WORKDIR /app/server
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["node", "dist/index.js"]
