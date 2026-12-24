BEGIN;

CREATE TABLE IF NOT EXISTS redaction_rh.user_security_settings (
  account_id integer NOT NULL,
  account_email varchar(320) NOT NULL,
  timezone varchar(80) NOT NULL DEFAULT 'Africa/Kinshasa',
  pin_hash text,
  pin_salt text,
  pin_protect_sensitive boolean NOT NULL DEFAULT false,
  pin_updated_at timestamptz,
  totp_secret text,
  totp_enabled boolean NOT NULL DEFAULT false,
  totp_recovery_hashes jsonb NOT NULL DEFAULT '[]'::jsonb,
  totp_enabled_at timestamptz,
  biometric_fingerprint boolean NOT NULL DEFAULT false,
  biometric_face_id boolean NOT NULL DEFAULT false,
  biometric_protect_sensitive boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, account_email)
);

CREATE TABLE IF NOT EXISTS redaction_rh.user_passkeys (
  id uuid PRIMARY KEY,
  account_id integer NOT NULL,
  account_email varchar(320) NOT NULL,
  credential_id text NOT NULL UNIQUE,
  public_key text,
  transports jsonb NOT NULL DEFAULT '[]'::jsonb,
  label varchar(100) NOT NULL,
  device_info varchar(120) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

CREATE INDEX IF NOT EXISTS user_passkeys_account_idx
  ON redaction_rh.user_passkeys (account_id, account_email, created_at DESC);

COMMIT;
