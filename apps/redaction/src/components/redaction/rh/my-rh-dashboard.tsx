'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import type { RhNotification } from '@/lib/redaction/rh/notifications';
import { RhQuickActionTile } from './rh-quick-action-tile';
import { MyRhTopbarActions } from './my-rh-topbar';
import {
  AlertTriangle,
  ArrowDownUp,
  Banknote,
  Bell,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Eye,
  EyeOff,
  FileCheck2,
  FileLock2,
  FileText,
  IdCard,
  MessageSquare,
  WalletCards,
} from 'lucide-react';
import { RhGreeting } from '@/components/redaction/rh/rh-greeting';
import { MyRhStatsChartsCard } from './stats-charts';
import type { MyDashboardAnalytics } from '@/lib/redaction/rh/dashboard-stats';
import { useMyRhPhoto } from '@/lib/redaction/rh/my-photo-client';
import { formatMinorUnits, type RhCurrency } from '@/lib/redaction/rh/money';
import type { Balance, Withdrawal } from '@/lib/redaction/rh/withdrawals';
import type { YoutubePerformance } from '@/lib/redaction/rh/youtube-performance';

const STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  approved: 'Approuvée',
  paid: 'Payée',
  rejected: 'Refusée',
  cancelled: 'Annulée',
};
const STATUS_TONES: Record<string, string> = {
  pending: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  approved: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  paid: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  rejected: 'bg-rose-500/10 text-rose-700 dark:text-rose-400',
  cancelled: 'bg-muted text-muted-foreground',
};

function shortRef(withdrawal: Withdrawal): string {
  const ref = withdrawal.paymentReference?.trim();
  if (ref) return ref;
  return `#${withdrawal.id.slice(0, 8).toUpperCase()}`;
}

