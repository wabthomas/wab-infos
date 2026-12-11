'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCheck,
  Clock3,
  Forward,
  MessageCircle,
  Paperclip,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { useEditorKeyboardInset } from '@/lib/redaction/use-editor-keyboard-inset';
import { DEFAULT_CHAT_MAX_CHARS } from '@/lib/redaction/rh/message-limits-config';
import { useRhNotice } from './use-rh-notice';
import { RichMessage, UnreadBadge, type LinkPreviewData } from './chat-whatsapp';
import { ForwardToDisputesModal, type ForwardChatCandidate } from './forward-to-disputes-modal';

type Thread = {
  id: string;
  title: string;
  kind?: 'group' | 'private';
  collaboratorId?: string | null;
  lastMessageAt: string | null;
  lastBody: string | null;
  unread?: number;
};

type CollaboratorItem = { id: string; firstName: string; lastName: string; jobTitle?: string | null };

type Message = {
  id: string;
  senderId?: string;
  body: string;
  createdAt: string;
  fileName?: string | null;
  fileMime?: string | null;
  firstName: string;
  lastName: string;
  rh: boolean;
  fileExpiresAt?: string | null;
};

const api = '/api/redaction/rh/chat';

const shortDate = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
    : '';

/** Boîte RH : les messages adressés au service, avec réponse signée « Équipe RH ». */
export function RhChatInbox() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [room, setRoom] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [maxChars, setMaxChars] = useState(DEFAULT_CHAT_MAX_CHARS);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useRhNotice('error');
  const [previews, setPreviews] = useState<Record<string, LinkPreviewData | null>>({});
  const [people, setPeople] = useState<CollaboratorItem[]>([]);
  const [starting, setStarting] = useState(false);
  const [query, setQuery] = useState('');
  const [mobileView, setMobileView] = useState<'list' | 'conversation'>('list');
  const [canForwardToDisputes, setCanForwardToDisputes] = useState(false);
  const [forwardCandidate, setForwardCandidate] = useState<ForwardChatCandidate | null>(null);

  const { keyboardInset } = useEditorKeyboardInset();
  const [inboxHeight, setInboxHeight] = useState('calc(100dvh - 11rem)');
  const section = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const composer = useRef<HTMLFormElement>(null);
  const requested = useRef(new Set<string>());
  const bottom = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const roomRef = useRef(room);
  roomRef.current = room;

  useEffect(() => {
    const visual = window.visualViewport;
    const resize = () => {
      const top = section.current?.getBoundingClientRect().top ?? 120;
      const nav = document.querySelector('.redaction-mobile-nav')?.getBoundingClientRect().height ?? 0;
      const visualBottom = (visual?.height ?? window.innerHeight) + (visual?.offsetTop ?? 0);
      const keyboardBottom = window.innerHeight - Math.max(0, keyboardInset);
      const viewportBottom = Math.max(120, Math.min(visualBottom, keyboardBottom));
      const pad = window.innerWidth < 1024 ? 12 : 20;
      setInboxHeight(`${Math.max(240, viewportBottom - Math.max(0, top) - nav - pad)}px`);
      if (document.activeElement === input.current) {
        window.setTimeout(() => composer.current?.scrollIntoView({ block: 'nearest' }), 80);
      }
    };
    resize();
    const frame = window.requestAnimationFrame(resize);
    const delayed = window.setTimeout(resize, 100);
    window.addEventListener('resize', resize);
    visual?.addEventListener('resize', resize);
    visual?.addEventListener('scroll', resize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(delayed);
      window.removeEventListener('resize', resize);
      visual?.removeEventListener('resize', resize);
      visual?.removeEventListener('scroll', resize);
    };
  }, [mobileView, keyboardInset]);

  const loadThreads = useCallback(async () => {
    try {
      const response = await fetchRedaction(api, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Boîte RH indisponible.');
      setThreads(data.rooms ?? []);
      setCanForwardToDisputes(data.canForwardToDisputes === true);
      if (typeof data.maxChars === 'number' && data.maxChars >= 500) {
        setMaxChars(data.maxChars);
      }
      setRoom((current) => current || data.rooms?.[0]?.id || '');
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
      if (typeof data.canForwardToDisputes === 'boolean') {
        setCanForwardToDisputes(data.canForwardToDisputes);
      }
      if (typeof data.maxChars === 'number' && data.maxChars >= 500) {
        setMaxChars(data.maxChars);
      }
      // Ouvrir une demande la marque lue : le badge du fil retombe.
      void fetchRedaction('/api/redaction/rh/mon-espace/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'read', roomId: room }),
      })
        .then((res) => {
          if (res.ok) setThreads((current) => current.map((item) => (item.id === room ? { ...item, unread: 0 } : item)));
        })
        .catch(() => undefined);
    } catch {
      /* nouvelle tentative au prochain cycle */
    }
  }, [room]);

  useEffect(() => {
    void loadThreads();
    const timer = window.setInterval(() => void loadThreads(), 20_000);
    return () => window.clearInterval(timer);
  }, [loadThreads]);

  // Collaborateurs joignables : permet de démarrer une discussion depuis la boîte RH.
  useEffect(() => {
    void fetchRedaction('/api/redaction/rh/collaborateurs', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        setPeople((data.collaborators ?? []).filter((item: { archived?: boolean }) => !item.archived));
      })
      .catch(() => undefined);
  }, []);

  async function startWith(collaboratorId: string) {
    if (!collaboratorId) return;
    setStarting(true);
    setError('');
    try {
      const response = await fetchRedaction(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start_rh_thread', collaboratorId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Discussion impossible.');
      await loadThreads();
      if (data.room?.id) {
        setRoom(data.room.id);
        setMobileView('conversation');
        setQuery('');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Discussion impossible.');
    } finally {
      setStarting(false);
    }
  }

  useEffect(() => {
    setMessages([]);
    nearBottom.current = true;
    void loadThread();
    const timer = window.setInterval(() => void loadThread(), 6_000);
    return () => window.clearInterval(timer);
  }, [loadThread]);

  useEffect(() => {
    if (nearBottom.current) bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages, room]);

  useEffect(() => {
    for (const message of messages) {
      if (requested.current.has(message.id) || !/https?:\/\//i.test(message.body)) continue;
      requested.current.add(message.id);
      void fetchRedaction('/api/redaction/rh/mon-espace/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'link_preview', url: message.body }),
      })
        .then(async (response) => {
          const data = await response.json();
          if (response.ok) setPreviews((current) => ({ ...current, [message.id]: data.preview }));
        })
        .catch(() => undefined);
    }
  }, [messages]);

  async function reply(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || !room || busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetchRedaction(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room, body: text }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Réponse impossible.');
      setText('');
      nearBottom.current = true;
      await loadThread();
      input.current?.focus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Réponse impossible.');
    } finally {
      setBusy(false);
    }
  }

  const active = threads.find((item) => item.id === room);
  const normalizedQuery = query.trim().toLocaleLowerCase('fr');
  const activeCollaboratorIds = new Set(threads.map((item) => item.collaboratorId).filter((id): id is string => Boolean(id)));
  const filteredThreads = threads.filter(
    (thread) => !normalizedQuery || `${thread.title} ${thread.lastBody ?? ''}`.toLocaleLowerCase('fr').includes(normalizedQuery),
  );
  const filteredPeople = people.filter(
    (person) =>
      !activeCollaboratorIds.has(person.id) &&
      (!normalizedQuery || `${person.firstName} ${person.lastName} ${person.jobTitle ?? ''}`.toLocaleLowerCase('fr').includes(normalizedQuery)),
  );
  const fileUrl = (id: string) => `/api/redaction/rh/mon-espace/chat/fichiers/${id}`;

  return (
    <section
      ref={section}
      data-no-pull-refresh="true"
      aria-label="Messages adressés au RH"
      style={{ '--rh-inbox-height': inboxHeight } as React.CSSProperties}
      className="grid h-[var(--rh-inbox-height)] min-h-0 overflow-hidden rounded-2xl border border-border bg-card md:h-[min(76vh,800px)] md:min-h-[540px] md:grid-cols-[20rem_minmax(0,1fr)]"
    >
      <aside aria-label="Demandes reçues" className={`min-h-0 flex-col border-r border-border bg-card md:flex ${mobileView === 'list' ? 'flex' : 'hidden'}`}>
        <div className="shrink-0 border-b border-border px-4 py-3">
          <p className="text-sm font-bold">Discussions RH</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {threads.length} discussion{threads.length > 1 ? 's' : ''}
          </p>
          <div className="mt-2.5 flex items-center gap-2 rounded-full bg-muted/70 px-3 py-1.5">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Rechercher un collaborateur"
              placeholder="Rechercher un collaborateur…"
              className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Effacer la recherche" className="text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {loading && <p className="px-4 py-4 text-sm text-muted-foreground">Chargement…</p>}
          {!loading && !filteredThreads.length && !filteredPeople.length && (
            <p className="px-4 py-4 text-sm text-muted-foreground">Aucun message ou collaborateur trouvé.</p>
          )}
          {filteredThreads.map((thread) => (
            <button
              key={thread.id}
              type="button"
              onClick={() => {
                setRoom(thread.id);
                setMobileView('conversation');
              }}
              aria-current={room === thread.id ? 'page' : undefined}
              className={`flex w-full items-center gap-3 border-b border-border/60 px-4 py-3 text-left transition-colors ${
                room === thread.id ? 'bg-primary/[0.08]' : 'hover:bg-muted/40'
              }`}
            >
              <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary/10 font-bold text-primary">
                {thread.title.trim().charAt(0).toUpperCase() || <MessageCircle className="h-5 w-5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{thread.title}</span>
                  <time dateTime={thread.lastMessageAt ?? undefined} className="shrink-0 text-[11px] text-muted-foreground">
                    {shortDate(thread.lastMessageAt)}
                  </time>
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-muted-foreground">{thread.lastBody || 'Message sans texte'}</span>
                  <UnreadBadge count={thread.unread ?? 0} />
                </span>
              </span>
            </button>
          ))}
          {filteredPeople.length > 0 && (
            <>
              <p className="bg-muted/30 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Collaborateurs</p>
              {filteredPeople.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  disabled={starting}
                  onClick={() => void startWith(person.id)}
                  className="flex w-full items-center gap-3 border-b border-border/40 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 disabled:opacity-50"
                >
                  <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary/10 font-bold text-primary">
                    {person.firstName.trim().charAt(0).toUpperCase() || <MessageCircle className="h-5 w-5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {person.firstName} {person.lastName}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {person.jobTitle?.trim() || 'Appuyer pour démarrer une discussion'}
                    </span>
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      </aside>

      <div className={`min-h-0 flex-col md:flex ${mobileView === 'conversation' ? 'flex' : 'hidden'}`}>
        <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
          <button
            type="button"
            aria-label="Retour aux discussions"
            onClick={() => setMobileView('list')}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-muted md:hidden"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <MessageCircle className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold">{active?.title ?? 'Messages au RH'}</h2>
            <p className="text-[11px] text-muted-foreground">Réponse au nom du service RH</p>
          </div>
        </header>

        {error && (
          <p role="alert" className="flex shrink-0 items-center gap-2 border-b border-border bg-red-500/10 px-4 py-2 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{error}</span>
            <button type="button" onClick={() => setError('')} className="font-semibold underline">
              Fermer
            </button>
          </p>
        )}

        <div
          onScroll={(event) => {
            const node = event.currentTarget;
            nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 110;
          }}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#faf7f8] p-4 dark:bg-background"
        >
          {!active && !loading && <p className="py-10 text-center text-sm text-muted-foreground">Sélectionnez une demande pour lire et répondre.</p>}
          {active && !messages.length && <p className="py-10 text-center text-sm text-muted-foreground">Chargement des messages…</p>}
          {messages.map((message) => {
            const collaboratorId = message.senderId || active?.collaboratorId || '';
            const canForward = canForwardToDisputes && !message.rh && Boolean(collaboratorId);
            return (
              <article
                key={message.id}
                className={`w-fit max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                  message.rh ? 'ml-auto bg-primary text-primary-foreground' : 'bg-card'
                }`}
              >
                <p className={`text-[11px] font-semibold ${message.rh ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>
                  {message.rh ? 'Équipe RH' : `${message.firstName} ${message.lastName}`}
                </p>
                <div className="mt-1">
                  <RichMessage body={message.body} own={message.rh} preview={previews[message.id]} />
                  {!message.body && !message.fileName && <p className="text-sm">Pièce jointe</p>}
                </div>
                {message.fileMime?.startsWith('image/') && (
                  <img src={fileUrl(message.id)} alt={message.fileName ?? 'Image partagée'} className="mt-2 max-h-60 max-w-full rounded-xl object-contain" />
                )}
                {message.fileMime?.startsWith('audio/') ? (
                  <audio controls src={fileUrl(message.id)} className="mt-2 max-w-full" />
                ) : message.fileName && !message.fileMime?.startsWith('image/') ? (
                  <a
                    href={fileUrl(message.id)}
                    className="mt-2 flex items-center gap-1.5 break-all underline"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Paperclip className="h-4 w-4 shrink-0" />
                    {message.fileName}
                  </a>
                ) : null}
                {message.fileExpiresAt && (
                  <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold opacity-80">
                    <Clock3 className="h-3 w-3" aria-hidden="true" />
                    Pièce jointe éphémère
                  </p>
                )}
                <div
                  className={`mt-1.5 flex flex-wrap items-center justify-end gap-2 text-[10px] ${
                    message.rh ? 'text-primary-foreground/70' : 'text-muted-foreground'
                  }`}
                >
                  {canForward && (
                    <button
                      type="button"
                      onClick={() =>
                        setForwardCandidate({
                          chatMessageId: message.id,
                          collaboratorId,
                          collaboratorName: `${message.firstName} ${message.lastName}`.trim(),
                          body: message.body,
                          fileName: message.fileName,
                          createdAt: message.createdAt,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-semibold text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                    >
                      <Forward className="h-3 w-3" aria-hidden="true" />
                      Transférer aux Contestations
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1">
                    {shortDate(message.createdAt)}
                    {message.rh && <CheckCheck className="h-3 w-3" />}
                  </span>
                </div>
              </article>
            );
          })}
          <div ref={bottom} />
        </div>

        <form ref={composer} onSubmit={reply} className="flex shrink-0 items-end gap-2 border-t border-border bg-card p-3">
          <div className="flex min-w-0 flex-1 items-end rounded-xl border border-border bg-background focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/30">
            <textarea
              ref={input}
              rows={1}
              value={text}
              maxLength={maxChars}
              disabled={!active || busy}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia('(min-width: 768px)').matches) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              onFocus={() => window.setTimeout(() => composer.current?.scrollIntoView({ block: 'nearest' }), 80)}
              placeholder={active ? 'Répondre au collaborateur…' : 'Sélectionnez une demande'}
              aria-label="Réponse RH"
              className="max-h-36 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-base outline-none disabled:opacity-60"
            />
            {text.length > Math.floor(maxChars * 0.7) && (
              <span className={`shrink-0 pb-2.5 pr-2.5 text-[10px] font-medium tabular-nums ${text.length > Math.floor(maxChars * 0.9) ? 'text-amber-600' : 'text-muted-foreground'}`}>
                {text.length}/{maxChars}
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={!active || busy || !text.trim()}
            aria-label="Envoyer la réponse"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
        <p className="flex shrink-0 items-center gap-1.5 border-t border-border/60 bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" /> Le collaborateur voit la réponse comme venant de l’équipe RH, pas d’une personne.
        </p>
      </div>

      <ForwardToDisputesModal candidate={forwardCandidate} onClose={() => setForwardCandidate(null)} />
    </section>
  );
}
