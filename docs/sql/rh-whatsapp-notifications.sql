-- Notifications WhatsApp RH : consentement versionné, file d'attente, préférences par événement, réglages du compte.
-- À appliquer manuellement après rh-notifications.sql et rh-fiches.sql. Ne jamais exécuter automatiquement en production.
-- Aucun numéro de téléphone n'est dupliqué : le numéro vient d'employee_profiles.phone, le consentement seul est stocké ici.
BEGIN;

CREATE TABLE IF NOT EXISTS redaction_rh.whatsapp_event_settings (
  collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id) ON DELETE CASCADE,
  event_type varchar(32) NOT NULL CHECK (event_type IN ('paiement','prestation_validee','rapport_disponible','retrait_reussi','retrait_echoue','retrait_annule','nouveau_message')),
  enabled boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collaborator_id,event_type)
);

CREATE TABLE IF NOT EXISTS redaction_rh.whatsapp_consents (
  collaborator_id uuid PRIMARY KEY REFERENCES redaction_rh.collaborators(id) ON DELETE CASCADE,
  version smallint NOT NULL CHECK (version > 0),
  consented boolean NOT NULL DEFAULT false,
  consented_at timestamptz,
  number_snapshot varchar(40) NOT NULL DEFAULT '',
  amount_allowed boolean NOT NULL DEFAULT false,
  updated_by varchar(320) NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (consented = (consented_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS redaction_rh.whatsapp_outbox (
  id uuid PRIMARY KEY,
  collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id) ON DELETE CASCADE,
  event_type varchar(32) NOT NULL CHECK (event_type IN ('paiement','prestation_validee','rapport_disponible','retrait_reussi','retrait_echoue','retrait_annule','nouveau_message')),
  source_id uuid NOT NULL,
  source_kind varchar(24) NOT NULL DEFAULT '' CHECK (source_kind IN ('','remuneration','withdrawal','historical','document','prestation','chat')),
  source_version integer NOT NULL DEFAULT 1 CHECK (source_version > 0),
  include_amount boolean NOT NULL DEFAULT false,
  template_key varchar(64) NOT NULL DEFAULT '',
  status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','skipped')),
  attempt integer NOT NULL DEFAULT 0 CHECK (attempt >= 0),
  missing_parameters boolean NOT NULL DEFAULT false,
  masked_number varchar(32) NOT NULL DEFAULT '',
  last_error varchar(500) NOT NULL DEFAULT '',
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_type,source_id)
);
CREATE INDEX IF NOT EXISTS whatsapp_outbox_pending_idx ON redaction_rh.whatsapp_outbox (next_attempt_at) WHERE status='pending';

CREATE TABLE IF NOT EXISTS redaction_rh.whatsapp_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  phone_number_id varchar(32) NOT NULL DEFAULT '',
  business_account_id varchar(64) NOT NULL DEFAULT '',
  graph_version varchar(12) NOT NULL DEFAULT 'v23.0',
  token text NOT NULL DEFAULT '',
  template_language varchar(8) NOT NULL DEFAULT 'fr',
  amount_in_messages boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by varchar(320) NOT NULL DEFAULT ''
);
INSERT INTO redaction_rh.whatsapp_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;
ALTER TABLE redaction_rh.whatsapp_settings DROP COLUMN IF EXISTS provider;
ALTER TABLE redaction_rh.whatsapp_event_settings DROP CONSTRAINT IF EXISTS whatsapp_event_settings_event_type_check;
ALTER TABLE redaction_rh.whatsapp_event_settings ADD CONSTRAINT whatsapp_event_settings_event_type_check CHECK (event_type IN ('paiement','prestation_validee','rapport_disponible','retrait_reussi','retrait_echoue','retrait_annule','nouveau_message'));
ALTER TABLE redaction_rh.whatsapp_outbox DROP CONSTRAINT IF EXISTS whatsapp_outbox_event_type_check;
ALTER TABLE redaction_rh.whatsapp_outbox ADD CONSTRAINT whatsapp_outbox_event_type_check CHECK (event_type IN ('paiement','prestation_validee','rapport_disponible','retrait_reussi','retrait_echoue','retrait_annule','nouveau_message'));
ALTER TABLE redaction_rh.whatsapp_outbox DROP CONSTRAINT IF EXISTS whatsapp_outbox_source_kind_check;
ALTER TABLE redaction_rh.whatsapp_outbox ADD CONSTRAINT whatsapp_outbox_source_kind_check CHECK (source_kind IN ('','remuneration','withdrawal','historical','document','prestation','chat'));

COMMIT;
