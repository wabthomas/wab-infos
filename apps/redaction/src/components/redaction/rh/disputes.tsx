'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Clock3, FileText, Loader2, MessageSquare, Send, ShieldCheck, Wallet, XCircle } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { validateDispute, disputeText, type Dispute, type DisputeCategory } from '@/lib/redaction/rh/disputes';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';
import { useRhNotice } from './use-rh-notice';

const categories: Record<DisputeCategory, string> = {
  remuneration: 'Rémunération',
  prestation: 'Prestation',
  rapport: 'Rapport d’activité',
  autre: 'Autre',
};

const icons: Record<DisputeCategory, typeof Wallet> = {
  remuneration: Wallet,
  prestation: Clock3,
  rapport: FileText,
  autre: MessageSquare,
};

const statuses = {
  open: { label: 'En attente', className: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400', Icon: Clock3 },
  answered: { label: 'Répondu', className: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
  cancelled: { label: 'Annulé', className: 'border-border bg-muted text-muted-foreground', Icon: XCircle },
} as const;

const field = 'mt-1.5 block w-full rounded-xl border border-border bg-background px-3.5 py-3 text-sm outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary/30 disabled:opacity-60';
const label = 'block text-sm font-semibold';

function longDate(value: string): string {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function StatusBadge({ status }: { status: Dispute['status'] }) {
  const { label: text, className, Icon } = statuses[status];
  return <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${className}`}>
    <Icon className="h-3.5 w-3.5" aria-hidden="true" />{text}
  </span>;
}

function CategoryBadge({ category }: { category: DisputeCategory }) {
  const Icon = icons[category];
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/[0.07] px-2.5 py-1 text-[11px] font-semibold text-primary">
    <Icon className="h-3.5 w-3.5" aria-hidden="true" />{categories[category]}
  </span>;
}

function DisputeCard({ dispute, busy, onCancel, onAnswer }: { dispute: Dispute; busy: boolean; onCancel?: (d: Dispute) => void; onAnswer?: (d: Dispute, response: string) => void }) {
  const [response, setResponse] = useState('');
  return <article className="overflow-hidden rounded-2xl border border-border bg-card">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <CategoryBadge category={dispute.category} />
        <span className="text-[11px] text-muted-foreground">Ouverte le {longDate(dispute.createdAt)}</span>
      </div>
      <StatusBadge status={dispute.status} />
    </header>
    <div className="space-y-3 px-4 py-4 text-sm">
      <p className="whitespace-pre-wrap break-words leading-6">{dispute.message}</p>
      {dispute.response && <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />Réponse de l’administration
        </p>
        <p className="mt-1.5 whitespace-pre-wrap break-words leading-6">{dispute.response}</p>
        {dispute.resolvedAt && <p className="mt-1.5 text-[11px] text-muted-foreground">Le {longDate(dispute.resolvedAt)}</p>}
      </div>}
    </div>
    {dispute.status === 'open' && onCancel && <footer className="border-t border-border/70 px-4 py-3">
      <button type="button" disabled={busy} onClick={() => onCancel(dispute)} className="text-xs font-semibold text-muted-foreground underline-offset-2 hover:text-primary hover:underline disabled:opacity-50">Annuler ma contestation</button>
    </footer>}
    {dispute.status === 'open' && onAnswer && <footer className="space-y-2.5 border-t border-border/70 bg-muted/20 px-4 py-3">
      <label className={label}>Réponse visible par le collaborateur
        <textarea value={response} maxLength={1000} rows={4} onChange={(event) => setResponse(event.target.value)} disabled={busy} className={`${field} min-h-28 resize-y`} />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">La réponse clôt la contestation.</span>
        <button type="button" disabled={busy || !disputeText(response)} onClick={() => onAnswer(dispute, response)}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Envoyer la réponse
        </button>
      </div>
    </footer>}
  </article>;
}

function List({ items, busy, onCancel, onAnswer }: { items: Dispute[]; busy: boolean; onCancel?: (d: Dispute) => void; onAnswer?: (d: Dispute, response: string) => void }) {
  if (!items.length) return <div className="rounded-2xl border border-dashed border-border p-8 text-center">
    <MessageSquare className="mx-auto h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
    <p className="mt-2 text-sm text-muted-foreground">Aucune contestation pour le moment.</p>
  </div>;
  return <div className="space-y-3">
    {items.map((dispute) => <DisputeCard key={dispute.id} dispute={dispute} busy={busy} onCancel={onCancel} onAnswer={onAnswer} />)}
    {items.length === 500 && <p className="text-xs text-muted-foreground">Les 500 contestations les plus récentes sont affichées.</p>}
  </div>;
}

export function MyDisputes() {
  const [items, setItems] = useState<Dispute[]>([]);
  const [category, setCategory] = useState<DisputeCategory>('remuneration');
  const [message, setMessage] = useState('');
  const key = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useRhNotice('error');
  const [notice, setNotice] = useRhNotice('success');
  const [reload, setReload] = useState(0);
  const endpoint = '/api/redaction/rh/mon-espace/contestations';

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setFailed(false); setError('');
    fetchRedaction(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(); setItems((await response.json()).disputes); })
      .catch(() => { if (!controller.signal.aborted) { setFailed(true); setError('Chargement impossible.'); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);

  async function mutate(method: 'POST' | 'PATCH', body: unknown) {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetchRedaction(endpoint, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Opération impossible.');
      if (method === 'POST') { setMessage(''); key.current = null; }
      setNotice(method === 'POST' ? 'Contestation envoyée.' : 'Contestation annulée.');
      setReload((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Opération impossible.'); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    key.current ??= crypto.randomUUID();
    const body = { key: key.current, category, message };
    if (!validateDispute(body)) { setError('Vérifiez le sujet et le message.'); return; }
    void mutate('POST', body);
  }

  const open = items.filter((item) => item.status === 'open');
  const closed = items.filter((item) => item.status !== 'open');

  return <div className="space-y-4">
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="border-b border-border/70 p-4 sm:p-5">
        <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
          <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />Nouvelle contestation
        </p>
      </div>
      {error && <p role="alert" className="flex items-center gap-2 border-b border-border/70 bg-red-500/[0.07] px-4 py-3 text-sm text-red-700 dark:text-red-300"><AlertCircle className="h-4 w-4 shrink-0" />{error}</p>}
      {notice && <p role="status" className="border-b border-border/70 bg-emerald-500/[0.07] px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>}
      <form onSubmit={submit} className="space-y-4 p-4 sm:p-5">
        <fieldset disabled={busy || loading || failed}>
          <legend className={label}>Sujet</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(Object.keys(categories) as DisputeCategory[]).map((value) => {
              const Icon = icons[value];
              const active = category === value;
              return <button key={value} type="button" aria-pressed={active}
                onClick={() => { setCategory(value); key.current = null; }}
                className={`flex min-h-12 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-semibold transition-colors ${active ? 'border-primary/40 bg-primary/[0.07] text-primary' : 'border-border hover:bg-muted/50'}`}>
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-primary' : 'text-muted-foreground'}`} aria-hidden="true" />
                <span className="min-w-0">{categories[value]}</span>
              </button>;
            })}
          </div>
        </fieldset>
        <label className={label}>Message
          <textarea required maxLength={1000} rows={6} value={message} disabled={busy || loading || failed}
            onChange={(event) => { setMessage(event.target.value); key.current = null; }}
            placeholder="Décrivez le point à vérifier : mois concerné, fait constaté, correction attendue."
            className={`${field} mt-1.5 min-h-32 resize-y leading-6`} />
          <span className="mt-1 block text-[11px] font-normal text-muted-foreground">{message.length} / 1000</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || loading || failed || !message.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Envoyer la contestation
          </button>
        </div>
      </form>
    </section>

    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
          <Clock3 className="h-4 w-4 text-primary" aria-hidden="true" />En attente<span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground">{open.length}</span>
        </p>
        {!loading && <button type="button" onClick={() => setReload((value) => value + 1)} className="text-[11px] font-semibold text-primary underline-offset-2 hover:underline">Actualiser</button>}
      </div>
      {loading ? <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement…</div>
        : !failed && <List items={open} busy={busy} onCancel={(dispute) => { if (window.confirm('Annuler cette contestation ?')) void mutate('PATCH', { action: 'cancel', id: dispute.id, version: dispute.version }); }} />}
    </section>

    {!loading && !failed && closed.length > 0 && <section className="space-y-3">
      <p className="flex items-center gap-2 px-1 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
        <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />Traitées<span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground">{closed.length}</span>
      </p>
      <List items={closed} busy={busy} />
    </section>}

  </div>;
}

