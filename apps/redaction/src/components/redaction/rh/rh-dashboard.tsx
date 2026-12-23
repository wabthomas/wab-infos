'use client';

/**
 * Accueil Gestion RH :
 * - Mobile (< lg) : ergonomie application mobile avec bandeau dégradé, tuiles rapides et cartes empilées.
 * - Desktop (>= lg) : cockpit de pilotage large (KPI en rangée, file des retraits en 8 cols, trésorerie & raccourcis en 4 cols), sans dupliquer la sidebar gauche.
 * Données et droits inchangés ; un solde absent reste « Non établi » (jamais 0).
 */
import Link from 'next/link';
import { useContext, useState } from 'react';
import {
  ArrowDownUp, ArrowRight, ArrowUpRight, CalendarDays, ChevronRight, ClipboardList, Eye, EyeOff, FileLock2, FileSpreadsheet,
  MessageSquare, Settings, ShieldCheck, TrendingUp, UserCheck, UsersRound, WalletCards,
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

const STATUS_BADGE_CLASSES: Record<string, string> = {
  pending: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  approved: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  paid: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  rejected: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
  cancelled: 'bg-muted text-muted-foreground',
};

function shortRef(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]!.charAt(0)}${parts[parts.length - 1]!.charAt(0)}`.toUpperCase();
}

function formatBalanceValue(available: string | null, currency: RhCurrency, visible: boolean): string {
  if (available === null) return 'Non établi';
  return visible ? formatMinorUnits(BigInt(available), currency) : '••••••';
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
 * Compteurs « À traiter » : chacun cliquable vers son écran sur son onglet « À traiter ».
 */
export function adminCounters(props: Pick<RhDashboardProps, 'collaborators' | 'absencesPending' | 'withdrawalsPending' | 'disputesOpen'>): Array<{ label: string; value: number | null; href: string; alert: boolean }> {
  return [
    { label: 'Absences', value: props.absencesPending, href: '/rh/conges', alert: true },
    { label: 'Retraits', value: props.withdrawalsPending, href: '/rh/retraits', alert: true },
    { label: 'Contestations', value: props.disputesOpen, href: '/rh/contestations', alert: true },
    { label: 'Collaborateurs', value: props.collaborators, href: '/rh/equipe', alert: false },
  ];
}

export function RhDashboard(props: RhDashboardProps) {
  const { firstName, roleBadge, balances, pendingWithdrawals, withdrawalsPending, absencesPending, submissionsPending, disputesOpen, collaborators, capabilities, youtubeEnabled } = props;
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

  const totalActionable =
    (submissionsPending ?? 0) +
    (absencesPending ?? 0) +
    (withdrawalsPending ?? 0) +
    disputesOpen;

  const desktopKpis = [
    capabilities.hrManage
      ? {
          href: '/rh/prestations',
          label: 'Prestations à valider',
          sublabel: 'Déclarations d’activité',
          value: submissionsPending,
          icon: ClipboardList,
          alert: true,
        }
      : null,
    capabilities.hrManage
      ? {
          href: '/rh/conges',
          label: 'Congés & absences',
          sublabel: 'Demandes en attente',
          value: absencesPending,
          icon: CalendarDays,
          alert: true,
        }
      : null,
    capabilities.financeRead || capabilities.financeManage
      ? {
          href: '/rh/retraits',
          label: 'Retraits à traiter',
          sublabel: 'Mobile Money & caisse',
          value: withdrawalsPending,
          icon: ArrowDownUp,
          alert: true,
        }
      : null,
    capabilities.accessManage
      ? {
          href: '/rh/contestations',
          label: 'Contestations ouvertes',
          sublabel: 'Dossiers à résoudre',
          value: disputesOpen,
          icon: MessageSquare,
          alert: true,
        }
      : null,
    {
      href: '/rh/equipe',
      label: 'Collaborateurs actifs',
      sublabel: unreadMgmt.cv > 0 ? `${unreadMgmt.cv} CV à consulter` : 'Fiches & contrats',
      value: collaborators,
      icon: UsersRound,
      alert: false,
    },
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  const desktopShortcuts = [
    capabilities.financeManage ? { href: '/rh/remunerations', label: 'Rémunérations & paie', icon: WalletCards, note: 'Barèmes et montants dus' } : null,
    capabilities.hrManage ? { href: '/rh/rapports', label: 'Rapports mensuels', icon: FileSpreadsheet, note: 'Clôture et validations du mois' } : null,
    capabilities.accessManage ? { href: '/rh/documents', label: 'Documents & attestations', icon: FileLock2, note: 'Pièces officielles signées' } : null,
    capabilities.hrManage && youtubeEnabled ? { href: '/rh/prestations#performances-youtube', label: 'Performances YouTube', icon: TrendingUp, note: 'Suivi des objectifs vidéo' } : null,
    capabilities.accessManage ? { href: '/rh/parametres', label: 'Paramètres RH & Mobile Money', icon: Settings, note: 'Passerelles, taux et accès' } : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <>
      {/* Vue Mobile / Tablette : conservée à l’identique pour l’ergonomie APK */}
      <div className="space-y-5 rounded-3xl bg-muted/40 p-2 sm:p-4 lg:hidden">
        <div className={`relative overflow-hidden rounded-b-[2rem] rounded-t-2xl ${RH_GRADIENT_HERO} px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-20 text-white shadow-lg`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/80">WAB Infos · Gestion RH</p>
              <p className="mt-1 text-sm font-semibold text-white/90">Tableau de bord de l’équipe</p>
            </div>
            <div className="flex items-center gap-1.5">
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
                    {formatBalanceValue(balance.available, balance.currency, showBalances)}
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
          <div className="grid grid-cols-4 gap-2 sm:gap-3">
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

      {/* Vue Desktop (>= lg) : cockpit exécutif sobre, multi-colonnes et sans encombrement */}
      <div className="hidden space-y-6 lg:block">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/80 bg-card px-6 py-5 shadow-sm">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <RhGreeting firstName={firstName} className="font-display text-2xl font-bold tracking-tight text-foreground" />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {roleBadge}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {totalActionable > 0
                ? `${totalActionable} élément${totalActionable > 1 ? 's' : ''} en attente de validation · ${collaborators} collaborateur${collaborators > 1 ? 's' : ''} actif${collaborators > 1 ? 's' : ''}`
                : `Aucune validation urgente en attente · ${collaborators} collaborateur${collaborators > 1 ? 's' : ''} actif${collaborators > 1 ? 's' : ''}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowBalances((value) => !value)}
              aria-pressed={!showBalances}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              {showBalances ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showBalances ? 'Masquer les soldes' : 'Afficher les soldes'}
            </button>

            {primary.map(({ href, label, icon: Icon }, index) => (
              <Link
                key={href}
                href={href}
                className={
                  index === primary.length - 1
                    ? 'inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90'
                    : 'inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:bg-muted'
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            ))}
          </div>
        </header>

        <section
          aria-label="Indicateurs RH"
          className="grid gap-4 lg:grid-cols-3 xl:grid-cols-5"
        >
          {desktopKpis.map((item) => {
            const Icon = item.icon;
            const hasAlert = item.alert && item.value !== null && item.value > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-2xl border border-border/80 bg-card p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={
                      hasAlert
                        ? 'grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary'
                        : 'grid h-9 w-9 place-items-center rounded-xl bg-muted text-muted-foreground group-hover:text-foreground'
                    }
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
                </div>
                <p
                  className={`mt-3 font-display text-3xl font-bold tabular-nums tracking-tight ${
                    hasAlert ? 'text-primary' : 'text-foreground'
                  }`}
                >
                  {item.value ?? '—'}
                </p>
                <p className="mt-1 text-sm font-semibold text-foreground">{item.label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{item.sublabel}</p>
              </Link>
            );
          })}
        </section>

        <div className="grid grid-cols-12 items-start gap-5">
          {/* Colonne principale : retraits + file des validations */}
          <div className="col-span-7 space-y-5 xl:col-span-8">
            <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
              <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-base font-bold text-foreground">Retraits à traiter</h2>
                  <span
                    className={
                      (withdrawalsPending ?? 0) > 0
                        ? 'rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:text-rose-400'
                        : 'rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground'
                    }
                  >
                    {withdrawalsPending ?? '—'}
                  </span>
                </div>
                <Link
                  href="/rh/retraits"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  Ouvrir la file complète <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {pendingWithdrawals.length === 0 ? (
                <div className="flex items-center justify-between gap-4 px-5 py-8">
                  <div>
                    <p className="text-sm font-medium text-foreground">Aucune demande en attente</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Les nouveaux retraits Mobile Money apparaîtront ici dès soumission.
                    </p>
                  </div>
                  <Link
                    href="/rh/mouvements"
                    className="shrink-0 rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    Voir les mouvements
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-border/60">
                  {pendingWithdrawals.slice(0, 6).map((withdrawal) => (
                    <Link
                      key={withdrawal.id}
                      href="/rh/retraits"
                      className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/40"
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                        {initials(withdrawal.collaborator)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {withdrawal.collaborator}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Demande {shortRef(withdrawal.id)}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGE_CLASSES[withdrawal.status] ?? 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {STATUS_LABELS[withdrawal.status] ?? withdrawal.status}
                      </span>
                      <span className="min-w-[110px] text-right text-sm font-bold tabular-nums text-foreground">
                        {showBalances
                          ? formatMinorUnits(BigInt(withdrawal.amountMinor), withdrawal.currency)
                          : '••••••'}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
              <div className="border-b border-border/70 px-5 py-3.5">
                <h2 className="text-sm font-bold text-foreground">Pôle validations &amp; suivi équipe</h2>
              </div>
              <div className="grid divide-y divide-border/60 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                <Link
                  href="/rh/presence"
                  className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-muted/40"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-muted text-foreground">
                      <UserCheck className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Feuilles de présence</p>
                      <p className="text-xs text-muted-foreground">Pointage journalier &amp; retards</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </Link>

                <Link
                  href="/rh/equipe"
                  className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-muted/40"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-muted text-foreground">
                      <UsersRound className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Dossiers &amp; contrats</p>
                      <p className="text-xs text-muted-foreground">
                        {unreadMgmt.cv > 0
                          ? `${unreadMgmt.cv} mise à jour CV à revoir`
                          : 'Équipe, CV et cartes de service'}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </Link>
              </div>
            </section>
          </div>

          {/* Colonne latérale : trésorerie + raccourcis administration */}
          <div className="col-span-5 space-y-5 xl:col-span-4">
            <section className={`overflow-hidden rounded-2xl ${RH_GRADIENT_HERO} p-5 text-white shadow-md`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white/90">
                  <WalletCards className="h-4 w-4" /> Soldes disponibles
                </h2>
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white/90">
                  Équipe active
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                {balances.length === 0 ? (
                  <p className="rounded-xl bg-white/10 p-3 text-sm text-white/80">
                    Aucun solde initial établi.
                  </p>
                ) : (
                  balances.map((balance) => (
                    <div
                      key={balance.currency}
                      className="flex items-baseline justify-between rounded-xl bg-white/10 px-4 py-3 backdrop-blur-sm"
                    >
                      <span className="text-xs font-bold tracking-wider text-white/80">
                        {balance.currency}
                      </span>
                      <span className="font-display text-xl font-bold tabular-nums text-white">
                        {formatBalanceValue(balance.available, balance.currency, showBalances)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {(capabilities.financeManage || capabilities.financeRead) && (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/15 pt-3.5 text-xs font-semibold">
                  {capabilities.financeManage && (
                    <Link
                      href="/rh/retraits"
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-[#1d3557] transition hover:bg-white/90"
                    >
                      Gérer les retraits <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  {capabilities.financeRead && (
                    <Link
                      href="/rh/mouvements"
                      className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-white transition hover:bg-white/25"
                    >
                      Mouvements
                    </Link>
                  )}
                </div>
              )}
            </section>

            {desktopShortcuts.length > 0 && (
              <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
                <div className="border-b border-border/70 px-5 py-3.5">
                  <h2 className="text-sm font-bold text-foreground">Gestion &amp; administration</h2>
                </div>
                <div className="divide-y divide-border/60">
                  {desktopShortcuts.map(({ href, label, note, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/40"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">{label}</p>
                        <p className="truncate text-xs text-muted-foreground">{note}</p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
