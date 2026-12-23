# Une seule image pour le site et le travailleur. Tout vient d'images officielles : aucun paquet à installer.

# Copie du code et de l'historique Git, pour que « Exporter tout mon projet » fonctionne aussi en production.
FROM alpine/git AS historique
WORKDIR /depot
COPY . .
RUN git config --global --add safe.directory /depot \
 && mkdir -p /transfert/code \
 && git bundle create /transfert/projet.bundle --all \
 && git rev-parse HEAD > /transfert/commit \
 && git status --porcelain > /transfert/modifies \
 && git archive HEAD | tar -x -C /transfert/code

# pg_dump et psql, toujours de la même version que le serveur, avec leurs bibliothèques à part.
FROM postgres:17-alpine AS outils
RUN mkdir -p /outils/bin /outils/lib \
 && for o in pg_dump psql; do \
      cp "$(command -v $o)" /outils/bin/ ; \
      ldd "$(command -v $o)" | awk '$2 == "=>" { print $3 }' | grep -v musl | xargs -I{} cp -L {} /outils/lib/ ; \
      printf '#!/bin/sh\nLD_LIBRARY_PATH=/opt/pg/lib exec /opt/pg/bin/%s "$@"\n' $o > /outils/$o ; \
      chmod 755 /outils/$o ; \
    done

FROM node:22-alpine AS construction
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && rm -rf .next/cache .git tests && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 TZ=America/Toronto
COPY --from=outils /outils/bin /opt/pg/bin
COPY --from=outils /outils/lib /opt/pg/lib
COPY --from=outils /outils/pg_dump /outils/psql /usr/local/bin/
COPY --from=construction --chown=node:node /app ./
COPY --from=historique --chown=node:node /transfert ./.transfert
RUN mkdir -p donnees && chown node:node donnees && pg_dump --version && psql --version
USER node
EXPOSE 3000
CMD ["npm", "run", "start"]
