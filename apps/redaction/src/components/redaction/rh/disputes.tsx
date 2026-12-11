'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  FolderOpen,
  Hash,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { useEditorKeyboardInset } from '@/lib/redaction/use-editor-keyboard-inset';
import {
  DISPUTE_CATEGORY_META,
  disputeText,
  fallbackDossierNumber,
  isDisputeClosed,
  validateDispute,
  type Dispute,
  type DisputeCategory,
  type DisputeMessage,
} from '@/lib/redaction/rh/disputes';
import { DEFAULT_DISPUTE_MAX_CHARS } from '@/lib/redaction/rh/message-limits-config';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';
import type { AdminDisputeSummary } from '@/lib/redaction/rh/disputes-db';
import { useRhNotice } from './use-rh-notice';

const icons: Record<DisputeCategory, typeof Wallet> = {
  remuneration: Wallet,
  prestation: Clock3,
  rapport: FileText,
  autre: MessageSquare,
};

const statuses = {
  open: {
    label: 'Ouvert',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    Icon: FolderOpen,
  },
  answered: {
    label: 'Fermé (répondu)',
    className: 'border-border bg-muted text-muted-foreground',
    Icon: CheckCircle2,
  },
  closed: {
    label: 'Fermé',
    className: 'border-border bg-muted text-muted-foreground',
    Icon: Lock,
  },
  cancelled: {
    label: 'Annulé',
    className: 'border-border bg-muted text-muted-foreground',
    Icon: XCircle,
  },
} as const;

type FilterTab = 'open' | 'closed' | 'all';

function safeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function longDate(value: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function shortTime(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  return sameDay
    ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

function dossierCode(dispute: Pick<Dispute, 'id' | 'dossierNumber' | 'createdAt'>): string {
  return dispute.dossierNumber || fallbackDossierNumber(dispute.id, dispute.createdAt);
}

function threadMessages(dispute: Dispute): DisputeMessage[] {
  if (dispute.messages && dispute.messages.length > 0) return dispute.messages;
  const fallback: DisputeMessage[] = [
    {
      id: `${dispute.id}-initial`,
      senderRole: 'collaborator',
      body: dispute.message,
      emailedAt: null,
      createdAt: dispute.createdAt,
    },
  ];
  if (dispute.response) {
    fallback.push({
      id: `${dispute.id}-response`,
      senderRole: 'rh',
      body: dispute.response,
      emailedAt: null,
      createdAt: dispute.resolvedAt ?? dispute.createdAt,
    });
  }
  return fallback;
}

function StatusBadge({ status, lastMessageBy }: { status: Dispute['status']; lastMessageBy?: Dispute['lastMessageBy'] }) {
  if (status === 'open' && lastMessageBy === 'rh') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-400">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Répondu · Ouvert
      </span>
    );
  }
  if (status === 'open') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
        <Clock3 className="h-3 w-3" aria-hidden="true" />
        En attente RH
      </span>
    );
  }
  const { label: text, className, Icon } = statuses[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${className}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {text}
    </span>
  );
}

function CategoryBadge({ category }: { category: DisputeCategory }) {
  const Icon = icons[category];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/[0.08] px-2.5 py-0.5 text-[11px] font-semibold text-primary">
      <Icon className="h-3 w-3" aria-hidden="true" />
      {DISPUTE_CATEGORY_META[category].label}
    </span>
  );
}

function DossierBadge({ number }: { number: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
      <Hash className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
      {number}
    </span>
  );
}

/**
 * Calcule une hauteur dynamique pour la vue Support Chat afin que le champ message
 * monte au-dessus du clavier actif sur navigateur mobile et APK Android.
 */
