-- Module CV des collaborateurs — proposition v2 validée le 03/12 (docs/rh-prompt-cv-collaborateurs.md).
-- À exécuter manuellement après sauvegarde, après rh-initial.sql, rh-account-links.sql, rh-fiches.sql
-- et rh-notification-types-2026.sql. Ne jamais exécuter automatiquement en production.
-- Le CV est une pièce administrative : la RH ne modifie jamais le contenu, seul le collaborateur écrit et certifie.
BEGIN;

-- Signature validée dans le dossier personnel : réutilisable d'un CV à l'autre, remplaçable à tout moment,
-- jamais reprise automatiquement ailleurs (contrats, etc.). PNG transparent, au plus 400 Ko.
ALTER TABLE redaction_rh.employee_profiles ADD COLUMN IF NOT EXISTS cv_signature bytea;
ALTER TABLE redaction_rh.employee_profiles ADD COLUMN IF NOT EXISTS cv_signature_mode varchar(8);
ALTER TABLE redaction_rh.employee_profiles ADD COLUMN IF NOT EXISTS cv_signature_text varchar(120);
ALTER TABLE redaction_rh.employee_profiles ADD COLUMN IF NOT EXISTS cv_signature_updated_at timestamptz;
ALTER TABLE redaction_rh.employee_profiles DROP CONSTRAINT IF EXISTS employee_profiles_cv_signature_check;
ALTER TABLE redaction_rh.employee_profiles ADD CONSTRAINT employee_profiles_cv_signature_check
  CHECK (
    (cv_signature IS NULL AND cv_signature_mode IS NULL AND cv_signature_text IS NULL)
    OR (cv_signature IS NOT NULL AND cv_signature_mode IN ('dessin','import') AND octet_length(cv_signature) BETWEEN 1 AND 400000)
    OR (cv_signature IS NULL AND cv_signature_mode = 'texte' AND cv_signature_text IS NOT NULL)
  );

-- Journal d'audit (/rh/audit) : mêmes colonnes que les autres modules RH.
ALTER TABLE redaction_rh.audit_log ADD COLUMN IF NOT EXISTS cv_document_id uuid;
ALTER TABLE redaction_rh.audit_log ADD COLUMN IF NOT EXISTS cv_version_id uuid;

