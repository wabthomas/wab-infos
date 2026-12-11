-- Migration : codes de connexion WhatsApp (OTP) à usage unique et durée limitée (10 min).
BEGIN;

CREATE TABLE IF NOT EXISTS redaction_rh.whatsapp_login_codes (
  id uuid PRIMARY KEY,
  collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id) ON DELETE CASCADE,
  account_id integer NOT NULL,
  account_email varchar(320) NOT NULL,
  phone_digits varchar(20) NOT NULL,
  code_hash varchar(128) NOT NULL,
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts smallint NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_login_codes_lookup_idx
  ON redaction_rh.whatsapp_login_codes (phone_digits, created_at DESC)
  WHERE consumed_at IS NULL;

COMMIT;
