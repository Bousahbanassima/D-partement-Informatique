# Comptes de test

Réservés au développement. `npm run db:seed` les crée, et refuse de s'exécuter si `NODE_ENV=production`, si `DEMO_AUTORISEE` ne vaut pas `oui` ou si `URL_PUBLIQUE` n'est pas une adresse locale. **Ce mot de passe est public : ne l'utilisez nulle part ailleurs.**

Mot de passe commun : `Demo-InfoDept-2026`

| Adresse | Rôle |
|---|---|
| `admin@demo.infodept.test` | Administrateur système |
| `chef@demo.infodept.test` | Chef du département, enseignant |
| `adjoint@demo.infodept.test` | Adjoint au chef, enseignant |
| `filiere@demo.infodept.test` | Responsable de filière, enseignant |
| `examens@demo.infodept.test` | Responsable des examens, enseignant |
| `conseil@demo.infodept.test` | Membre du conseil de discipline, enseignant |
| `enseignant@demo.infodept.test` | Enseignant |
| `etudiant@demo.infodept.test`, `etudiant2@demo.infodept.test` | Étudiants |

Les autres enseignants fictifs ont une adresse `enseignantN@demo.infodept.test`. Tous les noms, matricules et faits sont inventés.
