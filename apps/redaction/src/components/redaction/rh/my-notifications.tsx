'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellDot,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  MailOpen,
  RefreshCw,
  X,
} from 'lucide-react';
import { useToast } from '@/components/ui/toast';
import { RhFormModal } from '@/components/redaction/rh/rh-form-modal';
import { useRhNotice } from './use-rh-notice';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { rhNotificationMessage, type RhNotification, type RhNotificationType } from '@/lib/redaction/rh/notifications';

const endpoint = '/api/redaction/rh/mon-espace/notifications';

function destinationForNotification(type: RhNotificationType): { href: string; label: string; hint: string } {
  if (type === 'service_card') {
    return {
      href: '/mon-rh/carte-service',
      label: 'Voir ma carte de service',
      hint: 'Votre carte professionnelle est prête à être consultée.',
    };
  }
  if (type.startsWith('retrait')) {
    return {
      href: '/mon-rh/retraits',
      label: 'Consulter mes retraits',
      hint: 'Ouvrez vos retraits pour suivre le statut et les justificatifs.',
    };
  }
  if (type.startsWith('remuneration') || type.startsWith('historical')) {
    return {
      href: '/mon-rh/remunerations',
      label: 'Voir mes rémunérations',
      hint: 'Consultez le détail dans votre espace financier RH.',
    };
  }
  if (type.startsWith('absence') || type.startsWith('attendance')) {
    return {
      href: type.startsWith('absence') ? '/mon-rh/conges' : '/mon-rh/presence',
      label: type.startsWith('absence') ? 'Voir mes congés' : 'Voir ma présence',
      hint: 'Le suivi de votre demande ou pointage a été mis à jour.',
    };
  }
  if (type.startsWith('prestation')) {
    return {
      href: '/mon-rh/prestations',
      label: 'Voir mes prestations',
      hint: 'Consultez le statut de votre déclaration de prestation.',
    };
  }
  if (type.startsWith('document')) {
    return {
      href: '/mon-rh/documents',
      label: 'Ouvrir mes documents',
      hint: 'Un nouveau document administratif est disponible.',
    };
  }
  if (type.startsWith('dispute')) {
    return {
      href: '/mon-rh/contestations',
      label: 'Voir mes contestations',
      hint: 'Une réponse ou mise à jour concerne votre dossier.',
    };
  }
  return {
    href: '/mon-rh',
    label: 'Ouvrir mon espace RH',
    hint: 'Mise à jour enregistrée sur votre dossier collaborateur.',
  };
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Kinshasa',
  }).format(new Date(iso));
}

export function MyNotifications() {
  const toast = useToast();
  const [items, setItems] = useState<RhNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<RhNotification | null>(null);
  const [error, setError] = useRhNotice('error');

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await fetchRedaction(endpoint, { cache: 'no-store', signal });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setItems(data.notifications);
    } catch {
      if (!signal?.aborted) setError('Impossible de charger les notifications RH.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [setError]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function markRead(id: string, silent = false) {
    setBusyId(id);
    setError('');
    try {
      const response = await fetchRedaction(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) throw new Error();
      const readAt = new Date().toISOString();
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, readAt: it.readAt ?? readAt } : it)));
      setSelected((prev) => (prev && prev.id === id ? { ...prev, readAt: prev.readAt ?? readAt } : prev));
      if (!silent) toast.success('Notification marquée comme lue.');
    } catch {
      setError('Impossible de marquer cette notification comme lue.');
    } finally {
      setBusyId(null);
    }
  }

  function openDetail(item: RhNotification) {
    setSelected(item);
    if (!item.readAt) {
      void markRead(item.id, true);
    }
  }

  const unreadVisible = items.filter((item) => !item.readAt).length;
  const detailMeta = selected ? destinationForNotification(selected.type) : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <section className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Bell className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold">Notifications RH</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {unreadVisible
                  ? `${unreadVisible} non lue${unreadVisible > 1 ? 's' : ''} · Touchez une alerte pour voir les détails`
                  : 'Toutes les notifications sont à jour · Touchez pour consulter'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading || !!busyId}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Actualiser
          </button>
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-2xl border border-red-500/20 bg-red-500/10 p-3.5 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {loading ? (
        <div className="space-y-2.5">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="h-20 animate-pulse rounded-2xl border border-border bg-card/70" />
          ))}
        </div>
      ) : !error && items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-card/50 p-10 text-center">
          <MailOpen className="mx-auto h-8 w-8 text-muted-foreground/60" />
          <p className="mt-2 text-sm font-semibold">Aucune notification</p>
          <p className="mt-1 text-xs text-muted-foreground">Les alertes RH apparaîtront ici dès qu’un événement survient.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const unread = !item.readAt;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openDetail(item)}
                className={`group flex w-full items-center gap-3.5 rounded-2xl border p-3.5 text-left shadow-sm transition-all hover:shadow-md active:scale-[0.995] ${
                  unread
                    ? 'border-primary/25 border-l-4 border-l-primary bg-card'
                    : 'border-border/80 bg-card/75 opacity-85 hover:opacity-100'
                }`}
              >
                <span
                  className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl transition-colors ${
                    unread ? 'bg-primary/12 text-primary' : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {unread ? (
                    <BellDot className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  )}
                  {unread && (
                    <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-card" />
                  )}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className={`truncate text-sm leading-snug ${unread ? 'font-bold text-foreground' : 'font-medium text-foreground/90'}`}>
                      {rhNotificationMessage(item.type)}
                    </span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatDate(item.createdAt)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        unread ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {unread ? 'Non lue' : 'Lue'}
                    </span>
                  </span>
                </span>

                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}

      {items.length === 100 && (
        <p className="text-center text-xs text-muted-foreground">Les 100 notifications les plus récentes sont affichées.</p>
      )}
      <p className="text-center text-[11px] text-muted-foreground">
        Pour votre confidentialité, les alertes push n’affichent ni montant ni motif.
      </p>

      {/* Pop-up de détail au clic */}
      <RhFormModal open={selected !== null} onClose={() => setSelected(null)}>
        {selected && detailMeta && (
          <>
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className={`grid h-9 w-9 place-items-center rounded-xl ${selected.readAt ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary'}`}>
                  {selected.readAt ? <MailOpen className="h-4 w-4" /> : <BellDot className="h-4 w-4" />}
                </span>
                <div>
                  <h3 className="font-display text-base font-bold">Détail de la notification</h3>
                  <p className="text-[11px] text-muted-foreground">{selected.readAt ? 'Lue' : 'Non lue'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Fermer"
                className="grid h-9 w-9 place-items-center rounded-full hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <div className="rounded-2xl border border-border bg-muted/30 p-4">
                <p className="text-sm font-bold text-foreground">{rhNotificationMessage(selected.type)}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{detailMeta.hint}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5" /> Reçue : {formatDate(selected.createdAt)}
                  </span>
                  {selected.readAt && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                      <Check className="h-3.5 w-3.5" /> Lue : {formatDate(selected.readAt)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {!selected.readAt && (
                  <button
                    type="button"
                    disabled={!!busyId}
                    onClick={() => void markRead(selected.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2.5 text-xs font-bold text-foreground hover:bg-muted disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" /> Marquer comme lue
                  </button>
                )}
                <Link
                  href={detailMeta.href}
                  onClick={() => setSelected(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90"
                >
                  {detailMeta.label}
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </>
        )}
      </RhFormModal>
    </div>
  );
}
