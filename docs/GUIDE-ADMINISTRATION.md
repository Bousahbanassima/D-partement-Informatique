# Guide d'administration

Pour le chef du département, l'adjoint, les responsables de filière, le responsable des examens, les membres du conseil et l'administrateur système. Le menu n'affiche que ce que votre rôle autorise ; la [matrice des droits](MATRICE-PERMISSIONS.md) en donne le détail.

## Mise en route, dans l'ordre

1. **Administrateur : Comptes.** Créez les comptes du chef et de l'adjoint. Le mot de passe provisoire s'affiche une seule fois ; il est changé à la première connexion.
2. **Chef : Paramètres.** Relisez les paramètres réglementaires et validez ceux qui sont exacts. Voir les [points à valider](ANALYSE-ET-HYPOTHESES.md).
3. **Référentiels.** Année, semestres, créneaux, salles, spécialités, niveaux, promotions, groupes, modules, jours fériés. Renseignez **Dernier jour des cours** pour chaque semestre : la période d'examens est ensuite libre de séances hebdomadaires.
4. **Enseignants et charges.** Créez les fiches, puis affectez les enseignements.
5. **Étudiants : Importer une liste.** Excel ou CSV avec Matricule, Nom, Prénom, et au besoin Groupe, Date de naissance, Lieu de naissance, Courriel. Un contrôle ligne par ligne s'affiche avant tout enregistrement : erreurs, groupes complets, changements de promotion.
6. **Emploi du temps.** Placez les séances en brouillon, corrigez les conflits, puis validez.

## Emploi du temps

- **Contrôle** liste les conflits, les alertes et les séances prévues au programme mais non placées.
- Avant d'enregistrer une séance, l'application signale les conflits et propose des créneaux libres. Elle ne déplace jamais rien d'elle-même.
- Modifier une séance validée demande un motif et le droit de validation. L'historique est conservé.
- Ajouter un jour férié retire les séances de ce jour, sauf celles où un appel ou une absence est déjà enregistré.

## Absences des étudiants

- **Justificatifs** : acceptez, refusez ou demandez un complément, avec un motif. Une décision peut être révisée ; l'historique garde chaque étape et les pièces précédentes.
- **Alertes** : consignez le suivi. Une alerte n'entraîne aucune sanction.

## Absences des enseignants

- L'adjoint voit la séance manquée, pas le motif, la pièce ni les raisons de la décision. Seul le chef y accède.
- Une récupération validée crée la séance et prévient les étudiants. Salle, enseignant, groupe, capacité et date sont vérifiés.
- **Demandes d'explication** : le délai court à partir de l'ouverture par l'enseignant.

## Examens et délibérations

1. Programmez l'évaluation : salles, surveillants, responsable. Les étudiants et les surveillants sont prévenus.
2. Générez la liste d'émargement et le bordereau de remise des copies depuis la fiche.
3. Le responsable saisit les notes ; vous les validez, ce qui les publie aux étudiants.
4. Préparez la délibération, saisissez les décisions du jury, puis clôturez. Les notes de la session ne changent plus.

Les résultats officiels restent ceux de PROGRES.

## PFE, soutenances et réunions

Le responsable de filière valide les sujets de sa spécialité, autorise à soutenir, planifie la salle et le jury, puis enregistre le résultat. Remettre en cours un projet prêt annule sa soutenance et demande un motif.

Une réunion est visible de ses participants. Modifier un compte rendu publié demande un motif ; l'ancien texte est conservé dans le journal.

## Conseil de discipline

1. Un signalement arrive ; le chef ouvre l'instruction ou classe sans suite.
2. Le chef désigne les personnes habilitées. Elles seules voient le dossier, et chaque consultation est journalisée.
3. Programmez la séance, générez la convocation, enregistrez son envoi. L'étudiant accède alors aux éléments communiqués et peut présenter ses observations.
4. Enregistrez le déroulement, la décision, puis la notification.
5. Clôturez une fois la mesure exécutée et le délai de recours écoulé.

Les notifications ne contiennent ni nom ni faits.

## Documents et demandes

- **Documents** : registre des courriers et textes, avec versions, confidentialité et archivage.
- **Générer un document** : le fichier Word est rempli à partir des données. Relisez-le avant signature.
- **Modèles** : un nouveau modèle est contrôlé avant d'être accepté, et l'original peut être rétabli.
- **Demandes des étudiants** : faites avancer chaque demande ; l'étudiant est prévenu.

## Administrateur système

- Vous gérez comptes, rôles, paramètres techniques et journal, sans accès aux dossiers disciplinaires ni aux motifs confidentiels.
- Toute attribution d'un rôle sensible est signalée au chef.
- Archiver un enseignant ou un étudiant désactive son compte. **Restaurer** rétablit la fiche ; le compte se réactive ensuite dans **Comptes**.
- Pour retrouver un élément archivé, choisissez **Archivés** dans le filtre **Affichage** de sa liste.
