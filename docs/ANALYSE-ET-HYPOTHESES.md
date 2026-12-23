# Analyse, ambiguïtés et hypothèses

## Ce qui a servi de référence

Quatorze modèles Word et Excel du SMQ du département, le cahier des charges, et l'observation en lecture seule du portail étudiant existant. Aucune donnée réelle n'a été copiée.

## Points à faire valider avant un usage réel

Tant qu'un paramètre réglementaire n'est pas validé par le chef du département, la fonction qui en dépend reste inactive ou refuse d'agir.

| Point | Ce que fait l'application | Qui décide |
|---|---|---|
| Seuils d'absence | Aucun seuil livré. Une alerte signale ; elle ne sanctionne jamais. | Chef du département |
| Délai de dépôt d'un justificatif | Aucun délai livré. Un dépôt tardif est signalé, pas refusé. | Chef du département |
| Mesures disciplinaires et degrés | Liste vide. Sans liste validée, aucune décision ne s'enregistre. | Chef, d'après les textes applicables |
| Délai de recours | Aucun délai livré. Sans délai, la clôture d'un dossier demande de confirmer que l'étudiant ne peut plus contester. | Chef, d'après les textes applicables |
| Moyenne de validation et règle de rattrapage | 10 et « meilleure des deux notes » proposés, à valider. | Chef, équipe de formation |
| Contrôle continu manqué avec justification | La moyenne reste indéterminée ; la note de rattrapage remplace ensuite la note manquante. **Règle supposée.** | Équipe de formation |
| Équivalences cours, TD, TP | 1,5 / 1 / 0,75 proposés, à valider. Sans validation, ni équivalent TD ni heures supplémentaires ne s'affichent. | Vice-décanat |
| Durée de conservation des documents | 5 ans proposés, à valider. L'application propose l'archivage, elle ne supprime rien. | Chef, archives |
| Protection des données personnelles | L'application applique les mesures techniques. La déclaration auprès de l'autorité nationale et la désignation des responsables restent à la charge de l'université. | Université |

## Incohérences relevées dans les documents

- **Sigle de la faculté** : « FESI » dans le cahier des charges, « FSEI » dans les documents SMQ. Les documents générés suivent le SMQ.
- **Horaires** : les modèles SMQ utilisent cinq séances à partir de 08:30, alors qu'une autre grille du département en compte six à partir de 08:00. L'application est livrée avec la grille SMQ ; les créneaux se modifient dans **Référentiels**.
- **Planning de soutenances** : le modèle associe « Dimanche » au 15/01/2027, qui est un vendredi. L'application calcule le jour à partir de la date.
- **Demande de traduction en conseil de discipline** : le formulaire contient « traduire convoquer ». Le texte officiel est conservé tel quel.
- **Couleurs** : la charte des documents est verte et orange. L'interface suit le bleu institutionnel demandé ; les documents gardent leur charte.

## Hypothèses retenues

- **PROGRES reste la référence des notes officielles.** InfoDept prépare le suivi interne et n'échange rien avec PROGRES.
- La semaine va du samedi au jeudi ; le samedi est signalé comme exceptionnel.
- Un compte étudiant ne se cumule avec aucun autre rôle. L'administrateur système n'a pas accès aux dossiers disciplinaires.
- Un étudiant ne voit son dossier disciplinaire qu'après l'enregistrement d'une convocation ou d'une notification, et seulement les pièces qui lui sont communiquées.
- La décision disciplinaire est toujours saisie par une personne. L'application ne propose aucune mesure.
- Après la clôture d'une délibération, les notes de la session sont figées ; le rattrapage reste ouvert jusqu'à la clôture de sa propre délibération.

## Ce qui n'est pas réalisé

- Pas d'échange avec PROGRES, ni de signature électronique.
- Les comptes se créent un par un. L'import de listes crée les fiches des étudiants, pas leurs comptes.
- Aucun modèle SMQ n'a été fourni pour l'attestation d'inscription et le stage MOI : ces demandes sont suivies dans l'application, mais le document se prépare à la main.
- Convocation, procès-verbal du conseil et procès-verbal de réunion utilisent des modèles provisoires (`PROV-*`), à faire valider par la cellule qualité.
- L'interface est en français. Les noms arabes et les documents SMQ arabes ou bilingues sont pris en charge ; l'interface arabe reste à traduire.
- Les exports PDF des listes n'affichent pas correctement l'arabe : préférez Excel pour ces listes.
- Les documents Word se convertissent en PDF seulement si LibreOffice est installé. Cette conversion n'a pas été essayée.
