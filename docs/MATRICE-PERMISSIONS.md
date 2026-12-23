<!-- Fichier généré par `npm run docs:generer` : ne pas modifier à la main. -->

# Matrice des rôles et permissions

État livré. L'administrateur peut la modifier dans **Rôles et permissions** ; chaque changement est journalisé et le chef du département en est averti. Les droits disciplinaires et l'accès aux motifs confidentiels ne peuvent pas être accordés au rôle d'administrateur système.

Un droit ne suffit pas toujours : un enseignant ne voit que ses séances et ses groupes, un responsable de filière ne gère que sa spécialité, un membre du conseil ne voit que les dossiers qui lui sont attribués. Ces limites sont appliquées par le serveur.

- **Administrateur système** : Comptes, rôles, paramètres et journaux. Aucun accès aux dossiers disciplinaires.
- **Chef du département** : Vue globale et validation des opérations du département.
- **Adjoint au chef du département** : Gestion quotidienne, selon les délégations accordées.
- **Responsable de filière** : Équipe de formation, PFE et planning des soutenances de sa spécialité.
- **Enseignant** : Ses séances, ses groupes, ses évaluations et ses propres absences.
- **Responsable des examens** : Évaluations, émargement, résultats et préparation des délibérations.
- **Membre du conseil de discipline** : Accès limité aux dossiers officiellement attribués.
- **Étudiant** : Son emploi du temps, ses absences, ses justificatifs et ses demandes.

