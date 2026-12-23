# Tests et résultats

## Tests automatisés

`npm test`, avec l'instance locale démarrée (`npm run db:local`). Chaque fichier travaille sur sa propre copie de la base fictive : les tests appellent la vraie API et le vrai PostgreSQL.

Dernière exécution, 23 décembre 2026 (Windows 11, Node.js 24, PostgreSQL 18) : **73 tests réussis sur 73**, contrôle des types sans erreur.

| Fichier | Tests | Vérifie |
|---|:-:|---|
| `acces.test.ts` | 18 | Chaque route sans session puis avec chaque rôle non habilité, CSRF, blocage après échecs, expiration, injections SQL, journal inaltérable |
| `corrections.test.ts` | 15 | Non-régression des défauts trouvés par la revue de code |
| `scolarite.test.ts` | 10 | Conflits d'emploi du temps, saisies simultanées, notes, délibération, PFE, réunions, import |
| `regles.test.ts` | 9 | Règles de placement, moyennes, mots de passe, type réel des fichiers |
| `documents.test.ts` | 9 | Tous les modèles, tous les exports Excel et PDF, registre, portail, sauvegarde puis restauration |
| `absences.test.ts` | 7 | Appel, corrections, alertes sans sanction, justificatifs, chiffrement, récupérations |
| `discipline.test.ts` | 5 | Cloisonnement, vue de l'étudiant, parcours complet |

## Vérifications dans un navigateur

Sur la version compilée, avec Edge :

- parcours complets par les vrais formulaires : appel et correction, justificatif, emploi du temps, discipline, examen, secrétariat, comptes, PFE ;
- ouverture de toutes les pages accessibles pour chaque rôle en 1366 pixels, sauf l'enseignant, et en 390 pixels pour l'étudiant et l'enseignant : aucune erreur de script ni débordement relevé ;
- 15 des 17 documents générés ouverts dans Word, avec le même nombre de pages que les modèles.

## Ce qui n'a pas été essayé

- Construction et exécution de l'image Docker (Docker arrêté sur le poste).
- Conversion Word vers PDF (LibreOffice absent).
- Envoi réel de courriels et accès HTTPS derrière un proxy.
- Import depuis la vraie base du portail étudiant : seule une base fictive de même structure a servi.
- Montée en charge, lecteur d'écran, et navigateurs autres qu'Edge.
- Aspect dans Word des attestations de mémoires de licence et de master : leur contenu est contrôlé par les tests, pas leur rendu.
