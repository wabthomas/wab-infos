import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, Info } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaCard } from '@/components/redaction/compta/compta-ui';
import { ComptaEntryForm } from '@/components/redaction/compta/compta-entry-form';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listAccounts } from '@/lib/redaction/compta/accounts';
import { listJournals } from '@/lib/redaction/compta/journals';
import { kinshasaToday } from '@/lib/redaction/compta/validation';
import { isComptaCurrency } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

export default async function NewComptaEntryPage() {
  const { entity, fiscalYear, periods, flags, capabilities } = await getComptaContext();
  if (!capabilities.comptaWrite) redirect('/compta/ecritures');

  const [accounts, journals] = await Promise.all([listAccounts(entity.id), listJournals(entity.id)]);
  const currencies = flags.authorizedCurrencies.filter(isComptaCurrency);
  const defaultCurrency = currencies.includes(entity.functionalCurrency) ? entity.functionalCurrency : currencies[0];
  const today = kinshasaToday();
  const period = periods.find((item) => item.year === Number(today.slice(0, 4)) && item.month === Number(today.slice(5, 7)));

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Nouvelle écriture"
      eyebrow="Saisie manuelle"
      description={`Exercice ${fiscalYear.code} · ${entity.name}. Le brouillon pourra être contrôlé puis validé par un second profil habilité.`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/compta/ecritures" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          Retour aux écritures
        </Link>
      </div>

      <ComptaCard title="Informations de l’écriture" description="Tous les montants sont saisis en unités monétaires (ex. 1 250,00).">
        <ComptaEntryForm accounts={accounts} journals={journals} currencies={currencies} defaultCurrency={defaultCurrency} defaultDate={today} />
      </ComptaCard>

      <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs leading-relaxed text-sky-900">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          {period?.status === 'open'
            ? `Période ${period.year}-${String(period.month).padStart(2, '0')} ouverte.`
            : 'Aucune période ouverte à la date du jour : la validation sera refusée tant que la période n’est pas ouverte.'}{' '}
          La validation exige une écriture équilibrée et l’absence de conflit d’intérêt (l’auteur ne valide pas son propre brouillon).
        </span>
      </div>
    </ComptaShell>
  );
}
