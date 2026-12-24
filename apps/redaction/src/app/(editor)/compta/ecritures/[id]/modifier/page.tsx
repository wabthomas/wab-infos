import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaCard } from '@/components/redaction/compta/compta-ui';
import { ComptaEntryForm } from '@/components/redaction/compta/compta-entry-form';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { getEntry } from '@/lib/redaction/compta/entries';
import { listAccounts } from '@/lib/redaction/compta/accounts';
import { listJournals } from '@/lib/redaction/compta/journals';
import { isUuid } from '@/lib/redaction/compta/validation';
import { isComptaCurrency } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export default async function EditComptaEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { entity, fiscalYear, flags, capabilities } = await getComptaContext();
  if (!capabilities.comptaWrite) redirect('/compta/ecritures');

  const detail = await getEntry(entity.id, id);
  if (!detail) notFound();
  if (detail.entry.status !== 'draft') redirect(`/compta/ecritures/${id}`);

  const [accounts, journals] = await Promise.all([listAccounts(entity.id), listJournals(entity.id)]);
  const currencies = flags.authorizedCurrencies.filter(isComptaCurrency);
  const defaultCurrency = currencies.includes(entity.functionalCurrency) ? entity.functionalCurrency : currencies[0];

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Modifier le brouillon"
      eyebrow={`Écriture ${detail.entry.entryNumber}`}
      description={`Exercice ${fiscalYear.code}. Seul un brouillon peut être modifié ; la validation rend l’écriture définitive.`}
    >
      <Link href={`/compta/ecritures/${id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" />
        Retour à l’écriture
      </Link>
      <ComptaCard title="Brouillon" description="Les lignes sont remplacées intégralement lors de l’enregistrement.">
        <ComptaEntryForm
          accounts={accounts}
          journals={journals}
          currencies={currencies}
          defaultCurrency={defaultCurrency}
          defaultDate={detail.entry.entryDate}
          entryId={id}
          initial={{
            entryDate: detail.entry.entryDate,
            journalId: detail.entry.journalId,
            currency: detail.entry.currency,
            description: detail.entry.description,
            reference: detail.entry.reference,
            lines: detail.lines.map((line) => ({
              accountId: line.accountId,
              label: line.label,
              debitMinor: line.debitMinor,
              creditMinor: line.creditMinor,
            })),
          }}
        />
      </ComptaCard>
    </ComptaShell>
  );
}
