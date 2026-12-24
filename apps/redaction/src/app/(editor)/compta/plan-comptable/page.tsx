import { Calculator, Info } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaCard } from '@/components/redaction/compta/compta-ui';
import { ComptaAccountsManager } from '@/components/redaction/compta/compta-accounts-manager';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listAccounts, listAccountsByClass } from '@/lib/redaction/compta/accounts';
import { classLabel } from '@/lib/redaction/compta/display';

export const dynamic = 'force-dynamic';

export default async function ComptaAccountsPage() {
  const { entity, capabilities } = await getComptaContext();
  const [accounts, groups] = await Promise.all([listAccounts(entity.id), listAccountsByClass(entity.id)]);
  const active = accounts.filter((account) => account.isActive).length;

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Plan comptable"
      eyebrow="Référentiel"
      description={`${accounts.length} comptes, dont ${active} actifs. Le plan de départ est une proposition dérivée des classes OHADA, à valider par un expert-comptable RDC.`}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {groups.map(({ class: classValue, accounts: list }) => (
          <div key={classValue} className="rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Classe {classValue}</p>
            <p className="mt-0.5 text-sm font-semibold text-foreground">{classLabel(classValue)}</p>
            <p className="mt-1 text-xs text-muted-foreground">{list.length} compte(s)</p>
          </div>
        ))}
      </div>

      <ComptaCard title="Comptes de l’entité" description="La modification d’un compte n’affecte pas les écritures déjà validées.">
        <ComptaAccountsManager accounts={accounts} canEdit={capabilities.comptaSettings} />
      </ComptaCard>

      <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Les numéros proposés (101, 241, 471, 521…) sont indicatifs et doivent être confirmés par le référentiel comptable
          effectivement retenu par l’entreprise. Aucun compte n’est supprimé : il est désactivé pour conserver l’historique.
          <span className="ml-1 inline-flex items-center gap-1"><Calculator className="h-3 w-3" />Classe 8 : résultats et écarts de conversion.</span>
        </span>
      </div>
    </ComptaShell>
  );
}
