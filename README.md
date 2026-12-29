# InfoDept

Plateforme de gestion administrative et pédagogique du Département d'Informatique, Université Hassiba Benbouali de Chlef.

Elle réunit les étudiants, les enseignants et leurs charges, les emplois du temps, l'appel et les absences, les examens et les notes, les PFE et soutenances, les réunions, le conseil de discipline, les documents du système de management de la qualité (SMQ) et un espace étudiant.

> Les données fournies sont fictives. Ce dépôt est public : n'y déposez jamais de liste réelle, de sauvegarde ni de fichier `.env`.

## Démarrer sur un poste de développement

Il faut Node.js 22 ou plus récent, et les binaires de PostgreSQL 15 ou plus récent (l'installateur Windows suffit). `npm run db:local` crée une instance séparée, dans `.donnees/`, sur le port 5544 : un PostgreSQL déjà installé n'est pas touché.

```bash
npm install
cp .env.example .env      # puis renseigner CLE_FICHIERS et mettre DEMO_AUTORISEE=oui
npm run db:local
npm run db:seed           # crée le schéma et les données fictives
npm run build && npm start
```

L'application répond sur <http://localhost:3100>. Les identifiants de test sont dans [docs/COMPTES-DE-TEST.md](docs/COMPTES-DE-TEST.md). Pour développer avec rechargement automatique : `npm run dev`.

## Commandes

| Commande | Effet |
|---|---|
| `npm test` | Tests automatisés (instance PostgreSQL locale démarrée) |
| `npm run typecheck` | Contrôle des types |
| `npm run partager` | Ouvre l'application compilée aux ordinateurs du réseau local, pour un essai (données fictives) |
| `npm run db:migrate` | Applique les migrations et met à jour rôles, permissions et paramètres |
| `npm run db:seed -- --reinitialiser` | Vide la base locale puis recrée les données fictives |
| `npm run db:admin -- courriel "Nom" "Prénom"` | Crée le premier administrateur |
| `npm run db:backup`, `npm run db:restore -- dossier` | Sauvegarde et restauration |
| `npm run docs:generer` | Régénère l'API, la matrice des droits et le schéma à partir du code |

## Documentation

| Document | Pour qui |
|---|---|
| [Analyse, ambiguïtés et hypothèses](docs/ANALYSE-ET-HYPOTHESES.md) | Chef du département : points à valider avant usage réel |
| [Guide d'administration](docs/GUIDE-ADMINISTRATION.md) | Chef, adjoint, responsables, administrateur |
| [Guide de l'enseignant](docs/GUIDE-ENSEIGNANT.md) | Enseignants |
| [Guide de l'étudiant](docs/GUIDE-ETUDIANT.md) | Étudiants |
| [Installation, sauvegarde et maintenance](docs/EXPLOITATION.md) | Service informatique |
| [Architecture](docs/ARCHITECTURE.md) | Développeurs |
| [Schéma de la base](docs/SCHEMA-BASE.md), [API](docs/API.md), [OpenAPI](docs/openapi.json) | Développeurs |
| [Matrice des rôles et permissions](docs/MATRICE-PERMISSIONS.md) | Tous |
| [Modèles de documents](docs/MODELES-DOCUMENTS.md) | Secrétariat, cellule qualité |
| [Tests et résultats](docs/TESTS.md) | Développeurs |
