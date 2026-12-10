import 'server-only';

/**
 * Destinataires des notifications de chat.
 *
 * Le chat RH (espace rédaction) est aussi utilisé par les administrateurs : un admin qui
 * participe ou surveille les échanges doit recevoir les mêmes notifications. On ajoute donc
 * les e-mails administrateurs aux participants de la conversation.
 *
 * - `REDACTION_CHAT_ADMIN_EMAILS` (variable d'environnement) : liste explicite, toujours respectée.
 * - Sinon, le CMS expose ses administrateurs via `/auth/redaction-admins` (secret interne).
 *
 * Un admin qui coupe « Chat » dans ses préférences reste exclu : le filtrage des préférences
 * s'applique après cet ajout. Sans CMS joignable, aucun ajout : le push des participants part
 * normalement.
 */
export async function adminChatEmails(): Promise<string[]> {
  const extra = (process.env.REDACTION_CHAT_ADMIN_EMAILS ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  const secret = process.env.REVALIDATION_SECRET?.trim();
  let fromCms: string[] = [];
  if (secret) {
    try {
      const base = (
        process.env.NEXT_PUBLIC_STRAPI_URL ||
        process.env.STRAPI_URL ||
        'http://127.0.0.1:1337'
      ).replace(/\/$/, '');
      const response = await fetch(`${base}/api/auth/redaction-admins`, {
        headers: { 'x-revalidation-secret': secret },
        cache: 'no-store',
      });
      if (response.ok) {
        const body = (await response.json()) as { emails?: unknown };
        if (Array.isArray(body.emails)) {
          fromCms = body.emails
            .filter((value): value is string => typeof value === 'string')
            .map((value) => value.trim().toLowerCase())
            .filter(Boolean);
        }
      }
    } catch {
      // CMS indisponible : on garde la liste configurée, sans bloquer le push.
    }
  }

  return [...new Set([...extra, ...fromCms])];
}

/** Ajoute les administrateurs aux destinataires, sans doublon ni adresse vide. */
export async function withAdminChatRecipients(emails: string[]): Promise<string[]> {
  const admins = await adminChatEmails();
  if (!admins.length) return emails;
  const merged = new Set(
    emails.map((email) => email.trim().toLowerCase()).filter(Boolean)
  );
  for (const admin of admins) merged.add(admin);
  return [...merged];
}
