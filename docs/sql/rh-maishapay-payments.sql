-- Migration MaishaPay : Payin (encaissements /soutenir & Admin RH) + Payout Mobile Money
-- avec sélection dynamique du prestataire actif (MaishaPay ou SasPay).
BEGIN;

ALTER TABLE redaction_rh.saspay_settings
  ADD COLUMN IF NOT EXISTS active_payout_provider varchar(20) NOT NULL DEFAULT 'saspay'
  CHECK (active_payout_provider IN ('saspay', 'maishapay'));

CREATE TABLE IF NOT EXISTS redaction_rh.maishapay_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  mode varchar(10) NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('sandbox', 'live')),
  sandbox_public_key text NOT NULL DEFAULT '',
  sandbox_secret_key text NOT NULL DEFAULT '',
  live_public_key text NOT NULL DEFAULT '',
  live_secret_key text NOT NULL DEFAULT '',
  auto_payout_enabled boolean NOT NULL DEFAULT false,
  payin_enabled boolean NOT NULL DEFAULT true,
  public_support_payin_enabled boolean NOT NULL DEFAULT true,
  allow_usd_to_cdf boolean NOT NULL DEFAULT false,
  usd_to_cdf_rate numeric(14,4) NOT NULL DEFAULT 2800.0000 CHECK (usd_to_cdf_rate > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by varchar(320) NOT NULL DEFAULT ''
);

INSERT INTO redaction_rh.maishapay_settings (id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS redaction_rh.payin_transactions (
  id uuid PRIMARY KEY,
  reference varchar(64) NOT NULL UNIQUE,
  provider varchar(20) NOT NULL DEFAULT 'maishapay' CHECK (provider IN ('maishapay', 'saspay')),
  gateway_mode smallint NOT NULL DEFAULT 0 CHECK (gateway_mode IN (0, 1)),
  source varchar(20) NOT NULL DEFAULT 'soutenir' CHECK (source IN ('soutenir', 'admin_rh')),
  channel varchar(20) NOT NULL DEFAULT 'MOBILEMONEY' CHECK (channel IN ('MOBILEMONEY', 'CARD')),
  operator varchar(20) NOT NULL DEFAULT '',
  currency varchar(3) NOT NULL CHECK (currency IN ('CDF', 'USD')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  phone varchar(40) NOT NULL DEFAULT '',
  customer_name varchar(120) NOT NULL DEFAULT '',
  customer_email varchar(180) NOT NULL DEFAULT '',
  motif varchar(200) NOT NULL DEFAULT '',
  provider_tx_id varchar(150),
  payment_page_url text,
  status varchar(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  provider_status varchar(40),
  provider_error varchar(500),
  fee_minor bigint,
  total_minor bigint,
  created_by varchar(320) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

CREATE INDEX IF NOT EXISTS payin_transactions_source_created_idx
  ON redaction_rh.payin_transactions (source, created_at DESC);

CREATE INDEX IF NOT EXISTS payin_transactions_status_idx
  ON redaction_rh.payin_transactions (status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS payin_transactions_provider_tx_idx
  ON redaction_rh.payin_transactions (provider, provider_tx_id)
  WHERE provider_tx_id IS NOT NULL;

COMMIT;
