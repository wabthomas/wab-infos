import { handleError, json } from '@/lib/redaction/rh/api';
import { processSasPayWebhook } from '@/lib/redaction/rh/saspay-payout-service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-webhook-signature');
    const timestamp = request.headers.get('x-webhook-timestamp');
    const result = await processSasPayWebhook(rawBody, signature, timestamp);
    return json(result.body, result.statusCode);
  } catch (error) {
    return handleError(error);
  }
}
