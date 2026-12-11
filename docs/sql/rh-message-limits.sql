-- Migration: augmentation et paramétrage des limites de caractères (Contestations & Chat RH)
-- Par défaut l'application applique 5000 caractères (configurable par l'admin au-delà de 5000 dans Paramètres).

ALTER TABLE redaction_rh.disputes
  ALTER COLUMN message TYPE text,
  ALTER COLUMN response TYPE text;

ALTER TABLE redaction_rh.dispute_messages
  ALTER COLUMN body TYPE text;

ALTER TABLE redaction_rh.chat_messages
  ALTER COLUMN body TYPE text;
