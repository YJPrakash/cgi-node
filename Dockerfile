# syntax=docker/dockerfile:1
#
# cgi-node on Ubuntu 20.04 + Node.js 14 + Apache 2.4 (mod_cgid + mod_actions)
#
#   base     reusable image: Apache + Node 14 + build tools (node-gyp for .node addons)
#            + cgi-node and its React/Babel peers installed globally
#   example  base + example/ site (EJS, JSX, TSX views and CGI scripts)
#
#   docker build --target base    -t cgi-node-base:node14-ubuntu20.04 .
#   docker build --target example -t cgi-node:example .        (or: docker compose up --build)

ARG UBUNTU_VERSION=20.04

# ---------------------------------------------------------------------------
FROM ubuntu:${UBUNTU_VERSION} AS node14

ARG NODE_VERSION=14.21.3
ENV DEBIAN_FRONTEND=noninteractive \
    TZ=Etc/UTC \
    LANG=C.UTF-8

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl xz-utils \
      apache2 \
      build-essential python3 \
 && rm -rf /var/lib/apt/lists/*

# Official Node.js binary tarball (checksum-verified). NodeSource's setup_14.x is end-of-life.
RUN set -eux; \
    case "$(dpkg --print-architecture)" in \
      amd64) NARCH=x64 ;; arm64) NARCH=arm64 ;; armhf) NARCH=armv7l ;; ppc64el) NARCH=ppc64le ;; s390x) NARCH=s390x ;; \
      *) echo "unsupported architecture"; exit 1 ;; \
    esac; \
    cd /tmp; \
    curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${NARCH}.tar.xz"; \
    curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt"; \
    grep " node-v${NODE_VERSION}-linux-${NARCH}.tar.xz\$" SHASUMS256.txt | sha256sum -c -; \
    tar -xJf "node-v${NODE_VERSION}-linux-${NARCH}.tar.xz" -C /usr/local --strip-components=1 --no-same-owner \
      --exclude='*/CHANGELOG.md' --exclude='*/README.md' --exclude='*/LICENSE'; \
    rm -f /tmp/node-v* /tmp/SHASUMS256.txt; \
    node --version; npm --version

# ---------------------------------------------------------------------------
# Build + test cgi-node on Node 14, then pack it.
FROM node14 AS build

ARG RUN_TESTS=1
WORKDIR /opt/cgi-node-src
COPY package.json ./
RUN npm install --no-audit --no-fund --loglevel=error
COPY . .
RUN if [ "$RUN_TESTS" = "1" ]; then npm test; fi \
 && npm pack --loglevel=error \
 && mv cgi-node-*.tgz /tmp/cgi-node.tgz

# ---------------------------------------------------------------------------
FROM node14 AS base

# Global install: require('cgi-node'), react, react-dom resolve from any CGI script via NODE_PATH.
COPY --from=build /tmp/cgi-node.tgz /tmp/cgi-node.tgz
RUN npm install -g --no-audit --no-fund --loglevel=error \
      /tmp/cgi-node.tgz \
      react@18 react-dom@18 \
      @babel/core@7 @babel/register@7 @babel/preset-env@7 @babel/preset-react@7 @babel/preset-typescript@7 \
 && rm -f /tmp/cgi-node.tgz \
 && npm cache clean --force

ENV NODE_PATH=/usr/local/lib/node_modules \
    CGI_NODE_DEBUG=

COPY docker/apache/cgi-node.conf /etc/apache2/sites-available/cgi-node.conf
RUN a2enmod cgid actions \
 && a2disconf serve-cgi-bin \
 && a2dissite 000-default \
 && a2ensite cgi-node \
 && mkdir -p /var/www/html/views /var/www/cgi-bin /var/www/app /var/cache/cgi-node \
 && chown www-data:www-data /var/cache/cgi-node \
 && echo 'ServerName localhost' > /etc/apache2/conf-available/servername.conf \
 && a2enconf servername \
 && apache2ctl configtest

EXPOSE 80
STOPSIGNAL SIGWINCH
# An unclean stop (host reboot, docker kill) leaves apache2.pid and the mod_cgid
# socket (cgisock.<pid>) behind. Apache reuses the same pid on the next start,
# cgid cannot bind its socket, and every CGI request returns 503
# ("ScriptSock ... does not exist"). Clear them before starting.
CMD ["sh", "-c", "rm -f /var/run/apache2/apache2.pid /var/run/apache2/cgisock.* && exec apache2ctl -D FOREGROUND"]

# ---------------------------------------------------------------------------
FROM base AS example

COPY example/html/    /var/www/html/
COPY example/cgi-bin/ /var/www/cgi-bin/
COPY example/app/     /var/www/app/
RUN chmod 755 /var/www/cgi-bin/*.cgi
