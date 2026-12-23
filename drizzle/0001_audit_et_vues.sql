-- Journal d'audit en ajout seul : aucune ligne ne peut être modifiée, supprimée ni vidée.
CREATE FUNCTION audit_immuable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Le journal d''audit est en ajout seul';
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_sans_modification BEFORE UPDATE OR DELETE ON "audit" FOR EACH ROW EXECUTE FUNCTION audit_immuable();
--> statement-breakpoint
CREATE TRIGGER audit_sans_vidage BEFORE TRUNCATE ON "audit" FOR EACH STATEMENT EXECUTE FUNCTION audit_immuable();
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent;
--> statement-breakpoint
CREATE VIEW v_promotions AS
SELECT p.id, p.annee_id, p.niveau_id, p.specialite_id, n.code || ' ' || sp.code AS libelle, n.code AS niveau, sp.code AS specialite, sp.intitule, sp.intitule_ar, n.cycle, n.ordre, sp.responsable_id, p.archive_le
FROM promotions p JOIN niveaux n ON n.id = p.niveau_id JOIN specialites sp ON sp.id = p.specialite_id;
--> statement-breakpoint
CREATE VIEW v_seances AS
SELECT se.id, se.edt_id, se.date, se.creneau_id, se.module_id, se.type, se.promotion_id, se.groupe_id, se.enseignant_id, se.salle_id, se.statut, se.nature, se.appel_le, se.observation,
  c.debut, c.fin, c.ordre, m.code AS module_code, m.intitule AS module, p.libelle AS promotion, g.code AS groupe, e.nom || ' ' || e.prenom AS enseignant, coalesce(sa.code, 'En ligne') AS salle
FROM seances se JOIN creneaux c ON c.id = se.creneau_id JOIN modules m ON m.id = se.module_id JOIN v_promotions p ON p.id = se.promotion_id
JOIN enseignants e ON e.id = se.enseignant_id LEFT JOIN groupes g ON g.id = se.groupe_id LEFT JOIN salles sa ON sa.id = se.salle_id;
