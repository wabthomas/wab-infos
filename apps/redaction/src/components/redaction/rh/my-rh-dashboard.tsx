'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import type { RhNotification } from '@/lib/redaction/rh/notifications';
import { RhQuickActionTile } from './rh-quick-action-tile';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { MyRhTopbarActions } from './my-rh-topbar';
import { AlertTriangle, ArrowDownUp, Banknote, Bell, CalendarDays, ChevronRight, CircleCheck, ClipboardList, Eye, EyeOff, FileCheck2, FileLock2, FileText, IdCard, MessageSquare, WalletCards } from 'lucide-react';
import { RhGreeting } from '@/components/redaction/rh/rh-greeting';
import { StatsBarChart } from './stats-charts';
import { RH_GRADIENT_HERO } from '@/lib/redaction/rh/brand';
import { useMyRhPhoto } from '@/lib/redaction/rh/my-photo-client';
import { formatMinorUnits, type RhCurrency } from '@/lib/redaction/rh/money';
import type { YoutubePerformance } from '@/lib/redaction/rh/youtube-performance';
import type { Balance, Withdrawal } from '@/lib/redaction/rh/withdrawals';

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
  performances,
  youtubeEnabled,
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
  performances: YoutubePerformance[];
  youtubeEnabled: boolean;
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

  const viewChart = performances
    .filter((item) => item.views !== null)
    .sort((a, b) => Number(b.views) - Number(a.views))
    .slice(0, 5)
    .map((item) => ({ label: item.title.length > 22 ? `${item.title.slice(0, 21)}…` : item.title, value: Number(item.views) }));

  const dailyMissing = dailyTasks ? [
    ...(dailyTasks.presence ? [] : [{ href: '/mon-rh/presence', label: 'signer ma présence' }]),
    ...(dailyTasks.prestation ? [] : [{ href: '/mon-rh/prestations', label: 'déclarer ma prestation' }]),
  ] : null;

  return (
    <div className="space-y-5 rounded-3xl bg-muted/40 p-2 sm:p-4">
      <div className={`relative overflow-hidden rounded-b-[2rem] rounded-t-2xl ${RH_GRADIENT_HERO} px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-20 text-white shadow-lg`}>
        <div className="flex items-center justify-between gap-3">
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
                className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-white/40"
              />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20 text-xs font-bold text-white ring-2 ring-white/40">
                {avatarInitials}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate font-display text-[15px] font-bold leading-tight text-white">
                {fullName}
              </p>
              <p className="mt-0.5 truncate font-mono text-[11px] font-medium text-white/80">
                ID : {clientId}
              </p>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5 lg:hidden">
            <ThemeToggle tone="inverse" className="h-10 w-10 rounded-full" />
            <MyRhTopbarActions tone="inverse" bellOnly />
          </div>
        </div>
      </div>

      <section className="relative z-10 -mt-14 mx-1 rounded-2xl border border-border/80 bg-card p-4 shadow-md sm:mx-2 sm:p-5">
        {/* Révision 4, C : salutation selon l’heure à la place de la grande photo (déjà en haut et dans la barre). */}
        <div className="min-w-0">
          <RhGreeting firstName={person.firstName} className="truncate font-display text-2xl font-bold tracking-tight" />
        </div>

        <div className="mt-4 flex items-center border-y border-border/70">
          <div className="grid min-w-0 flex-1 grid-cols-3 divide-x divide-border/70 text-center">
            <Link href="/mon-rh/presence" className="px-1 py-3"><CalendarDays className="mx-auto h-4 w-4 text-primary" aria-hidden /><p className="mt-1 font-display text-xl font-bold tabular-nums text-primary">{presencesCount}</p><p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">Présences</p></Link>
            <Link href="/mon-rh/prestations" className="px-1 py-3"><ClipboardList className="mx-auto h-4 w-4 text-primary" aria-hidden /><p className="mt-1 font-display text-xl font-bold tabular-nums text-primary">{prestationsCount}</p><p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">Prestations</p></Link>
            <Link href="/mon-rh/documents" className="px-1 py-3"><FileLock2 className="mx-auto h-4 w-4 text-primary" aria-hidden /><p className="mt-1 font-display text-xl font-bold tabular-nums text-primary">{documentsCount}</p><p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">Documents</p></Link>
          </div>
          <Link href="/mon-rh/plus" aria-label="Toutes mes rubriques (onglet Vous)" className="px-2 py-3 text-muted-foreground"><ChevronRight className="h-5 w-5" /></Link>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3">
          <Link href="/mon-rh/presence" className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-xs font-bold text-primary-foreground shadow-sm shadow-primary/30 transition hover:bg-primary/90 sm:text-sm">
            <CalendarDays className="h-4 w-4" /> Pointer / Présence
          </Link>
          <Link href="/mon-rh/prestations" className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-primary bg-primary/10 px-3 py-2.5 text-xs font-bold text-primary transition hover:bg-primary/15 sm:text-sm">
            <ClipboardList className="h-4 w-4" /> Mes prestations
          </Link>
        </div>
      </section>

      {flags.financeEnabled ? (
        <div className="relative">
          <div className="pointer-events-none flex justify-between px-12 -mt-5 mb-0">
            <span className="h-5 w-px bg-border" />
            <span className="h-5 w-px bg-border" />
          </div>
          <section className="rounded-2xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-primary">
              <WalletCards className="h-4 w-4" /> Mes soldes
            </h2>
            <button type="button" onClick={() => setShowBalances((value) => !value)} aria-pressed={!showBalances} aria-label={showBalances ? 'Masquer les soldes' : 'Afficher les soldes'} className="inline-flex items-center gap-1.5 rounded-xl border border-border px-2.5 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
              {showBalances ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}<span className="hidden sm:inline">{showBalances ? 'Masquer' : 'Afficher'}</span>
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
                    <p className="mt-0.5 text-lg font-bold tabular-nums sm:text-xl">{balance.available === null ? 'Non établi' : showBalances ? available : '••••••'}</p>
                  </div>
                );
              })
            )}
          </div>
        </section>
        </div>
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

      {youtubeEnabled && <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-bold">Mes performances YouTube</h2></div><Link className="text-xs font-semibold text-primary underline" href="/mon-rh/youtube">Voir mes vidéos</Link></div>
        {performances.length ? <>
          <div className="mt-3 grid grid-cols-3 gap-2">{([['Vues', 'views'], ['J’aime', 'likes'], ['Commentaires', 'comments']] as const).map(([label,key]) => <div key={key} className="rounded-xl bg-muted/60 p-3"><p className="text-[11px] text-muted-foreground">{label} cumulés</p><p className="text-lg font-bold tabular-nums">{performances.every(item => item[key] === null) ? '—' : performances.reduce((sum,item) => sum + BigInt(item[key] ?? '0'), BigInt(0)).toLocaleString('fr-FR')}</p></div>)}</div>
          {viewChart.length > 0 && <div className="mt-3"><StatsBarChart data={viewChart} horizontal height={Math.max(140, viewChart.length * 32)} /></div>}
          <div className="mt-3 space-y-2">{performances.slice(0, 4).map(item => <div key={item.id} className="rounded-xl border border-border p-3 text-xs"><a href={item.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">{item.title} ↗</a><p className="mt-1 text-muted-foreground">{item.role} · {item.submissionDate} · relevé {item.checkedAt ? new Date(item.checkedAt).toLocaleDateString('fr-FR') : 'indisponible'}{item.unavailableAt ? ' · vidéo indisponible, chiffres exclus du cumul' : ''}</p><p className="mt-1">Prime évaluée : {formatMinorUnits(BigInt(item.bonusMinor), item.bonusCurrency)}</p></div>)}</div>
        </> : <p className="mt-3 text-sm text-muted-foreground">Aucune vidéo validée pour le moment.</p>}
      </section>}

      {dailyMissing && (dailyMissing.length === 0 ? (
        <section className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
          <CircleCheck className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden /> Vos tâches du jour sont accomplies.
        </section>
      ) : (
        <section className="rounded-2xl border border-amber-500/40 bg-amber-500/[0.08] p-4 text-sm text-amber-900 dark:text-amber-200">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" aria-hidden />{dailyMissing.length === 1 ? '1 tâche du jour restante' : `${dailyMissing.length} tâches du jour restantes`}</p>
          <p className="mt-1.5 pl-7 text-xs leading-5">{dailyMissing.map((task, index) => <span key={task.href}>{index > 0 ? ' · ' : ''}<Link href={task.href} className="font-semibold underline">{task.label}</Link></span>)}</p>
        </section>
      ))}

    </div>
  );
}
