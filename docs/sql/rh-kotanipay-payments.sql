-- Migration Kotani Pay API v3 : Dépôt (Payin Mobile Money) + Retrait (Payout Mobile Money)
-- et intégration au routage unifié des passerelles RH.
BEGIN;

ALTER TABLE redaction_rh.saspay_settings DROP CONSTRAINT IF EXISTS saspay_settings_active_payout_provider_check;
ALTER TABLE redaction_rh.saspay_settings
  ADD CONSTRAINT saspay_settings_active_payout_provider_check
  CHECK (active_payout_provider IN ('saspay', 'maishapay', 'pawapay', 'cryptomus', 'kotanipay'));

ALTER TABLE redaction_rh.saspay_settings DROP CONSTRAINT IF EXISTS saspay_settings_active_payin_provider_check;
ALTER TABLE redaction_rh.saspay_settings
  ADD CONSTRAINT saspay_settings_active_payin_provider_check
  CHECK (active_payin_provider IN ('maishapay', 'pawapay', 'cryptomus', 'kotanipay'));

ALTER TABLE redaction_rh.payin_transactions DROP CONSTRAINT IF EXISTS payin_transactions_provider_check;
ALTER TABLE redaction_rh.payin_transactions
  ADD CONSTRAINT payin_transactions_provider_check
  CHECK (provider IN ('maishapay', 'saspay', 'pawapay', 'cryptomus', 'kotanipay'));

CREATE TABLE IF NOT EXISTS redaction_rh.kotanipay_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  mode varchar(16) NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('sandbox', 'live')),
  sandbox_api_key text NOT NULL DEFAULT '',
  live_api_key text NOT NULL DEFAULT '',
  sandbox_wallet_id text NOT NULL DEFAULT '',
  live_wallet_id text NOT NULL DEFAULT '',
  webhook_secret text NOT NULL DEFAULT '',
  default_country_code varchar(8) NOT NULL DEFAULT 'CD',
  default_currency varchar(10) NOT NULL DEFAULT 'CDF',
  auto_payout_enabled boolean NOT NULL DEFAULT false,
  payin_enabled boolean NOT NULL DEFAULT true,
  public_support_payin_enabled boolean NOT NULL DEFAULT true,
  allow_usd_to_cdf boolean NOT NULL DEFAULT true,
  usd_to_cdf_rate numeric(14,4) NOT NULL DEFAULT 2800.0000 CHECK (usd_to_cdf_rate > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by varchar(320) NOT NULL DEFAULT ''
);

INSERT INTO redaction_rh.kotanipay_settings (id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;

COMMIT;