export function MyRhDashboard({
  person,
  balances,
  withdrawals,
  presencesCount,
  prestationsCount,
  documentsCount,
  notifications: initialNotifications = [],
  openDisputesCount = 0,
  analytics,
  youtubeEnabled = false,
  youtubePerformances = [],
  dailyTasks,
  flags,
}: {
  person: {
    id?: string;
    firstName: string;
    lastName: string;
    jobTitle: string | null;
    team: string | null;
    hasPhoto: boolean;
    employeeNumber?: string | null;
  };
  balances: Balance[];
  withdrawals: Withdrawal[];
  presencesCount: number;
  prestationsCount: number;
  documentsCount: number;
  notifications?: RhNotification[];
  openDisputesCount?: number;
  analytics: MyDashboardAnalytics;
  youtubeEnabled?: boolean;
  youtubePerformances?: YoutubePerformance[];
  dailyTasks?: { presence: boolean; prestation: boolean } | null;
  flags: {
    financeEnabled: boolean;
    withdrawalsEnabled: boolean;
    documentsEnabled: boolean;
    disputesEnabled: boolean;
    notificationsEnabled: boolean;
    serviceCardsEnabled: boolean;
  };
}) {
  const [showBalances, setShowBalances] = useState(false);
  const [notifications, setNotifications] = useState<RhNotification[]>(initialNotifications);
  const rhPhoto = useMyRhPhoto(person.hasPhoto);
  const fullName = `${person.firstName} ${person.lastName}`.trim();
  const clientId =
    person.employeeNumber?.trim() ||
    (person.id ? `WAB-${person.id.slice(0, 8).toUpperCase()}` : 'WAB-COLLAB');
  const avatarInitials = `${person.firstName.charAt(0)}${person.lastName.charAt(0)}`.toUpperCase() || 'W';

  useEffect(() => {
    setNotifications(initialNotifications);
  }, [initialNotifications]);

  useEffect(() => {
    if (!flags.notificationsEnabled) return;
    let active = true;
    const refresh = () => {
      void fetchRedaction('/api/redaction/rh/mon-espace/notifications', { cache: 'no-store' })
        .then(async (res) => {
          if (!res.ok) return;
          const data = await res.json();
          if (active && Array.isArray(data.notifications)) {
            setNotifications(data.notifications as RhNotification[]);
          }
        })
        .catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [flags.notificationsEnabled]);

  const unreadNotifications = notifications.filter((item) => !item.readAt);
  const unreadCountByPrefix = (prefixes: string[]) =>
    unreadNotifications.filter((item) => prefixes.some((prefix) => item.type.startsWith(prefix))).length;
  const pendingWithdrawalsCount = withdrawals.filter((item) => item.status === 'pending' || item.status === 'approved').length;

  const quickLinks = [
    { href: '/mon-rh/presence', label: 'Présences', icon: CalendarDays, show: true, badge: unreadCountByPrefix(['attendance_correction', 'absence']) },
    { href: '/mon-rh/prestations', label: 'Prestations', icon: ClipboardList, show: true, badge: unreadCountByPrefix(['prestation']) },
    { href: '/mon-rh/paiements-anciens', label: 'Anciens paiements', icon: WalletCards, show: true, badge: unreadCountByPrefix(['historical']) },
    { href: '/mon-rh/retraits', label: 'Retraits', icon: ArrowDownUp, show: flags.financeEnabled && flags.withdrawalsEnabled, badge: Math.max(pendingWithdrawalsCount, unreadCountByPrefix(['retrait'])) },
    { href: '/mon-rh/remunerations', label: 'Rémunérations', icon: Banknote, show: flags.financeEnabled, badge: unreadCountByPrefix(['remuneration']) },
    { href: '/mon-rh/releve', label: 'Relevé', icon: FileText, show: flags.financeEnabled && flags.withdrawalsEnabled, badge: 0 },
    { href: '/mon-rh/rapports', label: 'Rapports', icon: FileCheck2, show: flags.documentsEnabled, badge: 0 },
    { href: '/mon-rh/documents', label: 'Documents', icon: FileLock2, show: flags.documentsEnabled, badge: unreadCountByPrefix(['document_available']) },
    { href: '/mon-rh/carte-service', label: 'Carte de service', icon: IdCard, show: flags.serviceCardsEnabled, badge: unreadCountByPrefix(['service_card']) },
    { href: '/mon-rh/contestations', label: 'Contestations', icon: MessageSquare, show: flags.disputesEnabled, badge: Math.max(openDisputesCount, unreadCountByPrefix(['dispute'])) },
    { href: '/mon-rh/notifications', label: 'Notifications', icon: Bell, show: flags.notificationsEnabled, badge: unreadNotifications.length },
  ].filter((item) => item.show);

  const dailyMissing = dailyTasks
    ? [
        ...(dailyTasks.presence ? [] : [{ href: '/mon-rh/presence', label: 'signer ma présence' }]),
        ...(dailyTasks.prestation ? [] : [{ href: '/mon-rh/prestations', label: 'déclarer ma prestation' }]),
      ]
    : null;

  return (
    <div className="space-y-4">
      {/* Topbar Mobile : Profil (avatar + nom + ID à droite) et icône notifications */}
      <header className="sticky top-0 z-30 -mx-3 border-b border-border/80 bg-background/95 px-4 pb-2.5 pt-[max(0.65rem,env(safe-area-inset-top))] backdrop-blur supports-[backdrop-filter]:bg-background/85 lg:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
          <Link
            href="/mon-rh/plus"
            aria-label={`Ouvrir le compte et les paramètres de ${fullName}`}
            className="flex min-w-0 items-center gap-2.5 text-left transition-opacity hover:opacity-90 active:opacity-80"
          >
            {rhPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={rhPhoto}
                alt=""
                className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-border"
              />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary ring-2 ring-border">
                {avatarInitials}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold leading-tight text-foreground">
                {fullName}
              </p>
              <p className="mt-0.5 truncate font-mono text-[10px] font-medium text-muted-foreground">
                ID : {clientId}
              </p>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <MyRhTopbarActions bellOnly />
          </div>
        </div>
      </header>

      {/* Header : Salutation compacte à gauche + état des tâches du jour à droite */}
      <div className="flex items-start justify-between gap-3 px-1 pt-1">
        <div className="min-w-0 flex-1">
          <RhGreeting firstName={person.firstName} className="truncate font-display text-base font-bold tracking-tight text-foreground sm:text-lg" />
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {person.jobTitle || 'Espace personnel RH'}{person.team ? ` · ${person.team}` : ''}
          </p>
        </div>
        {dailyMissing && (
          dailyMissing.length === 0 ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <CircleCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
              Tâches OK
            </span>
          ) : (
            <Link
              href={dailyMissing[0].href}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-200"
              title={dailyMissing.map((t) => t.label).join(' · ')}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
              <span>{dailyMissing.length === 1 ? '1 tâche' : `${dailyMissing.length} tâches`}</span>
            </Link>
          )
        )}
      </div>

      {/* Premier bandeau : design moderne avec dégradé dynamique selon le thème choisi */}
      <section
        aria-label="Synthèse et pointage du jour"
        className="wab-hero-gradient relative overflow-hidden rounded-3xl p-4 text-white shadow-xl transition-all duration-300 sm:p-5"
      >
        <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-12 left-8 h-28 w-28 rounded-full bg-black/15 blur-2xl" aria-hidden="true" />

        <div className="relative z-10 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold tracking-wide text-white/95 backdrop-blur-sm">
              Mon activité RH
            </span>
            <Link
              href="/mon-rh/plus"
              aria-label="Toutes mes rubriques (onglet Vous)"
              className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/90 transition hover:bg-white/20"
            >
              Tout voir
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Link
              href="/mon-rh/presence"
              className="rounded-2xl border border-white/15 bg-white/10 px-2 py-3 text-center backdrop-blur-sm transition hover:bg-white/15"
            >
              <CalendarDays className="mx-auto h-4 w-4 text-white/90" aria-hidden />
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-white">{presencesCount}</p>
              <p className="mt-0.5 text-[11px] font-medium text-white/80">Présences</p>
            </Link>
            <Link
              href="/mon-rh/prestations"
              className="rounded-2xl border border-white/15 bg-white/10 px-2 py-3 text-center backdrop-blur-sm transition hover:bg-white/15"
            >
              <ClipboardList className="mx-auto h-4 w-4 text-white/90" aria-hidden />
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-white">{prestationsCount}</p>
              <p className="mt-0.5 text-[11px] font-medium text-white/80">Prestations</p>
            </Link>
            <Link
              href="/mon-rh/documents"
              className="rounded-2xl border border-white/15 bg-white/10 px-2 py-3 text-center backdrop-blur-sm transition hover:bg-white/15"
            >
              <FileLock2 className="mx-auto h-4 w-4 text-white/90" aria-hidden />
              <p className="mt-1 font-display text-xl font-bold tabular-nums text-white">{documentsCount}</p>
              <p className="mt-0.5 text-[11px] font-medium text-white/80">Documents</p>
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href="/mon-rh/presence"
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-3 py-2.5 text-xs font-bold text-[#9e172e] shadow-sm transition hover:bg-white/95 active:scale-[0.99] sm:text-sm"
            >
              <CalendarDays className="h-4 w-4" /> Pointer / Présence
            </Link>
            <Link
              href="/mon-rh/prestations"
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/15 px-3 py-2.5 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/25 active:scale-[0.99] sm:text-sm"
            >
              <ClipboardList className="h-4 w-4" /> Mes prestations
            </Link>
          </div>
        </div>
      </section>

      {flags.financeEnabled ? (
        <section className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-primary">
              <WalletCards className="h-4 w-4" /> Mes soldes
            </h2>
            <button
              type="button"
              onClick={() => setShowBalances((value) => !value)}
              aria-pressed={!showBalances}
              aria-label={showBalances ? 'Masquer les soldes' : 'Afficher les soldes'}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-2.5 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {showBalances ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{showBalances ? 'Masquer' : 'Afficher'}</span>
            </button>
            {flags.withdrawalsEnabled ? (
              <Link
                href="/mon-rh/retraits"
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground shadow-sm shadow-primary/20"
              >
                <ArrowDownUp className="h-3.5 w-3.5" /> Demander un retrait
              </Link>
            ) : null}
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            {balances.length === 0 ? (
              <p className="col-span-2 rounded-xl border border-dashed border-border p-3 text-sm text-muted-foreground">
                Aucun solde disponible pour le moment.
              </p>
            ) : (
              balances.map((balance) => {
                const available =
                  balance.available === null
                    ? 'Non établi'
                    : formatMinorUnits(BigInt(balance.available), balance.currency as RhCurrency);
                return (
                  <div key={balance.currency} className="rounded-xl border border-border bg-muted/20 p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-primary">{balance.currency}</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums sm:text-xl">
                      {balance.available === null ? 'Non établi' : showBalances ? available : '••••••'}
                    </p>
                  </div>
                );
              })
            )}
          </div>
          {withdrawals.length > 0 && (
            <div className="mt-3 space-y-1.5 border-t border-border/70 pt-3">
              {withdrawals.slice(0, 2).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-mono text-muted-foreground">{shortRef(item)}</span>
                  <span className="font-semibold tabular-nums">{formatMinorUnits(BigInt(item.amountMinor), item.currency as RhCurrency)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_TONES[item.status] ?? 'bg-muted text-muted-foreground'}`}>
                    {STATUS_LABELS[item.status] ?? item.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      <section className="px-1">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold">Actions rapides</h2>
          <Link href="/mon-rh/plus" className="text-xs font-semibold text-primary hover:underline">
            Tout afficher
          </Link>
        </div>
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {quickLinks.map((item) => (
            <RhQuickActionTile key={item.label} href={item.href} label={item.label} icon={item.icon} badge={item.badge} />
          ))}
        </div>
      </section>

      {/* Graphiques statistiques animés (données réelles du collaborateur + YouTube) */}
      <MyRhStatsChartsCard
        analytics={analytics}
        financeEnabled={flags.financeEnabled}
        youtubeEnabled={youtubeEnabled}
        youtubePerformances={youtubePerformances}
      />
    </div>
  );
}
