import { json } from '@/lib/redaction/rh/api';
import { processCryptomusPayoutWebhook } from '@/lib/redaction/rh/cryptomus-payout-service';

export async function GET() {
  return json({ ok: true, service: 'wab-redaction-cryptomus-payout-webhook' });
}

export async function HEAD() {
  return new Response(null, { status: 200 });
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const res = await processCryptomusPayoutWebhook(body);
    return json({ ok: res.ok, handled: res.handled }, res.status);
  } catch {
    return json({ error: 'Erreur webhook Cryptomus Payout' }, 500);
  }
}
