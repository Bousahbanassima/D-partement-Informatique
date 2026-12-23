# Architecture

## Choix techniques

| Élément | Choix |
|---|---|
| Interface | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| API | Hono, montée sous `/api` dans la même application, validation Zod, description OpenAPI |
| Base | PostgreSQL, Drizzle ORM, migrations SQL versionnées |
| Documents | docxtemplater (modèles Word du SMQ), ExcelJS, PDFKit |

### Pourquoi TypeScript plutôt que FastAPI

Le cahier des charges acceptait FastAPI « ou une architecture équivalente clairement justifiée ».

- **Un seul langage** à maintenir par le département, un seul service à déployer et à surveiller.
- **Les mêmes schémas** valident les saisies, produisent la description OpenAPI et typent le code.
- **Même origine** pour l'interface et l'API : cookies HttpOnly simples, sans configuration CORS.
- Python n'est pas installé sur le poste de développement : le service n'aurait pas pu être exécuté ni testé.

Contrepartie : un traitement statistique en Python devra passer par l'API ou lire la base séparément. L'API est REST et documentée, ce qui permet de la remplacer sans toucher à l'interface.

## Organisation du code

| Dossier | Contenu |
|---|---|
| `src/app` | Pages et point d'entrée de l'API |
| `src/ecrans`, `src/ui` | Écrans métier ; composants communs (listes, formulaires, cadre) |
| `src/server/noyau` | Routes, sessions, droits, audit, fichiers, notifications, paramètres |
| `src/server/routes` | Une route par opération, regroupées par domaine |
| `src/server/services` | Règles pures : emploi du temps, notes, import |
| `src/server/documents` | Remplissage des modèles Word |
| `drizzle`, `modeles`, `scripts`, `tests` | Migrations, modèles SMQ, administration, tests |

## Principes

- **Une route déclare son droit.** `route(méthode, chemin, { perm, corps, q }, traitement)` refuse l'accès avant d'exécuter quoi que ce soit. Un test appelle chaque route avec chaque rôle non habilité.
- **Une liste est définie une fois.** L'écran, les filtres, l'export Excel et l'export PDF utilisent la même requête, donc les mêmes limites d'accès.
- **Écritures en transaction**, avec verrou consultatif pour les plannings : deux saisies simultanées ne réservent pas la même salle.
- **Rien n'est supprimé** : les éléments sont archivés et peuvent être restaurés. Les séances futures sans appel, simple projection de l'emploi du temps, font exception.
- **Règles réglementaires en paramètres**, sans effet tant qu'elles ne sont pas validées.

## Sécurité

| Risque | Mesure |
|---|---|
| Mots de passe | scrypt avec sel ; changement imposé après un mot de passe provisoire ; blocage de 15 minutes après 5 échecs |
| Sessions | Jeton aléatoire, seule son empreinte est en base ; 60 minutes d'inactivité, 12 heures au plus |
| Injection SQL | Requêtes paramétrées ; colonnes de tri et de filtre prises dans une liste fermée |
| XSS | Échappement de React, politique CSP avec nonce |
| CSRF | Cookie SameSite et contrôle de l'en-tête `Origin` |
| Fichiers | Type vérifié sur le contenu, 8 Mo, chiffrement AES-256-GCM, aucun lien public, droit vérifié à chaque téléchargement |
| Saturation | Taille du corps limitée pendant la lecture |
| Traçabilité | Journal en ajout seul, protégé par un déclencheur ; détails disciplinaires masqués à l'administrateur |
| Notifications | Texte neutre pour la discipline : ni nom, ni faits |

## Enchaînements

### Absence d'un étudiant

```mermaid
flowchart LR
  A[Appel] --> B[Absence non justifiée]
  B --> C[Justificatif déposé]
  C --> D[En attente]
  D -->|accepté| E[Justifiée]
  D -->|refusé| B
  D -->|complément demandé| C
  B --> F[Seuil validé atteint]
  F --> G[Alerte à suivre par une personne]
```

### Absence d'un enseignant

```mermaid
flowchart LR
  A[Déclarée ou constatée] --> B[Justification confidentielle]
  B --> C[Décision du chef]
  A --> D[Récupération ou remplacement proposé]
  D --> E{Conflit, capacité, date}
  E -->|libre| F[Validation]
  F --> G[Séance créée, étudiants prévenus]
```

### Dossier disciplinaire

```mermaid
stateDiagram-v2
  [*] --> signale
  signale --> instruction
  signale --> classe
  instruction --> classe
  instruction --> convoque
  convoque --> instruction: séance reportée ou annulée
  convoque --> decide: séance tenue
  decide --> notifie
  notifie --> recours
  recours --> notifie: recours tranché
  notifie --> clos: mesure exécutée et délai de recours écoulé
```

### Évaluation

```mermaid
flowchart LR
  A[Programmée sans conflit] --> B[Notes saisies par le responsable]
  B --> C[Notes validées et publiées]
  C --> D[Délibération préparée]
  D --> E[Clôture : notes figées]
  C -->|motif obligatoire| F[Correction historisée]
```
