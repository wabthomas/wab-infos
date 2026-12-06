import { handleError, json } from '@/lib/redaction/rh/api';
import { processWhatsAppOutbox } from '@/lib/redaction/rh/whatsapp-outbox';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const secret = process.env.REDACTION_RH_WHATSAPP_CRON_SECRET;
    if (!secret || request.headers.get('x-revalidation-secret') !== secret) return json({ error: 'Non autorisé.' }, 401);
    return json({ ok: true, ...(await processWhatsAppOutbox(100)) });
  } catch (error) { return handleError(error); }
}
