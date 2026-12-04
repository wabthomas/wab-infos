-- Type d'émission déclaré pour chaque prestation (déclarations d'activité des collaborateurs).
-- À exécuter après rh-declarations.sql et rh-admin-declarations.sql ; ne jamais exécuter automatiquement en production.
-- Le type reste facultatif : les déclarations existantes restent « non précisées » (NULL).
-- La liste des valeurs doit rester alignée avec apps/redaction/src/lib/redaction/rh/emission-types.ts.
BEGIN;
ALTER TABLE redaction_rh.activity_submissions ADD COLUMN IF NOT EXISTS type_emission varchar(20);
ALTER TABLE redaction_rh.activity_submissions DROP CONSTRAINT IF EXISTS activity_submissions_type_emission_check;
ALTER TABLE redaction_rh.activity_submissions ADD CONSTRAINT activity_submissions_type_emission_check
  CHECK (type_emission IS NULL OR type_emission IN ('debat', 'decryptage', 'actualite', 'reportage', 'interview', 'podcast', 'autre'));
COMMIT;
-- Rôle applicatif : les privilèges existants sur redaction_rh.activity_submissions (SELECT, INSERT, UPDATE)
-- couvrent la nouvelle colonne ; aucun accès Strapi.