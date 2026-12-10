import 'server-only';
import { randomUUID } from 'node:crypto';
import { notifyEditorsByEmail } from '@/lib/redaction/web-push';
import { db } from './database';
import { filterAllowedEmails } from './notification-preferences-db';
import { enqueueWhatsApp } from './whatsapp-outbox';
import type { RhChatPushNotice } from './chat-notify';

/** Libellé générique utilisé quand l'aperçu n'a pas pu être construit. */
function genericNotice(kind: 'group' | 'private'): RhChatPushNotice {
  return {
    title: kind === 'group' ? 'Nouveau message du groupe' : 'Nouveau message RH',
    body: 'Vous avez reçu un nouveau message.',
    senderName: '',
    roomId: '',
    kind,
    senderId: '',
  };
}

/**
 * Notifie les destinataires d'un message de chat. L'aperçu « style WhatsApp » (nom de
 * l'expéditeur, titre du groupe, photo de profil, extrait) vient de `chat-notify.ts` ;
 * sans aperçu, le libellé générique reste utilisé. Le push ne doit jamais faire échouer
 * l'envoi du message : toute erreur est absorbée.
 */
export async function pushRhChatMessage(
  allEmails: string[],
  notice: RhChatPushNotice = genericNotice('private')
): Promise<void> {
  if (!allEmails.length) return;
  try {
    const emails = await filterAllowedEmails(allEmails, 'chat');
    if (!emails.length) return;
    const url = notice.roomId
      ? `/mon-rh/chat?room=${encodeURIComponent(notice.roomId)}`
      : '/mon-rh/chat';
    const result = await notifyEditorsByEmail(emails, {
      title: notice.title,
      body: notice.body,
      url,
      ...(notice.image ? { image: notice.image } : {}),
      // Rendu natif : fil de discussion (nom, groupe, photo) plutôt qu'une bannière simple.
      chat: {
        sender: notice.senderName || notice.title,
        conversation: notice.roomId || notice.title,
        kind: notice.kind,
      },
    });
    if (result.failed) console.warn('[rh-chat] notifications push non livrées', result.failed);
  } catch (error) {
    console.warn('[rh-chat] push indisponible', error instanceof Error ? error.name : 'erreur');
  }
  await Promise.allSettled(allEmails.map((email) => whatsAppChatMessage(email)));
}

async function whatsAppChatMessage(email: string): Promise<void> {
  try {
    const result = await db().query('SELECT collaborator_id AS id FROM redaction_rh.account_links WHERE lower(account_email)=lower($1) LIMIT 1', [email]);
    const collaboratorId = result.rows[0]?.id;
    if (collaboratorId) await enqueueWhatsApp({ collaboratorId, event: 'nouveau_message', source: { id: randomUUID(), kind: 'chat', version: 1, amount: null, currency: null, currencyFirst: true } });
  } catch (error) {
    if ((error as { code?: string }).code !== '42P01') console.warn('[rh-chat] whatsapp indisponible');
  }
}

