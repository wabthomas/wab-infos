import { json } from '@/lib/redaction/rh/api';
import { processMaishaPayPayoutWebhook } from '@/lib/redaction/rh/maishapay-payout-service';

export async function GET() {
  return json({ ok: true, service: 'wab-redaction-maishapay-payout-webhook' });
}

export async function HEAD() {
  return new Response(null, { status: 200 });
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const res = await processMaishaPayPayoutWebhook(body);
    return json({ ok: res.ok, handled: res.handled }, res.status);
  } catch {
    return json({ error: 'Erreur webhook MaishaPay Payout' }, 500);
  }
}
