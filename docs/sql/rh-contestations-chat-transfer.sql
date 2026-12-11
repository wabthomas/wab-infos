-- Traçabilité du transfert de messages privés Chat RH vers Contestations.
-- À exécuter après rh-contestations-support.sql et rh-chat.sql. Idempotent.
BEGIN;

ALTER TABLE redaction_rh.dispute_messages
  ADD COLUMN IF NOT EXISTS source_chat_message_id uuid,
  ADD COLUMN IF NOT EXISTS source_chat_room_id uuid,
  ADD COLUMN IF NOT EXISTS forwarded_by varchar(320),
  ADD COLUMN IF NOT EXISTS forwarded_at timestamptz,
  ADD COLUMN IF NOT EXISTS origin_created_at timestamptz,
  ADD COLUMN IF NOT EXISTS forward_note varchar(500);

CREATE INDEX IF NOT EXISTS dispute_messages_source_chat_idx
  ON redaction_rh.dispute_messages (source_chat_message_id)
  WHERE source_chat_message_id IS NOT NULL;

COMMIT;
