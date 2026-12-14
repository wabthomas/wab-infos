'use client';

/**
 * Accueil Gestion RH (révision 4, D) : même construction que l’accueil collaborateur —
 * bandeau en dégradé de la charte, carte d’accueil superposée (salutation + rôle), compteurs « À traiter »
 * cliquables, actions principales, soldes masquables, actions rapides en grille d’icônes, retraits en cartes.
 * Données et droits inchangés ; un solde absent reste « Non établi » (jamais 0).
 */
import Link from 'next/link';
import { useContext, useState } from 'react';
import {
  ArrowDownUp, ArrowRight, CalendarDays, ChevronRight, ClipboardList, Eye, EyeOff, FileLock2, FileSpreadsheet, MessageSquare,
  Settings, ShieldCheck, TrendingUp, UserCheck, UsersRound, WalletCards,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { RhGreeting } from '@/components/redaction/rh/rh-greeting';
import { ManagementNotificationsContext, SharedManagementBell } from '@/components/redaction/rh/management-bell';
import { RhQuickActionTile } from '@/components/redaction/rh/rh-quick-action-tile';
import { RH_GRADIENT_HERO } from '@/lib/redaction/rh/brand';
import { formatMinorUnits, type RhCurrency } from '@/lib/redaction/rh/money';
import type { RhCapabilities } from '@/lib/redaction/rh/permissions';

const STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  approved: 'Approuvée',
  paid: 'Payée',
  rejected: 'Refusée',
  cancelled: 'Annulée',
};

function shortRef(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}

export interface RhDashboardProps {
  /** Prénom pour la salutation (fiche RH, sinon identifiant du compte). */
  firstName?: string | null;
  /** Badge de rôle (Administrateur, Gestionnaire RH…). */
  roleBadge: string;
  collaborators: number;
  /** null : lecture impossible (affiché « — », jamais 0). */
  absencesPending: number | null;
  submissionsPending: number | null;
  withdrawalsPending: number | null;
  disputesOpen: number;
  balances: Array<{ currency: RhCurrency; available: string | null }>;
  pendingWithdrawals: Array<{ id: string; collaborator: string; amountMinor: string; currency: RhCurrency; status: string }>;
  capabilities: RhCapabilities;
  youtubeEnabled: boolean;
}

/**
 * Compteurs « À traiter » : les mêmes 4 indicateurs que l’ancien tableau de bord (aucun droit ajouté ou retiré),
 * chacun cliquable vers son écran. Fonction pure (testée).
 */
/** Compteurs « À traiter » : chaque lien ouvre l’écran sur son onglet « À traiter » (par défaut sur mobile). */
export function adminCounters(props: Pick<RhDashboardProps, 'collaborators' | 'absencesPending' | 'withdrawalsPending' | 'disputesOpen'>): Array<{ label: string; value: number | null; href: string; alert: boolean }> {
  return [
    { label: 'Absences', value: props.absencesPending, href: '/rh/conges', alert: true },
    { label: 'Retraits', value: props.withdrawalsPending, href: '/rh/retraits', alert: true },
    { label: 'Contestations', value: props.disputesOpen, href: '/rh/contestations', alert: true },
    { label: 'Collaborateurs', value: props.collaborators, href: '/rh/equipe', alert: false },
  ];
}

