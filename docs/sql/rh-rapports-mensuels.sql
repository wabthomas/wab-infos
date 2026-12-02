-- Rapports mensuels d'activité (analyse IA + évaluation validée par la Direction).
-- Exécuter manuellement, après sauvegarde, après rh-initial.sql et rh-contract-workflow.sql.
-- Ne jamais exécuter automatiquement en production.
BEGIN;
CREATE TABLE IF NOT EXISTS redaction_rh.monthly_reports (
  id uuid PRIMARY KEY,
  collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id),
  period date NOT NULL CHECK (extract(day FROM period) = 1),
  contract_id uuid REFERENCES redaction_rh.contract_cases(id),
  contract_version integer,
  status varchar(12) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','validated','sent','cancelled')),
  -- Sortie du modèle validée et recalculée par le serveur (faits, notes proposées, montant indicatif).
  analysis jsonb NOT NULL,
  ai_provider varchar(40) NOT NULL DEFAULT '',
  ai_model varchar(120) NOT NULL DEFAULT '',
  report_text text NOT NULL CHECK (length(report_text) BETWEEN 1 AND 8000),
  internal_note text NOT NULL DEFAULT '' CHECK (length(internal_note) <= 4000),
  -- Notes saisies par un responsable : {youtube,quality,production,interviews} et justificatifs.
  scores jsonb,
  score_notes jsonb,
  total smallint CHECK (total BETWEEN 0 AND 100),
  amount_minor bigint CHECK (amount_minor >= 0),
  currency varchar(3) CHECK (currency IN ('CDF','USD')),
  generated_by varchar(320) NOT NULL,
  validated_by varchar(320),
  validated_at timestamptz,
  sent_by varchar(320),
  sent_to varchar(320),
  sent_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status IN ('draft','cancelled') OR (scores IS NOT NULL AND score_notes IS NOT NULL AND total IS NOT NULL AND validated_by IS NOT NULL AND validated_at IS NOT NULL)),
  CHECK (status <> 'sent' OR (sent_by IS NOT NULL AND sent_to IS NOT NULL AND sent_at IS NOT NULL)),
  CHECK ((amount_minor IS NULL) = (currency IS NULL))
);
-- Un seul rapport actif par collaborateur et par mois ; les rapports annulés restent consultables.
CREATE UNIQUE INDEX IF NOT EXISTS monthly_reports_active_idx ON redaction_rh.monthly_reports (collaborator_id, period) WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS monthly_reports_person_idx ON redaction_rh.monthly_reports (collaborator_id, period DESC, created_at DESC);
CREATE TABLE IF NOT EXISTS redaction_rh.monthly_report_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES redaction_rh.monthly_reports(id),
  actor_email varchar(320) NOT NULL,
  action varchar(12) NOT NULL CHECK (action IN ('generate','regenerate','update','validate','reopen','send','cancel')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS monthly_report_events_report_idx ON redaction_rh.monthly_report_events (report_id, created_at);
COMMIT;
-- Rôle applicatif : SELECT, INSERT, UPDATE sur monthly_reports ; SELECT, INSERT sur monthly_report_events
-- et USAGE sur sa séquence IDENTITY. Aucun DELETE, aucun accès Strapi.
