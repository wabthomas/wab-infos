import { json } from '@/lib/redaction/rh/api';
import { processKotaniPayPayinWebhook } from '@/lib/redaction/rh/payin-service';

export async function GET() {
  return json({ ok: true, service: 'wab-redaction-kotanipay-payin-webhook' });
}

export async function HEAD() {
  return new Response(null, { status: 200 });
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-kotani-signature');
    const res = await processKotaniPayPayinWebhook(rawBody, signature);
    return json({ ok: res.ok, handled: res.handled }, res.status);
  } catch {
    return json({ error: 'Erreur webhook Kotani Pay Payin' }, 500);
  }
}
