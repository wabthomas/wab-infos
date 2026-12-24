-- Comptabilité WAB — journaux, écritures et lignes.
-- À exécuter après compta-plan-comptable.sql, une seule fois, par un propriétaire de base.
BEGIN;

CREATE TABLE IF NOT EXISTS redaction_compta.journal_entries (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  journal_id uuid NOT NULL REFERENCES redaction_compta.journals(id),
  entry_number varchar(40) NOT NULL,
  entry_date date NOT NULL,
  period_id uuid NOT NULL REFERENCES redaction_compta.periods(id),
  description varchar(500) NOT NULL,
  reference varchar(150),
  source_type varchar(30) NOT NULL DEFAULT 'manual'
    CHECK (source_type IN ('manual','rh_payroll','rh_withdrawal','rh_adjustment','rh_opening','invoice','payment','bank','asset','inventory','closing','reversal')),
  source_id varchar(120),
  source_version integer NOT NULL DEFAULT 1 CHECK (source_version > 0),
  status varchar(10) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','posted','reversed','void')),
  currency varchar(3) NOT NULL CHECK (currency IN ('CDF','USD')),
  total_debit_minor bigint NOT NULL DEFAULT 0 CHECK (total_debit_minor >= 0),
  total_credit_minor bigint NOT NULL DEFAULT 0 CHECK (total_credit_minor >= 0),
  created_by varchar(320) NOT NULL,
  created_by_id integer,
  posted_at timestamptz,
  posted_by varchar(320),
  reversal_of uuid REFERENCES redaction_compta.journal_entries(id),
  reversed_by uuid REFERENCES redaction_compta.journal_entries(id),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, journal_id, entry_number),
  CHECK (total_debit_minor = total_credit_minor),
  CHECK ((status IN ('posted','reversed')) = (posted_at IS NOT NULL)),
  CHECK (source_id IS NOT NULL OR source_type = 'manual')
);

CREATE UNIQUE INDEX IF NOT EXISTS journal_entries_source_idx
  ON redaction_compta.journal_entries (entity_id, source_type, source_id, source_version)
  WHERE source_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS redaction_compta.journal_lines (
  id uuid PRIMARY KEY,
  entry_id uuid NOT NULL REFERENCES redaction_compta.journal_entries(id) ON DELETE CASCADE,
  line_no integer NOT NULL CHECK (line_no > 0),
  account_id uuid NOT NULL REFERENCES redaction_compta.accounts(id),
  label varchar(300),
  debit_minor bigint NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor bigint NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  currency varchar(3) NOT NULL CHECK (currency IN ('CDF','USD')),
  fx_rate numeric(18,8) CHECK (fx_rate IS NULL OR fx_rate > 0),
  amount_functional_minor bigint CHECK (amount_functional_minor IS NULL OR amount_functional_minor >= 0),
  third_party_id uuid REFERENCES redaction_compta.third_parties(id),
  cost_center_id uuid REFERENCES redaction_compta.cost_centers(id),
  tax_code_id uuid REFERENCES redaction_compta.tax_codes(id),
  due_date date,
  is_reconciled boolean NOT NULL DEFAULT false,
  UNIQUE (entry_id, line_no),
  CHECK ((debit_minor > 0) <> (credit_minor > 0))
);

