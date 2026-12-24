-- Comptabilité WAB — intégration RH / paie (phase 2).
-- À exécuter après compta-ecritures.sql et compta-indexes.sql.
-- Ne modifie aucune table redaction_rh : lecture seule côté application.
BEGIN;

-- Correspondance des usages comptables vers les comptes de l'entité.
-- Les valeurs amorcées sont des PROPOSITIONS à valider par l'expert-comptable.
CREATE TABLE IF NOT EXISTS redaction_compta.account_mappings (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  purpose varchar(40) NOT NULL
    CHECK (purpose IN (
      'payroll_expense','payroll_payable',
      'withdrawal_cash','withdrawal_bank','withdrawal_mobile_money','withdrawal_other',
      'adjustment_charge','opening_balance'
    )),
  account_id uuid NOT NULL REFERENCES redaction_compta.accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, purpose)
);

-- Lot de paie : regroupe les rémunérations validées d'un mois et d'une devise.
CREATE TABLE IF NOT EXISTS redaction_compta.payroll_batches (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  period date NOT NULL CHECK (extract(day FROM period) = 1),
  currency varchar(3) NOT NULL CHECK (currency IN ('CDF','USD')),
  status varchar(10) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','posted','cancelled')),
  entry_id uuid REFERENCES redaction_compta.journal_entries(id),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by varchar(320) NOT NULL,
  posted_at timestamptz,
  posted_by varchar(320),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'posted') = (posted_at IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS payroll_batches_active_unique
  ON redaction_compta.payroll_batches (entity_id, period, currency)
  WHERE status <> 'cancelled';

CREATE TABLE IF NOT EXISTS redaction_compta.payroll_batch_lines (
  id uuid PRIMARY KEY,
  batch_id uuid NOT NULL REFERENCES redaction_compta.payroll_batches(id) ON DELETE CASCADE,
  remuneration_id uuid NOT NULL,
  collaborator_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency varchar(3) NOT NULL CHECK (currency IN ('CDF','USD')),
  source_version integer NOT NULL CHECK (source_version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (remuneration_id)
);

CREATE INDEX IF NOT EXISTS payroll_batches_entity_period_idx
  ON redaction_compta.payroll_batches (entity_id, period, currency, status);
CREATE INDEX IF NOT EXISTS payroll_batch_lines_batch_idx
  ON redaction_compta.payroll_batch_lines (batch_id);
CREATE INDEX IF NOT EXISTS payroll_batch_lines_collaborator_idx
  ON redaction_compta.payroll_batch_lines (collaborator_id);

-- Correspondances par défaut, à contrôler et ajuster dans /compta/parametres.
INSERT INTO redaction_compta.account_mappings (id, entity_id, purpose, account_id)
SELECT md5('compta-wab-mapping-' || v.purpose)::uuid,
       e.id,
       v.purpose,
       a.id
FROM redaction_compta.entities e
CROSS JOIN (
  VALUES
    ('payroll_expense', '641'),
    ('payroll_payable', '421'),
    ('withdrawal_cash', '531'),
    ('withdrawal_bank', '512'),
    ('withdrawal_mobile_money', '54'),
    ('withdrawal_other', '467'),
    ('adjustment_charge', '651'),
    ('opening_balance', '471')
) AS v(purpose, code)
JOIN redaction_compta.accounts a ON a.entity_id = e.id AND a.code = v.code
ON CONFLICT (entity_id, purpose) DO NOTHING;

COMMIT;
