import { json } from '@/lib/redaction/rh/api';
import { processPawaPayPayinWebhook } from '@/lib/redaction/rh/payin-service';

export async function GET() {
  return json({ ok: true, service: 'wab-redaction-pawapay-payin-webhook' });
}

export async function HEAD() {
  return new Response(null, { status: 200 });
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const res = await processPawaPayPayinWebhook(body);
    return json({ ok: res.ok, handled: res.handled }, res.status);
  } catch {
    return json({ error: 'Erreur webhook pawaPay Payin' }, 500);
  }
}