CREATE INDEX IF NOT EXISTS journal_entries_entity_date_idx
  ON redaction_compta.journal_entries (entity_id, entry_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS journal_entries_period_idx
  ON redaction_compta.journal_entries (period_id);
CREATE INDEX IF NOT EXISTS journal_lines_entry_idx
  ON redaction_compta.journal_lines (entry_id, line_no);
CREATE INDEX IF NOT EXISTS journal_lines_account_idx
  ON redaction_compta.journal_lines (account_id, entry_id);
CREATE INDEX IF NOT EXISTS journal_lines_third_party_idx
  ON redaction_compta.journal_lines (third_party_id) WHERE third_party_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS journal_lines_cost_center_idx
  ON redaction_compta.journal_lines (cost_center_id) WHERE cost_center_id IS NOT NULL;

-- Une écriture validée n'est ni modifiée ni supprimée.
-- La seule mise à jour autorisée est la contre-passation : passage à 'reversed'
-- avec reversed_by renseigné et version incrémentée.
CREATE OR REPLACE FUNCTION redaction_compta.prevent_posted_entry_change()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('posted','reversed') THEN
      RAISE EXCEPTION 'Écriture validée non supprimable';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status IN ('posted','reversed') THEN
    IF NEW.status = 'reversed'
       AND NEW.reversed_by IS NOT NULL
       AND NEW.entry_number = OLD.entry_number
       AND NEW.entry_date = OLD.entry_date
       AND NEW.journal_id = OLD.journal_id
       AND NEW.period_id = OLD.period_id
       AND NEW.description = OLD.description
       AND NEW.reference IS NOT DISTINCT FROM OLD.reference
       AND NEW.source_type = OLD.source_type
       AND NEW.source_id IS NOT DISTINCT FROM OLD.source_id
       AND NEW.source_version = OLD.source_version
       AND NEW.currency = OLD.currency
       AND NEW.total_debit_minor = OLD.total_debit_minor
       AND NEW.total_credit_minor = OLD.total_credit_minor
       AND NEW.posted_at = OLD.posted_at
       AND NEW.posted_by = OLD.posted_by
       AND NEW.reversal_of IS NOT DISTINCT FROM OLD.reversal_of
       AND NEW.version = OLD.version + 1
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Écriture validée non modifiable';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS journal_entries_immutable ON redaction_compta.journal_entries;
CREATE TRIGGER journal_entries_immutable
BEFORE UPDATE OR DELETE ON redaction_compta.journal_entries
FOR EACH ROW EXECUTE FUNCTION redaction_compta.prevent_posted_entry_change();

-- Les lignes d'une écriture validée ne sont ni modifiées ni supprimées.
CREATE OR REPLACE FUNCTION redaction_compta.prevent_posted_line_change()
RETURNS trigger AS $$
DECLARE
  entry_status text;
BEGIN
  SELECT status INTO entry_status
  FROM redaction_compta.journal_entries
  WHERE id = COALESCE(NEW.entry_id, OLD.entry_id);

  IF entry_status IN ('posted','reversed') THEN
    RAISE EXCEPTION 'Lignes d''une écriture validée non modifiables';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS journal_lines_immutable ON redaction_compta.journal_lines;
CREATE TRIGGER journal_lines_immutable
BEFORE UPDATE OR DELETE ON redaction_compta.journal_lines
FOR EACH ROW EXECUTE FUNCTION redaction_compta.prevent_posted_line_change();

-- Une écriture ne peut être créée ou validée que dans une période ouverte.
-- La contre-passation d'une écriture ancienne reste possible même si sa période
-- d'origine est fermée : elle est datée dans une période ouverte.
CREATE OR REPLACE FUNCTION redaction_compta.prevent_closed_period_entry()
RETURNS trigger AS $$
DECLARE
  period_status text;
BEGIN
  IF NEW.status = 'reversed' AND NEW.reversed_by IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT status INTO period_status
  FROM redaction_compta.periods
  WHERE id = NEW.period_id;

  IF period_status IS DISTINCT FROM 'open' THEN
    RAISE EXCEPTION 'Période comptable fermée';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS journal_entries_period_open ON redaction_compta.journal_entries;
CREATE TRIGGER journal_entries_period_open
BEFORE INSERT OR UPDATE ON redaction_compta.journal_entries
FOR EACH ROW EXECUTE FUNCTION redaction_compta.prevent_closed_period_entry();

COMMIT;

BEGIN;

-- Une ligne ne peut pas porter une devise différente de son écriture.
CREATE OR REPLACE FUNCTION redaction_compta.enforce_line_currency()
RETURNS trigger AS $$
DECLARE
  entry_currency text;
BEGIN
  SELECT currency INTO entry_currency
    FROM redaction_compta.journal_entries
   WHERE id = COALESCE(NEW.entry_id, OLD.entry_id);

  IF NEW.currency IS DISTINCT FROM entry_currency THEN
    RAISE EXCEPTION 'La devise de la ligne doit être celle de l''écriture';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS journal_lines_currency_match ON redaction_compta.journal_lines;
CREATE TRIGGER journal_lines_currency_match
BEFORE INSERT OR UPDATE ON redaction_compta.journal_lines
FOR EACH ROW EXECUTE FUNCTION redaction_compta.enforce_line_currency();

-- À la validation, les lignes doivent être équilibrées et correspondre aux totaux.
CREATE OR REPLACE FUNCTION redaction_compta.enforce_entry_balance_on_post()
RETURNS trigger AS $$
DECLARE
  line_count integer;
  line_debit bigint;
  line_credit bigint;
BEGIN
  IF NEW.status = 'posted' AND OLD.status = 'draft' THEN
    SELECT COUNT(*), COALESCE(SUM(debit_minor),0), COALESCE(SUM(credit_minor),0)
      INTO line_count, line_debit, line_credit
      FROM redaction_compta.journal_lines
     WHERE entry_id = NEW.id;

    IF line_count < 2 OR line_debit <= 0 OR line_debit <> line_credit
       OR line_debit <> NEW.total_debit_minor OR line_credit <> NEW.total_credit_minor THEN
      RAISE EXCEPTION 'Écriture non équilibrée : les lignes doivent être égales aux totaux';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS journal_entries_balance_on_post ON redaction_compta.journal_entries;
CREATE TRIGGER journal_entries_balance_on_post
BEFORE UPDATE ON redaction_compta.journal_entries
FOR EACH ROW EXECUTE FUNCTION redaction_compta.enforce_entry_balance_on_post();
COMMIT;
