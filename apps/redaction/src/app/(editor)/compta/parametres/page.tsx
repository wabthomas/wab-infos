import { redirect } from 'next/navigation';
import { Info, Settings, ShieldCheck } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaCard } from '@/components/redaction/compta/compta-ui';
import { ComptaSettingsManager } from '@/components/redaction/compta/compta-settings-manager';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listFiscalYears, listRoleGrants } from '@/lib/redaction/compta/settings';
import { listAccountMappings, listAccounts } from '@/lib/redaction/compta/accounts';
import { ComptaAccountMappings } from '@/components/redaction/compta/compta-account-mappings';
import { COMPTA_CURRENCY_LABEL } from '@/lib/redaction/compta/display';

export const dynamic = 'force-dynamic';

const ROLES = [
  { value: 'compta_manager', label: 'Gestionnaire comptable (saisie, validation, clôture)' },
  { value: 'compta_viewer', label: 'Lecteur comptable (lecture et export)' },
  { value: 'compta_auditor', label: 'Auditeur (lecture, audit, export)' },
  { value: 'compta_admin', label: 'Administrateur comptable (paramètres et rôles)' },
];

export default async function ComptaSettingsPage() {
  const { entity, flags, capabilities } = await getComptaContext();
  if (!capabilities.comptaSettings) redirect('/compta');
  const [grants, fiscalYears, mappings, accounts] = await Promise.all([
    listRoleGrants(entity.id),
    listFiscalYears(entity.id),
    listAccountMappings(entity.id),
    listAccounts(entity.id),
  ]);

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Paramètres comptables"
      eyebrow="Administration"
      description="Entité, rôles et interrupteurs du module. Les changements sont journalisés."
    >
      <ComptaCard title="Module et devise" description="Le module reste désactivé tant que l’interrupteur global n’est pas activé.">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-background p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Module comptable</p>
            <p className="mt-1 text-sm font-semibold">{flags.comptaEnabled ? 'Activé' : 'Désactivé'}</p>
          </div>
          <div className="rounded-lg border border-border bg-background p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Devise fonctionnelle</p>
            <p className="mt-1 text-sm font-semibold">{COMPTA_CURRENCY_LABEL[entity.functionalCurrency] ?? entity.functionalCurrency}</p>
          </div>
          <div className="rounded-lg border border-border bg-background p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Devises autorisées</p>
            <p className="mt-1 text-sm font-semibold">{flags.authorizedCurrencies.join(' · ')}</p>
          </div>
          <div className="rounded-lg border border-border bg-background p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Intégration RH</p>
            <p className="mt-1 text-sm font-semibold">{flags.payrollEnabled ? 'Activée' : 'Désactivée (phase 2)'}</p>
          </div>
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">
          Les interrupteurs de modules optionnels (stocks, prêts, budgets, notes de frais) restent désactivés jusqu’à activation explicite.
        </p>
      </ComptaCard>

      <ComptaCard title="Entité et habilitations" description="Les identifiants légaux sont laissés à compléter : ils ne sont pas inventés.">
        <ComptaSettingsManager entity={entity} grants={grants} roles={ROLES} fiscalYears={fiscalYears} />
      </ComptaCard>

      <ComptaCard title="Correspondances RH / comptabilité" description="Ces comptes servent aux lots de paie, retraits, ajustements et reprises de soldes. Les valeurs amorcées sont des propositions à valider.">
        <ComptaAccountMappings mappings={mappings.map((mapping) => ({ purpose: mapping.purpose, accountId: mapping.accountId }))} accounts={accounts} />
      </ComptaCard>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Les super-admins Redaction bénéficient de tous les droits comptables. Les rôles ci-dessus s’appliquent aux autres comptes.</span>
        </div>
        <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>La devise fonctionnelle ne peut pas être changée après les premières écritures. Une nouvelle entité/exercice serait nécessaire.</span>
        </div>
      </div>

      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Settings className="h-3 w-3" />
        Paramètres techniques : REDACTION_COMPTA_ENABLED, REDACTION_COMPTA_ROLES_ENABLED, REDACTION_COMPTA_ALLOWED_ORIGINS.
      </p>
    </ComptaShell>
  );
}
