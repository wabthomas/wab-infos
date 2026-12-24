-- Comptabilité WAB — index complémentaires de performance.
-- À exécuter après compta-ecritures.sql, une seule fois, par un propriétaire de base.
BEGIN;

CREATE INDEX IF NOT EXISTS journal_entries_journal_number_idx
  ON redaction_compta.journal_entries (journal_id, entry_number);
CREATE INDEX IF NOT EXISTS journal_entries_status_date_idx
  ON redaction_compta.journal_entries (entity_id, status, entry_date DESC);
CREATE INDEX IF NOT EXISTS journal_lines_tax_code_idx
  ON redaction_compta.journal_lines (tax_code_id) WHERE tax_code_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS audit_action_created_idx
  ON redaction_compta.audit_log (action, created_at DESC);
CREATE INDEX IF NOT EXISTS attachments_entity_created_idx
  ON redaction_compta.attachments (entity_id, created_at DESC);

COMMIT;
