import { json } from '@/lib/redaction/rh/api';
import { processPawaPayPayoutWebhook } from '@/lib/redaction/rh/pawapay-payout-service';

export async function GET() {
  return json({ ok: true, service: 'wab-redaction-pawapay-payout-webhook' });
}

export async function HEAD() {
  return new Response(null, { status: 200 });
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const res = await processPawaPayPayoutWebhook(body);
    return json({ ok: res.ok, handled: res.handled }, res.status);
  } catch {
    return json({ error: 'Erreur webhook pawaPay Payout' }, 500);
  }
}
