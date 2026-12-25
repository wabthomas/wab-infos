'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BellDot,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  X,
} from 'lucide-react';
import { RhFormModal } from '@/components/redaction/rh/rh-form-modal';
import { useToast } from '@/components/ui/toast';
import { useBackLayer } from '@/lib/redaction/rh/back-navigation';
import { fetchRedaction } from '@/lib/redaction/public-path';
import {
  managementEventLabel,
  managementEventLinks,
  type ManagementEvent,
} from '@/lib/redaction/rh/management-notifications';

const endpoint = '/api/redaction/rh/notifications-gestion';
const links = managementEventLinks;

function formatMgmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Kinshasa',
  }).format(d);
}

export function useManagementNotifications(enabled: boolean) {
  const toast = useToast();
  const [items, setItems] = useState<ManagementEvent[]>([]);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      const r = await fetchRedaction(endpoint, { cache: 'no-store' });
      if (r.status === 403 || r.status === 401) {
        setVisible(false);
        setItems([]);
        setError(false);
        return;
      }
      if (!r.ok) throw new Error();
      const data = await r.json();
      setItems(data.notifications);
      setVisible(true);
      setError(false);
    } catch {
      setError(true);
      setVisible(true);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, load]);

  const markRead = useCallback(
    async (id: string) => {
      setBusy(id);
      try {
        const r = await fetchRedaction(endpoint, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
        });
        if (!r.ok) throw new Error();
        await load();
        toast.success('Notification marquée comme lue.');
      } catch {
        setError(true);
        toast.error('Impossible de marquer cette notification comme lue.');
      } finally {
        setBusy(null);
      }
    },
    [load, toast],
  );

  return { items, visible, error, busy, markRead, load };
}

/** État partagé par le shell : un seul chargement, réutilisé par le bandeau de l’accueil Gestion RH. */
export const ManagementNotificationsContext = createContext<ReturnType<typeof useManagementNotifications> | null>(null);

/** Cloche gestion lue depuis le contexte du shell (rien hors shell). */
export function SharedManagementBell({ tone = 'default' }: { tone?: 'default' | 'inverse' }) {
  const state = useContext(ManagementNotificationsContext);
  return state ? <ManagementBell state={state} tone={tone} /> : null;
}

export function ManagementBell({
  state,
  tone = 'default',
}: {
  state: ReturnType<typeof useManagementNotifications>;
  tone?: 'default' | 'inverse';
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<ManagementEvent | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useBackLayer(open, () => setOpen(false));
  const unread = state.items.filter((i) => !i.readAt).length;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  if (!state.visible) return null;

  function openDetail(item: ManagementEvent) {
    setOpen(false);
    setSelected(item);
    if (!item.readAt) {
      void state.markRead(item.id);
    }
  }

  return (
    <>
      <div ref={root} className="relative">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-label={`Notifications RH${unread ? `, ${unread} non lues parmi les récentes` : ''}`}
          aria-expanded={open}
          title="Notifications RH"
          className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full ${
            tone === 'inverse' ? 'text-white hover:bg-white/20' : 'text-foreground hover:bg-muted'
          }`}
        >
          <BellRing className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute right-0 top-0 rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {unread}
            </span>
          )}
        </button>

        {open && (
          <div className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,92vw)] overflow-hidden rounded-3xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <p className="text-sm font-bold">Notifications RH</p>
                <p className="text-[11px] text-muted-foreground">
                  Touchez une notification pour afficher les détails
                </p>
              </div>
              {unread > 0 && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                  {unread} non lue{unread > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {state.error && (
              <p role="alert" className="px-4 py-2 text-xs text-red-700 dark:text-red-300">
                Notifications indisponibles.{' '}
                <button type="button" onClick={() => void state.load()} className="underline">
                  Réessayer
                </button>
              </p>
            )}

            <div className="max-h-80 space-y-2 overflow-y-auto p-2.5">
              {!state.error && state.items.length === 0 && (
                <p className="p-4 text-center text-sm text-muted-foreground">Aucune notification récente.</p>
              )}
              {state.items.map((item) => {
                const isUnread = !item.readAt;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openDetail(item)}
                    className={`group flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition-all hover:shadow-sm ${
                      isUnread
                        ? 'border-primary/25 border-l-4 border-l-primary bg-primary/[0.04]'
                        : 'border-border/70 bg-muted/20 opacity-85 hover:opacity-100'
                    }`}
                  >
                    <span
                      className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                        isUnread ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {isUnread ? <BellDot className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-xs ${isUnread ? 'font-bold text-foreground' : 'font-medium text-foreground/90'}`}>
                        {managementEventLabel[item.type]}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <Clock className="h-2.5 w-2.5" />
                        {formatMgmtDate(item.createdAt)} · {isUnread ? 'Non lue' : 'Lue'}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/70 transition-transform group-hover:translate-x-0.5" />
                  </button>
                );
              })}
            </div>
            <p className="border-t border-border/70 px-4 py-2 text-[11px] text-muted-foreground">
              30 dernières notifications visibles · Actualisation automatique.
            </p>
          </div>
        )}
      </div>

      <RhFormModal open={Boolean(selected)} onClose={() => setSelected(null)}>
        {selected && (
          <div className="flex flex-col">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span
                  className={`grid h-9 w-9 place-items-center rounded-xl ${
                    !selected.readAt ? 'bg-primary/12 text-primary' : 'bg-emerald-500/12 text-emerald-600'
                  }`}
                >
                  {!selected.readAt ? <BellDot className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
                </span>
                <h3 className="font-display text-base font-bold text-foreground">Détail alerte gestion</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Fermer"
                className="grid h-9 w-9 place-items-center rounded-full hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <div className="rounded-2xl border border-border/80 bg-muted/30 p-4 space-y-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    !selected.readAt
                      ? 'bg-primary/12 text-primary'
                      : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {!selected.readAt ? 'Non lue' : 'Lue'}
                </span>
                <p className="text-base font-bold text-foreground">{managementEventLabel[selected.type]}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Une action ou vérification est requise dans le module de gestion RH correspondant.
                </p>
                <p className="inline-flex items-center gap-1.5 pt-1 text-[11px] font-medium text-muted-foreground">
                  <CalendarDays className="h-3.5 w-3.5" />
                  {formatMgmtDate(selected.createdAt)}
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                {!selected.readAt && (
                  <button
                    type="button"
                    disabled={state.busy === selected.id}
                    onClick={() => void state.markRead(selected.id)}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border px-4 text-xs font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
                  >
                    <Check className="h-4 w-4 text-primary" />
                    Marquer comme lue
                  </button>
                )}
                <Link
                  href={links[selected.type]}
                  onClick={() => setSelected(null)}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90"
                >
                  Ouvrir le module concerné
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </RhFormModal>
    </>
  );
}
