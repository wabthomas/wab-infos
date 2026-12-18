-- Limitation persistante anti-brute-force (partagée entre workers Node / redémarrages Passenger).
BEGIN;

CREATE TABLE IF NOT EXISTS redaction_rh.auth_rate_limits (
  bucket_key varchar(255) PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  window_start timestamptz NOT NULL DEFAULT now(),
  reset_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_rate_limits_reset_idx
  ON redaction_rh.auth_rate_limits (reset_at);

COMMIT;
