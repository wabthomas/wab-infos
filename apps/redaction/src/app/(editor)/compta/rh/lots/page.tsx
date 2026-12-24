import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { ComptaBatchValidateButton } from '@/components/redaction/compta/compta-rh-actions';
import { ComptaPayrollBatchForm } from '@/components/redaction/compta/compta-payroll-batch-form';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listPayrollBatches, listRhRemunerations } from '@/lib/redaction/compta/rh';
import { formatMinorUnits, statusLabel, statusTone } from '@/lib/redaction/compta/display';
import { isComptaCurrency, kinshasaToday } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export default async function ComptaPayrollBatchesPage() {
  const { entity, flags, capabilities } = await getComptaContext();
  if (!capabilities.comptaPayroll) redirect('/compta');
  const batches = await listPayrollBatches(entity.id).catch(() => []);
  const today = kinshasaToday();
  const defaultMonth = today.slice(0, 7);
  const currencies = flags.authorizedCurrencies.filter(isComptaCurrency);
  const checks = await Promise.all(
    currencies.map(async (currency) => ({
      currency,
      hasValidated: (await listRhRemunerations(defaultMonth, currency).catch(() => [])).some((row) => row.status === 'validated'),
    })),
  );
  const defaultCurrency = checks.find((item) => item.hasValidated)?.currency ?? entity.functionalCurrency;

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Lots de paie"
      eyebrow="Intégration RH"
      description="Un lot regroupe les rémunérations validées d’un mois et d’une devise. La validation du lot valide l’écriture de paie associée."
      actions={<Link href="/compta/rh" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"><ArrowLeft className="h-3.5 w-3.5" /> Vue RH</Link>}
    >
      <ComptaCard title="Créer un lot" description="Seules les rémunérations validées et non encore loties sont reprises.">
        <ComptaPayrollBatchForm defaultMonth={defaultMonth} currencies={currencies} defaultCurrency={defaultCurrency} />
      </ComptaCard>

      <ComptaCard title={`${batches.length} lot(s)`} description="Le lot est validé par un second profil habilité, sauf si la validation automatique est activée.">
        {batches.length === 0 ? (
          <ComptaEmpty icon={CalendarDays} title="Aucun lot de paie" description="Créez un lot pour le mois souhaité." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-muted/40">
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5 font-semibold">Période</th>
                  <th className="px-3 py-2.5 font-semibold">Devise</th>
                  <th className="px-3 py-2.5 font-semibold">Écriture</th>
                  <th className="px-3 py-2.5 font-semibold">Collaborateurs</th>
                  <th className="px-3 py-2.5 font-semibold">Total</th>
                  <th className="px-3 py-2.5 font-semibold">Statut</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((batch) => (
                  <tr key={batch.id} className="border-t border-border/70">
                    <td className="px-3 py-2.5 font-semibold">{batch.period}</td>
                    <td className="px-3 py-2.5">{batch.currency}</td>
                    <td className="px-3 py-2.5 font-mono text-xs">{batch.entryId ? <Link href={`/compta/ecritures/${batch.entryId}`} className="text-primary hover:underline">{batch.entryNumber ?? batch.entryId.slice(0, 8)}</Link> : '—'}</td>
                    <td className="px-3 py-2.5">{batch.lineCount}</td>
                    <td className="px-3 py-2.5 tabular-nums">{formatMinorUnits(batch.totalMinor, batch.currency)}</td>
                    <td className="px-3 py-2.5"><ComptaBadge tone={statusTone(batch.status)}>{statusLabel(batch.status)}</ComptaBadge></td>
                    <td className="px-3 py-2.5 text-right">{batch.status === 'draft' && capabilities.comptaValidate ? <ComptaBatchValidateButton batchId={batch.id} /> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ComptaCard>
    </ComptaShell>
  );
}