-- Brouillons de CV. Un seul CV administratif par collaborateur et par langue ;
-- les CV libres (4 au maximum, contrôlé par l'application) sont sans circuit.
CREATE TABLE IF NOT EXISTS redaction_rh.cv_documents (
  id uuid PRIMARY KEY,
  collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id) ON DELETE CASCADE,
  kind varchar(13) NOT NULL CHECK (kind IN ('administratif','libre')),
  language varchar(2) NOT NULL DEFAULT 'fr' CHECK (language IN ('fr','en')),
  content jsonb NOT NULL,
  settings jsonb NOT NULL,
  status varchar(10) NOT NULL DEFAULT 'brouillon' CHECK (status IN ('brouillon','soumis')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cv_documents_admin_unique
  ON redaction_rh.cv_documents (collaborator_id, language) WHERE kind = 'administratif';
CREATE INDEX IF NOT EXISTS cv_documents_person_idx ON redaction_rh.cv_documents (collaborator_id, kind);

-- Demandes de la RH : une personne, une équipe ou tous ; échéance et message facultatifs.
CREATE TABLE IF NOT EXISTS redaction_rh.cv_requests (
  id uuid PRIMARY KEY,
  collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id) ON DELETE CASCADE,
  due_date date,
  message varchar(500) NOT NULL DEFAULT '',
  status varchar(10) NOT NULL DEFAULT 'ouverte' CHECK (status IN ('ouverte','repondue','annulee')),
  requested_by varchar(320) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  reminder_j3_at timestamptz,
  reminder_due_at timestamptz
);
CREATE INDEX IF NOT EXISTS cv_requests_person_idx ON redaction_rh.cv_requests (collaborator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cv_requests_open_idx ON redaction_rh.cv_requests (due_date) WHERE status = 'ouverte';

-- Versions figées (empreinte SHA-256 du contenu soumis) : uniquement des CV administratifs.
-- Le jeton de vérification n'est jamais stocké : seule son empreinte l'est. Le QR est généré
-- à la validation et conservé en image (qr_png), afin que l'export puisse l'afficher sans le jeton.
CREATE TABLE IF NOT EXISTS redaction_rh.cv_versions (
  id uuid PRIMARY KEY,
  document_id uuid NOT NULL REFERENCES redaction_rh.cv_documents(id) ON DELETE CASCADE,
  collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id) ON DELETE CASCADE,
  language varchar(2) NOT NULL DEFAULT 'fr' CHECK (language IN ('fr','en')),
  content jsonb NOT NULL,
  settings jsonb NOT NULL,
  content_hash bytea NOT NULL CHECK (octet_length(content_hash) = 32),
  reference varchar(16) UNIQUE,
  token_hash bytea UNIQUE CHECK (token_hash IS NULL OR octet_length(token_hash) = 32),
  qr_png bytea CHECK (qr_png IS NULL OR octet_length(qr_png) <= 100000),
  status varchar(10) NOT NULL DEFAULT 'soumise' CHECK (status IN ('soumise','validee','a_corriger','remplacee','retiree')),
  certified boolean NOT NULL DEFAULT false,
  signature_place varchar(120) NOT NULL DEFAULT '',
  signature_date date,
  signature_png bytea CHECK (signature_png IS NULL OR octet_length(signature_png) BETWEEN 1 AND 400000),
  signature_mode varchar(8) CHECK (signature_mode IS NULL OR signature_mode IN ('dessin','import','texte')),
  signature_text varchar(120),
  submitted_at timestamptz,
  submitted_account_id integer,
  submitted_account_email varchar(320),
  validated_at timestamptz,
  validated_by varchar(320),
  correction_reason varchar(500),
  replaced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Signature obligatoire à la soumission : PNG (dessin/import) ou nom saisi (« texte », sans image).
  CHECK (status <> 'soumise' OR (submitted_at IS NOT NULL AND submitted_account_email IS NOT NULL
    AND certified AND signature_date IS NOT NULL
    AND (signature_png IS NOT NULL OR (signature_mode = 'texte' AND signature_text IS NOT NULL)))),
  CHECK (status <> 'a_corriger' OR correction_reason IS NOT NULL),
  CHECK (status <> 'validee' OR (reference IS NOT NULL AND token_hash IS NOT NULL
    AND validated_at IS NOT NULL AND validated_by IS NOT NULL AND submitted_at IS NOT NULL
    AND certified
    AND (signature_png IS NOT NULL OR (signature_mode = 'texte' AND signature_text IS NOT NULL)))),
  CHECK (reference IS NULL OR reference ~ '^CV-[0-9]{4}-[0-9]{4}$')
);
-- Une seule version soumise (en attente) par document, et une seule version de référence par langue.
CREATE UNIQUE INDEX IF NOT EXISTS cv_versions_submitted_unique ON redaction_rh.cv_versions (document_id) WHERE status = 'soumise';
CREATE UNIQUE INDEX IF NOT EXISTS cv_versions_reference_unique ON redaction_rh.cv_versions (collaborator_id, language) WHERE status = 'validee';
CREATE INDEX IF NOT EXISTS cv_versions_person_idx ON redaction_rh.cv_versions (collaborator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS cv_versions_queue_idx ON redaction_rh.cv_versions (submitted_at) WHERE status = 'soumise';

-- Pièces justificatives facultatives (diplômes, attestations) : 5 Mo maximum, jamais imprimées dans le CV.
CREATE TABLE IF NOT EXISTS redaction_rh.cv_attachments (
  id uuid PRIMARY KEY,
  document_id uuid NOT NULL REFERENCES redaction_rh.cv_documents(id) ON DELETE CASCADE,
  collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id) ON DELETE CASCADE,
  section_title varchar(120) NOT NULL DEFAULT '',
  entry_title varchar(160) NOT NULL DEFAULT '',
  title varchar(120) NOT NULL,
  kind varchar(12) NOT NULL DEFAULT 'autre' CHECK (kind IN ('diplome','attestation','autre')),
  file_type varchar(10) NOT NULL CHECK (file_type IN ('pdf','jpeg','png')),
  file_bytes bytea NOT NULL CHECK (octet_length(file_bytes) BETWEEN 1 AND 5242880),
  seen boolean NOT NULL DEFAULT false,
  seen_at timestamptz,
  seen_by varchar(320),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cv_attachments_document_idx ON redaction_rh.cv_attachments (document_id, created_at DESC);

-- Notifications CV : extension de la contrainte de types (même modèle que rh-notification-types-2026.sql).
ALTER TABLE redaction_rh.notifications DROP CONSTRAINT IF EXISTS notifications_event_type_check;
ALTER TABLE redaction_rh.notifications ALTER COLUMN event_type TYPE varchar(48);
ALTER TABLE redaction_rh.notifications ADD CONSTRAINT notifications_event_type_check
  CHECK (event_type IN (
    'absence','absence_approved','absence_rejected',
    'prestation','prestation_approved','prestation_rejected',
    'remuneration','retrait','service_card',
    'attendance_correction','attendance_correction_requested',
    'dispute','dispute_created','historical','document_available',
    'cv_demande','cv_valide','cv_a_corriger','cv_relance'
  ));

-- Cloche des gestionnaires : nouvelle alerte « cv » (soumission d'un CV administratif).
ALTER TABLE redaction_rh.management_events DROP CONSTRAINT IF EXISTS management_events_event_type_check;
ALTER TABLE redaction_rh.management_events ADD CONSTRAINT management_events_event_type_check
  CHECK (event_type IN ('prestation','absence','retrait','contestation','cv'));

COMMIT;
-- Rôle applicatif : SELECT,INSERT,UPDATE sur cv_documents, cv_requests et cv_versions ;
-- SELECT,INSERT sur cv_attachments (aucun DELETE, aucune mise à jour des fichiers) ;
-- INSERT sur audit_log. Aucun droit public ni Strapi. Le CV n'a aucun effet sur la paie,
-- les contrats ou les évaluations ; les drapeaux financiers et documentaires restent désactivés
-- tant que les contrôles de rh-initial ne sont pas faits. Durées de conservation à valider en RDC.