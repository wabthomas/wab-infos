import 'server-only';
import { db } from './database';
import { withDefaults, type NotificationCategory } from './notification-preferences';

/** Table absente (migration non appliquée) : on garde le comportement historique, tout est envoyé. */
function missingTable(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '42P01';
}

export async function getNotificationPreferences(email: string): Promise<Record<NotificationCategory, boolean>> {
  try {
    const result = await db().query('SELECT category, enabled FROM redaction_rh.notification_preferences WHERE account_email=$1', [email.toLowerCase()]);
    return withDefaults(Object.fromEntries(result.rows.map((row: { category: NotificationCategory; enabled: boolean }) => [row.category, row.enabled])));
  } catch (error) {
    if (missingTable(error)) return withDefaults({});
    throw error;
  }
}

/** Envoi push / e-mail autorisé ? En cas de doute (erreur de lecture), on envoie : jamais de silence inventé. */
export async function notificationAllowed(email: string | null | undefined, category: NotificationCategory): Promise<boolean> {
  if (!email) return false;
  try {
    const result = await db().query('SELECT enabled FROM redaction_rh.notification_preferences WHERE account_email=$1 AND category=$2', [email.toLowerCase(), category]);
    return result.rows[0]?.enabled !== false;
  } catch {
    return true;
  }
}

/** Filtre une liste de destinataires (chat, gestionnaires) en une requête. */
export async function filterAllowedEmails(emails: string[], category: NotificationCategory): Promise<string[]> {
  if (!emails.length) return emails;
  try {
    const result = await db().query('SELECT account_email FROM redaction_rh.notification_preferences WHERE account_email=ANY($1::varchar[]) AND category=$2 AND enabled=false', [emails.map((email) => email.toLowerCase()), category]);
    const muted = new Set(result.rows.map((row: { account_email: string }) => row.account_email));
    return emails.filter((email) => !muted.has(email.toLowerCase()));
  } catch {
    return emails;
  }
}

/** Enregistre les réglages et journalise la modification (sans détail : seulement l’action). */
export async function saveNotificationPreferences(email: string, collaboratorId: string | null, preferences: Partial<Record<NotificationCategory, boolean>>): Promise<void> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    for (const [category, enabled] of Object.entries(preferences)) {
      await client.query(`INSERT INTO redaction_rh.notification_preferences (account_email,category,enabled) VALUES ($1,$2,$3)
        ON CONFLICT (account_email,category) DO UPDATE SET enabled=EXCLUDED.enabled, updated_at=now()`, [email.toLowerCase(), category, enabled]);
    }
    if (collaboratorId) await client.query('INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id) VALUES ($1,$2,$3)', [email.toLowerCase(), 'notification_prefs_update', collaboratorId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
