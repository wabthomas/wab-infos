-- Migration pawaPay : Payin (Deposits /soutenir & Admin RH) + Payout Mobile Money RDC
-- et sélection de la passerelle active (SasPay, MaishaPay, pawaPay).
BEGIN;

ALTER TABLE redaction_rh.saspay_settings DROP CONSTRAINT IF EXISTS saspay_settings_active_payout_provider_check;
ALTER TABLE redaction_rh.saspay_settings
  ADD CONSTRAINT saspay_settings_active_payout_provider_check
  CHECK (active_payout_provider IN ('saspay', 'maishapay', 'pawapay'));

ALTER TABLE redaction_rh.saspay_settings
  ADD COLUMN IF NOT EXISTS active_payin_provider varchar(20) NOT NULL DEFAULT 'maishapay';

ALTER TABLE redaction_rh.saspay_settings DROP CONSTRAINT IF EXISTS saspay_settings_active_payin_provider_check;
ALTER TABLE redaction_rh.saspay_settings
  ADD CONSTRAINT saspay_settings_active_payin_provider_check
  CHECK (active_payin_provider IN ('maishapay', 'pawapay'));

ALTER TABLE redaction_rh.payin_transactions DROP CONSTRAINT IF EXISTS payin_transactions_provider_check;
ALTER TABLE redaction_rh.payin_transactions
  ADD CONSTRAINT payin_transactions_provider_check
  CHECK (provider IN ('maishapay', 'saspay', 'pawapay'));

CREATE TABLE IF NOT EXISTS redaction_rh.pawapay_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  mode varchar(10) NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('sandbox', 'live')),
  sandbox_api_token text NOT NULL DEFAULT '',
  live_api_token text NOT NULL DEFAULT '',
  auto_payout_enabled boolean NOT NULL DEFAULT false,
  payin_enabled boolean NOT NULL DEFAULT true,
  public_support_payin_enabled boolean NOT NULL DEFAULT true,
  allow_usd_to_cdf boolean NOT NULL DEFAULT false,
  usd_to_cdf_rate numeric(14,4) NOT NULL DEFAULT 2800.0000 CHECK (usd_to_cdf_rate > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by varchar(320) NOT NULL DEFAULT ''
);

INSERT INTO redaction_rh.pawapay_settings (id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;

COMMIT;
