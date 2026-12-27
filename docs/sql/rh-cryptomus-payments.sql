-- Migration Cryptomus : Dépôt (Payin Crypto) + Retrait (Payout Crypto)
-- et intégration au routage unifié des passerelles RH.
BEGIN;

ALTER TABLE redaction_rh.saspay_settings DROP CONSTRAINT IF EXISTS saspay_settings_active_payout_provider_check;
ALTER TABLE redaction_rh.saspay_settings
  ADD CONSTRAINT saspay_settings_active_payout_provider_check
  CHECK (active_payout_provider IN ('saspay', 'maishapay', 'pawapay', 'cryptomus'));

ALTER TABLE redaction_rh.saspay_settings
  ADD COLUMN IF NOT EXISTS active_payin_provider varchar(20) NOT NULL DEFAULT 'maishapay';

ALTER TABLE redaction_rh.saspay_settings DROP CONSTRAINT IF EXISTS saspay_settings_active_payin_provider_check;
ALTER TABLE redaction_rh.saspay_settings
  ADD CONSTRAINT saspay_settings_active_payin_provider_check
  CHECK (active_payin_provider IN ('maishapay', 'pawapay', 'cryptomus'));

ALTER TABLE redaction_rh.payin_transactions DROP CONSTRAINT IF EXISTS payin_transactions_provider_check;
ALTER TABLE redaction_rh.payin_transactions
  ADD CONSTRAINT payin_transactions_provider_check
  CHECK (provider IN ('maishapay', 'saspay', 'pawapay', 'cryptomus'));

ALTER TABLE redaction_rh.payin_transactions DROP CONSTRAINT IF EXISTS payin_transactions_channel_check;
ALTER TABLE redaction_rh.payin_transactions
  ADD CONSTRAINT payin_transactions_channel_check
  CHECK (channel IN ('MOBILEMONEY', 'CARD', 'CRYPTO'));

ALTER TABLE redaction_rh.payout_methods
  ALTER COLUMN account_number TYPE varchar(140);

ALTER TABLE redaction_rh.payout_methods DROP CONSTRAINT IF EXISTS payout_methods_kind_check;
ALTER TABLE redaction_rh.payout_methods
  ADD CONSTRAINT payout_methods_kind_check
  CHECK (kind IN ('mobile_money', 'bank', 'crypto'));

ALTER TABLE redaction_rh.withdrawals DROP CONSTRAINT IF EXISTS withdrawals_method_check;
ALTER TABLE redaction_rh.withdrawals
  ADD CONSTRAINT withdrawals_method_check
  CHECK (method IN ('mobile_money', 'virement', 'especes', 'crypto', 'autre'));

CREATE TABLE IF NOT EXISTS redaction_rh.cryptomus_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  merchant_uuid text NOT NULL DEFAULT '',
  payment_api_key text NOT NULL DEFAULT '',
  payout_api_key text NOT NULL DEFAULT '',
  default_payout_currency varchar(20) NOT NULL DEFAULT 'USDT',
  default_payout_network varchar(20) NOT NULL DEFAULT 'TRON',
  payout_is_subtract boolean NOT NULL DEFAULT false,
  auto_payout_enabled boolean NOT NULL DEFAULT false,
  payin_enabled boolean NOT NULL DEFAULT true,
  public_support_payin_enabled boolean NOT NULL DEFAULT true,
  usd_to_cdf_rate numeric(14,4) NOT NULL DEFAULT 2800.0000 CHECK (usd_to_cdf_rate > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by varchar(320) NOT NULL DEFAULT ''
);

INSERT INTO redaction_rh.cryptomus_settings (id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;

COMMIT;
