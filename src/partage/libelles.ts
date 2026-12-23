/** Libellés affichés pour les codes enregistrés : communs à l'écran et aux exports. */
export const LIBELLES: Record<string, string> = {
  licence: 'Licence', master: 'Master', ingenieur: 'Ingénieur', COURS: 'Cours', TD: 'TD', TP: 'TP', AMPHI: 'Amphithéâtre',
  inscrit: 'Inscrit', redoublant: 'Redoublant', conge: 'Congé académique', abandon: 'Abandon', exclu: 'Exclu', diplome: 'Diplômé', permanent: 'Permanent', vacataire: 'Vacataire',
  brouillon: 'Brouillon', valide: 'Validé', programmee: 'Programmée', effectuee: 'Effectuée', non_assuree: 'Non assurée', annulee: 'Annulée', reportee: 'Reportée',
  normale: 'Normale', recuperation: 'Récupération', remplacement: 'Remplacement', ponctuelle: 'Ponctuelle', present: 'Présent', absent: 'Absent', retard: 'Retard',
  non_justifiee: 'Non justifiée', en_attente: 'En attente', justifiee: 'Justifiée', complement: 'Complément demandé', accepte: 'Accepté', refuse: 'Refusé',
  declaree: 'Déclarée', constatee: 'Constatée', en_verification: 'En vérification', proposee: 'Proposée', validee: 'Validée', refusee: 'Refusée', recuperee: 'Récupérée', sans_solution: 'Sans solution',
  CC: 'Contrôle continu', EXAMEN: 'Examen', RATTRAPAGE: 'Rattrapage', planifiee: 'Planifiée', propose: 'Proposé', en_cours: 'En cours', pret: 'Prêt à soutenir', soutenu: 'Soutenu',
  president: 'Président', examinateur: 'Examinateur', encadreur: 'Encadreur', invite: 'Invité', rapporteur: 'Rapporteur', membre: 'Membre', secretaire: 'Secrétaire', tenue: 'Tenue',
  signale: 'Signalé', instruction: 'En instruction', convoque: 'Conseil convoqué', decide: 'Décision rendue', notifie: 'Décision notifiée', recours: 'Recours en cours', clos: 'Clos', classe: 'Classé sans suite',
  tentative_fraude: 'Tentative de fraude', fraude: 'Fraude avérée', perturbation: 'Perturbation', insubordination: 'Insubordination', violence: 'Violence ou menace', degradation: 'Dégradation de biens', manquement: 'Manquement au règlement', autre: 'Autre',
  transmis: 'Transmis', pris_en_charge: 'Pris en charge', depose: 'Déposé', recevable: 'Recevable', rejete: 'Rejeté', a_executer: 'À exécuter', executee: 'Exécutée', suspendue: 'Suspendue',
  archive: 'Archivé', entrant: 'Entrant', sortant: 'Sortant', interne: 'Interne', restreint: 'Restreint', confidentiel: 'Confidentiel', recue: 'Reçue', prete: 'Prête',
  a_suivre: 'À suivre', suivi: 'Suivi', repondu: 'Répondu', en_retard: 'En retard', attendu: 'Réponse attendue', ouverte: 'Ouverte', cloturee: 'Clôturée',
  equipe_formation: 'Équipe de formation', comite_pedagogique: 'Comité pédagogique', conseil_departement: 'Conseil du département', coordination: 'Coordination',
  courrier: 'Courrier', decision: 'Décision', pv: 'Procès-verbal', convocation: 'Convocation', attestation: 'Attestation', rapport: 'Rapport', dossier: 'Dossier de suivi',
  inscription: "Attestation d'inscription", bonne_conduite: 'Attestation de bonne conduite', moi: 'Medium of Instruction', stage: 'Demande de stage', chef: 'Chef du département', admin: 'Administrateur',
};
export const libelle = (code: string | null | undefined) => (code ? (LIBELLES[code] ?? code) : '');
