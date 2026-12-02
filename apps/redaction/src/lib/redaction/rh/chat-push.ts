import 'server-only';
import { notifyEditorsByEmail } from '@/lib/redaction/web-push';
import { filterAllowedEmails } from './notification-preferences-db';

/** Après COMMIT uniquement : une panne Strapi/FCM ne remet pas le message en cause.
 * Envoyer en lot limite la lecture Strapi à une requête pour tous les destinataires. */
export async function pushRhChatMessage(allEmails: string[]): Promise<void> {
  if (!allEmails.length) return;
  try {
    // Destinataires ayant coupé « Messages du Chat RH » : pas de push (le message reste lisible dans le chat).
    const emails = await filterAllowedEmails(allEmails, 'chat');
    if (!emails.length) return;
    const result = await notifyEditorsByEmail(emails, {
      title: 'Nouveau message RH',
      body: 'Vous avez reçu un nouveau message.',
      url: '/mon-rh/chat',
    });
    if (result.failed) console.warn('[rh-chat] notifications push non livrées', result.failed);
  } catch (error) {
    console.warn('[rh-chat] push indisponible', error instanceof Error ? error.name : 'erreur');
  }
}
