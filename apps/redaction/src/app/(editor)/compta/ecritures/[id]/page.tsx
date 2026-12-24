import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, CalendarDays, Hash, Landmark, LockKeyhole, User } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard } from '@/components/redaction/compta/compta-ui';
import { ComptaEntryActions } from '@/components/redaction/compta/compta-entry-actions';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { getEntry } from '@/lib/redaction/compta/entries';
import { formatComptaDate, formatMinorUnits, statusLabel, statusTone } from '@/lib/redaction/compta/display';
import { isUuid } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export default async function ComptaEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { entity, capabilities } = await getComptaContext();
  if (!capabilities.comptaRead) redirect('/compta/ecritures');

  const detail = await getEntry(entity.id, id);
  if (!detail) notFound();
  const { entry, lines } = detail;
  const totalDebit = lines.reduce((total, line) => total + BigInt(line.debitMinor), BigInt(0));
  const totalCredit = lines.reduce((total, line) => total + BigInt(line.creditMinor), BigInt(0));

  return (
    <ComptaShell
      capabilities={capabilities}
      title={`Écriture ${entry.entryNumber}`}
      eyebrow={entry.journalLabel}
      description={`Devise ${entry.currency} · ${statusLabel(entry.status)} · ${entry.sourceType === 'manual' ? 'saisie manuelle' : entry.sourceType}`}
      actions={
        <Link href={`/compta/journal/${entry.journalId}`} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          Journal {entry.journalCode}
        </Link>
      }
    >
      <div className="grid gap-5 xl:grid-cols-[1.5fr_0.8fr]">
        <div className="space-y-5">
          <ComptaCard title="Pièce comptable" description={entry.description}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 text-sm">
                <p className="flex items-center gap-2 text-muted-foreground"><CalendarDays className="h-3.5 w-3.5" /> Date <span className="ml-auto font-semibold text-foreground">{formatComptaDate(entry.entryDate)}</span></p>
                <p className="flex items-center gap-2 text-muted-foreground"><Hash className="h-3.5 w-3.5" /> Référence <span className="ml-auto font-semibold text-foreground">{entry.reference ?? '—'}</span></p>
                <p className="flex items-center gap-2 text-muted-foreground"><Landmark className="h-3.5 w-3.5" /> Devise <span className="ml-auto font-semibold text-foreground">{entry.currency}</span></p>
              </div>
              <div className="space-y-2 text-sm">
                <p className="flex items-center gap-2 text-muted-foreground"><User className="h-3.5 w-3.5" /> Créée par <span className="ml-auto max-w-[180px] truncate font-semibold text-foreground">{entry.createdBy}</span></p>
                <p className="flex items-center gap-2 text-muted-foreground"><LockKeyhole className="h-3.5 w-3.5" /> Validée par <span className="ml-auto max-w-[180px] truncate font-semibold text-foreground">{entry.postedBy ?? '—'}</span></p>
                <p className="flex items-center gap-2 text-muted-foreground">Version <span className="ml-auto font-semibold text-foreground">{entry.version}</span></p>
              </div>
            </div>
            {entry.reversalOf ? (
              <p className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                Écriture de contre-passation de <Link className="font-semibold underline" href={`/compta/ecritures/${entry.reversalOf}`}>l’écriture d’origine</Link>.
              </p>
            ) : null}
            {entry.reversedBy ? (
              <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Contre-passée par <Link className="font-semibold underline" href={`/compta/ecritures/${entry.reversedBy}`}>une écriture inverse</Link>.
              </p>
            ) : null}
          </ComptaCard>

          <ComptaCard title="Lignes" description="Chaque ligne porte un débit ou un crédit, jamais les deux.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="pb-2 pr-3 font-semibold">#</th>
                    <th className="pb-2 pr-3 font-semibold">Compte</th>
                    <th className="pb-2 pr-3 font-semibold">Libellé</th>
                    <th className="pb-2 pr-3 text-right font-semibold">Débit</th>
                    <th className="pb-2 text-right font-semibold">Crédit</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr key={line.id} className="border-b border-border/60 last:border-0">
                      <td className="py-2.5 pr-3 text-xs text-muted-foreground">{line.lineNo}</td>
                      <td className="py-2.5 pr-3">
                        <span className="block font-mono text-xs text-foreground">{line.accountCode}</span>
                        <span className="block text-xs text-muted-foreground">{line.accountLabel}</span>
                      </td>
                      <td className="max-w-[260px] truncate py-2.5 pr-3">{line.label ?? '—'}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{BigInt(line.debitMinor) > BigInt(0) ? formatMinorUnits(line.debitMinor, entry.currency) : '—'}</td>
                      <td className="py-2.5 text-right tabular-nums">{BigInt(line.creditMinor) > BigInt(0) ? formatMinorUnits(line.creditMinor, entry.currency) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border text-sm font-semibold">
                    <td colSpan={3} className="py-3 pr-3 text-right text-muted-foreground">Totaux</td>
                    <td className="py-3 pr-3 text-right tabular-nums">{formatMinorUnits(totalDebit, entry.currency)}</td>
                    <td className="py-3 text-right tabular-nums">{formatMinorUnits(totalCredit, entry.currency)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="mt-3 flex justify-end">
              <ComptaBadge tone={totalDebit === totalCredit && totalDebit > BigInt(0) ? 'success' : 'danger'}>
                {totalDebit === totalCredit && totalDebit > BigInt(0) ? 'Écriture équilibrée' : 'Écriture non équilibrée'}
              </ComptaBadge>
            </div>
          </ComptaCard>
        </div>

        <div className="space-y-5">
          <ComptaCard title="Contrôle" description="Les actions dépendent de vos droits comptables.">
            <div className="mb-4 flex items-center justify-between gap-2">
              <span className="text-sm text-muted-foreground">Statut</span>
              <ComptaBadge tone={statusTone(entry.status)}>{statusLabel(entry.status)}</ComptaBadge>
            </div>
            <ComptaEntryActions
              entryId={entry.id}
              entryNumber={entry.entryNumber}
              status={entry.status}
              canValidate={capabilities.comptaValidate}
              canReverse={capabilities.comptaReverse}
              canDelete={capabilities.comptaWrite}
            />
          </ComptaCard>

          <ComptaCard title="Traçabilité" description="Les événements sont append-only dans le journal d’audit.">
            <dl className="space-y-3 text-xs">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Créée le</dt><dd className="text-right font-semibold">{formatComptaDate(entry.createdAt)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Validée le</dt><dd className="text-right font-semibold">{entry.postedAt ? formatComptaDate(entry.postedAt) : '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Source</dt><dd className="text-right font-semibold">{entry.sourceType}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Version source</dt><dd className="text-right font-semibold">{entry.sourceVersion}</dd></div>
            </dl>
            {capabilities.comptaAudit ? (
              <Link href="/compta/audit" className="mt-4 inline-block text-xs font-semibold text-primary hover:underline">Ouvrir le journal d’audit</Link>
            ) : null}
          </ComptaCard>
        </div>
      </div>
    </ComptaShell>
  );
}
