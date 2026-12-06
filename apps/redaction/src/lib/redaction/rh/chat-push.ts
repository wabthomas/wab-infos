import 'server-only';
import { randomUUID } from 'node:crypto';
import { notifyEditorsByEmail } from '@/lib/redaction/web-push';
import { db } from './database';
import { filterAllowedEmails } from './notification-preferences-db';
import { enqueueWhatsApp } from './whatsapp-outbox';

export async function pushRhChatMessage(allEmails: string[]): Promise<void> {
  if (!allEmails.length) return;
  try {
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

