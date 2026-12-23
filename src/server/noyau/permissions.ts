/**
 * Catalogue des permissions et matrice initiale des rôles.
 * Chaque action (consulter, créer, modifier, valider, exporter, archiver) est une permission distincte.
 * La matrice reste modifiable dans l'application ; ce fichier ne sert qu'à l'initialisation.
 */
export const ROLES = {
  admin: ['Administrateur système', 'Comptes, rôles, paramètres et journaux. Aucun accès aux dossiers disciplinaires.'],
  chef: ['Chef du département', 'Vue globale et validation des opérations du département.'],
  adjoint: ['Adjoint au chef du département', 'Gestion quotidienne, selon les délégations accordées.'],
  responsable_filiere: ['Responsable de filière', 'Équipe de formation, PFE et planning des soutenances de sa spécialité.'],
  enseignant: ['Enseignant', 'Ses séances, ses groupes, ses évaluations et ses propres absences.'],
  resp_examens: ['Responsable des examens', 'Évaluations, émargement, résultats et préparation des délibérations.'],
  conseil: ['Membre du conseil de discipline', 'Accès limité aux dossiers officiellement attribués.'],
  etudiant: ['Étudiant', 'Son emploi du temps, ses absences, ses justificatifs et ses demandes.'],
} as const;
export type Role = keyof typeof ROLES;

const G = { c: 'chef', a: 'adjoint', s: 'admin', f: 'responsable_filiere', e: 'enseignant', x: 'resp_examens', d: 'conseil', t: 'etudiant' } as const;

