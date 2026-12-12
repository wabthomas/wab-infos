-- Migration SasPay : paiements Mobile Money automatiques, conversion USD -> CDF,
-- enveloppe de liquidité (retraits partiels) et statut intermédiaire processing.
BEGIN;

CREATE TABLE IF NOT EXISTS redaction_rh.saspay_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  mode varchar(10) NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('sandbox', 'live')),
  sandbox_secret_key text NOT NULL DEFAULT '',
  sandbox_webhook_secret text NOT NULL DEFAULT '',
  live_secret_key text NOT NULL DEFAULT '',
  live_webhook_secret text NOT NULL DEFAULT '',
  auto_payout_enabled boolean NOT NULL DEFAULT false,
  allow_usd_to_cdf boolean NOT NULL DEFAULT false,
  usd_to_cdf_rate numeric(14,4) NOT NULL DEFAULT 2800.0000 CHECK (usd_to_cdf_rate > 0),
  auto_max_per_withdrawal_cdf_minor bigint CHECK (auto_max_per_withdrawal_cdf_minor IS NULL OR auto_max_per_withdrawal_cdf_minor > 0),
  auto_max_daily_cdf_minor bigint CHECK (auto_max_daily_cdf_minor IS NULL OR auto_max_daily_cdf_minor > 0),
  treasury_cap_cdf_minor bigint CHECK (treasury_cap_cdf_minor IS NULL OR treasury_cap_cdf_minor >= 0),
  allocation_mode varchar(16) NOT NULL DEFAULT 'prorata' CHECK (allocation_mode IN ('prorata', 'fifo')),
  treasury_cap_updated_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by varchar(320) NOT NULL DEFAULT ''
);

ALTER TABLE redaction_rh.saspay_settings
  ADD COLUMN IF NOT EXISTS allocation_mode varchar(16) NOT NULL DEFAULT 'prorata'
  CHECK (allocation_mode IN ('prorata', 'fifo'));

ALTER TABLE redaction_rh.withdrawals DROP CONSTRAINT IF EXISTS withdrawals_status_check;
ALTER TABLE redaction_rh.withdrawals
  ADD CONSTRAINT withdrawals_status_check
  CHECK (status IN ('pending', 'approved', 'processing', 'rejected', 'cancelled', 'paid'));

ALTER TABLE redaction_rh.withdrawals
  ADD COLUMN IF NOT EXISTS requested_amount_minor bigint,
  ADD COLUMN IF NOT EXISTS payout_provider varchar(20),
  ADD COLUMN IF NOT EXISTS provider_payout_id varchar(150),
  ADD COLUMN IF NOT EXISTS provider_status varchar(40),
  ADD COLUMN IF NOT EXISTS provider_error varchar(500),
  ADD COLUMN IF NOT EXISTS disbursed_currency varchar(3),
  ADD COLUMN IF NOT EXISTS disbursed_amount_minor bigint,
  ADD COLUMN IF NOT EXISTS fx_rate_used numeric(14,4),
  ADD COLUMN IF NOT EXISTS auto_disbursed boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS withdrawal_provider_payout_idx
  ON redaction_rh.withdrawals (payout_provider, provider_payout_id)
  WHERE provider_payout_id IS NOT NULL;

ALTER TABLE redaction_rh.notifications DROP CONSTRAINT IF EXISTS notifications_event_type_check;
ALTER TABLE redaction_rh.notifications
  ADD CONSTRAINT notifications_event_type_check
  CHECK (event_type IN (
    'absence','absence_approved','absence_rejected',
    'prestation','prestation_approved','prestation_rejected',
    'remuneration','retrait','retrait_reussi','retrait_echoue','retrait_annule',
    'retrait_fonds_disponibles','service_card',
    'attendance_correction','attendance_correction_requested',
    'dispute','dispute_created','historical','document_available',
    'cv_demande','cv_valide','cv_a_corriger','cv_relance'
  ));

COMMIT;
