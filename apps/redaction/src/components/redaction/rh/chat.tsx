'use client';

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowLeft, Check, CheckCheck, Clock3, Forward, Lock, Mail, MessageCircle, Mic, MoreVertical, Palette, Paperclip, Phone, Plus, Reply, Search, Send, Settings, ShieldCheck, Smile, Square, UserPlus, Users, X } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { useEditorKeyboardInset } from '@/lib/redaction/use-editor-keyboard-inset';
import { DEFAULT_CHAT_MAX_CHARS } from '@/lib/redaction/rh/message-limits-config';
import { useRhNotice } from './use-rh-notice';
import { EphemeralTag, RichMessage, UnreadBadge, type LinkPreviewData } from './chat-whatsapp';
import { ForwardToDisputesModal, type ForwardChatCandidate } from './forward-to-disputes-modal';

type Room = { id: string; title: string; kind: 'group' | 'private'; photoId: string | null; lastMessageAt: string | null; lastBody?: string | null; expiresAt?: string | null; unread?: number };
type Person = { id: string; firstName: string; lastName: string; jobTitle?: string | null };
type Target = { id: string; firstName: string; lastName: string; roleLabel?: string };
type Msg = { id: string; senderId: string; body: string; rh?: boolean; replyTo: string | null; replyBody: string | null; createdAt: string; fileName: string | null; fileMime: string | null; fileExpiresAt?: string | null; firstName: string; lastName: string; read: boolean };
type Presence = { id: string; online: boolean; typing: boolean };
type ContactInfo = { id: string; firstName: string; lastName: string; phone: string | null; email: string | null };
type ChatTheme = 'classic' | 'sand' | 'night';
const api = '/api/redaction/rh/mon-espace/chat';

function formatListTime(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  return sameDay
    ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}

function RoomAvatar({ room, size = 'h-11 w-11' }: { room?: Room; size?: string }) {
  return <span aria-hidden="true" className={`relative grid ${size} shrink-0 place-items-center overflow-hidden rounded-full bg-primary/10 font-bold text-primary`}>
    {room?.kind === 'group' ? <Users className="h-5 w-5" /> : (room?.title?.trim().charAt(0).toUpperCase() || <MessageCircle className="h-5 w-5" />)}
    {room?.kind === 'private' && room.photoId && <img src={`${api}/photos/${room.photoId}`} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} className="absolute inset-0 h-full w-full object-cover" />}
  </span>;
}

function PersonAvatar({ person, size = 'h-11 w-11' }: { person: Person; size?: string }) {
  return <span aria-hidden="true" className={`relative grid ${size} shrink-0 place-items-center overflow-hidden rounded-full bg-primary/10 font-bold text-primary`}>
    {person.firstName.trim().charAt(0).toUpperCase() || <MessageCircle className="h-5 w-5" />}
    <img src={`${api}/photos/${person.id}`} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} className="absolute inset-0 h-full w-full object-cover" />
  </span>;
}

