import 'server-only';
import { db } from './database';

/**
 * Nettoyage des contenus éphémères. Appelé avant chaque lecture du chat : une
 * discussion arrivée à échéance disparaît, une pièce jointe éphémère est effacée
 * (nom, type et octets) tandis que la ligne de conversation reste lisible.
 */
export async function purgeEphemeralChat(): Promise<{ rooms: number; files: number }> {
  const support = await db().query(`SELECT to_regclass('redaction_rh.chat_rooms') IS NOT NULL AS rooms,
    to_regclass('redaction_rh.chat_messages') IS NOT NULL AS messages`);
  if (!support.rows[0]?.rooms || !support.rows[0]?.messages) return { rooms: 0, files: 0 };

  const columns = await db().query(`SELECT
    EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='redaction_rh' AND table_name='chat_rooms' AND column_name='expires_at') AS "roomExpiry",
    EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='redaction_rh' AND table_name='chat_messages' AND column_name='file_expires_at') AS "fileExpiry"`);
  const { roomExpiry, fileExpiry } = columns.rows[0] ?? { roomExpiry: false, fileExpiry: false };

  let files = 0;
  if (fileExpiry) {
    // Respecter chat_messages_check2 ((length(body) > 0) OR (file_bytes IS NOT NULL))
    // lorsque le message éphémère ne contenait qu'une pièce jointe sans texte.
    const purged = await db().query(`UPDATE redaction_rh.chat_messages
      SET body = CASE WHEN length(trim(body)) > 0 THEN body ELSE 'Pièce jointe éphémère expirée' END,
          file_bytes=NULL, file_name=NULL, file_mime=NULL, file_expires_at=NULL
      WHERE file_expires_at IS NOT NULL AND file_expires_at<=now()`);
    files = purged.rowCount ?? 0;
  }

  let rooms = 0;
  if (roomExpiry) {
    const purged = await db().query(`DELETE FROM redaction_rh.chat_rooms
      WHERE expires_at IS NOT NULL AND expires_at<=now()`);
    rooms = purged.rowCount ?? 0;
  }
  return { rooms, files };
}
