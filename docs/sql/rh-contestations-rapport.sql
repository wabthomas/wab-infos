-- Ajoute le sujet « Rapport d'activité » aux contestations (après rh-contestations.sql).
BEGIN;
ALTER TABLE redaction_rh.disputes DROP CONSTRAINT IF EXISTS disputes_category_check;
ALTER TABLE redaction_rh.disputes
  ADD CONSTRAINT disputes_category_check CHECK (category IN ('remuneration','prestation','rapport','autre'));
COMMIT;
