-- Compteurs « non lus » par conversation, discussions et pièces jointes éphémères.
BEGIN;

-- Horodatage de lecture par conversation : sert au badge façon WhatsApp.
CREATE TABLE IF NOT EXISTS redaction_rh.chat_room_reads (
  room_id uuid NOT NULL REFERENCES redaction_rh.chat_rooms(id) ON DELETE CASCADE,
  collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, collaborator_id)
);

-- Une discussion éphémère disparaît à l'échéance, avec ses messages et pièces jointes.
ALTER TABLE redaction_rh.chat_rooms ADD COLUMN IF NOT EXISTS expires_at timestamptz;

-- Une pièce jointe éphémère : les octets sont effacés, la ligne de conversation reste lisible.
ALTER TABLE redaction_rh.chat_messages ADD COLUMN IF NOT EXISTS file_expires_at timestamptz;

CREATE INDEX IF NOT EXISTS chat_room_expiry_idx ON redaction_rh.chat_rooms(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS chat_file_expiry_idx ON redaction_rh.chat_messages(file_expires_at) WHERE file_expires_at IS NOT NULL;

-- Le nettoyage peut aussi être déclenché à la demande par l'application.
COMMIT;