export function RhChat() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [rhRoom, setRhRoom] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [currentId, setCurrentId] = useState('');
  const [superAdmin, setSuperAdmin] = useState(false);
  const [targets, setTargets] = useState<Target[]>([]);
  const [actingAs, setActingAs] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [ownAccount, setOwnAccount] = useState<{ id: string; firstName: string; lastName: string } | null>(null);
  const [canForwardToDisputes, setCanForwardToDisputes] = useState(false);
  const [forwardCandidate, setForwardCandidate] = useState<ForwardChatCandidate | null>(null);
  const [room, setRoom] = useState('');
  const [mobileView, setMobileView] = useState<'list' | 'conversation'>('list');
  const [mobileTab, setMobileTab] = useState<'discussions' | 'forum' | 'contacts' | 'settings'>('discussions');
  const [desktopTab, setDesktopTab] = useState<'discussions' | 'settings'>('discussions');
  const [listQuery, setListQuery] = useState('');
  const [contactPicker, setContactPicker] = useState(false);
  const [contactSearch, setContactSearch] = useState(false);
  const [contactQuery, setContactQuery] = useState('');
  const [contactOptions, setContactOptions] = useState(false);
  const [conversationMenu, setConversationMenu] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactInfo, setContactInfo] = useState<ContactInfo | null>(null);
  const [contactError, setContactError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [themeOpen, setThemeOpen] = useState(false);
  const [roomInfo, setRoomInfo] = useState<{ expiresAt: string | null } | null>(null);
  const [ephemeralOpen, setEphemeralOpen] = useState(false);
  const [fileEphemeral, setFileEphemeral] = useState<'none' | '1h' | '24h' | '7d'>('24h');
  const [previews, setPreviews] = useState<Record<string, LinkPreviewData | null>>({});
  const requested = useRef(new Set<string>());
  const [theme, setTheme] = useState<ChatTheme>('classic');
  const [messages, setMessages] = useState<Msg[]>([]);
  const [online, setOnline] = useState<Presence[]>([]);
  const [text, setText] = useState('');
  const [maxChars, setMaxChars] = useState(DEFAULT_CHAT_MAX_CHARS);
  const [reply, setReply] = useState<Msg | null>(null);
  const [error, setError] = useRhNotice('error');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const { keyboardInset } = useEditorKeyboardInset();
  const [chatHeight, setChatHeight] = useState('calc(100dvh - 15rem)');
  const section = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLFormElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const nearBottom = useRef(true);
  const lastRead = useRef('');
  const roomRef = useRef(room);
  roomRef.current = room;

  const loadRooms = useCallback(async () => {
    try {
      const response = await fetchRedaction(api, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Chat indisponible.');
      setRooms(data.rooms ?? []);
      setRhRoom(data.rhRoom ?? '');
      setPeople(data.people ?? []);
      setCurrentId(data.currentId ?? '');
      setSuperAdmin(data.superAdmin === true);
      setTargets(data.targets ?? []);
      setActingAs(data.actingAs ?? null);
      setOwnAccount(data.own ?? null);
      setCanForwardToDisputes(data.canForwardToDisputes === true);
      if (typeof data.maxChars === 'number' && data.maxChars >= 500) setMaxChars(data.maxChars);
      // La conversation ouverte reste affichée ; un changement d'identité la recharge.
      setRoom(current => (current && data.rooms?.some((item: Room) => item.id === current) ? current : data.rooms?.[0]?.id ?? ''));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Chat indisponible.'); }
  }, [setError]);
  const loadMessages = useCallback(async () => {
    if (!room) return;
    try {
      const response = await fetchRedaction(`${api}?room=${encodeURIComponent(room)}`, { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (roomRef.current !== room) return;
      setMessages(data.messages ?? []);
      setOnline(data.presence ?? []);
      if (typeof data.maxChars === 'number' && data.maxChars >= 500) setMaxChars(data.maxChars);
      setRoomInfo(data.room ? { expiresAt: data.room.expiresAt ?? null } : null);
      const last = data.messages?.at(-1);
      // Lu seulement si le fil est à l'écran et que le dernier message vient d'un autre :
      // un message reçu pendant la lecture doit relancer le marquage.
      const visible = document.visibilityState === 'visible' && (mobileView === 'conversation' || window.matchMedia('(min-width: 768px)').matches);
      const foreign = last && last.senderId !== data.currentId;
      if (data.receiptsReady && visible && foreign && lastRead.current !== `${room}:${last.id}`) {
        lastRead.current = `${room}:${last.id}`;
        void fetchRedaction(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'read', roomId: room, messageId: last.id }) }).then(response => {
          if (!response.ok) { lastRead.current = ''; return; }
          setRooms(current => current.map(item => item.id === room ? { ...item, unread: 0 } : item));
        }).catch(() => { lastRead.current = ''; });
      }
    } catch { /* A later refresh retries. */ }
  }, [room, mobileView]);

  useEffect(() => { void loadRooms(); const id = window.setInterval(() => void loadRooms(), 20_000); return () => window.clearInterval(id); }, [loadRooms]);
  // Aperçu de lien : demandé une seule fois par message (façon WhatsApp).
  useEffect(() => {
    for (const message of messages) {
      if (requested.current.has(message.id)) continue;
      if (!/https?:\/\//i.test(message.body)) continue;
      requested.current.add(message.id);
      void fetchRedaction(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'link_preview', url: message.body }) })
        .then(async response => { const data = await response.json(); if (response.ok) setPreviews(current => ({ ...current, [message.id]: data.preview })); })
        .catch(() => undefined);
    }
  }, [messages]);
  useEffect(() => { setMessages([]); setOnline([]); setReply(null); nearBottom.current = true; void loadMessages(); const id = window.setInterval(() => void loadMessages(), 5_000); return () => window.clearInterval(id); }, [loadMessages]);
  // Revient sur l'onglet : on relit le fil affiché, ce qui remet les compteurs à zéro.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') { lastRead.current = ''; void loadMessages(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadMessages]);
  useEffect(() => { if (nearBottom.current && !searchQuery.trim()) bottom.current?.scrollIntoView({ block: 'end' }); }, [messages, room, searchQuery]);
  useEffect(() => { if (searchQuery.trim()) list.current?.scrollTo({ top: 0 }); }, [searchQuery]);
  useEffect(() => {
    const visual = window.visualViewport;
    const resize = () => {
      const top = section.current?.getBoundingClientRect().top ?? 160;
      const nav = document.querySelector('.redaction-mobile-nav')?.getBoundingClientRect().height ?? 0;
      // Navigateur : visualViewport se réduit au-dessus du clavier.
      // APK edge-to-edge : le clavier superpose la WebView ; Android pousse la hauteur IME (__wabImeBottom).
      const visualBottom = (visual?.height ?? window.innerHeight) + (visual?.offsetTop ?? 0);
      const keyboardBottom = window.innerHeight - Math.max(0, keyboardInset);
      // Couvre navigateur (visualViewport) et APK edge-to-edge (IME natif superposé).
      // Le minimum évite tout dépassement sous le clavier sans double décrément.
      const viewportBottom = Math.max(120, Math.min(visualBottom, keyboardBottom));
      setChatHeight(`${Math.max(120, viewportBottom - Math.max(0, top) - nav - 4)}px`);
      if (document.activeElement === input.current) window.setTimeout(() => composer.current?.scrollIntoView({ block: 'nearest' }), 80);
    };
    resize();
    const frame = window.requestAnimationFrame(resize);
    const delayed = window.setTimeout(resize, 100);
    window.addEventListener('resize', resize); visual?.addEventListener('resize', resize); visual?.addEventListener('scroll', resize);
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(delayed); window.removeEventListener('resize', resize); visual?.removeEventListener('resize', resize); visual?.removeEventListener('scroll', resize); };
  }, [mobileView, keyboardInset]);
  useEffect(() => { window.dispatchEvent(new CustomEvent('rh-chat-view', { detail: mobileView })); }, [mobileView]);
  useEffect(() => {
    setConversationMenu(false); setContactOpen(false); setContactInfo(null);
    setSearchOpen(false); setSearchQuery(''); setThemeOpen(false);
    try {
      const saved = window.localStorage.getItem(`rh-chat-theme:${room}`);
      setTheme(saved === 'sand' || saved === 'night' ? saved : 'classic');
    } catch { setTheme('classic'); }
  }, [room]);
  useEffect(() => {
    const field = input.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 144)}px`;
  }, [text, reply, room]);
  useEffect(() => () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);

  function switchRoom(id: string) { if (id) { setRoom(id); setMobileView('conversation'); } }
  async function setEphemeral(hours: number | null) {
    if (!room) return;
    setError('');
    try {
      const response = await fetchRedaction(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ephemeral', roomId: room, hours }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Durée impossible.');
      setRoomInfo({ expiresAt: data.expiresAt ?? null });
      setEphemeralOpen(false);
      await loadRooms();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Durée impossible.'); }
  }
  async function switchIdentity(id: string) {
    if (switching) return;
    setSwitching(true); setError('');
    try {
      const response = await fetchRedaction(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'switch_identity', collaboratorId: id || null }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Compte indisponible.');
      // Nouvelle identité : les brouillons et caches liés à l'ancienne n'ont plus cours.
      setMessages([]); setOnline([]); setReply(null); setPreviews({}); requested.current = new Set();
      nearBottom.current = true; lastRead.current = '';
      await loadRooms();
      await loadMessages();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Compte indisponible.'); }
    finally { setSwitching(false); }
  }
  async function openContact() {
    if (!room || rooms.find(item => item.id === room)?.kind !== 'private') return;
    const requestedRoom = room;
    setConversationMenu(false); setContactOpen(true); setContactError(''); setContactInfo(null);
    try {
      const response = await fetchRedaction(`${api}/rooms/${encodeURIComponent(requestedRoom)}/contact`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Contact indisponible.');
      if (roomRef.current === requestedRoom) setContactInfo(data.contact);
    } catch (cause) {
      if (roomRef.current === requestedRoom) setContactError(cause instanceof Error ? cause.message : 'Contact indisponible.');
    }
  }
  function selectTheme(value: ChatTheme) {
    setTheme(value); setThemeOpen(false);
    try { window.localStorage.setItem(`rh-chat-theme:${room}`, value); } catch { /* Storage may be unavailable in the APK. */ }
  }
  function presence(typing = false) {
    if (!room) return;
    void fetchRedaction(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'presence', roomId: room, typing }) }).catch(() => undefined);
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || !room || busy) return;
    const body = text;
    setBusy(true); setError('');
    try {
      const response = await fetchRedaction(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'message', roomId: room, body, replyTo: reply?.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Envoi impossible.');
      setText(''); setReply(null); nearBottom.current = true;
      await loadMessages();
      input.current?.focus();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Envoi impossible.'); }
    finally { setBusy(false); }
  }
  function composerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends on desktop; Shift+Enter and the mobile keyboard keep line breaks.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia('(min-width: 768px)').matches) {
      event.preventDefault();
      if (!busy && text.trim()) event.currentTarget.form?.requestSubmit();
    }
  }
  async function openRh() {
    setCreating(true); setError('');
    try {
      const response = await fetchRedaction(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'rh_room' }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Contact RH indisponible.');
      setRhRoom(data.room.id);
      await loadRooms();
      switchRoom(data.room.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Contact RH indisponible.'); }
    finally { setCreating(false); }
  }
  function isRhRoom(id: string | undefined) { return !!id && !!rhRoom && id === rhRoom; }
  async function newPrivate(id: string) {
    if (!id) return;
    setCreating(true); setError('');
    try {
      const response = await fetchRedaction(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'private_room', collaboratorId: id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Conversation impossible.');
      await loadRooms(); setContactPicker(false); setContactQuery(''); setListQuery(''); switchRoom(data.room.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Conversation impossible.'); }
    finally { setCreating(false); }
  }
  async function upload(file: File) {
    if (!room) return;
    const form = new FormData(); form.set('file', file); form.set('roomId', room);
    if (reply) form.set('replyTo', reply.id);
    form.set('body', text);
    if (fileEphemeral !== 'none') form.set('ephemeral', fileEphemeral);
    setBusy(true); setError('');
    try {
      const response = await fetchRedaction(`${api}/fichiers`, { method: 'POST', body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Envoi du fichier impossible.');
      setText(''); setReply(null); nearBottom.current = true;
      await loadMessages();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Envoi du fichier impossible.'); }
    finally { setBusy(false); }
  }
  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) await upload(file);
    event.target.value = '';
  }
  async function recordVoice() {
    if (recorder.current?.state === 'recording') { recorder.current.stop(); setRecording(false); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recorder.current = rec; chunks.current = [];
      rec.ondataavailable = event => { if (event.data.size) chunks.current.push(event.data); };
      rec.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        setRecording(false);
        const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size) void upload(new File([blob], `vocal-${Date.now()}.webm`, { type: blob.type }));
      };
      rec.start(); setRecording(true);
    } catch { setError('Autorisez le micro pour enregistrer un vocal.'); }
  }

  const active = rooms.find(item => item.id === room);
  const group = rooms.find(item => item.kind === 'group');
  // Une seule conversation privée par contact (comme WhatsApp), même si une ancienne base en contient plusieurs.
  const uniquePrivate = [...new Map(rooms.filter(item => item.kind === 'private' && item.photoId).sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? '')).map(item => [item.photoId as string, item])).values()];
  // Le fil adressé au service RH a sa propre entrée : il ne doit pas apparaître comme un contact.
  const conversations = uniquePrivate.filter(item => item.id !== rhRoom);
  const rhUnread = rooms.find(item => item.id === rhRoom)?.unread ?? 0;
  const activePeerIds = new Set(conversations.map(item => item.photoId).filter((id): id is string => Boolean(id)));
  const remainingPeople = people.filter(person => !activePeerIds.has(person.id));
  const normalizedListQuery = listQuery.trim().toLocaleLowerCase('fr');
  const orderedRooms = [...rooms.filter(item => item.kind !== 'private' && item.id !== rhRoom), ...conversations]
    .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
  const mobileRooms = (mobileTab === 'forum' ? orderedRooms.filter(item => item.kind === 'group') : orderedRooms)
    .filter(item => !normalizedListQuery || `${item.title} ${item.lastBody ?? ''}`.toLocaleLowerCase('fr').includes(normalizedListQuery));
  const desktopRooms = orderedRooms
    .filter(item => !normalizedListQuery || `${item.title} ${item.lastBody ?? ''}`.toLocaleLowerCase('fr').includes(normalizedListQuery));
  const visiblePeople = mobileTab === 'forum'
    ? []
    : remainingPeople.filter(person => !normalizedListQuery || `${person.firstName} ${person.lastName} ${person.jobTitle ?? ''}`.toLocaleLowerCase('fr').includes(normalizedListQuery));
  const desktopPeople = remainingPeople
    .filter(person => !normalizedListQuery || `${person.firstName} ${person.lastName} ${person.jobTitle ?? ''}`.toLocaleLowerCase('fr').includes(normalizedListQuery));
  const showRhEntry = mobileTab !== 'forum' && (!normalizedListQuery || 'écrire au rh ressources humaines'.includes(normalizedListQuery));
  const activeTarget = targets.find(target => target.id === actingAs) ?? null;
  const openChatSettings = () => { setDesktopTab('settings'); setMobileTab('settings'); setMobileView('list'); };
  const visibleMessages = searchOpen && searchQuery.trim()
    ? messages.filter(message => `${message.body} ${message.fileName ?? ''} ${message.firstName} ${message.lastName}`.toLocaleLowerCase('fr').includes(searchQuery.trim().toLocaleLowerCase('fr')))
    : messages;
  const fileUrl = (id: string) => `${api}/fichiers/${id}`;

  const renderSettingsBody = () => <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
    {superAdmin && targets.length > 0 && <div className="rounded-2xl border border-border bg-card p-3.5 shadow-sm">
      <div className="mb-2 flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#c41e3a] dark:text-rose-400" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">Compte du chat (SuperAdmin)</p>
          <p className="text-[11px] text-muted-foreground">Basculer vers une haute fonction d’administration (RH, Finance)</p>
        </div>
      </div>
      <div role="radiogroup" aria-label="Compte du chat" className="mt-2 divide-y divide-border/70 overflow-hidden rounded-xl border border-border">
        {ownAccount && <button type="button" role="radio" aria-checked={!actingAs} disabled={switching} onClick={() => void switchIdentity('')}
          className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 disabled:opacity-60 ${!actingAs ? 'bg-primary/[0.06]' : ''}`}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{ownAccount.firstName} {ownAccount.lastName} (moi)</span>
            <span className="block truncate text-[11px] text-muted-foreground">Mon compte SuperAdmin</span>
          </span>
          {!actingAs && <Check className="h-4 w-4 shrink-0 text-primary" />}
        </button>}
        {targets.map(target => {
          const selected = actingAs === target.id;
          return <button key={target.id} type="button" role="radio" aria-checked={selected} disabled={switching} onClick={() => void switchIdentity(target.id)}
            className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/50 disabled:opacity-60 ${selected ? 'bg-primary/[0.06]' : ''}`}>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{target.firstName} {target.lastName}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{target.roleLabel || 'Administration'}</span>
            </span>
            {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
          </button>;
        })}
      </div>
    </div>}
    <button type="button" onClick={() => setThemeOpen(true)} className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left text-sm font-semibold hover:bg-muted/40"><Palette className="h-5 w-5 text-[#c41e3a] dark:text-rose-400" />Thème de la discussion<span className="ml-auto text-xs text-muted-foreground">{theme === 'classic' ? 'Classique' : theme === 'sand' ? 'Sable' : 'Nuit'}</span></button>
    <a href={ownAccount ? '/mon-rh/parametres' : '/rh/parametres'} className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-sm font-semibold hover:bg-muted/40"><Settings className="h-5 w-5 text-[#c41e3a] dark:text-rose-400" />Préférences</a>
    <button type="button" onClick={() => { void loadRooms(); }} className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left text-sm font-semibold hover:bg-muted/40"><MessageCircle className="h-5 w-5 text-[#c41e3a] dark:text-rose-400" />Actualiser les discussions</button>
    <p className="px-1 text-xs leading-5 text-muted-foreground">Les messages restent privés dans votre espace RH. Le thème choisi ici s'applique aux conversations sur cet appareil.</p>
  </div>;

  return <section ref={section} data-no-pull-refresh="true" aria-label="Chat RH" className="relative overflow-hidden bg-card max-lg:border-0 lg:rounded-2xl lg:border lg:border-border lg:shadow-sm">
    <div className="grid h-[var(--rh-chat-height)] min-h-0 md:h-[min(75vh,820px)] md:min-h-[520px] md:grid-cols-[20rem_minmax(0,1fr)]" style={{ '--rh-chat-height': chatHeight } as React.CSSProperties}>
      <aside aria-label="Conversations" className="hidden min-h-0 flex-col border-r border-border bg-card md:flex">
        <div className="shrink-0 border-b border-border px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            {desktopTab === 'settings' ? <button type="button" onClick={() => setDesktopTab('discussions')} className="flex items-center gap-2 text-base font-bold tracking-tight hover:text-primary"><ArrowLeft className="h-4 w-4" />Paramètres Chat</button>
              : <h2 className="flex items-center gap-2 text-base font-bold tracking-tight"><MessageCircle className="h-5 w-5 text-primary" />Discussions</h2>}
            <button type="button" aria-label={desktopTab === 'settings' ? 'Retour aux discussions' : 'Paramètres du chat'} title="Paramètres du chat"
              onClick={() => setDesktopTab(current => current === 'settings' ? 'discussions' : 'settings')}
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors ${desktopTab === 'settings' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
              <Settings className="h-4 w-4" />
            </button>
          </div>
          {desktopTab === 'discussions' && <div className="mt-2.5 flex items-center gap-2 rounded-full bg-muted/70 px-3 py-1.5">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input value={listQuery} onChange={event => setListQuery(event.target.value)} aria-label="Rechercher une discussion ou un collaborateur" placeholder="Rechercher ou démarrer…"
              className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
            {listQuery && <button type="button" onClick={() => setListQuery('')} aria-label="Effacer la recherche" className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>}
          </div>}
        </div>
        {desktopTab === 'settings' ? renderSettingsBody() : <div className="min-h-0 flex-1 overflow-y-auto">
          {showRhEntry && <button type="button" onClick={() => void openRh()} disabled={creating}
            className={`flex w-full items-center gap-3 border-b border-border/50 px-4 py-3 text-left transition-colors hover:bg-muted/40 disabled:opacity-50 ${isRhRoom(room) ? 'bg-primary/[0.06]' : ''}`}>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">Écrire au RH</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">Message reçu par le service RH</span>
            </span>
            <UnreadBadge count={rhUnread} />
          </button>}
          {desktopRooms.map(item => <button key={item.id} type="button" onClick={() => switchRoom(item.id)} aria-current={room === item.id ? 'page' : undefined}
            className={`flex w-full items-center gap-3 border-b border-border/50 px-4 py-3 text-left transition-colors ${room === item.id ? 'bg-primary/[0.08]' : 'hover:bg-muted/40'}`}>
            <RoomAvatar room={item} size="h-11 w-11" />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-semibold">{item.title}</span>
                {item.lastMessageAt && <time dateTime={item.lastMessageAt} className={`shrink-0 text-[11px] ${(item.unread ?? 0) > 0 ? 'font-semibold text-[#25D366]' : 'text-muted-foreground'}`}>{formatListTime(item.lastMessageAt)}</time>}
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-2">
                <span className="truncate text-xs text-muted-foreground">{item.lastBody || (item.kind === 'group' ? 'Groupe de la rédaction' : 'Discussion privée')}{item.expiresAt ? ' · éphémère' : ''}</span>
                <UnreadBadge count={item.unread ?? 0} />
              </span>
            </span>
          </button>)}
          {desktopPeople.length > 0 && <>
            <p className="bg-muted/30 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Collaborateurs</p>
            {desktopPeople.map(person => <button key={person.id} type="button" disabled={creating} onClick={() => void newPrivate(person.id)}
              className="flex w-full items-center gap-3 border-b border-border/40 px-4 py-2.5 text-left transition-colors hover:bg-muted/40 disabled:opacity-50">
              <PersonAvatar person={person} size="h-11 w-11" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{person.firstName} {person.lastName}</span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">{person.jobTitle?.trim() || 'Appuyer pour discuter'}</span>
              </span>
            </button>)}
          </>}
          {!desktopRooms.length && !desktopPeople.length && !showRhEntry && <p className="p-6 text-center text-sm text-muted-foreground">Aucune discussion trouvée.</p>}
        </div>}
      </aside>
      <div className={`min-h-0 min-w-0 flex-col bg-[#faf7f8] dark:bg-background md:hidden ${mobileView === 'list' ? 'flex' : 'hidden'}`}>
        <div className="shrink-0 border-b border-border px-4 py-3.5">
          <h2 className="text-xl font-bold tracking-tight">{mobileTab === 'settings' ? 'Paramètres' : mobileTab === 'contacts' ? 'Contacts' : 'Discussions'}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{mobileTab === 'settings' ? 'Préférences et compte du chat RH' : 'Votre équipe, au même endroit'}</p>
          {mobileTab !== 'settings' && <div className="mt-2.5 flex items-center gap-2 rounded-full bg-muted/70 px-3 py-1.5">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input value={listQuery} onChange={event => setListQuery(event.target.value)} aria-label="Rechercher dans les discussions" placeholder="Rechercher un collaborateur…"
              className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
            {listQuery && <button type="button" onClick={() => setListQuery('')} aria-label="Effacer la recherche" className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>}
          </div>}
        </div>
        {mobileTab === 'settings' ? renderSettingsBody() : <>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {showRhEntry && <button type="button" onClick={() => void openRh()} disabled={creating} className="flex min-h-18 w-full items-center gap-3 border-b border-border/50 px-4 py-3 text-left hover:bg-muted/40 disabled:opacity-50">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">Écrire au RH</span><span className="mt-1 block text-xs text-muted-foreground">Message reçu par le service RH</span></span>
              <UnreadBadge count={rhUnread} />
            </button>}
            {mobileRooms.map(item => <button key={item.id} type="button" onClick={() => switchRoom(item.id)} className="flex min-h-18 w-full items-center gap-3 border-b border-border/50 px-4 py-3 text-left hover:bg-muted/40 active:bg-muted">
              <RoomAvatar room={item} size="h-12 w-12" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{item.title}</span>
                  {item.lastMessageAt && <time dateTime={item.lastMessageAt} className={`whitespace-nowrap text-[11px] ${(item.unread ?? 0) > 0 ? 'font-semibold text-[#25D366]' : 'text-muted-foreground'}`}>{formatListTime(item.lastMessageAt)}</time>}
                </span>
                <span className="mt-1 flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-muted-foreground">{item.lastBody || (item.kind === 'group' ? 'Groupe de la rédaction' : 'Discussion privée')}{item.expiresAt ? ' · éphémère' : ''}</span>
                  <UnreadBadge count={item.unread ?? 0} />
                </span>
              </span>
            </button>)}
            {visiblePeople.length > 0 && <>
              <p className="bg-muted/30 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Collaborateurs</p>
              {visiblePeople.map(person => <button key={person.id} type="button" disabled={creating} onClick={() => void newPrivate(person.id)} className="flex min-h-17 w-full items-center gap-3 border-b border-border/40 px-4 py-3 text-left hover:bg-muted/40 active:bg-muted disabled:opacity-50">
                <PersonAvatar person={person} size="h-12 w-12" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{person.firstName} {person.lastName}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{person.jobTitle?.trim() || 'Appuyer pour discuter'}</span>
                </span>
              </button>)}
            </>}
            {!mobileRooms.length && !visiblePeople.length && !showRhEntry && <p className="p-6 text-center text-sm text-muted-foreground">Aucune conversation pour le moment.</p>}
          </div>
          {mobileTab === 'discussions' && <button type="button" aria-label="Sélectionner un contact" title="Nouvelle discussion" onClick={() => setContactPicker(true)} className="absolute bottom-[calc(4.9rem+env(safe-area-inset-bottom))] right-5 z-10 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-[#c41e3a] to-[#1d3557] text-white shadow-lg shadow-[#c41e3a]/30 md:hidden"><Plus className="h-6 w-6" /></button>}
        </>}
        <nav aria-label="Sections du chat" className="shrink-0 border-t border-border bg-card px-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1">
          <div className="grid grid-cols-4">
            {([
              ['discussions', 'Discussions', MessageCircle],
              ['forum', 'Forum', Users],
              ['contacts', 'Contacts', UserPlus],
              ['settings', 'Paramètres', Settings],
            ] as const).map(([tab, label, Icon]) => <button key={tab} type="button" aria-current={mobileTab === tab ? 'page' : undefined} onClick={() => {
              if (tab === 'contacts') { setMobileTab('discussions'); setContactPicker(true); return; }
              setMobileTab(tab);
              if (tab === 'forum' && group) switchRoom(group.id);
            }} className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-semibold ${mobileTab === tab ? 'text-[#c41e3a] dark:text-rose-400' : 'text-muted-foreground'}`}>
              <Icon className="h-5 w-5" />{label}
            </button>)}
          </div>
        </nav>
      </div>
      <div className={`min-h-0 min-w-0 flex-col md:flex ${mobileView === 'conversation' ? 'flex' : 'hidden'}`}>
        <header className="shrink-0 border-b border-border bg-card px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4 md:pt-2">
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" aria-label="Retour aux discussions" onClick={() => { setMobileView('list'); setMobileTab('discussions'); input.current?.blur(); }} className="grid h-10 w-8 shrink-0 place-items-center rounded-full hover:bg-muted md:hidden"><ArrowLeft className="h-5 w-5" /></button>
            {active?.kind === 'private' ? <button type="button" onClick={() => void openContact()} aria-label={`Afficher le contact ${active.title}`} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left hover:bg-muted/50">
              <RoomAvatar room={active} size="h-10 w-10" />
              <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 truncate text-sm font-bold">{isRhRoom(active.id) ? 'Ressources humaines' : active.title}{roomInfo?.expiresAt && <EphemeralTag expiresAt={roomInfo.expiresAt} />}</span><span className="block text-[11px] text-muted-foreground">{isRhRoom(active.id) ? 'Le service RH reçoit votre message' : online.some(person => person.typing) ? 'Écrit…' : online.some(person => person.online) ? 'En ligne' : 'Discussion privée'}</span></span>
            </button> : <div className="flex min-w-0 flex-1 items-center gap-2"><RoomAvatar room={active} size="h-10 w-10" /><div className="min-w-0 flex-1"><h2 className="flex items-center gap-1.5 truncate text-sm font-bold">{active?.title ?? 'Chat RH'}{roomInfo?.expiresAt && <EphemeralTag expiresAt={roomInfo.expiresAt} />}</h2><p className="text-[11px] text-muted-foreground">{online.some(person => person.typing) ? 'Quelqu’un écrit…' : `${online.filter(person => person.online).length} en ligne`}</p></div></div>}
            {active && <button type="button" aria-label="Discussion éphémère" title="Discussion éphémère" aria-expanded={ephemeralOpen} onClick={() => setEphemeralOpen(true)} className={`hidden h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-muted md:grid ${roomInfo?.expiresAt ? 'text-amber-600 dark:text-amber-400' : ''}`}><Clock3 className="h-5 w-5" /></button>}
            {active && <button type="button" aria-label="Rechercher dans la conversation" aria-expanded={searchOpen} onClick={() => setSearchOpen(value => !value)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-muted md:hidden"><Search className="h-5 w-5" /></button>}
            {active && <div className="relative shrink-0 md:hidden">
              <button type="button" aria-label="Options de la discussion" aria-expanded={conversationMenu} onClick={() => setConversationMenu(value => !value)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted"><MoreVertical className="h-5 w-5" /></button>
              {conversationMenu && <div role="menu" onKeyDown={event => { if (event.key === 'Escape') setConversationMenu(false); }} className="absolute right-0 top-full z-20 min-w-52 rounded-xl border border-border bg-card p-1 text-foreground shadow-xl">
                {active?.kind === 'private' && <button type="button" role="menuitem" onClick={() => void openContact()} className="block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-muted">Afficher le contact</button>}
                <button type="button" role="menuitem" onClick={() => { setSearchOpen(true); setConversationMenu(false); }} className="block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-muted">Rechercher</button>
                <button type="button" role="menuitem" onClick={() => { setThemeOpen(true); setConversationMenu(false); }} className="block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-muted">Thème de la discussion</button>
                <button type="button" role="menuitem" onClick={() => { setEphemeralOpen(true); setConversationMenu(false); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-muted"><Clock3 className="h-4 w-4 shrink-0" />Discussion éphémère</button>
              </div>}
            </div>}
          </div>
          {searchOpen && <div className="mt-2 flex items-center gap-2 rounded-xl bg-muted px-3 py-1"><Search className="h-4 w-4 shrink-0 text-muted-foreground" /><input autoFocus aria-label="Rechercher dans la discussion" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder="Rechercher un message…" className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none" /><button type="button" onClick={() => { setSearchOpen(false); setSearchQuery(''); }} aria-label="Fermer la recherche"><X className="h-4 w-4" /></button></div>}
        </header>
        {superAdmin && actingAs && <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground">
          <span className="truncate">
            Compte consulté : <span className="font-semibold text-foreground">{activeTarget ? `${activeTarget.firstName} ${activeTarget.lastName}` : 'autre compte'}</span>
            {activeTarget?.roleLabel ? ` · ${activeTarget.roleLabel}` : ''}
          </span>
          <button type="button" onClick={openChatSettings} className="shrink-0 font-semibold text-primary hover:underline">Changer</button>
        </div>}
        {error && <p role="alert" className="shrink-0 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">{error}<button type="button" onClick={() => setError('')} className="ml-2 font-semibold underline">Fermer</button></p>}
        <div ref={list} onScroll={event => { const node = event.currentTarget; const wasNear = nearBottom.current; nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 110; if (!wasNear && nearBottom.current) void loadMessages(); }} className={`min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3 sm:p-4 ${theme === 'night' ? 'bg-[#141b2d]' : theme === 'sand' ? 'bg-[#f4e9d5]' : 'bg-[#f6f1f3] dark:bg-[#171b29]'} md:bg-muted/20 md:dark:bg-muted/20`}>
          {!visibleMessages.length && <p className="py-8 text-center text-xs text-muted-foreground">{searchQuery.trim() ? 'Aucun message trouvé.' : !room ? 'Aucune conversation pour ce compte.' : 'Aucun message dans cette conversation.'}</p>}
          {visibleMessages.map(message => { const own = message.senderId === currentId; return <article key={message.id} className={`w-fit max-w-[88%] rounded-2xl px-3 py-2 text-sm shadow-sm sm:max-w-[70%] ${own ? `ml-auto rounded-br-md ${theme === 'night' ? 'bg-[#9e172e] text-white' : theme === 'sand' ? 'bg-[#fff4c6] text-[#332c21]' : 'bg-[#fde3e8] text-[#3b0a15] dark:bg-[#7d1326] dark:text-white'} md:bg-primary md:text-primary-foreground md:dark:bg-primary` : `rounded-bl-md border border-border ${theme === 'night' ? 'bg-[#25304a] text-white' : 'bg-card text-foreground'}`}`}>
            {!own && <p className="mb-1 flex items-center gap-1 text-[11px] font-bold opacity-80">{message.rh ? <><ShieldCheck className="h-3 w-3" />Service RH</> : `${message.firstName} ${message.lastName}`}</p>}
            {message.replyBody && <blockquote className="mb-2 max-w-full truncate border-l-2 border-current/40 pl-2 text-xs opacity-75">{message.replyBody}</blockquote>}
            {message.body && <div className="flow-root"><RichMessage body={message.body} own={own} preview={previews[message.id]} />{!message.fileName && <span className="float-right inline-flex translate-y-1 items-center gap-0.5 whitespace-nowrap pl-2 text-[10px] leading-5 opacity-70"><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</time>{own && (message.read ? <CheckCheck aria-label="Lu" className="h-3.5 w-3.5 text-sky-600" /> : <Check aria-label="Envoyé, non lu" className="h-3.5 w-3.5" />)}</span>}</div>}
            {message.fileMime?.startsWith('image/') && <img src={fileUrl(message.id)} alt={message.fileName ?? 'Image partagée'} className="mt-2 max-h-60 max-w-full rounded-xl object-contain" />}
            {message.fileExpiresAt && <p className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold opacity-75"><Clock3 className="h-3 w-3" aria-hidden="true" />Pièce jointe éphémère · {new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(message.fileExpiresAt))}</p>}
            {message.fileMime?.startsWith('audio/') ? <audio controls src={fileUrl(message.id)} className="mt-2 max-w-full" /> : message.fileName && !message.fileMime?.startsWith('image/') ? <a href={fileUrl(message.id)} className="mt-2 flex items-center gap-1.5 break-all underline" target="_blank" rel="noopener noreferrer"><Paperclip className="h-4 w-4 shrink-0" />{message.fileName}</a> : null}
            <div className="flex items-center justify-end gap-2 text-[10px] opacity-70">{(!message.body || message.fileName) && <span className="inline-flex items-center gap-1"><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</time>{own && (message.read ? <CheckCheck aria-label="Lu" className="h-3.5 w-3.5 text-sky-600" /> : <Check aria-label="Envoyé, non lu" className="h-3.5 w-3.5" />)}</span>}{canForwardToDisputes && active?.kind === 'private' && !own && !message.rh && <button type="button" onClick={() => setForwardCandidate({ chatMessageId: message.id, collaboratorId: message.senderId, collaboratorName: `${message.firstName} ${message.lastName}`.trim(), body: message.body, fileName: message.fileName, createdAt: message.createdAt })} title="Transférer aux Contestations" aria-label="Transférer aux Contestations" className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold hover:bg-foreground/10"><Forward className="h-3.5 w-3.5" />Contestations</button>}<button type="button" onClick={() => { setReply(message); input.current?.focus(); }} aria-label={`Répondre à ${message.firstName}`} className="rounded-full p-1 hover:bg-foreground/10"><Reply className="h-4 w-4" /></button></div>
          </article>; })}
          <div ref={bottom} aria-hidden="true" />
        </div>
        {reply && <div className="mx-3 mt-2 flex min-w-0 items-center gap-2 rounded-xl border-l-4 border-primary bg-muted px-3 py-2 text-xs"><Reply className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0 flex-1 truncate">{reply.body || reply.fileName || 'Fichier'}</span><button type="button" onClick={() => setReply(null)} aria-label="Annuler la réponse" className="rounded-full p-1"><X className="h-4 w-4" /></button></div>}
        <form ref={composer} onSubmit={send} className="flex shrink-0 items-end gap-1.5 border-t border-border bg-card px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:gap-2 sm:p-3">
          <input type="file" ref={fileInput} onChange={chooseFile} className="hidden" accept="image/*,application/pdf,audio/*,video/mp4" />
          <div className="flex min-w-0 flex-1 items-end rounded-[1.4rem] border border-border bg-background px-1 py-1.5 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/30">
            <button type="button" aria-label="Ajouter un emoji" title="Ajouter un emoji" onClick={() => { setText(value => value + ' 😊'); input.current?.focus(); }} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground"><Smile className="h-5 w-5" /></button>
            <button type="button" disabled={busy || !room} aria-label="Joindre un fichier" title={`Joindre un fichier${fileEphemeral !== 'none' ? ' (éphémère)' : ''}`} onClick={() => fileInput.current?.click()} className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full hover:text-foreground disabled:opacity-50 ${fileEphemeral !== 'none' ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'}`}><Paperclip className="h-5 w-5" />{fileEphemeral !== 'none' && <Clock3 className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-card" />}</button>
            <button type="button" disabled={busy || !room} aria-label={`Pièce jointe éphémère : ${fileEphemeral === 'none' ? 'désactivée' : fileEphemeral === '1h' ? '1 heure' : fileEphemeral === '24h' ? '24 heures' : '7 jours'}`} title="Durée de la pièce jointe" onClick={() => setFileEphemeral(current => current === 'none' ? '1h' : current === '1h' ? '24h' : current === '24h' ? '7d' : 'none')} className={`hidden h-8 shrink-0 items-center rounded-full px-1.5 text-[10px] font-bold sm:flex ${fileEphemeral === 'none' ? 'text-muted-foreground' : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'}`}><Lock className="h-3 w-3" /></button>
            <textarea ref={input} rows={1} value={text} maxLength={maxChars} onChange={event => { setText(event.target.value); presence(true); }} onKeyDown={composerKeyDown} onFocus={() => window.setTimeout(() => composer.current?.scrollIntoView({ block: 'nearest' }), 80)} placeholder="Écrire un message…" aria-label="Écrire un message" className="max-h-36 min-h-7 w-full min-w-0 resize-none overflow-y-auto bg-transparent px-1 py-1 text-base leading-6 outline-none placeholder:text-muted-foreground" />
            {text.length > Math.floor(maxChars * 0.7) && (
              <span className={`shrink-0 pb-1.5 pl-1 pr-1 text-[10px] font-medium tabular-nums ${text.length > Math.floor(maxChars * 0.9) ? 'text-amber-600' : 'text-muted-foreground'}`}>
                {text.length}/{maxChars}
              </span>
            )}
          </div>
          <button type="button" disabled={busy || !room} aria-label={recording ? 'Arrêter l’enregistrement vocal' : 'Enregistrer un vocal'} title={recording ? 'Arrêter le vocal' : 'Enregistrer un vocal'} onClick={() => void recordVoice()} className={`grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-50 ${recording ? 'bg-red-500/10 text-red-600' : 'text-muted-foreground hover:bg-muted'}`}>{recording ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}</button>
          <button type="submit" disabled={busy || !text.trim() || !room} aria-label="Envoyer le message" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#c41e3a] to-[#1d3557] text-white shadow-sm disabled:opacity-40 md:bg-primary md:text-primary-foreground"><Send className="h-4 w-4" /></button>
        </form>
      </div>
    </div>
    {contactOpen && active?.kind === 'private' && <div role="dialog" aria-modal="true" aria-label="Informations du contact" onKeyDown={event => { if (event.key === 'Escape') setContactOpen(false); }} className="fixed inset-0 z-[70] flex bg-black/50">
      <div className="flex h-full w-full flex-col bg-background md:ml-auto md:max-w-[440px] md:shadow-2xl">
        <header className="flex shrink-0 items-center gap-3 px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <button type="button" onClick={() => setContactOpen(false)} aria-label="Retour à la discussion" className="grid h-10 w-10 place-items-center rounded-full hover:bg-muted"><ArrowLeft className="h-5 w-5" /></button>
          <h2 className="text-base font-semibold">Informations du contact</h2>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="relative mb-16 h-48 bg-gradient-to-br from-[#c41e3a] via-[#9e172e] to-[#1d3557]" aria-label="Photo de couverture indisponible">
            <div className="absolute -bottom-12 left-1/2 -translate-x-1/2 rounded-full border-4 border-background bg-background shadow-lg"><RoomAvatar room={active} size="h-24 w-24" /></div>
          </div>
          <div className="px-5 pb-10 text-center">
            <h3 className="text-xl font-bold">{contactInfo ? `${contactInfo.firstName} ${contactInfo.lastName}` : active.title}</h3>
            {contactError && <p role="alert" className="mt-3 text-sm text-red-600">{contactError}</p>}
            {!contactInfo && !contactError && <p className="mt-3 text-sm text-muted-foreground">Chargement des informations…</p>}
            {contactInfo && <div className="mt-7 space-y-2 text-left">
              <div className="flex items-center gap-4 rounded-2xl bg-muted/50 p-4"><Phone className="h-5 w-5 shrink-0 text-[#c41e3a] dark:text-rose-400" /><div className="min-w-0"><p className="text-xs text-muted-foreground">Téléphone</p><p className="break-all text-sm font-medium">{contactInfo.phone?.trim() || 'Non renseigné'}</p></div></div>
              <div className="flex items-center gap-4 rounded-2xl bg-muted/50 p-4"><Mail className="h-5 w-5 shrink-0 text-[#c41e3a] dark:text-rose-400" /><div className="min-w-0"><p className="text-xs text-muted-foreground">E-mail professionnel</p><p className="break-all text-sm font-medium">{contactInfo.email?.trim() || 'Non renseigné'}</p></div></div>
            </div>}
          </div>
        </div>
      </div>
    </div>}
    {ephemeralOpen && <div role="dialog" aria-modal="true" aria-label="Discussion éphémère" onKeyDown={event => { if (event.key === 'Escape') setEphemeralOpen(false); }} className="fixed inset-0 z-[65] flex items-end justify-center bg-black/50 md:items-center">
      <div className="w-full rounded-t-3xl bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 shadow-xl md:max-w-sm md:rounded-2xl">
        <div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 text-base font-semibold"><Clock3 className="h-5 w-5" />Discussion éphémère</h2><button type="button" onClick={() => setEphemeralOpen(false)} aria-label="Fermer les durées" className="rounded-full p-2 hover:bg-muted"><X className="h-5 w-5" /></button></div>
        <p className="mb-4 text-xs leading-5 text-muted-foreground">À l’échéance, la discussion et ses pièces jointes sont supprimées. Choisissez « Désactiver » pour conserver la conversation.</p>
        {([['1h', '1 heure'], ['24h', '24 heures'], ['7d', '7 jours']] as const).map(([value, label]) => <button key={value} type="button" onClick={() => void setEphemeral(value === '1h' ? 1 : value === '24h' ? 24 : 168)} className="mb-2 flex w-full items-center gap-3 rounded-xl border border-border p-3 text-left text-sm font-medium hover:bg-muted/40"><Clock3 className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />{label}</button>)}
        <button type="button" onClick={() => void setEphemeral(null)} className="flex w-full items-center gap-3 rounded-xl border border-border p-3 text-left text-sm font-medium hover:bg-muted/40"><X className="h-4 w-4 shrink-0 text-muted-foreground" />Désactiver l’éphémère</button>
      </div>
    </div>}
    {themeOpen && <div role="dialog" aria-modal="true" aria-label="Thème de la discussion" onKeyDown={event => { if (event.key === 'Escape') setThemeOpen(false); }} className="fixed inset-0 z-[65] flex items-end justify-center bg-black/50 md:items-center">
      <div className="w-full rounded-t-3xl bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 shadow-xl md:max-w-sm md:rounded-2xl">
        <div className="mb-4 flex items-center justify-between"><h2 className="flex items-center gap-2 text-base font-semibold"><Palette className="h-5 w-5" />Thème de la discussion</h2><button type="button" onClick={() => setThemeOpen(false)} aria-label="Fermer les thèmes" className="rounded-full p-2 hover:bg-muted"><X className="h-5 w-5" /></button></div>
        {([['classic', 'Classique', 'bg-[#f6f1f3]'], ['sand', 'Sable', 'bg-[#f4e9d5]'], ['night', 'Nuit', 'bg-[#141b2d]']] as const).map(([value, label, swatch]) => <button key={value} type="button" onClick={() => selectTheme(value)} aria-pressed={theme === value} className={`mb-2 flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm font-medium ${theme === value ? 'border-[#c41e3a]' : 'border-border'}`}><span className={`h-9 w-9 rounded-full ${swatch}`} />{label}{theme === value && <Check className="ml-auto h-5 w-5 text-[#c41e3a] dark:text-rose-400" />}</button>)}
        <p className="mt-2 text-xs text-muted-foreground">Le thème est enregistré sur cet appareil pour cette discussion.</p>
      </div>
    </div>}
    {contactPicker && <div role="dialog" aria-modal="true" aria-label="Sélectionner un contact" onKeyDown={event => { if (event.key === 'Escape') setContactPicker(false); }} style={{ paddingBottom: keyboardInset }} className="fixed inset-0 z-[60] flex flex-col bg-background pt-[env(safe-area-inset-top)] md:hidden">
      <header className="flex min-h-16 shrink-0 items-center gap-2 bg-gradient-to-r from-[#c41e3a] via-[#9e172e] to-[#1d3557] px-2 text-white">
        <button type="button" onClick={() => { setContactPicker(false); setContactOptions(false); }} aria-label="Retour aux discussions" className="grid h-11 w-10 place-items-center"><ArrowLeft className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1"><h2 className="truncate text-base font-semibold">Sélectionner un contact</h2><p className="text-xs text-white/75">{people.length} contacts</p></div>
        <button type="button" onClick={() => { setContactSearch(value => !value); setContactOptions(false); }} aria-label="Rechercher un contact" className="grid h-11 w-10 place-items-center"><Search className="h-5 w-5" /></button>
        <div className="relative"><button type="button" onClick={() => setContactOptions(value => !value)} aria-label="Options des contacts" aria-expanded={contactOptions} className="grid h-11 w-10 place-items-center"><MoreVertical className="h-5 w-5" /></button>
          {contactOptions && <div className="absolute right-0 top-full z-10 min-w-40 rounded-xl bg-card p-1 text-foreground shadow-lg"><button type="button" onClick={() => { setContactOptions(false); void loadRooms(); }} className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted">Actualiser les contacts</button></div>}
        </div>
      </header>
      {contactSearch && <div className="shrink-0 border-b border-border p-3"><input autoFocus value={contactQuery} onChange={event => setContactQuery(event.target.value)} aria-label="Nom du contact" placeholder="Rechercher…" className="h-11 w-full rounded-xl bg-muted px-4 text-base outline-none focus:ring-2 focus:ring-[#c41e3a]" /></div>}
      {error && <p role="alert" className="bg-red-500/10 px-4 py-2 text-xs text-red-600">{error}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><p className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-[#c41e3a] dark:text-rose-400">Contacts de la rédaction</p>
        {people.filter(person => `${person.firstName} ${person.lastName}`.toLocaleLowerCase('fr').includes(contactQuery.trim().toLocaleLowerCase('fr'))).map(person => <button key={person.id} type="button" disabled={creating} onClick={() => void newPrivate(person.id)} className="flex min-h-17 w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted disabled:opacity-50">
          <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-[#fde3e8] font-semibold text-[#9e172e]">{person.firstName.charAt(0).toUpperCase()}<img src={`${api}/photos/${person.id}`} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} className="absolute inset-0 h-full w-full object-cover" /></span>
          <span className="min-w-0 truncate text-sm font-medium">{person.firstName} {person.lastName}</span>
        </button>)}
      </div>
    </div>}
    <ForwardToDisputesModal candidate={forwardCandidate} onClose={() => setForwardCandidate(null)} />
  </section>;
}