function useSupportChatHeight(
  sectionRef: React.RefObject<HTMLElement | null>,
  inputRef: React.RefObject<HTMLTextAreaElement | null>,
  composerRef: React.RefObject<HTMLFormElement | null>,
  depsKey: string,
) {
  const { keyboardInset } = useEditorKeyboardInset();
  const [chatHeight, setChatHeight] = useState('calc(100dvh - 11rem)');

  useEffect(() => {
    const visual = window.visualViewport;
    const resize = () => {
      const top = sectionRef.current?.getBoundingClientRect().top ?? 120;
      const nav = document.querySelector('.redaction-mobile-nav')?.getBoundingClientRect().height ?? 0;
      const visualBottom = (visual?.height ?? window.innerHeight) + (visual?.offsetTop ?? 0);
      const keyboardBottom = window.innerHeight - Math.max(0, keyboardInset);
      const viewportBottom = Math.max(120, Math.min(visualBottom, keyboardBottom));
      const pad = window.innerWidth < 1024 ? 12 : 20;
      setChatHeight(`${Math.max(240, viewportBottom - Math.max(0, top) - nav - pad)}px`);
      if (document.activeElement === inputRef.current) {
        window.setTimeout(() => composerRef.current?.scrollIntoView({ block: 'nearest' }), 80);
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
  }, [sectionRef, inputRef, composerRef, keyboardInset, depsKey]);

  return chatHeight;
}

/**
 * Liste de choix de sujet : lorsque l'utilisateur sélectionne un sujet, les autres sont masqués
 * et un bouton « Changer de sujet » permet de rouvrir la liste à tout moment.
 */
function SubjectPicker({
  selected,
  open,
  disabled,
  onSelect,
  onToggleOpen,
}: {
  selected: DisputeCategory | null;
  open: boolean;
  disabled: boolean;
  onSelect: (category: DisputeCategory) => void;
  onToggleOpen: (next: boolean) => void;
}) {
  if (selected && !open) {
    const Icon = icons[selected];
    const meta = DISPUTE_CATEGORY_META[selected];
    return (
      <div className="rounded-2xl border border-primary/25 bg-primary/[0.04] p-3.5 transition-all">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Sujet sélectionné</p>
              <p className="truncate text-sm font-semibold text-foreground">{meta.label}</p>
              <p className="truncate text-xs text-muted-foreground">{meta.description}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onToggleOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:text-primary disabled:opacity-50"
          >
            Changer de sujet
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-3.5 shadow-sm">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">Choisissez le sujet du dossier</p>
          <p className="text-xs text-muted-foreground">Sélectionnez un sujet pour continuer votre message.</p>
        </div>
        {selected && (
          <button
            type="button"
            onClick={() => onToggleOpen(false)}
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Masquer
          </button>
        )}
      </div>
      <div role="radiogroup" aria-label="Sujet de la contestation" className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(DISPUTE_CATEGORY_META) as DisputeCategory[]).map((value) => {
          const Icon = icons[value];
          const meta = DISPUTE_CATEGORY_META[value];
          const active = selected === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onSelect(value)}
              className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-all disabled:opacity-50 ${
                active
                  ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/20'
                  : 'border-border bg-background hover:border-primary/40 hover:bg-muted/40'
              }`}
            >
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                  active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{meta.label}</span>
                  {active && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
                </span>
                <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">{meta.description}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Champ de rédaction emprunté au Chat RH (bulle arrondie, hauteur auto-extensible,
 * envoi par Entrée sur ordinateur, bouton circulaire dégradé).
 */
function SupportComposer({
  inputRef,
  composerRef,
  value,
  placeholder,
  disabled,
  busy,
  maxChars = DEFAULT_DISPUTE_MAX_CHARS,
  onChange,
  onSubmit,
  hint,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  composerRef: React.RefObject<HTMLFormElement | null>;
  value: string;
  placeholder: string;
  disabled: boolean;
  busy: boolean;
  maxChars?: number;
  onChange: (next: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  hint?: string;
}) {
  useEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 144)}px`;
  }, [value, inputRef]);

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 768px)').matches
    ) {
      event.preventDefault();
      if (!busy && !disabled && disputeText(value, maxChars)) {
        event.currentTarget.form?.requestSubmit();
      }
    }
  }

  const valid = Boolean(disputeText(value, maxChars));

  return (
    <div className="shrink-0 border-t border-border bg-card px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4 sm:py-3">
      {hint && <p className="mb-1.5 px-1 text-[11px] text-muted-foreground">{hint}</p>}
      <form ref={composerRef} onSubmit={onSubmit} className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 items-end rounded-[1.4rem] border border-border bg-background px-3 py-1.5 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/30">
          <textarea
            ref={inputRef}
            rows={1}
            value={value}
            maxLength={maxChars}
            disabled={disabled || busy}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => window.setTimeout(() => composerRef.current?.scrollIntoView({ block: 'nearest' }), 80)}
            placeholder={placeholder}
            aria-label={placeholder}
            className="max-h-36 min-h-7 w-full min-w-0 resize-none overflow-y-auto bg-transparent px-1 py-1 text-base leading-6 outline-none placeholder:text-muted-foreground disabled:opacity-60"
          />
          {value.length > 0 && (
            <span className={`shrink-0 pb-1.5 pl-1.5 text-[10px] font-medium tabular-nums ${value.length > Math.floor(maxChars * 0.9) ? 'text-amber-600' : 'text-muted-foreground'}`}>
              {value.length}/{maxChars}
            </span>
          )}
        </div>
        <button
          type="submit"
          disabled={disabled || busy || !valid}
          aria-label="Envoyer le message"
          title="Envoyer le message"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#c41e3a] to-[#1d3557] text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-40 md:bg-primary md:text-primary-foreground"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
        </button>
      </form>
    </div>
  );
}