| Permission | Code | Administrateur système | Chef du département | Adjoint au chef du département | Responsable de filière | Enseignant | Responsable des examens | Membre du conseil de discipline | Étudiant |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Consulter les comptes | `utilisateurs.consulter` | ✔ |  |  |  |  |  |  |  |
| Créer, modifier et désactiver les comptes | `utilisateurs.gerer` | ✔ |  |  |  |  |  |  |  |
| Modifier la matrice des rôles et permissions | `roles.gerer` | ✔ |  |  |  |  |  |  |  |
| Consulter le journal d'audit | `audit.consulter` | ✔ | ✔ |  |  |  |  |  |  |
| Consulter les paramètres | `parametres.consulter` | ✔ | ✔ | ✔ |  |  |  |  |  |
| Modifier les paramètres | `parametres.modifier` | ✔ | ✔ |  |  |  |  |  |  |
| Valider un paramètre réglementaire (seuils, mesures) | `parametres.valider` |  | ✔ |  |  |  |  |  |  |
| Consulter les référentiels | `referentiels.consulter` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |  |
| Créer et modifier les référentiels | `referentiels.modifier` | ✔ | ✔ | ✔ |  |  |  |  |  |
| Archiver un élément de référentiel | `referentiels.archiver` | ✔ | ✔ |  |  |  |  |  |  |
| Consulter tous les étudiants | `etudiants.consulter` |  | ✔ | ✔ | ✔ |  | ✔ |  |  |
| Consulter les étudiants de ses groupes | `etudiants.consulter_siens` |  |  |  |  | ✔ |  |  |  |
| Créer une fiche étudiant | `etudiants.creer` |  | ✔ | ✔ |  |  |  |  |  |
| Modifier une fiche ou une inscription | `etudiants.modifier` |  | ✔ | ✔ |  |  |  |  |  |
| Archiver un dossier étudiant | `etudiants.archiver` |  | ✔ |  |  |  |  |  |  |
| Importer une liste Excel ou CSV | `etudiants.importer` | ✔ | ✔ | ✔ |  |  |  |  |  |
| Exporter les listes | `etudiants.exporter` |  | ✔ | ✔ | ✔ |  |  |  |  |
| Consulter les fiches enseignants | `enseignants.consulter` |  | ✔ | ✔ | ✔ |  | ✔ |  |  |
| Créer une fiche enseignant | `enseignants.creer` |  | ✔ | ✔ |  |  |  |  |  |
| Modifier une fiche enseignant | `enseignants.modifier` |  | ✔ | ✔ |  |  |  |  |  |
| Archiver une fiche enseignant | `enseignants.archiver` |  | ✔ |  |  |  |  |  |  |
| Exporter la liste des enseignants | `enseignants.exporter` |  | ✔ | ✔ |  |  |  |  |  |
| Consulter toutes les charges pédagogiques | `charges.consulter` |  | ✔ | ✔ |  |  |  |  |  |
| Consulter sa propre charge | `charges.consulter_sienne` |  |  |  |  | ✔ |  |  |  |
| Affecter les enseignements | `charges.modifier` |  | ✔ | ✔ |  |  |  |  |  |
| Exporter les états de service | `charges.exporter` |  | ✔ | ✔ |  |  |  |  |  |
| Consulter tous les emplois du temps | `edt.consulter` |  | ✔ | ✔ | ✔ |  | ✔ |  |  |
| Consulter son emploi du temps | `edt.consulter_sien` |  |  |  |  | ✔ |  |  | ✔ |
| Préparer l'emploi du temps (brouillon) | `edt.modifier` |  | ✔ | ✔ |  |  |  |  |  |
| Valider l'emploi du temps et modifier une séance validée | `edt.valider` |  | ✔ |  |  |  |  |  |  |
| Exporter les emplois du temps | `edt.exporter` |  | ✔ | ✔ | ✔ | ✔ |  |  | ✔ |
| Consulter toutes les séances | `seances.consulter` |  | ✔ | ✔ |  |  |  |  |  |
| Faire l'appel de ses séances | `seances.appel` |  |  |  |  | ✔ |  |  |  |
| Consulter toutes les absences des étudiants | `absences.consulter` |  | ✔ | ✔ |  |  | ✔ |  |  |
| Consulter les absences dans ses enseignements | `absences.consulter_siennes` |  |  |  |  | ✔ |  |  |  |
| Faire l'appel à la place d'un enseignant | `absences.saisir_tout` |  | ✔ | ✔ |  |  |  |  |  |
| Corriger une présence dans toute séance | `absences.corriger` |  | ✔ | ✔ |  |  |  |  |  |
| Exporter les absences | `absences.exporter` |  | ✔ | ✔ |  | ✔ |  |  |  |
| Déposer un justificatif | `justificatifs.deposer` |  |  |  |  |  |  |  | ✔ |
| Consulter les justificatifs | `justificatifs.consulter` |  | ✔ | ✔ |  |  |  |  |  |
| Accepter ou refuser un justificatif | `justificatifs.traiter` |  | ✔ | ✔ |  |  |  |  |  |
| Déclarer sa propre absence | `absences_ens.declarer` |  |  |  |  | ✔ |  |  |  |
| Consulter les absences des enseignants | `absences_ens.consulter` |  | ✔ | ✔ |  |  |  |  |  |
| Signaler une séance non assurée | `absences_ens.constater` |  | ✔ | ✔ |  |  |  |  |  |
| Statuer sur l'absence d'un enseignant | `absences_ens.valider` |  | ✔ |  |  |  |  |  |  |
| Voir le motif et la pièce d'une absence d'enseignant | `absences_ens.confidentiel` |  | ✔ |  |  |  |  |  |  |
| Exporter les bilans des absences des enseignants | `absences_ens.exporter` |  | ✔ | ✔ |  |  |  |  |  |
| Proposer une récupération | `recuperations.proposer` |  | ✔ | ✔ |  | ✔ |  |  |  |
| Valider une récupération | `recuperations.valider` |  | ✔ | ✔ |  |  |  |  |  |
| Émettre une demande d'explication et donner un avis | `questionnaires.gerer` |  | ✔ |  |  |  |  |  |  |
| Répondre à une demande d'explication | `questionnaires.repondre` |  |  |  |  | ✔ |  |  |  |
| Consulter toutes les évaluations | `examens.consulter` |  | ✔ | ✔ | ✔ |  | ✔ |  |  |
| Consulter ses évaluations | `examens.consulter_siennes` |  |  |  |  | ✔ |  |  |  |
| Programmer les évaluations | `examens.gerer` |  | ✔ | ✔ |  |  | ✔ |  |  |
| Saisir les notes de ses évaluations | `examens.noter_siennes` |  |  |  |  | ✔ |  |  |  |
| Valider les notes | `examens.valider` |  | ✔ |  |  |  | ✔ |  |  |
| Corriger une note après validation | `examens.corriger` |  | ✔ |  |  |  |  |  |  |
| Exporter les résultats | `examens.exporter` |  | ✔ |  |  | ✔ | ✔ |  |  |
| Préparer les délibérations | `deliberations.gerer` |  | ✔ |  |  |  | ✔ |  |  |
| Clôturer une délibération | `deliberations.cloturer` |  | ✔ |  |  |  |  |  |  |
| Consulter tous les PFE | `pfe.consulter` |  | ✔ | ✔ | ✔ |  | ✔ |  |  |
| Consulter ses PFE | `pfe.consulter_siens` |  |  |  |  | ✔ |  |  | ✔ |
| Proposer un sujet de PFE | `pfe.proposer` |  |  |  | ✔ | ✔ |  |  |  |
| Valider les PFE et planifier les soutenances de sa spécialité | `pfe.gerer` |  |  |  | ✔ |  |  |  |  |
| Gérer les PFE de toutes les spécialités | `pfe.gerer_tout` |  | ✔ |  |  |  |  |  |  |
| Exporter le planning des soutenances | `pfe.exporter` |  | ✔ | ✔ | ✔ |  |  |  |  |
| Consulter les réunions auxquelles on participe | `reunions.consulter` |  | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |  |
| Organiser une réunion et rédiger son compte rendu | `reunions.gerer` |  | ✔ | ✔ | ✔ |  |  |  |  |
| Signaler un incident | `discipline.signaler` |  | ✔ | ✔ |  | ✔ | ✔ |  |  |
| Consulter tous les dossiers disciplinaires | `discipline.consulter` |  | ✔ |  |  |  |  |  |  |
| Consulter les dossiers attribués | `discipline.membre` |  |  | ✔ |  |  |  | ✔ |  |
| Instruire un dossier accessible | `discipline.instruire` |  | ✔ | ✔ |  |  |  | ✔ |  |
| Désigner les personnes habilitées sur un dossier | `discipline.affecter` |  | ✔ |  |  |  |  |  |  |
| Enregistrer la décision officielle du conseil | `discipline.decider` |  | ✔ |  |  |  |  | ✔ |  |
| Classer ou clôturer un dossier | `discipline.cloturer` |  | ✔ |  |  |  |  |  |  |
| Consulter les documents administratifs | `documents.consulter` |  | ✔ | ✔ | ✔ |  | ✔ |  |  |
| Consulter les documents confidentiels | `documents.confidentiel` |  | ✔ |  |  |  |  |  |  |
| Enregistrer un document ou une nouvelle version | `documents.creer` |  | ✔ | ✔ |  |  |  |  |  |
| Valider et archiver un document | `documents.valider` |  | ✔ |  |  |  |  |  |  |
| Exporter le registre des documents | `documents.exporter` |  | ✔ | ✔ |  |  |  |  |  |
| Générer attestations et formulaires SMQ | `documents.generer` |  | ✔ | ✔ |  |  |  |  |  |
| Générer les documents de ses propres activités | `documents.generer_siens` |  |  |  | ✔ | ✔ |  |  |  |
| Remplacer un modèle officiel | `modeles.modifier` | ✔ | ✔ |  |  |  |  |  |  |
| Demander une attestation | `demandes.deposer` |  |  |  |  |  |  |  | ✔ |
| Traiter les demandes d'attestation | `demandes.traiter` |  | ✔ | ✔ |  |  |  |  |  |
| Consulter les statistiques du département | `rapports.consulter` |  | ✔ | ✔ |  |  |  |  |  |
| Exporter les rapports | `rapports.exporter` |  | ✔ | ✔ |  |  |  |  |  |
| Importer les demandes du portail étudiant | `portail.synchroniser` | ✔ | ✔ | ✔ |  |  |  |  |  |