export function DisputeReview({ enabled }: { enabled: boolean }) {
  const [openItems, setOpenItems] = useState<{ id: string; collaboratorId: string; firstName: string; lastName: string; category: DisputeCategory; createdAt: string }[] | null>(null);
  const [people, setPeople] = useState<Collaborator[]>([]);
  const [person, setPerson] = useState('');
  const [items, setItems] = useState<Dispute[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useRhNotice('error');
  const [notice, setNotice] = useRhNotice('success');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetchRedaction('/api/redaction/rh/collaborateurs', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(); setPeople((await response.json()).collaborators.filter((item: Collaborator) => !item.archived)); })
      .catch(() => { if (!controller.signal.aborted) setError('Chargement des dossiers impossible.'); });
    return () => controller.abort();
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setOpenItems(null);
    fetchRedaction('/api/redaction/rh/contestations?status=open', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(); setOpenItems((await response.json()).disputes); })
      .catch(() => { if (!controller.signal.aborted) setOpenItems(null); });
    return () => controller.abort();
  }, [enabled, reload]);

  useEffect(() => {
    setItems([]); setFailed(false);
    if (!person || !enabled) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true); setError('');
    fetchRedaction(`/api/redaction/rh/contestations?${new URLSearchParams({ collaboratorId: person })}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(); setItems((await response.json()).disputes); })
      .catch(() => { if (!controller.signal.aborted) { setFailed(true); setError('Chargement des contestations impossible.'); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [person, enabled, reload]);

  async function answer(dispute: Dispute, response: string) {
    if (!disputeText(response) || !window.confirm('Envoyer cette réponse définitive au collaborateur ?')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await fetchRedaction('/api/redaction/rh/contestations', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: dispute.id, version: dispute.version, response }) });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || 'Réponse impossible.');
      setNotice('Réponse enregistrée.');
      setReload((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Réponse impossible.'); }
    finally { setBusy(false); }
  }

  if (!enabled) return <section className="rounded-2xl border border-border bg-card p-5"><p className="text-sm text-muted-foreground">Fonction désactivée par défaut.</p></section>;

  return <div className="space-y-4">
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="border-b border-border/70 p-4 sm:p-5">
        <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
          <Clock3 className="h-4 w-4 text-primary" aria-hidden="true" />À traiter<span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground">{openItems?.length ?? '…'}</span>
        </p>
      </div>
      {error && <p role="alert" className="flex items-center gap-2 border-b border-border/70 bg-red-500/[0.07] px-4 py-3 text-sm text-red-700 dark:text-red-300"><AlertCircle className="h-4 w-4 shrink-0" />{error}</p>}
      {notice && <p role="status" className="border-b border-border/70 bg-emerald-500/[0.07] px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>}
      {openItems === null
        ? <p className="px-4 py-5 text-sm text-muted-foreground">Chargement…</p>
        : openItems.length === 0
          ? <div className="p-8 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500/60" aria-hidden="true" /><p className="mt-2 text-sm text-muted-foreground">Aucune contestation en attente.</p></div>
          : <ul className="divide-y divide-border/70">
            {openItems.map((dispute) => {
              const Icon = icons[dispute.category];
              return <li key={dispute.id}>
                <button type="button" disabled={busy} onClick={() => setPerson(dispute.collaboratorId)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40 disabled:opacity-60 ${person === dispute.collaboratorId ? 'bg-primary/[0.06]' : ''}`}>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Icon className="h-4 w-4" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{dispute.firstName} {dispute.lastName}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{categories[dispute.category]} · {longDate(dispute.createdAt)}</span>
                  </span>
                  <span className="shrink-0 text-[11px] font-semibold text-primary">Ouvrir</span>
                </button>
              </li>;
            })}
          </ul>}
    </section>

    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <label className={label}>Collaborateur
        <span className="relative mt-1.5 block">
          <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <select value={person} disabled={busy} onChange={(event) => { setPerson(event.target.value); setNotice(''); }} className={`${field} mt-0 pl-9`}>
            <option value="">Sélectionner…</option>
            {person && !people.some((item) => item.id === person) && <option value={person}>Dossier sélectionné</option>}
            {people.map((item) => <option key={item.id} value={item.id}>{item.firstName} {item.lastName} — {item.team}</option>)}
          </select>
        </span>
      </label>
    </section>

    {person && <div className="space-y-3">
      {loading ? <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement…</div>
        : !failed && <List items={items} busy={busy} onAnswer={(dispute, response) => void answer(dispute, response)} />}
    </div>}
  </div>;
}