function MessageTimeline({
  dispute,
  viewerRole,
  collaboratorLabel,
  bottomRef,
}: {
  dispute: Dispute;
  viewerRole: 'collaborator' | 'rh';
  collaboratorLabel?: string;
  bottomRef: React.RefObject<HTMLDivElement | null>;
}) {
  const messages = threadMessages(dispute);
  const code = dossierCode(dispute);
  const closed = isDisputeClosed(dispute.status);

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#f8f9fb] p-3.5 dark:bg-[#141824] sm:p-5">
      <div className="mx-auto max-w-md rounded-xl border border-border/80 bg-card/90 px-3.5 py-2 text-center text-xs text-muted-foreground shadow-xs">
        <p className="font-semibold text-foreground">Dossier {code} ouvert le {longDate(dispute.createdAt)}</p>
        <p className="mt-0.5">Sujet : {DISPUTE_CATEGORY_META[dispute.category].label}</p>
      </div>

      {messages.map((msg) => {
        const own = msg.senderRole === viewerRole;
        const isRh = msg.senderRole === 'rh';
        return (
          <article
            key={msg.id}
            className={`w-fit max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs sm:max-w-[76%] ${
              own
                ? 'ml-auto rounded-br-md bg-[#fde3e8] text-[#3b0a15] dark:bg-[#7d1326] dark:text-white md:bg-primary md:text-primary-foreground md:dark:bg-primary'
                : 'rounded-bl-md border border-border bg-card text-foreground'
            }`}
          >
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold opacity-80">
              {isRh ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 text-primary dark:text-rose-300" aria-hidden="true" />
                  <span>Service RH</span>
                </>
              ) : (
                <span>{own ? 'Vous' : collaboratorLabel || 'Collaborateur'}</span>
              )}
            </div>
            <p className="whitespace-pre-wrap break-words leading-6">{msg.body}</p>
            {(msg.sourceChatMessageId || msg.forwardedBy) && (
              <div className="mt-2 rounded-xl border border-border/60 bg-black/[0.04] px-2.5 py-1.5 text-[11px] leading-4 text-muted-foreground dark:bg-white/[0.06]">
                <p className="font-semibold text-foreground">
                  Transféré depuis Chat RH
                  {msg.originCreatedAt ? ` · message du ${longDate(msg.originCreatedAt)}` : ''}
                </p>
                {msg.forwardedBy && <p>Annexé par {msg.forwardedBy}</p>}
                {msg.forwardNote && <p className="mt-0.5 italic">« {msg.forwardNote} »</p>}
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2 text-[10px] opacity-75">
              {isRh && (msg.emailedAt || dispute.status !== 'open') && (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                  <Mail className="h-2.5 w-2.5" aria-hidden="true" />
                  E-mail envoyé
                </span>
              )}
              <time dateTime={msg.createdAt}>{longDate(msg.createdAt)}</time>
            </div>
          </article>
        );
      })}

      {closed && (
        <div className="mx-auto max-w-md rounded-xl border border-border/80 bg-card/90 px-3.5 py-2 text-center text-xs text-muted-foreground shadow-xs">
          <p className="font-semibold text-foreground">
            {dispute.status === 'cancelled'
              ? 'Dossier annulé'
              : `Dossier fermé${dispute.resolvedAt ? ` le ${longDate(dispute.resolvedAt)}` : ''}`}
          </p>
          {dispute.closedBy && <p className="mt-0.5">Clôturé par {dispute.closedBy}</p>}
        </div>
      )}
      <div ref={bottomRef} aria-hidden="true" />
    </div>
  );
}

