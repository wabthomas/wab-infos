BEGIN;

CREATE TABLE IF NOT EXISTS redaction_rh.monthly_report_deliveries (
  id uuid PRIMARY KEY,
  report_id uuid NOT NULL REFERENCES redaction_rh.monthly_reports(id),
  collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id),
  period date NOT NULL,
  channel varchar(12) NOT NULL CHECK (channel IN ('email','download','link')),
  recipient varchar(320) NOT NULL DEFAULT '',
  status varchar(12) NOT NULL CHECK (status IN ('sent','failed','ready')),
  error varchar(500) NOT NULL DEFAULT '',
  file_name varchar(160) NOT NULL DEFAULT '',
  byte_size integer NOT NULL DEFAULT 0 CHECK (byte_size >= 0),
  report_version integer NOT NULL CHECK (report_version > 0),
  amount_minor bigint,
  currency varchar(3),
  total integer,
  actor_email varchar(320) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS monthly_report_deliveries_report_idx
  ON redaction_rh.monthly_report_deliveries (report_id, created_at DESC);
CREATE INDEX IF NOT EXISTS monthly_report_deliveries_person_idx
  ON redaction_rh.monthly_report_deliveries (collaborator_id, period DESC, created_at DESC);

ALTER TABLE redaction_rh.documents DROP CONSTRAINT IF EXISTS documents_category_check;
ALTER TABLE redaction_rh.documents ADD CONSTRAINT documents_category_check
  CHECK (category IN ('contrat','attestation','autre','rapport'));

ALTER TABLE redaction_rh.monthly_reports ADD COLUMN IF NOT EXISTS document_proof jsonb;

ALTER TABLE redaction_rh.monthly_report_events DROP CONSTRAINT IF EXISTS monthly_report_events_action_check;
ALTER TABLE redaction_rh.monthly_report_events ADD CONSTRAINT monthly_report_events_action_check
  CHECK (action IN ('generate','regenerate','update','validate','reopen','send','cancel','remu_creat','remu_updat','remu_skip','remu_none'));
ALTER TABLE redaction_rh.monthly_reports
  ADD COLUMN IF NOT EXISTS remuneration_id uuid REFERENCES redaction_rh.remunerations(id);
ALTER TABLE redaction_rh.monthly_reports
  ADD COLUMN IF NOT EXISTS remuneration_action varchar(24);

ALTER TABLE redaction_rh.monthly_reports
  ADD COLUMN IF NOT EXISTS document_id uuid REFERENCES redaction_rh.documents(id);

COMMIT;
