-- Nouvelles notifications RH : issue du retrait (réussi, non abouti, annulé).
BEGIN;
ALTER TABLE redaction_rh.notifications ALTER COLUMN event_type TYPE varchar(48);
ALTER TABLE redaction_rh.notifications DROP CONSTRAINT IF EXISTS notifications_event_type_check;
ALTER TABLE redaction_rh.notifications ADD CONSTRAINT notifications_event_type_check
  CHECK (event_type IN (
    'absence','absence_approved','absence_rejected',
    'prestation','prestation_approved','prestation_rejected',
    'remuneration','retrait','retrait_reussi','retrait_echoue','retrait_annule','service_card',
    'attendance_correction','attendance_correction_requested',
    'dispute','dispute_created','historical','document_available',
    'cv_demande','cv_valide','cv_a_corriger','cv_relance'
  ));
COMMIT;
