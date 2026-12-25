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
  Activity, AlertTriangle, ArrowDownUp, ArrowRight, ArrowUpRight, BarChart3, Calculator, CalendarDays, ChevronRight, CircleCheck, ClipboardList, Eye, EyeOff, FileLock2, FileSpreadsheet,
  History, MessageSquare, PieChart as PieChartIcon, Settings, ShieldCheck, TrendingUp, UserCheck, UsersRound, WalletCards,
} from 'lucide-react';
import { RhGreeting } from '@/components/redaction/rh/rh-greeting';
import { ManagementNotificationsContext, SharedManagementBell } from '@/components/redaction/rh/management-bell';
import { RhQuickActionTile } from '@/components/redaction/rh/rh-quick-action-tile';
import { useMyRhPhoto } from '@/lib/redaction/rh/my-photo-client';
import {
  DashboardActivityChart,
  DashboardDonutChart,
  DashboardFinanceChart,
} from '@/components/redaction/rh/stats-charts';
import type { DashboardAnalytics } from '@/lib/redaction/rh/dashboard-stats';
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
  /** Profil compact pour la topbar mobile (photo, nom, ID client). */
  accountProfile?: { fullName: string; clientId: string; hasPhoto: boolean };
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
  analytics?: DashboardAnalytics;
}

function formatRecentTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('fr-FR', {
    timeZone: 'Africa/Kinshasa',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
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
  const { firstName, accountProfile, roleBadge, balances, pendingWithdrawals, withdrawalsPending, absencesPending, submissionsPending, disputesOpen, collaborators, capabilities, youtubeEnabled } = props;
  const [showBalances, setShowBalances] = useState(true);
  const [financeCurrency, setFinanceCurrency] = useState<'USD' | 'CDF'>('USD');
  const [mobileChartTab, setMobileChartTab] = useState<'activity' | 'finance' | 'teams'>('activity');
  const adminPhoto = useMyRhPhoto(Boolean(accountProfile?.hasPhoto));
  const displayName = accountProfile?.fullName || firstName || roleBadge;
  const displayClientId = accountProfile?.clientId || 'WAB-ADMIN';
  const adminInitials = initials(displayName);
  const analytics: DashboardAnalytics = props.analytics ?? {
    dailyActivity: [],
    teamDistribution: [],
    monthlyFinance: [],
    recentActivities: [],
    todayAttendanceCount: 0,
  };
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
    capabilities.financeRead ? { href: '/compta', label: 'Comptabilité', icon: Calculator, badge: 0 } : null,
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
    capabilities.financeRead ? { href: '/compta', label: 'Comptabilité & journaux', icon: Calculator, note: 'Écritures, balance et paie' } : null,
    capabilities.hrManage ? { href: '/rh/rapports', label: 'Rapports mensuels', icon: FileSpreadsheet, note: 'Clôture et validations du mois' } : null,
    capabilities.accessManage ? { href: '/rh/documents', label: 'Documents & attestations', icon: FileLock2, note: 'Pièces officielles signées' } : null,
    capabilities.hrManage && youtubeEnabled ? { href: '/rh/prestations#performances-youtube', label: 'Performances YouTube', icon: TrendingUp, note: 'Suivi des objectifs vidéo' } : null,
    capabilities.accessManage ? { href: '/rh/parametres', label: 'Paramètres RH & Mobile Money', icon: Settings, note: 'Passerelles, taux et accès' } : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <>
      {/* Vue Mobile / Tablette : alignée sur l'accueil collaborateur (Topbar Profil + Salutation + Bandeau dégradé dynamique + Charts) */}
      <div className="space-y-4 lg:hidden">
        <header className="sticky top-0 z-30 -mx-3 border-b border-border/80 bg-background/95 px-4 pb-2.5 pt-[max(0.65rem,env(safe-area-inset-top))] backdrop-blur supports-[backdrop-filter]:bg-background/85">
          <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
            <Link
              href="/rh/plus"
              aria-label={`Ouvrir le compte et les paramètres de ${displayName}`}
              className="flex min-w-0 items-center gap-2.5 text-left transition-opacity hover:opacity-90 active:opacity-80"
            >
              {adminPhoto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={adminPhoto}
                  alt=""
                  className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-border"
                />
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary ring-2 ring-border">
                  {adminInitials}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold leading-tight text-foreground">
                  {displayName}
                </p>
                <p className="mt-0.5 truncate font-mono text-[10px] font-medium text-muted-foreground">
                  ID : {displayClientId}
                </p>
              </div>
            </Link>
            <div className="flex shrink-0 items-center gap-1">
              <SharedManagementBell />
            </div>
          </div>
        </header>

        <div className="flex items-start justify-between gap-3 px-1 pt-1">
          <div className="min-w-0 flex-1">
            <RhGreeting firstName={firstName} className="truncate font-display text-base font-bold tracking-tight text-foreground sm:text-lg" />
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">{roleBadge}</span>
            </p>
          </div>
          {totalActionable === 0 ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <CircleCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Dossiers à jour
            </span>
          ) : (
            <Link
              href={(withdrawalsPending ?? 0) > 0 ? '/rh/retraits' : '/rh/conges'}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-200"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>{totalActionable} à traiter</span>
            </Link>
          )}
        </div>

        <section
          aria-label="Synthèse de gestion RH"
          className="wab-hero-gradient relative overflow-hidden rounded-3xl p-4 text-white shadow-xl transition-all duration-300 sm:p-5"
        >
          <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-12 left-8 h-28 w-28 rounded-full bg-black/15 blur-2xl" aria-hidden="true" />

          <div className="relative z-10 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold tracking-wide text-white/95 backdrop-blur-sm">
                Pilotage RH · À traiter
              </span>
              <Link
                href="/rh/plus"
                aria-label="Toutes les rubriques RH (onglet Vous)"
                className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/90 transition hover:bg-white/20"
              >
                Tout voir
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
              {counters.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-2xl border border-white/15 bg-white/10 px-1.5 py-3 text-center backdrop-blur-sm transition hover:bg-white/15"
                >
                  <p className="font-display text-lg font-bold tabular-nums text-white sm:text-xl" title={item.value === null ? 'Non disponible' : undefined}>
                    {item.value ?? '—'}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] font-medium text-white/80 sm:text-[11px]">{item.label}</p>
                </Link>
              ))}
            </div>

            {primary.length > 0 && (
              <div className={`grid gap-2.5 ${primary.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {primary.map(({ href, label, icon: Icon }, index) => (
                  <Link
                    key={href}
                    href={href}
                    className={
                      index === 0
                        ? 'inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-3 py-2.5 text-xs font-bold text-[#9e172e] shadow-sm transition hover:bg-white/95 active:scale-[0.99] sm:text-sm'
                        : 'inline-flex items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/15 px-3 py-2.5 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/25 active:scale-[0.99] sm:text-sm'
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" /> <span className="truncate">{label}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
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

        {/* Graphiques animés Admin RH sur mobile */}
        <section className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-foreground">Statistiques d’équipe</h2>
                <p className="text-[11px] text-muted-foreground">
                  {mobileChartTab === 'activity'
                    ? 'Activité RH des 14 derniers jours'
                    : mobileChartTab === 'finance'
                      ? `Flux mensuels (${financeCurrency}) sur 6 mois`
                      : `${collaborators} collaborateur${collaborators > 1 ? 's' : ''} actif${collaborators > 1 ? 's' : ''}`}
                </p>
              </div>
            </div>
            <div role="tablist" aria-label="Statistiques équipe" className="flex items-center gap-1 rounded-xl bg-muted/70 p-1">
              <button
                type="button"
                role="tab"
                aria-selected={mobileChartTab === 'activity'}
                onClick={() => setMobileChartTab('activity')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                  mobileChartTab === 'activity' ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Activity className="h-3 w-3" />
                Activité
              </button>
              {capabilities.financeRead && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileChartTab === 'finance'}
                  onClick={() => setMobileChartTab('finance')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    mobileChartTab === 'finance' ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <WalletCards className="h-3 w-3" />
                  Finances
                </button>
              )}
              <button
                type="button"
                role="tab"
                aria-selected={mobileChartTab === 'teams'}
                onClick={() => setMobileChartTab('teams')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                  mobileChartTab === 'teams' ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <PieChartIcon className="h-3 w-3" />
                Équipes
              </button>
            </div>
          </div>

          <div className="mt-3">
            {mobileChartTab === 'activity' && <DashboardActivityChart data={analytics.dailyActivity} height={190} />}
            {mobileChartTab === 'finance' && capabilities.financeRead && (
              <div className="space-y-2.5">
                <div className="flex justify-end">
                  <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-[11px] font-bold">
                    {(['USD', 'CDF'] as const).map((curr) => (
                      <button
                        key={curr}
                        type="button"
                        onClick={() => setFinanceCurrency(curr)}
                        className={`rounded-md px-2 py-0.5 transition ${
                          financeCurrency === curr ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
                        }`}
                      >
                        {curr}
                      </button>
                    ))}
                  </div>
                </div>
                <DashboardFinanceChart data={analytics.monthlyFinance} currency={financeCurrency} height={185} />
              </div>
            )}
            {mobileChartTab === 'teams' && <DashboardDonutChart data={analytics.teamDistribution} height={175} />}
          </div>
        </section>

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

      {/* Vue Desktop (>= lg) : cockpit exécutif complet, graphiques, actions rapides & activités récentes */}
      <div className="hidden space-y-6 lg:block lg:!space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-card px-5 py-3.5 shadow-sm">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <RhGreeting firstName={firstName} className="font-display text-xl font-bold tracking-tight text-foreground" />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {roleBadge}
              </span>
              {totalActionable > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  {totalActionable} dossier{totalActionable > 1 ? 's' : ''} à traiter
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {collaborators} collaborateur{collaborators > 1 ? 's' : ''} actif{collaborators > 1 ? 's' : ''}
              {analytics.todayAttendanceCount > 0
                ? ` · ${analytics.todayAttendanceCount} pointage${analytics.todayAttendanceCount > 1 ? 's' : ''} enregistré${analytics.todayAttendanceCount > 1 ? 's' : ''} aujourd’hui`
                : ' · Vue d’ensemble RH en temps réel'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBalances((value) => !value)}
              aria-pressed={!showBalances}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              {showBalances ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showBalances ? 'Masquer les soldes' : 'Afficher les soldes'}
            </button>

            {(capabilities.hrManage || capabilities.accessManage) && (
              <Link
                href="/rh/audit"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                <History className="h-3.5 w-3.5 text-muted-foreground" />
                Journal d’audit
              </Link>
            )}

            {primary.map(({ href, label, icon: Icon }, index) => (
              <Link
                key={href}
                href={href}
                className={
                  index === primary.length - 1
                    ? 'inline-flex h-9 items-center gap-2 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90'
                    : 'inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted'
                }
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </Link>
            ))}
          </div>
        </header>

        <section
          aria-label="Indicateurs RH"
          className="grid gap-3 lg:grid-cols-3 xl:grid-cols-5"
        >
          {desktopKpis.map((item) => {
            const Icon = item.icon;
            const hasAlert = item.alert && item.value !== null && item.value > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-xl border border-border/80 bg-card p-3.5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={
                      hasAlert
                        ? 'grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary'
                        : 'grid h-8 w-8 place-items-center rounded-lg bg-muted text-muted-foreground group-hover:text-foreground'
                    }
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="flex items-center gap-1.5">
                    {item.alert && item.value !== null && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          hasAlert
                            ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                            : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {hasAlert ? 'À traiter' : 'À jour'}
                      </span>
                    )}
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
                  </div>
                </div>
                <p
                  className={`mt-2 font-display text-2xl font-bold tabular-nums tracking-tight ${
                    hasAlert ? 'text-primary' : 'text-foreground'
                  }`}
                >
                  {item.value ?? '—'}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-foreground">{item.label}</p>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.sublabel}</p>
              </Link>
            );
          })}
        </section>

        {/* Statistiques, graphiques & trésorerie */}
        <section aria-label="Statistiques RH" className="grid grid-cols-12 items-stretch gap-4">
          <div className="col-span-7 flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 shadow-sm xl:col-span-8">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <Activity className="h-4 w-4 text-primary" />
                  Activité RH · 14 derniers jours
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Évolution quotidienne des pointages, déclarations et relevés enregistrés.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#1d3557]" />
                  Pointages ({analytics.dailyActivity.reduce((acc, d) => acc + d.pointages, 0)})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#c41e3a]" />
                  Déclarations ({analytics.dailyActivity.reduce((acc, d) => acc + d.declarations, 0)})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#0e7490]" />
                  Relevés ({analytics.dailyActivity.reduce((acc, d) => acc + d.releves, 0)})
                </span>
              </div>
            </div>
            <DashboardActivityChart data={analytics.dailyActivity} height={230} />
          </div>

          <div className="col-span-5 flex flex-col gap-4 xl:col-span-4">
            <section className="wab-hero-gradient overflow-hidden rounded-xl p-4 text-white shadow-md transition-all duration-300">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white/90">
                  <WalletCards className="h-4 w-4" /> Soldes disponibles
                </h2>
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white/90">
                  Équipe active
                </span>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {balances.length === 0 ? (
                  <p className="col-span-2 rounded-lg bg-white/10 p-2.5 text-sm text-white/80">
                    Aucun solde établi.
                  </p>
                ) : (
                  balances.map((balance) => (
                    <div
                      key={balance.currency}
                      className="rounded-lg bg-white/10 px-3 py-2 backdrop-blur-sm"
                    >
                      <span className="block text-[10px] font-bold tracking-wider text-white/75">
                        {balance.currency}
                      </span>
                      <span className="mt-0.5 block font-display text-base font-bold tabular-nums text-white">
                        {formatBalanceValue(balance.available, balance.currency, showBalances)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {(capabilities.financeManage || capabilities.financeRead) && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/15 pt-2.5 text-xs font-semibold">
                  {capabilities.financeManage && (
                    <Link
                      href="/rh/retraits"
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[#1d3557] transition hover:bg-white/90"
                    >
                      Gérer les retraits <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  {capabilities.financeRead && (
                    <Link
                      href="/rh/mouvements"
                      className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-white transition hover:bg-white/25"
                    >
                      Mouvements
                    </Link>
                  )}
                </div>
              )}
            </section>

            <section className="flex-1 rounded-xl border border-border/80 bg-card p-3.5 shadow-sm">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <PieChartIcon className="h-3.5 w-3.5 text-primary" />
                  Répartition par pôle
                </h2>
                <Link href="/rh/equipe" className="text-[11px] font-semibold text-primary hover:underline">
                  Équipe
                </Link>
              </div>
              <DashboardDonutChart data={analytics.teamDistribution} height={145} />
            </section>
          </div>
        </section>

        {/* Actions rapides desktop */}
        {quickLinks.length > 0 && (
          <section aria-label="Actions rapides RH" className="rounded-xl border border-border/80 bg-card p-3.5 shadow-sm">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Actions rapides
              </h2>
              <span className="text-[11px] text-muted-foreground">
                Accès direct aux modules RH
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2 xl:grid-cols-6">
              {quickLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group relative flex items-center gap-2.5 rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5 transition-all hover:border-primary/40 hover:bg-primary/5"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-background text-primary shadow-sm ring-1 ring-border/70 transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
                      {item.label}
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-primary-foreground">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <div className="grid grid-cols-12 items-start gap-5 lg:gap-4">
          {/* Colonne principale : retraits + flux financiers + pôle validations */}
          <div className="col-span-7 space-y-4 xl:col-span-8">
            <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm">
              <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-foreground">Retraits à traiter</h2>
                  <span
                    className={
                      (withdrawalsPending ?? 0) > 0
                        ? 'rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-400'
                        : 'rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground'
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
                <div className="flex items-center justify-between gap-4 px-4 py-5">
                  <p className="text-sm font-medium text-muted-foreground">Aucune demande en attente</p>
                  <Link
                    href="/rh/mouvements"
                    className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    Mouvements
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-border/60">
                  {pendingWithdrawals.slice(0, 6).map((withdrawal) => (
                    <Link
                      key={withdrawal.id}
                      href="/rh/retraits"
                      className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
                        {initials(withdrawal.collaborator)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {withdrawal.collaborator}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {shortRef(withdrawal.id)}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGE_CLASSES[withdrawal.status] ?? 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {STATUS_LABELS[withdrawal.status] ?? withdrawal.status}
                      </span>
                      <span className="min-w-[100px] text-right text-sm font-bold tabular-nums text-foreground">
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

            {capabilities.financeRead && (
              <section className="rounded-xl border border-border/80 bg-card p-4 shadow-sm">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                      <BarChart3 className="h-4 w-4 text-primary" />
                      Flux financiers mensuels (6 mois)
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Comparatif rémunérations validées vs retraits payés.
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs font-semibold">
                    {(['USD', 'CDF'] as const).map((curr) => (
                      <button
                        key={curr}
                        type="button"
                        onClick={() => setFinanceCurrency(curr)}
                        className={`rounded-md px-2.5 py-1 transition ${
                          financeCurrency === curr
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {curr}
                      </button>
                    ))}
                  </div>
                </div>
                <DashboardFinanceChart
                  data={analytics.monthlyFinance}
                  currency={financeCurrency}
                  height={185}
                />
              </section>
            )}

            <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm">
              <div className="border-b border-border/70 px-4 py-2.5">
                <h2 className="text-sm font-bold text-foreground">Pôle validations &amp; suivi équipe</h2>
              </div>
              <div className="grid divide-y divide-border/60 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                <Link
                  href="/rh/presence"
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-muted text-foreground">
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
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-muted text-foreground">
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

          {/* Colonne latérale : activités récentes + raccourcis administration */}
          <div className="col-span-5 space-y-4 xl:col-span-4">
            <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm">
              <div className="flex items-center justify-between border-b border-border/70 px-4 py-2.5">
                <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <History className="h-4 w-4 text-primary" />
                  Activités récentes
                </h2>
                {(capabilities.hrManage || capabilities.accessManage) && (
                  <Link href="/rh/audit" className="text-xs font-semibold text-primary hover:underline">
                    Journal complet
                  </Link>
                )}
              </div>
              {analytics.recentActivities.length === 0 ? (
                <p className="px-4 py-4 text-xs text-muted-foreground">
                  Aucune activité récente disponible pour ce profil.
                </p>
              ) : (
                <div className="divide-y divide-border/60">
                  {analytics.recentActivities.map((event) => (
                    <div key={event.id} className="flex items-start gap-2.5 px-4 py-2.5">
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${event.dotClass}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {event.label}
                          </p>
                          <span
                            className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${event.badgeClass}`}
                          >
                            {event.categoryLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {event.collaboratorName} · par {event.actorEmail}
                        </p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground/80">
                          {formatRecentTimestamp(event.createdAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {desktopShortcuts.length > 0 && (
              <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm">
                <div className="border-b border-border/70 px-4 py-2.5">
                  <h2 className="text-sm font-bold text-foreground">Gestion &amp; administration</h2>
                </div>
                <div className="divide-y divide-border/60">
                  {desktopShortcuts.map(({ href, label, note, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40"
                    >
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-foreground">{label}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{note}</p>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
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
