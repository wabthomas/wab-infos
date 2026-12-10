'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCheck, Clock3, MessageCircle, Send, ShieldCheck } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { useRhNotice } from './use-rh-notice';
import { RichMessage, UnreadBadge, type LinkPreviewData } from './chat-whatsapp';

type Thread = {
  id: string;
  title: string;
  kind?: 'group' | 'private';
  lastMessageAt: string | null;
  lastBody: string | null;
  unread?: number;
};

type Message = {
  id: string;
  body: string;
  createdAt: string;
  firstName: string;
  lastName: string;
  rh: boolean;
  fileExpiresAt?: string | null;
};

const api = '/api/redaction/rh/chat';

const shortDate = (value: string | null) => value
  ? new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
  : '';

/** Boîte RH : les messages adressés au service, avec réponse signée « Équipe RH ». */
export function RhChatInbox() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [room, setRoom] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useRhNotice('error');
  const [previews, setPreviews] = useState<Record<string, LinkPreviewData | null>>({});
  const [people, setPeople] = useState<Array<{ id: string; firstName: string; lastName: string }>>([]);
  const [starting, setStarting] = useState(false);
  const requested = useRef(new Set<string>());
  const bottom = useRef<HTMLDivElement>(null);
  const roomRef = useRef(room);
  roomRef.current = room;

  const loadThreads = useCallback(async () => {
    try {
      const response = await fetchRedaction(api, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Boîte RH indisponible.');
      setThreads(data.rooms ?? []);
      setRoom(current => current || data.rooms?.[0]?.id || '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Boîte RH indisponible.');
    } finally {
      setLoading(false);
    }
  }, [setError]);

  const loadThread = useCallback(async () => {
    if (!room) return;
    try {
      const response = await fetchRedaction(`${api}?room=${encodeURIComponent(room)}`, { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (roomRef.current !== room) return;
      setMessages(data.messages ?? []);
      // Ouvrir une demande la marque lue : le badge du fil retombe.
      void fetchRedaction('/api/redaction/rh/mon-espace/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'read', roomId: room }) })
        .then(response => { if (response.ok) setThreads(current => current.map(item => item.id === room ? { ...item, unread: 0 } : item)); })
        .catch(() => undefined);
    } catch { /* nouvelle tentative au prochain cycle */ }
  }, [room]);

  useEffect(() => {
    void loadThreads();
    const timer = window.setInterval(() => void loadThreads(), 20_000);
    return () => window.clearInterval(timer);
  }, [loadThreads]);

  // Collaborateurs joignables : permet de démarrer une discussion depuis la boîte RH.
  useEffect(() => {
    void fetchRedaction('/api/redaction/rh/collaborateurs', { cache: 'no-store' })
      .then(async response => { if (!response.ok) return; const data = await response.json(); setPeople((data.collaborators ?? []).filter((item: { archived?: boolean }) => !item.archived)); })
      .catch(() => undefined);
  }, []);

  async function startWith(collaboratorId: string) {
    if (!collaboratorId) return;
    setStarting(true); setError('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/mon-espace/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'private_room', collaboratorId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Discussion impossible.');
      await loadThreads();
      if (data.room?.id) setRoom(data.room.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Discussion impossible.'); }
    finally { setStarting(false); }
  }

  useEffect(() => {
    setMessages([]);
    void loadThread();
    const timer = window.setInterval(() => void loadThread(), 6_000);
    return () => window.clearInterval(timer);
  }, [loadThread]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [messages]);

  useEffect(() => {
    for (const message of messages) {
      if (requested.current.has(message.id) || !/https?:\/\//i.test(message.body)) continue;
      requested.current.add(message.id);
      void fetchRedaction('/api/redaction/rh/mon-espace/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'link_preview', url: message.body }) })
        .then(async response => { const data = await response.json(); if (response.ok) setPreviews(current => ({ ...current, [message.id]: data.preview })); })
        .catch(() => undefined);
    }
  }, [messages]);

  async function reply(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || !room || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetchRedaction(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room, body: text }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Réponse impossible.');
      setText('');
      await loadThread();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Réponse impossible.');
    } finally {
      setBusy(false);
    }
  }

  const active = threads.find(item => item.id === room);

  return <section aria-label="Messages adressés au RH" className="grid min-h-[520px] overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-[19rem_minmax(0,1fr)]">
    <aside aria-label="Demandes reçues" className="hidden min-h-0 flex-col border-r border-border bg-muted/20 md:flex">
      <div className="border-b border-border px-4 py-3">
        <p className="text-sm font-bold">Boîte RH</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{threads.length} demande{threads.length > 1 ? 's' : ''} reçue{threads.length > 1 ? 's' : ''}</p>
      </div>
      {people.length > 0 && <label className="block border-b border-border px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Nouvelle discussion
        <select aria-label="Écrire à un collaborateur" disabled={starting} value="" onChange={event => void startWith(event.target.value)} className="mt-1 block min-h-10 w-full rounded-xl border border-border bg-background px-2 text-sm font-normal normal-case tracking-normal text-foreground disabled:opacity-60"><option value="">Choisir un collaborateur…</option>{people.map(person => <option key={person.id} value={person.id}>{person.firstName} {person.lastName}</option>)}</select>
      </label>}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && <p className="px-4 py-4 text-sm text-muted-foreground">Chargement…</p>}
        {!loading && !threads.length && <p className="px-4 py-4 text-sm text-muted-foreground">Aucun message adressé au RH pour le moment.</p>}
        {threads.map(thread => <button key={thread.id} type="button" onClick={() => setRoom(thread.id)} aria-current={room === thread.id ? 'page' : undefined}
          className={`block w-full border-b border-border/60 px-4 py-3 text-left transition-colors ${room === thread.id ? 'bg-primary/[0.06]' : 'hover:bg-muted/40'}`}>
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold">{thread.title}</span>
            <span className="flex shrink-0 items-center gap-1.5"><time dateTime={thread.lastMessageAt ?? undefined} className="text-[11px] text-muted-foreground">{shortDate(thread.lastMessageAt)}</time><UnreadBadge count={thread.unread ?? 0} /></span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{thread.lastBody || 'Message sans texte'}</span>
        </button>)}
      </div>
    </aside>

    <div className="flex min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><MessageCircle className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold">{active?.title ?? 'Messages au RH'}</h2>
          <p className="text-[11px] text-muted-foreground">Réponse au nom du service RH</p>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[#faf7f8] p-4 dark:bg-background">
        {!active && !loading && <p className="py-10 text-center text-sm text-muted-foreground">Sélectionnez une demande pour lire et répondre.</p>}
        {active && !messages.length && <p className="py-10 text-center text-sm text-muted-foreground">Chargement des messages…</p>}
        {messages.map(message => <article key={message.id} className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${message.rh ? 'ml-auto bg-primary text-primary-foreground' : 'bg-card'}`}>
          <p className={`text-[11px] font-semibold ${message.rh ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>
            {message.rh ? 'Équipe RH' : `${message.firstName} ${message.lastName}`}
          </p>
          <div className="mt-1"><RichMessage body={message.body} own={message.rh} preview={previews[message.id]} />{!message.body && <p className="text-sm">Pièce jointe</p>}</div>
          {message.fileExpiresAt && <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold opacity-80"><Clock3 className="h-3 w-3" aria-hidden="true" />Pièce jointe éphémère</p>}
          <p className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${message.rh ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
            {shortDate(message.createdAt)}{message.rh && <CheckCheck className="h-3 w-3" />}
          </p>
        </article>)}
        <div ref={bottom} />
      </div>

      <form onSubmit={reply} className="flex items-end gap-2 border-t border-border bg-card p-3">
        <textarea rows={1} value={text} maxLength={4000} disabled={!active || busy} onChange={event => setText(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
          placeholder={active ? 'Répondre au collaborateur…' : 'Sélectionnez une demande'}
          aria-label="Réponse RH"
          className="max-h-36 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 disabled:opacity-60" />
        <button type="submit" disabled={!active || busy || !text.trim()} aria-label="Envoyer la réponse"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground disabled:opacity-40">
          <Send className="h-4 w-4" />
        </button>
      </form>
      <p className="flex items-center gap-1.5 border-t border-border/60 bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5" /> Le collaborateur voit la réponse comme venant de l’équipe RH, pas d’une personne.
      </p>
    </div>
  </section>;
}
