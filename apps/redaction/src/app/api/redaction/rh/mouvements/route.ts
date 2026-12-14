import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { kinshasaToday } from '@/lib/redaction/rh/activities';
import {
  buildFinancialLedgerCsv,
  queryFinancialLedger,
  type FinancialLedgerQuery,
  type LedgerKindFilter,
  type LedgerModeFilter,
  type LedgerProviderFilter,
  type LedgerStatusBucket,
} from '@/lib/redaction/rh/financial-ledger';
import { syncMaishaPayPayinByReference } from '@/lib/redaction/rh/payin-service';
import { syncWithdrawalPayoutStatus } from '@/lib/redaction/rh/payout-gateway-service';

export const dynamic = 'force-dynamic';

export function parseLedgerSearchParams(urlStr: string): FinancialLedgerQuery {
  const params = new URL(urlStr).searchParams;
  const kindRaw = params.get('kind');
  const kind: LedgerKindFilter =
    kindRaw === 'treasury' || kindRaw === 'deposit' || kindRaw === 'withdrawal' || kindRaw === 'remuneration' || kindRaw === 'adjustment'
      ? kindRaw
      : 'all';
  const providerRaw = params.get('provider');
  const provider: LedgerProviderFilter =
    providerRaw === 'pawapay' || providerRaw === 'maishapay' || providerRaw === 'saspay' || providerRaw === 'manual'
      ? providerRaw
      : 'all';
  const curRaw = params.get('currency');
  const currency = curRaw === 'USD' || curRaw === 'CDF' ? curRaw : 'all';
  const statusRaw = params.get('status');
  const status: LedgerStatusBucket =
    statusRaw === 'settled' || statusRaw === 'pending' || statusRaw === 'failed' ? statusRaw : 'all';
  const modeRaw = params.get('mode');
  const mode: LedgerModeFilter = modeRaw === 'live' || modeRaw === 'sandbox' ? modeRaw : 'all';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const search = params.get('search') ?? '';
  const limitRaw = Number(params.get('limit'));
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 250;

  return { kind, provider, currency, status, mode, from, to, search, limit };
}

export async function GET(request: Request) {
  try {
    await requireRhPermission('finance_read');
    const flags = await getRhFlags();
    if (!flags.financeEnabled) return json({ error: 'Module finances désactivé.' }, 503);

    const url = new URL(request.url);
    const format = url.searchParams.get('format');
    const query = parseLedgerSearchParams(request.url);
    if (format === 'csv') query.limit = 2000;

    const ledger = await queryFinancialLedger(query);

    if (format === 'csv') {
      const csv = buildFinancialLedgerCsv(ledger);
      const stamp = kinshasaToday();
      return new Response(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="mouvements-financiers-${stamp}.csv"`,
          'Cache-Control': 'private, no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return json({ ledger });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRhPermission('finance_manage');
    const flags = await getRhFlags();
    if (!flags.financeEnabled) return json({ error: 'Module finances désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);

    let body: unknown;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'Corps JSON invalide.' }, 400);
    }
    const raw = body as Record<string, unknown>;
    const kind = raw.kind === 'deposit' ? 'deposit' : raw.kind === 'withdrawal' ? 'withdrawal' : null;
    if (!kind) return json({ error: 'Type de synchronisation invalide.' }, 400);

    if (kind === 'deposit') {
      const reference = typeof raw.reference === 'string' ? raw.reference.trim() : '';
      if (!reference) return json({ error: 'Référence manquante.' }, 400);
      const payin = await syncMaishaPayPayinByReference(reference, false);
      if (!payin) return json({ error: 'Dépôt introuvable.' }, 404);
      return json({ ok: true, payin });
    }

    const withdrawalId = typeof raw.withdrawalId === 'string' ? raw.withdrawalId.trim() : '';
    if (!withdrawalId) return json({ error: 'Identifiant retrait manquant.' }, 400);
    const result = await syncWithdrawalPayoutStatus(withdrawalId, user.email || 'admin');
    return json({ ok: result.ok, result });
  } catch (error) {
    return handleError(error);
  }
}
