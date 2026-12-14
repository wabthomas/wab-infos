import { requireRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { maishapayCallbackBaseUrl } from '@/lib/redaction/rh/maishapay';
import {
  checkPawaPayStatement,
  fetchPawaPayWalletBalances,
  fetchPawaPayWalletBreakdowns,
  requestPawaPayStatement,
} from '@/lib/redaction/rh/pawapay';
import { resolvePawaPaySettings } from '@/lib/redaction/rh/pawapay-settings';
import { queryFinancialLedger } from '@/lib/redaction/rh/financial-ledger';
import { syncMaishaPayPayinByReference } from '@/lib/redaction/rh/payin-service';
import { syncPawaPayWithdrawal } from '@/lib/redaction/rh/pawapay-payout-service';

export const dynamic = 'force-dynamic';

function defaultRange() {
  const now = new Date();
  const endDate = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
  const start = new Date(now.getTime() - 29 * 86_400_000);
  const startDate = start.toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
  return { startDate, endDate };
}

export async function GET(request: Request) {
  try {
    await requireRedactionSuperAdmin();

    const url = new URL(request.url);
    const defaults = defaultRange();
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('from') ?? '')
      ? (url.searchParams.get('from') as string)
      : defaults.startDate;
    const endDate = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('to') ?? '')
      ? (url.searchParams.get('to') as string)
      : defaults.endDate;
    const modeParam = url.searchParams.get('mode');
    const mode = modeParam === 'live' || modeParam === 'sandbox' ? modeParam : 'all';
    const kindParam = url.searchParams.get('kind');
    const kind = kindParam === 'deposit' || kindParam === 'withdrawal' ? kindParam : 'treasury';
    const includeBreakdowns = url.searchParams.get('breakdowns') === '1';

    const resolved = await resolvePawaPaySettings();

    const [ledger, balanceCheck, breakdownCheck] = await Promise.all([
      queryFinancialLedger({
        provider: 'pawapay',
        kind,
        mode,
        from: url.searchParams.get('from') || '',
        to: url.searchParams.get('to') || '',
        limit: 150,
      }),
      resolved?.apiToken
        ? fetchPawaPayWalletBalances({ mode: resolved.mode, apiToken: resolved.apiToken })
        : Promise.resolve({
            ok: false,
            balances: [],
            error: 'Aucun token API pawaPay configuré pour ce mode.',
          }),
      includeBreakdowns && resolved?.apiToken
        ? fetchPawaPayWalletBreakdowns({ mode: resolved.mode, apiToken: resolved.apiToken }, {
            startDate,
            endDate,
            country: 'COD',
          })
        : Promise.resolve(null),
    ]);

    return json({
      mode: resolved?.mode ?? 'sandbox',
      range: { startDate, endDate },
      balanceCheck,
      breakdownCheck,
      ledger,
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRedactionSuperAdmin();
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

    if (raw.action === 'sync_deposit') {
      const reference = typeof raw.reference === 'string' ? raw.reference.trim() : '';
      if (!reference) return json({ error: 'Référence dépôt manquante.' }, 400);
      const payin = await syncMaishaPayPayinByReference(reference, false);
      if (!payin) return json({ error: 'Dépôt introuvable.' }, 404);
      return json({ ok: true, payin });
    }

    if (raw.action === 'sync_payout') {
      const withdrawalId = typeof raw.withdrawalId === 'string' ? raw.withdrawalId.trim() : '';
      if (!withdrawalId) return json({ error: 'Identifiant retrait manquant.' }, 400);
      const result = await syncPawaPayWithdrawal(withdrawalId, user.email || 'admin');
      return json({ ok: result.ok, result });
    }

    const resolved = await resolvePawaPaySettings();
    if (!resolved?.apiToken) {
      return json({ error: 'Aucun token API pawaPay configuré pour ce mode.' }, 400);
    }

    if (raw.action === 'request_statement') {
      const defaults = defaultRange();
      const startDate = typeof raw.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate)
        ? raw.startDate
        : defaults.startDate;
      const endDate = typeof raw.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.endDate)
        ? raw.endDate
        : defaults.endDate;
      const currency = raw.currency === 'USD' ? 'USD' : raw.currency === 'CDF' ? 'CDF' : undefined;
      const base = maishapayCallbackBaseUrl();
      const statement = await requestPawaPayStatement(
        { mode: resolved.mode, apiToken: resolved.apiToken },
        {
          startDate,
          endDate,
          country: 'COD',
          currency,
          callbackUrl: `${base}/api/redaction/rh/retraits/webhook/pawapay`,
        },
      );
      if (!statement.ok) return json({ error: statement.message, statement }, 400);
      return json({ ok: true, statement });
    }

    if (raw.action === 'check_statement') {
      const statementId = typeof raw.statementId === 'string' ? raw.statementId.trim() : '';
      if (!statementId) return json({ error: 'statementId manquant.' }, 400);
      const statement = await checkPawaPayStatement(
        { mode: resolved.mode, apiToken: resolved.apiToken },
        statementId,
      );
      if (!statement.ok) return json({ error: statement.message, statement }, 400);
      return json({ ok: true, statement });
    }

    return json({ error: 'Action non supportée.' }, 400);
  } catch (error) {
    return handleError(error);
  }
}