export function MyDisputes() {
  const [items, setItems] = useState<Dispute[]>([]);
  const [selectedId, setSelectedId] = useState<string | 'new'>('new');
  const [mobileView, setMobileView] = useState<'list' | 'thread'>('list');
  const [filter, setFilter] = useState<FilterTab>('open');
  const [search, setSearch] = useState('');

  // Nouveau dossier : sujet masquable après sélection + brouillon
  const [category, setCategory] = useState<DisputeCategory | null>(null);
  const [pickerOpen, setPickerOpen] = useState(true);
  const [draft, setDraft] = useState('');
  const [replyText, setReplyText] = useState('');
  const [maxChars, setMaxChars] = useState(DEFAULT_DISPUTE_MAX_CHARS);
  const key = useRef<string | null>(null);

  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useRhNotice('error');
  const [notice, setNotice] = useRhNotice('success');
  const [reload, setReload] = useState(0);

  const section = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const composer = useRef<HTMLFormElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const deepLinkedRef = useRef(false);

  const endpoint = '/api/redaction/rh/mon-espace/contestations';
  const chatHeight = useSupportChatHeight(section, input, composer, `${mobileView}:${selectedId}:${pickerOpen}`);

  const loadDisputes = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setFailed(false);
    setError('');
    try {
      const response = await fetchRedaction(endpoint, { cache: 'no-store', signal });
      if (!response.ok) throw new Error();
      const data = await response.json();
      const loaded = (data.disputes ?? []) as Dispute[];
      setItems(loaded);
      if (typeof data.maxChars === 'number' && data.maxChars >= 500) {
        setMaxChars(data.maxChars);
      }

      if (!deepLinkedRef.current && typeof window !== 'undefined') {
        deepLinkedRef.current = true;
        const targetDossier = new URLSearchParams(window.location.search).get('dossier');
        if (targetDossier && loaded.some((d) => d.id === targetDossier)) {
          setSelectedId(targetDossier);
          setMobileView('thread');
          return;
        }
      }
      setSelectedId((current) => {
        if (current === 'new') return loaded.some((d) => d.status === 'open') ? loaded.find((d) => d.status === 'open')!.id : 'new';
        return loaded.some((d) => d.id === current) ? current : loaded[0]?.id ?? 'new';
      });
    } catch {
      if (!signal?.aborted) {
        setFailed(true);
        setError('Chargement des contestations impossible.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [setError]);

  useEffect(() => {
    const controller = new AbortController();
    void loadDisputes(controller.signal);
    return () => controller.abort();
  }, [loadDisputes, reload]);

  const activeDispute = useMemo(
    () => (selectedId === 'new' ? null : items.find((item) => item.id === selectedId) ?? null),
    [items, selectedId],
  );

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [selectedId, activeDispute?.messages?.length, activeDispute?.version]);

  const counts = useMemo(
    () => ({
      open: items.filter((item) => item.status === 'open').length,
      closed: items.filter((item) => item.status !== 'open').length,
      all: items.length,
    }),
    [items],
  );

  const filteredItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('fr');
    return items.filter((item) => {
      if (filter === 'open' && item.status !== 'open') return false;
      if (filter === 'closed' && item.status === 'open') return false;
      if (!query) return true;
      const code = dossierCode(item).toLocaleLowerCase('fr');
      const cat = DISPUTE_CATEGORY_META[item.category].label.toLocaleLowerCase('fr');
      return code.includes(query) || cat.includes(query) || item.message.toLocaleLowerCase('fr').includes(query);
    });
  }, [items, filter, search]);

  async function createDossier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!category) {
      setPickerOpen(true);
      setError('Veuillez d’abord choisir un sujet dans la liste.');
      return;
    }
    key.current ??= safeUuid();
    const payload = { key: key.current, category, message: draft };
    if (!validateDispute(payload, maxChars)) {
      setError(`Vérifiez le sujet et le message (1 à ${maxChars.toLocaleString('fr-FR')} caractères).`);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetchRedaction(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Envoi impossible.');
      const created = data.dispute as Dispute;
      setDraft('');
      setCategory(null);
      setPickerOpen(true);
      key.current = null;
      setItems((current) => [created, ...current.filter((d) => d.id !== created.id)]);
      setSelectedId(created.id);
      setFilter('open');
      setMobileView('thread');
      setNotice(`Dossier ${dossierCode(created)} ouvert et transmis au service RH.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Envoi impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function sendFollowUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeDispute || activeDispute.status !== 'open') return;
    const message = disputeText(replyText, maxChars);
    if (!message) {
      setError(`Vérifiez votre message (1 à ${maxChars.toLocaleString('fr-FR')} caractères).`);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetchRedaction(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reply',
          id: activeDispute.id,
          version: activeDispute.version,
          message,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Envoi impossible.');
      const updated = data.dispute as Dispute;
      setReplyText('');
      setItems((current) => current.map((d) => (d.id === updated.id ? updated : d)));
      setNotice('Message envoyé dans le dossier.');
      input.current?.focus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Envoi impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function closeDossier(dispute: Dispute) {
    if (!window.confirm(`Fermer le dossier ${dossierCode(dispute)} ? L’historique restera consultable.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetchRedaction(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close', id: dispute.id, version: dispute.version }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Fermeture impossible.');
      if (data.dispute) {
        const updated = data.dispute as Dispute;
        setItems((current) => current.map((d) => (d.id === updated.id ? updated : d)));
      } else {
        setReload((value) => value + 1);
      }
      setNotice(`Dossier ${dossierCode(dispute)} fermé.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Fermeture impossible.');
    } finally {
      setBusy(false);
    }
  }

  function startNewDossier() {
    setSelectedId('new');
    setCategory(null);
    setPickerOpen(true);
    setDraft('');
    key.current = null;
    setError('');
    setMobileView('thread');
  }

  return (
    <section
      ref={section}
      data-no-pull-refresh="true"
      aria-label="Support et contestations"
      className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
    >
      <div
        className="grid h-[var(--rh-dispute-height)] min-h-0 md:h-[min(76vh,800px)] md:min-h-[540px] md:grid-cols-[20.5rem_minmax(0,1fr)]"
        style={{ '--rh-dispute-height': chatHeight } as React.CSSProperties}
      >
        {/* Colonne gauche : liste des dossiers (style Hostinger / PlanetHoster Support) */}
        <aside
          aria-label="Liste des dossiers"
          className={`min-h-0 flex-col border-border bg-card md:flex md:border-r ${
            mobileView === 'list' ? 'flex' : 'hidden'
          }`}
        >
          <div className="shrink-0 space-y-3 border-b border-border p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-bold tracking-tight text-foreground">Mes dossiers</h2>
                <p className="text-xs text-muted-foreground">Suivi et échanges avec le service RH</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setReload((v) => v + 1)}
                  aria-label="Actualiser les dossiers"
                  title="Actualiser"
                  className="grid h-9 w-9 place-items-center rounded-xl border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={startNewDossier}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-xs transition-opacity hover:opacity-95"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Nouveau
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-1.5">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Rechercher n° dossier, sujet…"
                aria-label="Rechercher un dossier"
                className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Effacer la recherche"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div role="tablist" aria-label="Filtrer les dossiers" className="grid grid-cols-3 gap-1 rounded-xl bg-muted/70 p-1">
              {(
                [
                  ['open', `Ouverts (${counts.open})`],
                  ['closed', `Fermés (${counts.closed})`],
                  ['all', `Tous (${counts.all})`],
                ] as const
              ).map(([tabKey, tabLabel]) => (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  aria-selected={filter === tabKey}
                  onClick={() => setFilter(tabKey)}
                  className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
                    filter === tabKey
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tabLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto overscroll-contain">
            {loading ? (
              <div className="flex items-center gap-2 p-5 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Chargement des dossiers…
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-6 text-center">
                <MessageSquare className="mx-auto h-8 w-8 text-muted-foreground/50" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-foreground">Aucun dossier dans cette vue</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Ouvrez un nouveau dossier pour contacter le service RH.
                </p>
                <button
                  type="button"
                  onClick={startNewDossier}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Ouvrir un dossier
                </button>
              </div>
            ) : (
              filteredItems.map((item) => {
                const selected = selectedId === item.id;
                const code = dossierCode(item);
                const lastMsg = threadMessages(item).at(-1);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => {
                      setSelectedId(item.id);
                      setError('');
                      setMobileView('thread');
                    }}
                    className={`flex w-full flex-col gap-1.5 px-3.5 py-3 text-left transition-colors ${
                      selected ? 'bg-primary/[0.07]' : 'hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <DossierBadge number={code} />
                      <time dateTime={item.updatedAt ?? item.createdAt} className="text-[11px] text-muted-foreground">
                        {shortTime(item.updatedAt ?? item.createdAt)}
                      </time>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {DISPUTE_CATEGORY_META[item.category].label}
                      </span>
                      <StatusBadge status={item.status} lastMessageBy={item.lastMessageBy} />
                    </div>
                    <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                      {lastMsg ? `${lastMsg.senderRole === 'rh' ? 'RH : ' : 'Vous : '}${lastMsg.body}` : item.message}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Colonne droite : nouveau dossier ou fil de discussion du dossier */}
        <div className={`min-h-0 min-w-0 flex-col md:flex ${mobileView === 'thread' ? 'flex' : 'hidden'}`}>
          {selectedId === 'new' || !activeDispute ? (
            <>
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 py-3 sm:px-5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    aria-label="Retour aux dossiers"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl hover:bg-muted md:hidden"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-foreground sm:text-base">Nouvelle contestation</h3>
                    <p className="truncate text-xs text-muted-foreground">
                      Un numéro de dossier sera attribué dès l’envoi
                    </p>
                  </div>
                </div>
              </header>

              {error && (
                <p role="alert" className="flex shrink-0 items-center gap-2 border-b border-border bg-red-500/[0.08] px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="shrink-0 border-b border-border bg-emerald-500/[0.08] px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {notice}
                </p>
              )}

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-[#f8f9fb] p-3.5 dark:bg-[#141824] sm:p-5">
                <SubjectPicker
                  selected={category}
                  open={pickerOpen}
                  disabled={busy || loading || failed}
                  onSelect={(next) => {
                    setCategory(next);
                    setPickerOpen(false);
                    key.current = null;
                    setError('');
                    window.setTimeout(() => input.current?.focus(), 40);
                  }}
                  onToggleOpen={setPickerOpen}
                />

                <div className="rounded-2xl border border-border/80 bg-card p-4 text-xs leading-5 text-muted-foreground">
                  <p className="font-semibold text-foreground">Comment fonctionne le suivi par dossier ?</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4">
                    <li>Votre demande ouvre un dossier numéroté et alerte immédiatement le service RH.</li>
                    <li>Chaque réponse du service RH est enregistrée ici et envoyée aussi par e-mail.</li>
                    <li>Vous pouvez poursuivre l’échange tant que le dossier est ouvert, puis le fermer une fois résolu.</li>
                  </ul>
                </div>
              </div>

              <SupportComposer
                inputRef={input}
                composerRef={composer}
                value={draft}
                maxChars={maxChars}
                placeholder={
                  category
                    ? 'Décrivez votre contestation (mois, prestation, détail à vérifier)…'
                    : 'Choisissez d’abord un sujet ci-dessus…'
                }
                disabled={loading || failed || !category}
                busy={busy}
                onChange={(next) => {
                  setDraft(next);
                  key.current = null;
                }}
                onSubmit={(event) => void createDossier(event)}
              />
            </>
          ) : (
            <>
              <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2.5 sm:px-5 sm:py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    aria-label="Retour aux dossiers"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl hover:bg-muted md:hidden"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <DossierBadge number={dossierCode(activeDispute)} />
                      <CategoryBadge category={activeDispute.category} />
                      <StatusBadge status={activeDispute.status} lastMessageBy={activeDispute.lastMessageBy} />
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      Ouvert le {longDate(activeDispute.createdAt)}
                    </p>
                  </div>
                </div>

                {activeDispute.status === 'open' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void closeDossier(activeDispute)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-red-500/40 hover:bg-red-500/[0.06] hover:text-red-700 disabled:opacity-50 dark:hover:text-red-300"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Fermer le dossier
                  </button>
                )}
              </header>

              {error && (
                <p role="alert" className="flex shrink-0 items-center gap-2 border-b border-border bg-red-500/[0.08] px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="shrink-0 border-b border-border bg-emerald-500/[0.08] px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {notice}
                </p>
              )}

              <MessageTimeline dispute={activeDispute} viewerRole="collaborator" bottomRef={bottom} />

              {activeDispute.status === 'open' ? (
                <SupportComposer
                  inputRef={input}
                  composerRef={composer}
                  value={replyText}
                  maxChars={maxChars}
                  placeholder="Écrire une précision ou répondre au service RH…"
                  disabled={loading || failed}
                  busy={busy}
                  onChange={setReplyText}
                  onSubmit={(event) => void sendFollowUp(event)}
                />
              ) : (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-4 py-3 text-xs text-muted-foreground">
                  <span>Ce dossier est fermé. Ouvrez un nouveau dossier si besoin.</span>
                  <button
                    type="button"
                    onClick={startNewDossier}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 font-semibold text-primary-foreground"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Nouveau dossier
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export function DisputeReview({ enabled }: { enabled: boolean }) {
  const [summaries, setSummaries] = useState<AdminDisputeSummary[]>([]);
  const [people, setPeople] = useState<Collaborator[]>([]);
  const [personFilter, setPersonFilter] = useState('');
  const [filter, setFilter] = useState<FilterTab>('open');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [activeDispute, setActiveDispute] = useState<Dispute | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'thread'>('list');

  const [replyText, setReplyText] = useState('');
  const [maxChars, setMaxChars] = useState(DEFAULT_DISPUTE_MAX_CHARS);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useRhNotice('error');
  const [notice, setNotice] = useRhNotice('success');
  const [reload, setReload] = useState(0);

  const section = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const composer = useRef<HTMLFormElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const deepLinkedRef = useRef(false);

  const chatHeight = useSupportChatHeight(section, input, composer, `${mobileView}:${selectedId}`);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetchRedaction('/api/redaction/rh/collaborateurs', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setPeople((await response.json()).collaborators.filter((item: Collaborator) => !item.archived));
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Chargement des collaborateurs impossible.');
      });
    return () => controller.abort();
  }, [enabled, setError]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoadingList(true);
    fetchRedaction('/api/redaction/rh/contestations?status=all', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        const loaded = (data.disputes ?? []) as AdminDisputeSummary[];
        setSummaries(loaded);
        if (typeof data.maxChars === 'number' && data.maxChars >= 500) {
          setMaxChars(data.maxChars);
        }

        if (!deepLinkedRef.current && typeof window !== 'undefined') {
          deepLinkedRef.current = true;
          const target = new URLSearchParams(window.location.search).get('dossier');
          if (target && loaded.some((d) => d.id === target)) {
            setSelectedId(target);
            setMobileView('thread');
            return;
          }
        }
        setSelectedId((current) => {
          if (current && loaded.some((d) => d.id === current)) return current;
          return loaded.find((d) => d.status === 'open')?.id ?? loaded[0]?.id ?? '';
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Chargement des dossiers impossible.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingList(false);
      });
    return () => controller.abort();
  }, [enabled, reload, setError]);

  useEffect(() => {
    if (!enabled || !selectedId) {
      setActiveDispute(null);
      setLoadingThread(false);
      return;
    }
    const controller = new AbortController();
    setLoadingThread(true);
    fetchRedaction(`/api/redaction/rh/contestations?${new URLSearchParams({ id: selectedId })}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        setActiveDispute(data.dispute ?? null);
        if (typeof data.maxChars === 'number' && data.maxChars >= 500) {
          setMaxChars(data.maxChars);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Chargement du fil de discussion impossible.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingThread(false);
      });
    return () => controller.abort();
  }, [enabled, selectedId, reload, setError]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [selectedId, activeDispute?.messages?.length, activeDispute?.version]);

  const counts = useMemo(
    () => ({
      open: summaries.filter((item) => item.status === 'open').length,
      closed: summaries.filter((item) => item.status !== 'open').length,
      all: summaries.length,
    }),
    [summaries],
  );

  const filteredSummaries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('fr');
    return summaries.filter((item) => {
      if (filter === 'open' && item.status !== 'open') return false;
      if (filter === 'closed' && item.status === 'open') return false;
      if (personFilter && item.collaboratorId !== personFilter) return false;
      if (!query) return true;
      const fullName = `${item.firstName} ${item.lastName}`.toLocaleLowerCase('fr');
      const code = (item.dossierNumber || fallbackDossierNumber(item.id, item.createdAt)).toLocaleLowerCase('fr');
      const cat = DISPUTE_CATEGORY_META[item.category].label.toLocaleLowerCase('fr');
      return fullName.includes(query) || code.includes(query) || cat.includes(query) || item.message.toLocaleLowerCase('fr').includes(query);
    });
  }, [summaries, filter, personFilter, search]);

  const activeSummary = useMemo(
    () => summaries.find((item) => item.id === selectedId) ?? null,
    [summaries, selectedId],
  );

  async function sendRhReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeDispute || activeDispute.status !== 'open') return;
    const responseText = disputeText(replyText, maxChars);
    if (!responseText) {
      setError(`Vérifiez votre réponse (1 à ${maxChars.toLocaleString('fr-FR')} caractères).`);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await fetchRedaction('/api/redaction/rh/contestations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reply',
          id: activeDispute.id,
          version: activeDispute.version,
          response: responseText,
          close: false,
        }),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || 'Envoi de la réponse impossible.');
      setReplyText('');
      if (data.dispute) setActiveDispute(data.dispute as Dispute);
      setReload((value) => value + 1);
      setNotice(
        data.emailed
          ? 'Réponse envoyée dans le dossier et transmise par e-mail au collaborateur.'
          : 'Réponse enregistrée dans le dossier (e-mail non configuré ou désactivé).',
      );
      input.current?.focus();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Envoi de la réponse impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function closeDossierAsRh(dispute: Dispute) {
    if (!window.confirm(`Fermer le dossier ${dossierCode(dispute)} ? Le collaborateur recevra une notification par e-mail.`)) {
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await fetchRedaction('/api/redaction/rh/contestations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'close',
          id: dispute.id,
          version: dispute.version,
        }),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || 'Clôture impossible.');
      if (data.dispute) setActiveDispute(data.dispute as Dispute);
      setReload((value) => value + 1);
      setNotice(`Dossier ${dossierCode(dispute)} fermé.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Clôture impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function reopenDossierAsRh(dispute: Dispute) {
    if (!window.confirm(`Rouvrir le dossier ${dossierCode(dispute)} pour poursuivre l’échange ? Le collaborateur sera informé par e-mail.`)) {
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await fetchRedaction('/api/redaction/rh/contestations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reopen',
          id: dispute.id,
          version: dispute.version,
        }),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || 'Réouverture impossible.');
      if (data.dispute) setActiveDispute(data.dispute as Dispute);
      setReload((value) => value + 1);
      setNotice(`Dossier ${dossierCode(dispute)} rouvert.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Réouverture impossible.');
    } finally {
      setBusy(false);
    }
  }

  if (!enabled) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">Fonction désactivée par défaut.</p>
      </section>
    );
  }

  return (
    <section
      ref={section}
      data-no-pull-refresh="true"
      aria-label="Gestion des dossiers de contestation"
      className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
    >
      <div
        className="grid h-[var(--rh-dispute-height)] min-h-0 md:h-[min(76vh,800px)] md:min-h-[540px] md:grid-cols-[21rem_minmax(0,1fr)]"
        style={{ '--rh-dispute-height': chatHeight } as React.CSSProperties}
      >
        {/* Colonne gauche : file des dossiers RH */}
        <aside
          aria-label="Dossiers de contestation"
          className={`min-h-0 flex-col border-border bg-card md:flex md:border-r ${
            mobileView === 'list' ? 'flex' : 'hidden'
          }`}
        >
          <div className="shrink-0 space-y-2.5 border-b border-border p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-bold tracking-tight text-foreground">Dossiers à traiter</h2>
                <p className="text-xs text-muted-foreground">Chaque réponse est aussi envoyée par e-mail</p>
              </div>
              <button
                type="button"
                onClick={() => setReload((v) => v + 1)}
                aria-label="Actualiser les dossiers"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <RefreshCw className={`h-4 w-4 ${loadingList ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-1.5">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="N° dossier, collaborateur, sujet…"
                aria-label="Rechercher un dossier"
                className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
              {search && (
                <button type="button" onClick={() => setSearch('')} aria-label="Effacer la recherche" className="text-muted-foreground hover:text-foreground">
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <select
              value={personFilter}
              onChange={(event) => setPersonFilter(event.target.value)}
              aria-label="Filtrer par collaborateur"
              className="w-full rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-medium outline-none focus:border-primary"
            >
              <option value="">Tous les collaborateurs</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.firstName} {person.lastName} — {person.team}
                </option>
              ))}
            </select>

            <div role="tablist" aria-label="Statut des dossiers" className="grid grid-cols-3 gap-1 rounded-xl bg-muted/70 p-1">
              {(
                [
                  ['open', `Ouverts (${counts.open})`],
                  ['closed', `Fermés (${counts.closed})`],
                  ['all', `Tous (${counts.all})`],
                ] as const
              ).map(([tabKey, tabLabel]) => (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  aria-selected={filter === tabKey}
                  onClick={() => setFilter(tabKey)}
                  className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
                    filter === tabKey
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tabLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto overscroll-contain">
            {loadingList ? (
              <div className="flex items-center gap-2 p-5 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Chargement…
              </div>
            ) : filteredSummaries.length === 0 ? (
              <div className="p-8 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500/60" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-foreground">Aucun dossier correspondant</p>
                <p className="mt-1 text-xs text-muted-foreground">Modifiez les filtres ou actualisez la file.</p>
              </div>
            ) : (
              filteredSummaries.map((item) => {
                const selected = selectedId === item.id;
                const code = item.dossierNumber || fallbackDossierNumber(item.id, item.createdAt);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={selected ? 'page' : undefined}
                    onClick={() => {
                      setSelectedId(item.id);
                      setError('');
                      setNotice('');
                      setMobileView('thread');
                    }}
                    className={`flex w-full flex-col gap-1.5 px-3.5 py-3 text-left transition-colors ${
                      selected ? 'bg-primary/[0.07]' : 'hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <DossierBadge number={code} />
                      <time dateTime={item.updatedAt} className="text-[11px] text-muted-foreground">
                        {shortTime(item.updatedAt)}
                      </time>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {item.firstName} {item.lastName}
                      </span>
                      <StatusBadge status={item.status} lastMessageBy={item.lastMessageBy} />
                    </div>
                    <p className="truncate text-xs font-medium text-primary">
                      {DISPUTE_CATEGORY_META[item.category].label}
                    </p>
                    <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                      {item.response && item.lastMessageBy === 'rh' ? `RH : ${item.response}` : item.message}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Colonne droite : fil du dossier sélectionné */}
        <div className={`min-h-0 min-w-0 flex-col md:flex ${mobileView === 'thread' ? 'flex' : 'hidden'}`}>
          {!selectedId || (!loadingThread && !activeDispute) ? (
            <div className="grid flex-1 place-items-center bg-[#f8f9fb] p-8 text-center dark:bg-[#141824]">
              <div>
                <MessageSquare className="mx-auto h-10 w-10 text-muted-foreground/50" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-foreground">Sélectionnez un dossier</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Choisissez un dossier à gauche pour lire la contestation, répondre par messagerie + e-mail ou fermer le dossier.
                </p>
              </div>
            </div>
          ) : loadingThread || !activeDispute ? (
            <div className="flex flex-1 items-center justify-center gap-2 bg-[#f8f9fb] p-6 text-sm text-muted-foreground dark:bg-[#141824]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Chargement du dossier…
            </div>
          ) : (
            <>
              <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2.5 sm:px-5 sm:py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    aria-label="Retour aux dossiers"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl hover:bg-muted md:hidden"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <DossierBadge number={dossierCode(activeDispute)} />
                      <CategoryBadge category={activeDispute.category} />
                      <StatusBadge status={activeDispute.status} lastMessageBy={activeDispute.lastMessageBy} />
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {activeSummary ? `${activeSummary.firstName} ${activeSummary.lastName}` : 'Collaborateur'}
                      {activeSummary?.team ? ` · ${activeSummary.team}` : ''}
                    </p>
                  </div>
                </div>

                {activeDispute.status === 'open' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void closeDossierAsRh(activeDispute)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-red-500/40 hover:bg-red-500/[0.06] hover:text-red-700 disabled:opacity-50 dark:hover:text-red-300"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Fermer le dossier
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void reopenDossierAsRh(activeDispute)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/[0.06] hover:text-primary disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Rouvrir le dossier
                  </button>
                )}
              </header>

              {error && (
                <p role="alert" className="flex shrink-0 items-center gap-2 border-b border-border bg-red-500/[0.08] px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="shrink-0 border-b border-border bg-emerald-500/[0.08] px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {notice}
                </p>
              )}

              <MessageTimeline
                dispute={activeDispute}
                viewerRole="rh"
                collaboratorLabel={activeSummary ? `${activeSummary.firstName} ${activeSummary.lastName}` : 'Collaborateur'}
                bottomRef={bottom}
              />

              {activeDispute.status === 'open' ? (
                <SupportComposer
                  inputRef={input}
                  composerRef={composer}
                  value={replyText}
                  maxChars={maxChars}
                  placeholder="Répondre au collaborateur (également envoyé par e-mail)…"
                  disabled={loadingThread}
                  busy={busy}
                  onChange={setReplyText}
                  onSubmit={(event) => void sendRhReply(event)}
                  hint="Votre réponse reste dans le dossier et déclenche automatiquement l’envoi d’un e-mail."
                />
              ) : (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-4 py-3 text-xs text-muted-foreground">
                  <span>Ce dossier est fermé. Rouvrez-le pour poursuivre l’échange.</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void reopenDossierAsRh(activeDispute)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 font-semibold text-foreground hover:border-primary/40 hover:text-primary disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Rouvrir le dossier
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