export function RhDashboard(props: RhDashboardProps) {
  const { firstName, roleBadge, balances, pendingWithdrawals, withdrawalsPending, absencesPending, submissionsPending, disputesOpen, capabilities, youtubeEnabled } = props;
  const [showBalances, setShowBalances] = useState(true);
  const counters = adminCounters(props);
  const managementState = useContext(ManagementNotificationsContext);
  const unreadMgmt = {
    prestation: 0,
    absence: 0,
    retrait: 0,
    contestation: 0,
    cv: 0,
  };
  for (const item of managementState?.items ?? []) {
    if (!item.readAt && item.type in unreadMgmt) {
      unreadMgmt[item.type] += 1;
    }
  }

  const quickLinks = [
    capabilities.hrManage ? { href: '/rh/equipe', label: 'Équipe', icon: UsersRound, badge: unreadMgmt.cv } : null,
    capabilities.hrManage ? { href: '/rh/prestations', label: 'Prestations', icon: ClipboardList, badge: Math.max(submissionsPending ?? 0, unreadMgmt.prestation) } : null,
    capabilities.hrManage ? { href: '/rh/presence', label: 'Présence', icon: UserCheck, badge: 0 } : null,
    capabilities.hrManage ? { href: '/rh/conges', label: 'Congés', icon: CalendarDays, badge: Math.max(absencesPending ?? 0, unreadMgmt.absence) } : null,
    capabilities.hrManage && youtubeEnabled ? { href: '/rh/prestations#performances-youtube', label: 'YouTube', icon: TrendingUp, badge: 0 } : null,
    capabilities.financeManage ? { href: '/rh/retraits', label: 'Retraits', icon: ArrowDownUp, badge: Math.max(withdrawalsPending ?? 0, unreadMgmt.retrait) } : null,
    capabilities.financeRead ? { href: '/rh/mouvements', label: 'Mouvements', icon: FileSpreadsheet, badge: 0 } : null,
    capabilities.financeManage ? { href: '/rh/remunerations', label: 'Rémunérations', icon: WalletCards, badge: 0 } : null,
    capabilities.accessManage ? { href: '/rh/documents', label: 'Documents', icon: FileLock2, badge: 0 } : null,
    capabilities.accessManage ? { href: '/rh/contestations', label: 'Contestations', icon: MessageSquare, badge: Math.max(disputesOpen ?? 0, unreadMgmt.contestation) } : null,
    capabilities.hrManage ? { href: '/rh/rapports', label: 'Rapports', icon: FileSpreadsheet, badge: 0 } : null,
    capabilities.accessManage ? { href: '/rh/parametres', label: 'Paramètres', icon: Settings, badge: 0 } : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  const primary = [
    capabilities.hrManage ? { href: '/rh/presence', label: 'Valider les présences', icon: UserCheck } : null,
    capabilities.financeManage ? { href: '/rh/retraits', label: 'Traiter les retraits', icon: ArrowDownUp } : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <div className="space-y-5 rounded-3xl bg-muted/40 p-2 sm:p-4">
      <div className={`relative overflow-hidden rounded-b-[2rem] rounded-t-2xl ${RH_GRADIENT_HERO} px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-20 text-white shadow-lg`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/80">WAB Infos · Gestion RH</p>
            <p className="mt-1 text-sm font-semibold text-white/90">Tableau de bord de l’équipe</p>
          </div>
          <div className="flex items-center gap-1.5 lg:hidden">
            <ThemeToggle tone="inverse" className="h-10 w-10 rounded-full" />
            <SharedManagementBell tone="inverse" />
          </div>
        </div>
      </div>

      <section className="relative z-10 -mt-14 mx-1 rounded-2xl border border-border/80 bg-card p-4 shadow-md sm:mx-2 sm:p-5">
        <div className="min-w-0">
          <RhGreeting firstName={firstName} className="truncate font-display text-2xl font-bold tracking-tight" />
          <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />{roleBadge}
          </p>
        </div>

        <div className="mt-4 border-y border-border/70">
          <p className="pt-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">À traiter</p>
          <div className="grid grid-cols-4 divide-x divide-border/70 text-center">
            {counters.map((item) => (
              <Link key={item.href} href={item.href} className="px-1 py-3">
                <p className={`font-display text-xl font-bold tabular-nums ${item.value !== null && item.value > 0 && item.alert ? 'text-primary' : 'text-foreground'}`} title={item.value === null ? 'Non disponible' : undefined}>{item.value ?? '—'}</p>
                <p className="mt-0.5 truncate text-[11px] font-semibold text-muted-foreground">{item.label}</p>
              </Link>
            ))}
          </div>
        </div>

        {primary.length > 0 && <div className={`mt-4 grid gap-2.5 sm:gap-3 ${primary.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {primary.map(({ href, label, icon: Icon }, index) => (
            <Link key={href} href={href} className={index === 0
              ? 'inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-xs font-bold text-primary-foreground shadow-sm shadow-primary/30 transition hover:bg-primary/90 sm:text-sm'
              : 'inline-flex items-center justify-center gap-2 rounded-xl border-2 border-primary bg-primary/10 px-3 py-2.5 text-xs font-bold text-primary transition hover:bg-primary/15 sm:text-sm'}>
              <Icon className="h-4 w-4" /> {label}
            </Link>
          ))}
        </div>}
      </section>

      <section className="rounded-2xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-primary"><WalletCards className="h-4 w-4" /> Soldes disponibles</h2>
          <button type="button" onClick={() => setShowBalances((value) => !value)} aria-pressed={!showBalances} aria-label={showBalances ? 'Masquer les soldes' : 'Afficher les soldes'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
            {showBalances ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}<span className="hidden sm:inline">{showBalances ? 'Masquer' : 'Afficher'}</span>
          </button>
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          {balances.length === 0
            ? <p className="col-span-2 rounded-xl border border-dashed border-border p-3 text-sm text-muted-foreground">Aucun solde initial établi.</p>
            : balances.map((balance) => (
              <div key={balance.currency} className="rounded-xl border border-border bg-muted/20 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-primary">{balance.currency}</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums sm:text-xl">
                  {balance.available === null ? 'Non établi' : showBalances ? formatMinorUnits(BigInt(balance.available), balance.currency) : '••••••'}
                </p>
              </div>
            ))}
        </div>
        {capabilities.financeManage && <Link href="/rh/retraits" className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline">
          Gérer les soldes et les retraits <ArrowRight className="h-3.5 w-3.5" />
        </Link>}
      </section>

      {quickLinks.length > 0 && <section className="px-1">
        <h2 className="mb-3 text-sm font-bold">Actions rapides</h2>
        <div className="grid grid-cols-4 gap-2 sm:gap-3 lg:grid-cols-6">
          {quickLinks.map((item) => (
            <RhQuickActionTile key={item.href} href={item.href} label={item.label} icon={item.icon} badge={item.badge} />
          ))}
        </div>
      </section>}

      <section className="rounded-2xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-bold">Retraits à traiter
            <span className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-400">{withdrawalsPending ?? '—'}</span>
          </h2>
          <Link href="/rh/retraits" className="text-xs font-semibold text-primary hover:underline">Tout afficher</Link>
        </div>
        <div className="mt-3 space-y-2">
          {pendingWithdrawals.length === 0
            ? <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">Aucune demande en attente.</p>
            : pendingWithdrawals.slice(0, 5).map((withdrawal) => (
              <Link key={withdrawal.id} href="/rh/retraits" className="flex items-center gap-3 rounded-xl border border-border/70 bg-muted/30 px-3 py-2.5 transition-colors hover:border-primary/30">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><ArrowDownUp className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{withdrawal.collaborator}</span>
                  <span className="block text-[11px] text-muted-foreground">Retrait {shortRef(withdrawal.id)} · {STATUS_LABELS[withdrawal.status] ?? withdrawal.status}</span>
                </span>
                <span className="shrink-0 text-sm font-bold tabular-nums">{showBalances ? formatMinorUnits(BigInt(withdrawal.amountMinor), withdrawal.currency) : '••••'}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
        </div>
      </section>
    </div>
  );
}
