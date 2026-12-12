import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { db, myWithdrawalView, createMyWithdrawal, cancelMyWithdrawal } from '@/lib/redaction/rh/database';
import { isUuid } from '@/lib/redaction/rh/activities';
import { validateWithdrawal } from '@/lib/redaction/rh/withdrawals';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import {
  buildCollaboratorPayoutPolicy,
  computeCollaboratorTreasuryState,
  resolveSasPaySettings,
} from '@/lib/redaction/rh/saspay-settings';
import { attemptAutoSasPayPayout, syncCollaboratorProcessingWithdrawals } from '@/lib/redaction/rh/saspay-payout-service';
export const dynamic = 'force-dynamic';
async function enabled() { const flags=await getRhFlags(); return flags.financeEnabled && flags.withdrawalsEnabled; }
export async function GET() {
  try {
    const principal = await requireRhPrincipal();
    if (!(await enabled())) return json({ error: 'Retraits désactivés.' }, 503);
    let result = await myWithdrawalView(principal);
    if (!result) return json({ error: 'Aucun dossier RH actif lié à ce compte.' }, 403);
    const processingIds = result.withdrawals.filter((entry) => entry.status === 'processing').map((entry) => entry.id);
    if (processingIds.length > 0) {
      const updated = await syncCollaboratorProcessingWithdrawals(processingIds).catch(() => false);
      if (updated) {
        result = (await myWithdrawalView(principal)) ?? result;
      }
    }
    const saspay = await resolveSasPaySettings().catch(() => null);
    let collaboratorCapCdf: bigint | null = null;
    if (saspay && saspay.treasuryCapCdfMinor !== null) {
      const client = await db().connect();
      try {
        const person = await client.query<{ id: string }>(
          `SELECT c.id FROM redaction_rh.collaborators c JOIN redaction_rh.account_links l ON l.collaborator_id=c.id WHERE l.account_id=$1 AND l.account_email=$2 AND NOT c.archived`,
          [principal.id, principal.email]
        );
        if (person.rowCount) {
          const state = await computeCollaboratorTreasuryState(client, person.rows[0].id, saspay);
          collaboratorCapCdf = state.collaboratorMaxCdfMinor;
        }
      } finally { client.release(); }
    }
    const payoutPolicy = buildCollaboratorPayoutPolicy(result.balances, saspay, collaboratorCapCdf);
    return json({ ...result, payoutPolicy });
  } catch (error) { return handleError(error); }
}
export async function POST(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await enabled())) return json({ error: 'Retraits désactivés.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown; try { body = await readBody(request); } catch { return json({ error: 'Requête invalide.' }, 400); }
    const input = validateWithdrawal(body);
    if (!input) return json({ error: 'Vérifiez le montant, la devise et le moyen de paiement.' }, 400);
    const withdrawal = await createMyWithdrawal(principal, input);
    if (!withdrawal) return json({ error: 'Solde insuffisant, plafond de fonds disponibles dépassé, demande déjà utilisée ou dossier indisponible. Actualisez.' }, 409);

    let finalWithdrawal = withdrawal;
    let autoPayout: { status: string; message: string } | null = null;
    if (withdrawal.status === 'pending' && withdrawal.method === 'mobile_money' && withdrawal.payoutMethodId) {
      const outcome = await attemptAutoSasPayPayout(withdrawal.id).catch(() => null);
      if (outcome && outcome.status !== 'skipped') {
        autoPayout = { status: outcome.status, message: outcome.message };
        const refreshed = await myWithdrawalView(principal).catch(() => null);
        const updated = refreshed?.withdrawals.find((entry) => entry.id === withdrawal.id);
        if (updated) finalWithdrawal = updated;
      }
    }
    return json({ withdrawal: finalWithdrawal, autoPayout }, 201);
  } catch (error) { return handleError(error); }
}
export async function PATCH(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await enabled())) return json({ error: 'Retraits désactivés.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown; try { body = await readBody(request); } catch { return json({ error: 'Requête invalide.' }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Requête invalide.' }, 400);
    const data = body as Record<string, unknown>;
    if (data.action !== 'cancel' || !isUuid(data.id) || !Number.isSafeInteger(data.version) || Number(data.version) < 1) return json({ error: 'Requête invalide.' }, 400);
    if (!(await cancelMyWithdrawal(principal, data.id, Number(data.version)))) return json({ error: 'Demande introuvable ou déjà traitée.' }, 409);
    return json({ ok: true });
  } catch (error) { return handleError(error); }
}
