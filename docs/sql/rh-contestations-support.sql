-- Évolution du module Contestations vers un fil Support (numéro de dossier, échanges multiples, clôture).
-- À exécuter manuellement après sauvegarde, après rh-contestations.sql, rh-contestations-rapport.sql
-- et rh-notification-types-2026.sql. Idempotent (peut être relancé sans danger).
BEGIN;

CREATE SEQUENCE IF NOT EXISTS redaction_rh.dispute_number_seq START 1 INCREMENT 1;

ALTER TABLE redaction_rh.disputes
  ADD COLUMN IF NOT EXISTS dossier_number varchar(24),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS closed_by varchar(320),
  ADD COLUMN IF NOT EXISTS last_message_by varchar(16) NOT NULL DEFAULT 'collaborator';

-- Numérotation rétroactive des dossiers existants par ordre chronologique.
WITH numbered AS (
  SELECT id,
         created_at,
         row_number() OVER (ORDER BY created_at ASC, id ASC) AS seq
  FROM redaction_rh.disputes
  WHERE dossier_number IS NULL
),
base AS (
  SELECT COALESCE(
    (SELECT max(substring(dossier_number FROM '[0-9]+$')::bigint) FROM redaction_rh.disputes WHERE dossier_number ~ '^DOS-[0-9]{4}-[0-9]+$'),
    0
  ) AS offset_seq
)
UPDATE redaction_rh.disputes d
SET dossier_number = 'DOS-' || to_char(numbered.created_at AT TIME ZONE 'UTC', 'YYYY') || '-' || lpad((base.offset_seq + numbered.seq)::text, 4, '0'),
    updated_at = COALESCE(d.resolved_at, d.created_at),
    closed_at = CASE WHEN d.status = 'answered' THEN d.resolved_at ELSE NULL END,
    last_message_by = CASE WHEN d.response IS NOT NULL THEN 'rh' ELSE 'collaborator' END
FROM numbered, base
WHERE d.id = numbered.id;

SELECT setval(
  'redaction_rh.dispute_number_seq',
  GREATEST(
    1,
    COALESCE((SELECT max(substring(dossier_number FROM '[0-9]+$')::bigint) FROM redaction_rh.disputes WHERE dossier_number ~ '^DOS-[0-9]{4}-[0-9]+$'), 0)
  ),
  EXISTS(SELECT 1 FROM redaction_rh.disputes WHERE dossier_number ~ '^DOS-[0-9]{4}-[0-9]+$')
);

CREATE UNIQUE INDEX IF NOT EXISTS disputes_dossier_number_idx
  ON redaction_rh.disputes (dossier_number)
  WHERE dossier_number IS NOT NULL;

-- Remplacement propre des anciennes contraintes de statut / catégorie / clôture.
DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'redaction_rh.disputes'::regclass
      AND contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE redaction_rh.disputes DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE redaction_rh.disputes
  ADD CONSTRAINT disputes_category_check CHECK (category IN ('remuneration', 'prestation', 'rapport', 'autre')),
  ADD CONSTRAINT disputes_message_check CHECK (length(trim(message)) > 0),
  ADD CONSTRAINT disputes_status_check CHECK (status IN ('open', 'answered', 'closed', 'cancelled')),
  ADD CONSTRAINT disputes_version_check CHECK (version > 0),
  ADD CONSTRAINT disputes_last_message_by_check CHECK (last_message_by IN ('collaborator', 'rh')),
  ADD CONSTRAINT disputes_resolution_check CHECK (
    (status IN ('answered', 'closed') AND resolved_at IS NOT NULL)
    OR (status IN ('open', 'cancelled') AND resolved_at IS NULL)
  );

-- Fil de discussion complet par dossier (échanges collaborateur <-> service RH).
CREATE TABLE IF NOT EXISTS redaction_rh.dispute_messages (
  id uuid PRIMARY KEY,
  dispute_id uuid NOT NULL REFERENCES redaction_rh.disputes(id) ON DELETE CASCADE,
  sender_role varchar(16) NOT NULL CHECK (sender_role IN ('collaborator', 'rh')),
  sender_email varchar(320) NOT NULL,
  body varchar(1000) NOT NULL CHECK (length(trim(body)) > 0),
  emailed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dispute_messages_thread_idx
  ON redaction_rh.dispute_messages (dispute_id, created_at ASC, id ASC);

-- Reprise de l'historique existant dans dispute_messages pour les dossiers déjà créés.
INSERT INTO redaction_rh.dispute_messages (id, dispute_id, sender_role, sender_email, body, created_at)
SELECT md5(d.id::text || ':initial')::uuid, d.id, 'collaborator', d.requester_email, d.message, d.created_at
FROM redaction_rh.disputes d
WHERE NOT EXISTS (
  SELECT 1 FROM redaction_rh.dispute_messages m WHERE m.dispute_id = d.id AND m.sender_role = 'collaborator'
);

INSERT INTO redaction_rh.dispute_messages (id, dispute_id, sender_role, sender_email, body, created_at)
SELECT md5(d.id::text || ':response')::uuid, d.id, 'rh', 'rh@wab-infos.com', d.response, COALESCE(d.resolved_at, d.created_at)
FROM redaction_rh.disputes d
WHERE d.response IS NOT NULL
  AND length(trim(d.response)) > 0
  AND NOT EXISTS (
    SELECT 1 FROM redaction_rh.dispute_messages m WHERE m.dispute_id = d.id AND m.sender_role = 'rh'
  );

-- Vérification des types de notifications nécessaires aux contestations.
ALTER TABLE redaction_rh.notifications ALTER COLUMN event_type TYPE varchar(48);
ALTER TABLE redaction_rh.notifications DROP CONSTRAINT IF EXISTS notifications_event_type_check;
ALTER TABLE redaction_rh.notifications ADD CONSTRAINT notifications_event_type_check
  CHECK (event_type IN (
    'absence','absence_approved','absence_rejected',
    'prestation','prestation_approved','prestation_rejected',
    'remuneration','retrait','retrait_reussi','retrait_echoue','retrait_annule','service_card',
    'attendance_correction','attendance_correction_requested',
    'dispute','dispute_created','historical','document_available',
    'cv_demande','cv_valide','cv_a_corriger','cv_relance'
  ));

COMMIT;
