-- Comptabilité WAB — socle.
-- À exécuter une seule fois par un propriétaire de base, après sauvegarde.
-- Ce script ne modifie aucune table du schéma redaction_rh.
BEGIN;

CREATE SCHEMA IF NOT EXISTS redaction_compta;

CREATE TABLE IF NOT EXISTS redaction_compta.entities (
  id uuid PRIMARY KEY,
  name varchar(200) NOT NULL,
  legal_name varchar(200) NOT NULL,
  tax_id varchar(80),
  rccm varchar(120),
  address varchar(300),
  phone varchar(60),
  email varchar(320),
  functional_currency varchar(3) NOT NULL DEFAULT 'CDF'
    CHECK (functional_currency IN ('CDF','USD')),
  fiscal_year_start varchar(5) NOT NULL DEFAULT '01-01'
    CHECK (fiscal_year_start ~ '^[0-9]{2}-[0-9]{2}$'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS redaction_compta.fiscal_years (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  code varchar(20) NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status varchar(10) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','closed')),
  closed_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, code),
  CHECK (start_date <= end_date),
  CHECK ((status = 'closed') = (closed_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS redaction_compta.periods (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  fiscal_year_id uuid NOT NULL REFERENCES redaction_compta.fiscal_years(id),
  year integer NOT NULL CHECK (year BETWEEN 1900 AND 2200),
  month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  status varchar(10) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','closed')),
  closed_at timestamptz,
  UNIQUE (entity_id, year, month),
  CHECK ((status = 'closed') = (closed_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS redaction_compta.accounts (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  code varchar(20) NOT NULL,
  label varchar(200) NOT NULL,
  class smallint NOT NULL CHECK (class BETWEEN 1 AND 9),
  type varchar(12) NOT NULL
    CHECK (type IN ('asset','liability','equity','income','expense','memo')),
  normal_side varchar(6) NOT NULL CHECK (normal_side IN ('debit','credit')),
  is_active boolean NOT NULL DEFAULT true,
  is_reconcilable boolean NOT NULL DEFAULT false,
  parent_id uuid REFERENCES redaction_compta.accounts(id),
  is_leaf boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, code)
);

CREATE TABLE IF NOT EXISTS redaction_compta.journals (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  code varchar(10) NOT NULL,
  label varchar(120) NOT NULL,
  type varchar(20) NOT NULL
    CHECK (type IN ('sales','purchases','bank','cash','mobile_money','payroll','misc','assets','inventory','tax')),
  is_active boolean NOT NULL DEFAULT true,
  default_account_id uuid REFERENCES redaction_compta.accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, code)
);

CREATE TABLE IF NOT EXISTS redaction_compta.sequences (
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  scope varchar(30) NOT NULL,
  scope_key varchar(60) NOT NULL DEFAULT '',
  year integer NOT NULL CHECK (year BETWEEN 1900 AND 2200),
  last_value bigint NOT NULL DEFAULT 0 CHECK (last_value >= 0),
  PRIMARY KEY (entity_id, scope, scope_key, year)
);

CREATE TABLE IF NOT EXISTS redaction_compta.settings (
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  key varchar(60) NOT NULL,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by varchar(320) NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_id, key)
);

CREATE TABLE IF NOT EXISTS redaction_compta.feature_settings (
  feature_key varchar(60) PRIMARY KEY,
  enabled boolean NOT NULL,
  updated_by varchar(320) NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS redaction_compta.audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  actor_id integer,
  actor_email varchar(320) NOT NULL,
  action varchar(60) NOT NULL,
  object_type varchar(60) NOT NULL,
  object_id varchar(120),
  before jsonb,
  after jsonb,
  request_id varchar(120),
  ip_hash varchar(128),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS redaction_compta.role_grants (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  collaborator_id uuid,
  account_id integer NOT NULL,
  account_email varchar(320) NOT NULL,
  role varchar(30) NOT NULL
    CHECK (role IN ('compta_manager','compta_viewer','compta_auditor','compta_admin')),
  created_by integer,
  created_by_email varchar(320),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, account_id, role)
);

CREATE TABLE IF NOT EXISTS redaction_compta.third_parties (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  kind varchar(20) NOT NULL
    CHECK (kind IN ('client','supplier','employee','tax_authority','bank','other')),
  code varchar(40) NOT NULL,
  name varchar(200) NOT NULL,
  legal_name varchar(200),
  tax_id varchar(80),
  rccm varchar(120),
  address varchar(300),
  phone varchar(60),
  email varchar(320),
  currency varchar(3) CHECK (currency IN ('CDF','USD')),
  payment_terms_days integer NOT NULL DEFAULT 0 CHECK (payment_terms_days >= 0),
  is_active boolean NOT NULL DEFAULT true,
  rh_collaborator_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, code)
);

CREATE TABLE IF NOT EXISTS redaction_compta.cost_centers (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  code varchar(40) NOT NULL,
  label varchar(160) NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, code)
);

CREATE TABLE IF NOT EXISTS redaction_compta.tax_codes (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  code varchar(30) NOT NULL,
  label varchar(160) NOT NULL,
  rate numeric(7,4) NOT NULL CHECK (rate >= 0 AND rate <= 1),
  kind varchar(20) NOT NULL
    CHECK (kind IN ('vat_collected','vat_deductible','withholding','other')),
  account_collected_id uuid REFERENCES redaction_compta.accounts(id),
  account_deductible_id uuid REFERENCES redaction_compta.accounts(id),
  effective_from date NOT NULL,
  effective_to date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_id, code, effective_from),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE IF NOT EXISTS redaction_compta.attachments (
  id uuid PRIMARY KEY,
  entity_id uuid NOT NULL REFERENCES redaction_compta.entities(id),
  entry_id uuid,
  document_type varchar(40) NOT NULL,
  file_name varchar(240) NOT NULL,
  mime_type varchar(80) NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  storage_key varchar(300) NOT NULL,
  sha256 varchar(64) NOT NULL,
  uploaded_by varchar(320) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS compta_entities_active_idx ON redaction_compta.entities (active, created_at);
CREATE INDEX IF NOT EXISTS compta_periods_entity_idx ON redaction_compta.periods (entity_id, year, month);
CREATE INDEX IF NOT EXISTS compta_accounts_entity_class_idx ON redaction_compta.accounts (entity_id, class, code);
CREATE INDEX IF NOT EXISTS compta_audit_entity_created_idx ON redaction_compta.audit_log (entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS compta_third_parties_entity_kind_idx ON redaction_compta.third_parties (entity_id, kind, code);

-- Le journal d'audit est en ajout seul : ni mise à jour, ni suppression.
CREATE OR REPLACE FUNCTION redaction_compta.audit_log_append_only()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Journal d''audit en ajout seul';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_no_update ON redaction_compta.audit_log;
CREATE TRIGGER audit_log_no_update
BEFORE UPDATE OR DELETE ON redaction_compta.audit_log
FOR EACH ROW EXECUTE FUNCTION redaction_compta.audit_log_append_only();

COMMIT;
