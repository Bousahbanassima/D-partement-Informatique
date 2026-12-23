ALTER TABLE "absences_enseignants" ADD COLUMN "pieces_anterieures" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "absences_enseignants" ADD COLUMN "decisions_anterieures" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "justificatifs" ADD COLUMN "pieces_anterieures" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "courriel_essais" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "semestres" ADD COLUMN "fin_cours" date;--> statement-breakpoint
ALTER TABLE "semestres" ADD CONSTRAINT "semestre_fin_cours" CHECK ("semestres"."fin_cours" between "semestres"."debut" and "semestres"."fin");