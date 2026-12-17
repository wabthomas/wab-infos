import { handleError, json } from '@/lib/redaction/rh/api';
import { processSasPayWebhook } from '@/lib/redaction/rh/saspay-payout-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  return json({ ok: true, endpoint: 'saspay-webhook' }, 200);
}

export async function HEAD() {
  return new Response(null, { status: 200 });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { Allow: 'GET, HEAD, POST, OPTIONS' },
  });
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-webhook-signature');
    const timestamp = request.headers.get('x-webhook-timestamp');
    const result = await processSasPayWebhook(rawBody, signature, timestamp);
    if (result.statusCode >= 400 || (result.body && 'ignored' in result.body)) {
      console.info('[saspay-webhook]', {
        status: result.statusCode,
        hasSig: Boolean(signature),
        hasTs: Boolean(timestamp),
        bodyLen: rawBody.length,
        result: result.body,
      });
    }
    return json(result.body, result.statusCode);
  } catch (error) {
    return handleError(error);
  }
}
