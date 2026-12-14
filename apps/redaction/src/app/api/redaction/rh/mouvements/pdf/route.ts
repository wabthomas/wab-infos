import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { handleError, json } from '@/lib/redaction/rh/api';
import { kinshasaToday } from '@/lib/redaction/rh/activities';
import { loadDocumentIdentity } from '@/lib/redaction/rh/document-identity';
import { queryFinancialLedger } from '@/lib/redaction/rh/financial-ledger';
import { buildFinancialLedgerPdf } from '@/lib/redaction/rh/financial-ledger-pdf';
import { parseLedgerSearchParams } from '../route';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    await requireRhPermission('finance_read');
    const flags = await getRhFlags();
    if (!flags.financeEnabled) return json({ error: 'Module finances désactivé.' }, 503);

    const query = parseLedgerSearchParams(request.url);
    query.limit = 800;

    const [ledger, identity] = await Promise.all([
      queryFinancialLedger(query),
      loadDocumentIdentity(),
    ]);

    const today = kinshasaToday();
    const pdfBlob = await buildFinancialLedgerPdf(
      ledger,
      {
        settings: identity.settings,
        header: identity.assets['document-header'],
        footer: identity.assets['document-footer'],
        logo: identity.assets['company-logo'],
        seal: identity.assets['company-seal'] || identity.assets['rh-seal'],
        signature: identity.assets['director-signature'] || identity.signatory?.signature || null,
        signatoryName: identity.signatory?.fullName || null,
        signatoryTitle: identity.signatory?.title || null,
      },
      today,
    );

    const bytes = new Uint8Array(await pdfBlob.arrayBuffer());
    return new Response(bytes, {
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="releve-financier-${today}.pdf"`,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow',
        'Content-Length': String(bytes.length),
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
