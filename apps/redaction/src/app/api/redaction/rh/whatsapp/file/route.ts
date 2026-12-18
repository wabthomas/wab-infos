import { handleError, json } from '@/lib/redaction/rh/api';
import { processWhatsAppOutbox } from '@/lib/redaction/rh/whatsapp-outbox';
import { hasValidInternalSecret } from '@/lib/redaction/security/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    if (!hasValidInternalSecret(request.headers.get('x-revalidation-secret'), process.env.REDACTION_RH_WHATSAPP_CRON_SECRET)) return json({ error: 'Non autorisé.' }, 401);
    return json({ ok: true, ...(await processWhatsAppOutbox(100)) });
  } catch (error) { return handleError(error); }
}