/** code : [libellé, rôles initiaux (une lettre par rôle, voir G)] */
const CATALOGUE = {
  'utilisateurs.consulter': ['Consulter les comptes', 's'],
  'utilisateurs.gerer': ['Créer, modifier et désactiver les comptes', 's'],
  'roles.gerer': ['Modifier la matrice des rôles et permissions', 's'],
  'audit.consulter': ["Consulter le journal d'audit", 'sc'],
  'parametres.consulter': ['Consulter les paramètres', 'sca'],
  'parametres.modifier': ['Modifier les paramètres', 'sc'],
  'parametres.valider': ['Valider un paramètre réglementaire (seuils, mesures)', 'c'],
  'referentiels.consulter': ['Consulter les référentiels', 'scafex'],
  'referentiels.modifier': ['Créer et modifier les référentiels', 'sca'],
  'referentiels.archiver': ['Archiver un élément de référentiel', 'sc'],

  'etudiants.consulter': ['Consulter tous les étudiants', 'cafx'],
  'etudiants.consulter_siens': ['Consulter les étudiants de ses groupes', 'e'],
  'etudiants.creer': ['Créer une fiche étudiant', 'ca'],
  'etudiants.modifier': ['Modifier une fiche ou une inscription', 'ca'],
  'etudiants.archiver': ['Archiver un dossier étudiant', 'c'],
  'etudiants.importer': ['Importer une liste Excel ou CSV', 'sca'],
  'etudiants.exporter': ['Exporter les listes', 'caf'],

  'enseignants.consulter': ['Consulter les fiches enseignants', 'cafx'],
  'enseignants.creer': ['Créer une fiche enseignant', 'ca'],
  'enseignants.modifier': ['Modifier une fiche enseignant', 'ca'],
  'enseignants.archiver': ['Archiver une fiche enseignant', 'c'],
  'enseignants.exporter': ['Exporter la liste des enseignants', 'ca'],
  'charges.consulter': ['Consulter toutes les charges pédagogiques', 'ca'],
  'charges.consulter_sienne': ['Consulter sa propre charge', 'e'],
  'charges.modifier': ['Affecter les enseignements', 'ca'],
  'charges.exporter': ['Exporter les états de service', 'ca'],

  'edt.consulter': ['Consulter tous les emplois du temps', 'cafx'],
  'edt.consulter_sien': ['Consulter son emploi du temps', 'et'],
  'edt.modifier': ["Préparer l'emploi du temps (brouillon)", 'ca'],
  'edt.valider': ["Valider l'emploi du temps et modifier une séance validée", 'c'],
  'edt.exporter': ['Exporter les emplois du temps', 'cafet'],

  'seances.consulter': ['Consulter toutes les séances', 'ca'],
  'seances.appel': ["Faire l'appel de ses séances", 'e'],
  'absences.consulter': ['Consulter toutes les absences des étudiants', 'cax'],
  'absences.consulter_siennes': ['Consulter les absences dans ses enseignements', 'e'],
  'absences.saisir_tout': ["Faire l'appel à la place d'un enseignant", 'ca'],
  'absences.corriger': ['Corriger une présence dans toute séance', 'ca'],
  'absences.exporter': ['Exporter les absences', 'cae'],
  'justificatifs.deposer': ['Déposer un justificatif', 't'],
  'justificatifs.consulter': ['Consulter les justificatifs', 'ca'],
  'justificatifs.traiter': ['Accepter ou refuser un justificatif', 'ca'],

  'absences_ens.declarer': ['Déclarer sa propre absence', 'e'],
  'absences_ens.consulter': ['Consulter les absences des enseignants', 'ca'],
  'absences_ens.constater': ['Signaler une séance non assurée', 'ca'],
  'absences_ens.valider': ["Statuer sur l'absence d'un enseignant", 'c'],
  'absences_ens.confidentiel': ["Voir le motif et la pièce d'une absence d'enseignant", 'c'],
  'absences_ens.exporter': ['Exporter les bilans des absences des enseignants', 'ca'],
  'recuperations.proposer': ['Proposer une récupération', 'eca'],
  'recuperations.valider': ['Valider une récupération', 'ca'],
  'questionnaires.gerer': ["Émettre une demande d'explication et donner un avis", 'c'],
  'questionnaires.repondre': ["Répondre à une demande d'explication", 'e'],

  'examens.consulter': ['Consulter toutes les évaluations', 'cafx'],
  'examens.consulter_siennes': ['Consulter ses évaluations', 'e'],
  'examens.gerer': ['Programmer les évaluations', 'xca'],
  'examens.noter_siennes': ['Saisir les notes de ses évaluations', 'e'],
  'examens.valider': ['Valider les notes', 'xc'],
  'examens.corriger': ['Corriger une note après validation', 'c'],
  'examens.exporter': ['Exporter les résultats', 'xce'],
  'deliberations.gerer': ['Préparer les délibérations', 'xc'],
  'deliberations.cloturer': ['Clôturer une délibération', 'c'],

  'pfe.consulter': ['Consulter tous les PFE', 'cafx'],
  'pfe.consulter_siens': ['Consulter ses PFE', 'et'],
  'pfe.proposer': ['Proposer un sujet de PFE', 'ef'],
  'pfe.gerer': ['Valider les PFE et planifier les soutenances de sa spécialité', 'f'],
  'pfe.gerer_tout': ['Gérer les PFE de toutes les spécialités', 'c'],
  'pfe.exporter': ['Exporter le planning des soutenances', 'fca'],
  'reunions.consulter': ['Consulter les réunions auxquelles on participe', 'cafexd'],
  'reunions.gerer': ['Organiser une réunion et rédiger son compte rendu', 'fca'],

  'discipline.signaler': ['Signaler un incident', 'ecax'],
  'discipline.consulter': ['Consulter tous les dossiers disciplinaires', 'c'],
  'discipline.membre': ['Consulter les dossiers attribués', 'da'],
  'discipline.instruire': ['Instruire un dossier accessible', 'cad'],
  'discipline.affecter': ['Désigner les personnes habilitées sur un dossier', 'c'],
  'discipline.decider': ['Enregistrer la décision officielle du conseil', 'cd'],
  'discipline.cloturer': ['Classer ou clôturer un dossier', 'c'],

  'documents.consulter': ['Consulter les documents administratifs', 'cafx'],
  'documents.confidentiel': ['Consulter les documents confidentiels', 'c'],
  'documents.creer': ['Enregistrer un document ou une nouvelle version', 'ca'],
  'documents.valider': ['Valider et archiver un document', 'c'],
  'documents.exporter': ['Exporter le registre des documents', 'ca'],
  'documents.generer': ['Générer attestations et formulaires SMQ', 'ca'],
  'documents.generer_siens': ['Générer les documents de ses propres activités', 'ef'],
  'modeles.modifier': ['Remplacer un modèle officiel', 'sc'],
  'demandes.deposer': ['Demander une attestation', 't'],
  'demandes.traiter': ["Traiter les demandes d'attestation", 'ca'],
  'rapports.consulter': ['Consulter les statistiques du département', 'ca'],
  'rapports.exporter': ['Exporter les rapports', 'ca'],
  'portail.synchroniser': ['Importer les demandes du portail étudiant', 'sca'],
} as const;

export type Permission = keyof typeof CATALOGUE;
export const PERMISSIONS = Object.entries(CATALOGUE).map(([code, [libelle, qui]]) => ({
  code: code as Permission,
  module: code.split('.')[0],
  libelle,
  roles: [...qui].map((l) => G[l as keyof typeof G]) as Role[],
}));

/** Permissions qu'un administrateur ne peut pas accorder à son propre rôle : séparation des pouvoirs. */
export const INCOMPATIBLES_ADMIN = PERMISSIONS.filter((p) => p.module === 'discipline' || p.code === 'absences_ens.confidentiel').map((p) => p.code);
