# InfoDept : application Next.js, scripts d'administration et outils de sauvegarde PostgreSQL 17.
FROM node:24-trixie-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# LibreOffice ne sert qu'à convertir les documents Word en PDF : docker compose build --build-arg AVEC_PDF=1
ARG AVEC_PDF=0
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client-17 \
 && if [ "$AVEC_PDF" = "1" ]; then apt-get install -y --no-install-recommends libreoffice-writer-nogui fonts-liberation fonts-hosny-amiri; fi \
 && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG URL_PUBLIQUE
# Adresse lue à la compilation : elle décide de l'en-tête Strict-Transport-Security.
RUN URL_PUBLIQUE="$URL_PUBLIQUE" npm run build \
 && mkdir -p /donnees/fichiers /donnees/sauvegardes && chown -R node:node /donnees .next
ENV NODE_ENV=production DOSSIER_FICHIERS=/donnees/fichiers DOSSIER_SAUVEGARDES=/donnees/sauvegardes
USER node
EXPOSE 3100
# Les migrations en attente sont appliquées à chaque démarrage ; elles sont sans effet si la base est à jour.
CMD ["sh", "-c", "npm run -s db:migrate && exec node_modules/.bin/next start -p 3100"]
