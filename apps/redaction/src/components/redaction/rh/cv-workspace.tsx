'use client';

/**
 * Module CV — éditeur FlowCV du collaborateur.
 * Sections repliables, entrées multiples, réordonnancement (glisser sur ordinateur, ↑↓ au doigt),
 * personnalisation (modèle, couleur, photo, dates, densité), barre de complétude, contrôles de cohérence
 * non bloquants, pièces justificatives facultatives, signature à trois modes, soumission signée.
 * Rien n'est envoyé sans action explicite ; l'IA ne propose jamais sans demande.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowDown, ArrowUp, Check, ChevronDown, Copy, Eye, EyeOff, FilePlus2, GripVertical,
  Image as ImageIcon, Loader2, Pencil, PenLine, Plus, Save, Send, Sparkles, Trash2, Upload, X,
} from 'lucide-react';
import { CV_AI_ACTION_LABELS, type CvAiAction } from '@/lib/redaction/rh/cv-ai-prompt';
import { CvPreview } from '@/components/redaction/rh/cv-preview';
import { CvSignatureImport } from '@/components/redaction/rh/cv-signature-import';
import { CvEntryFields } from '@/components/redaction/rh/cv-entry-fields';
import { VisualSignature } from '@/components/redaction/rh/visual-signature';
import { RhStatusPill } from '@/components/redaction/rh/rh-mobile-kit';
import { buildCvRenderModel } from '@/lib/redaction/rh/cv-render-model';
import { cvFileNameBase, type CvRenderModel } from '@/lib/redaction/rh/cv-file-names';
import type { CvIdentityView, CvOverview, CvWorkspace as CvWorkspaceData } from '@/lib/redaction/rh/cv-db';
import { CV_VERSION_STATUS_LABELS, CV_VERSION_STATUS_TONES, cvCoherenceNotes, cvLabels, formatCvDate, validateCvSettings, type CvContent, type CvEntry, type CvSection, type CvSectionKind, type CvSettings } from '@/lib/redaction/rh/cv';

const uid = () => (globalThis.crypto?.randomUUID?.() ?? `id-${Math.random().toString(36).slice(2)}-${Date.now()}`);
const MAX_FREE_CVS = 4;

type Tab = 'contenu' | 'apparence' | 'signature' | 'pieces' | 'versions';

export function CvWorkspace(props: {
  overview: CvOverview;
  initialDocumentId?: string | null;
  /** Propriétaire (mon CV) ou gestion RH : la RH consulte sans modifier ni soumettre. */
  readOnly?: boolean;
  organization?: string;
}) {
  const { overview, readOnly = false, organization = 'WAB Infos' } = props;
  const adminFr = overview.documents.find((item) => item.kind === 'administratif' && item.language === 'fr') ?? null;
  const adminEn = overview.documents.find((item) => item.kind === 'administratif' && item.language === 'en') ?? null;
  const freeCvs = overview.documents.filter((item) => item.kind === 'libre');

  const [documentId, setDocumentId] = useState<string | null>(props.initialDocumentId ?? adminFr?.id ?? freeCvs[0]?.id ?? adminEn?.id ?? null);
  const [workspace, setWorkspace] = useState<CvWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'stale' | 'error'>('idle');
  const [submitting, setSubmitting] = useState(false);
  const [tab, setTab] = useState<Tab>('contenu');
  const [showPreview, setShowPreview] = useState(true);
  const [signature, setSignature] = useState(overview.signature);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dragging, setDragging] = useState<string | null>(null);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiProposal, setAiProposal] = useState<{ entryId: string; action: CvAiAction; original: string; proposition: string } | null>(null);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [signatureDraft, setSignatureDraft] = useState<{ mode: 'dessin' | 'import' | 'texte'; png: string | null; text: string } | null>(null);
  const [signaturePlace, setSignaturePlace] = useState('');
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showSubmit, setShowSubmit] = useState(false);
  const [attachmentTitle, setAttachmentTitle] = useState('');
  const [attachmentKind, setAttachmentKind] = useState<'diplome' | 'attestation' | 'autre'>('diplome');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [newSectionKind, setNewSectionKind] = useState<CvSectionKind | ''>('');
  const [creating, setCreating] = useState(false);
  const [createKind, setCreateKind] = useState<'libre' | 'administratif' | null>(null);
  const [createLanguage, setCreateLanguage] = useState<'fr' | 'en'>('fr');
  const contentRef = useRef<{ content: CvContent; settings: CvSettings; version: number } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const labels = useMemo(() => cvLabels(workspace?.document.language ?? 'fr'), [workspace?.document.language]);
  const document = workspace?.document ?? null;
  const settings = useMemo(() => validateCvSettings(document?.settings ?? null), [document?.settings]);
  const content = document?.content ?? null;

  const model: CvRenderModel | null = useMemo(() => {
    if (!content || !document) return null;
    return buildCvRenderModel({
      identity: workspace?.identity ?? emptyIdentity(),
      content, settings,
      language: document.language,
      kind: document.kind,
      signature: signature ? { mode: signature.mode, image: signature.dataUrl, text: signature.text, place: signaturePlace || 'Kinshasa', date: kinshasaToday() } : null,
      footer: { kind: document.kind, status: document.status === 'soumis' ? 'soumis' : 'brouillon', reference: null, validatedLabel: null, qr: null },
      organization,
    });
  }, [content, document, settings, workspace?.identity, signature, signaturePlace, organization]);

  const coherence = useMemo(() => (content ? cvCoherenceNotes(content) : []), [content]);
  const completeness = workspace?.completeness ?? null;

  // ------------------------------------------------------------------ Chargement et sauvegarde
  const load = useCallback(async (id: string | null) => {
    setLoading(true); setError(null);
    try {
      if (!id) { setWorkspace(null); return; }
      const response = await fetch(`/api/redaction/rh/cv/${id}`);
      const raw = await response.text();
      let data: { workspace?: CvWorkspaceData; error?: string } = {};
      try { data = JSON.parse(raw) as typeof data; } catch { setError(`Chargement impossible (${response.status}, ${response.headers.get('content-type') || 'sans type'}, ${raw.length} octets : ${raw.slice(0, 120)}).`); setWorkspace(null); return; }
      if (!response.ok || !data.workspace) { setError(`${data.error ?? 'Réponse sans espace de travail'} (${response.status}, ${raw.length} octets : ${raw.slice(0, 120)})`); setWorkspace(null); return; }
      setWorkspace(data.workspace);
      contentRef.current = { content: data.workspace.document.content, settings: data.workspace.document.settings, version: data.workspace.document.version };
      setSaveState('idle');
    } catch (cause) { setError(cause instanceof Error ? `Chargement impossible (${cause.message.slice(0, 160)}).` : 'Chargement impossible (réseau).'); setWorkspace(null); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(documentId); }, [documentId, load]);

  // Disponibilité de l'assistant (grisé si l'IA est coupée ; l'édition manuelle reste possible).
  useEffect(() => {
    let cancelled = false;
    fetch('/api/redaction/rh/cv/ia').then((response) => response.json() as Promise<{ enabled?: boolean }>)
      .then((data) => { if (!cancelled) setAiEnabled(Boolean(data.enabled)); })
      .catch(() => { if (!cancelled) setAiEnabled(false); });
    return () => { cancelled = true; };
  }, []);

  // Place de signature : ville connue si fournie.
  useEffect(() => { if (!signaturePlace && workspace?.identity.city) setSignaturePlace(workspace.identity.city); }, [workspace?.identity.city, signaturePlace]);

  const save = useCallback(async (nextContent: CvContent, nextSettings: CvSettings) => {
    if (!document || readOnly) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/redaction/rh/cv/${document.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: nextContent, settings: nextSettings, version: contentRef.current?.version }),
      });
      const data = await response.json() as { ok?: boolean; version?: number; error?: string };
      if (response.ok && data.version !== undefined) {
        if (contentRef.current) contentRef.current.version = data.version;
        if (document) document.version = data.version;
        setSaveState('saved');
      } else if (response.status === 409) setSaveState('stale');
      else { setSaveState('error'); if (data.error) setError(data.error); }
    } catch { setSaveState('error'); }
    finally { setSaving(false); }
  }, [document, readOnly]);

  function scheduleSave(nextContent: CvContent, nextSettings: CvSettings) {
    if (readOnly) return;
    if (contentRef.current) { contentRef.current.content = nextContent; contentRef.current.settings = nextSettings; }
    // Le document contrôlé doit être mis à jour immédiatement, sinon les champs
    // restent sur leur ancienne valeur et la saisie semble impossible.
    setWorkspace((previous) => previous ? {
      ...previous,
      document: { ...previous.document, content: nextContent, settings: nextSettings },
    } : previous);
    setSaveState('idle');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { void save(nextContent, nextSettings); }, 1200);
  }

  function updateContent(next: CvContent) {
    if (!contentRef.current) return;
    const merged = { content: next, settings: contentRef.current.settings, version: contentRef.current.version };
    contentRef.current = merged;
    scheduleSave(next, merged.settings);
  }

  async function saveDraftNow() {
    if (!contentRef.current || readOnly || saving) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    await save(contentRef.current.content, contentRef.current.settings);
  }

  function updateSettings(patch: Partial<CvSettings>) {
    if (!contentRef.current) return;
    const merged = { ...contentRef.current.settings, ...patch };
    const nextSettings = validateCvSettings(merged);
    contentRef.current = { ...contentRef.current, settings: nextSettings };
    scheduleSave(contentRef.current.content, nextSettings);
  }

  // ------------------------------------------------------------------ Sections et entrées
  function patchSection(sectionId: string, patch: Partial<CvSection>) {
    if (!content) return;
    updateContent({ sections: content.sections.map((section) => section.id === sectionId ? { ...section, ...patch } : section) });
  }

  function patchEntry(sectionId: string, entryId: string, patch: Partial<CvEntry>) {
    if (!content) return;
    updateContent({
      sections: content.sections.map((section) => section.id !== sectionId ? section : ({
        ...section,
        entries: section.entries.map((entry) => entry.id === entryId ? { ...entry, ...patch } : entry),
      })),
    });
  }

  function moveEntry(sectionId: string, entryId: string, direction: -1 | 1) {
    if (!content) return;
    updateContent({
      sections: content.sections.map((section) => {
        if (section.id !== sectionId) return section;
        const index = section.entries.findIndex((entry) => entry.id === entryId);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= section.entries.length) return section;
        const entries = [...section.entries];
        [entries[index], entries[target]] = [entries[target], entries[index]];
        return { ...section, entries };
      }),
    });
  }

  function onDropEntry(sectionId: string, targetId: string) {
    if (!content || !dragging) return;
    updateContent({
      sections: content.sections.map((section) => {
        if (section.id !== sectionId) return section;
        const from = section.entries.findIndex((entry) => entry.id === dragging);
        const to = section.entries.findIndex((entry) => entry.id === targetId);
        if (from < 0 || to < 0 || from === to) return section;
        const entries = [...section.entries];
        const [moved] = entries.splice(from, 1);
        entries.splice(to, 0, moved);
        return { ...section, entries };
      }),
    });
    setDragging(null);
  }

  function addEntry(sectionId: string) {
    if (!content) return;
    updateContent({
      sections: content.sections.map((section) => section.id !== sectionId ? section : ({
        ...section,
        entries: [...section.entries, emptyEntry()],
      })),
    });
  }

  function duplicateEntry(sectionId: string, entryId: string) {
    if (!content) return;
    updateContent({
      sections: content.sections.map((section) => section.id !== sectionId ? section : ({
        ...section,
        entries: section.entries.flatMap((entry) => entry.id === entryId ? [entry, { ...entry, id: uid() }] : [entry]),
      })),
    });
  }

  function removeEntry(sectionId: string, entryId: string) {
    if (!content) return;
    updateContent({ sections: content.sections.map((section) => section.id !== sectionId ? section : ({ ...section, entries: section.entries.filter((entry) => entry.id !== entryId) })) });
  }

  function moveSection(sectionId: string, direction: -1 | 1) {
    if (!content) return;
    const index = content.sections.findIndex((section) => section.id === sectionId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= content.sections.length) return;
    const sections = [...content.sections];
    [sections[index], sections[target]] = [sections[target], sections[index]];
    updateContent({ sections });
  }

  function addCustomSection() {
    if (!content || !newSectionKind) return;
    const title = DEFAULT_TITLES[newSectionKind] ?? 'Section';
    updateContent({ sections: [...content.sections, { id: uid(), kind: newSectionKind, title, visible: true, entries: [emptyEntry()] }] });
    setNewSectionKind('');
  }

  // ------------------------------------------------------------------ Assistant IA (jamais automatique)
  async function requestAi(entryId: string, action: CvAiAction, text: string): Promise<string | null> {
    if (!aiEnabled || aiBusy) return null;
    setAiBusy(true);
    setAiProposal(null);
    try {
      const response = await fetch('/api/redaction/rh/cv/ia', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, cible: 'entree_cv', texte: text }),
      });
      const data = await response.json() as { proposition?: string; error?: string };
      if (!response.ok || !data.proposition) { setError(data.error ?? 'Assistant indisponible.'); return null; }
      setAiProposal({ entryId, action, original: text, proposition: data.proposition });
      return null; // Le remplacement est explicite : « Remplacer » ou « Garder l'original ».
    } catch { setError('Assistant indisponible.'); return null; }
    finally { setAiBusy(false); }
  }

  function acceptAiProposal() {
    if (!aiProposal) return;
    const section = content?.sections.find((item) => item.entries.some((entry) => entry.id === aiProposal.entryId));
    if (!section) return;
    patchEntry(section.id, aiProposal.entryId, { text: aiProposal.proposition });
    setAiProposal(null);
  }

  // ------------------------------------------------------------------ Signature
  async function saveSignature(mode: 'dessin' | 'import' | 'texte', png: string | null, text: string) {
    setSubmitting(false);
    try {
      const response = await fetch('/api/redaction/rh/cv/signature', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, image: png, text }),
      });
      const data = await response.json() as { signature?: typeof signature; error?: string };
      if (!response.ok) { setError(data.error ?? 'Signature non enregistrée.'); return; }
      setSignature(data.signature ?? null);
      setSignatureDraft(null);
      setError(null);
    } catch {
      setError('Signature non enregistrée.');
    }
  }

  // ------------------------------------------------------------------ Pièces justificatives
  async function uploadAttachment() {
    if (!document || !attachmentFile || !attachmentTitle.trim()) return;
    setAttachmentBusy(true); setError(null);
    try {
      const form = new FormData();
      form.set('documentId', document.id);
      form.set('title', attachmentTitle.trim());
      form.set('kind', attachmentKind);
      form.set('file', attachmentFile);
      const response = await fetch('/api/redaction/rh/cv/pieces', { method: 'POST', body: form });
      const data = await response.json() as { error?: string };
      if (!response.ok) { setError(data.error ?? 'Envoi impossible.'); return; }
      setAttachmentTitle(''); setAttachmentFile(null);
      await load(document.id);
    } catch { setError('Envoi impossible.'); }
    finally { setAttachmentBusy(false); }
  }

  // ------------------------------------------------------------------ Création d'un CV
  async function createDocument() {
    if (!createKind) return;
    setCreating(true); setError(null);
    try {
      const response = await fetch('/api/redaction/rh/cv', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: createKind, language: createKind === 'administratif' ? createLanguage : 'fr' }),
      });
      const data = await response.json() as { id?: string; error?: string };
      if (!response.ok || !data.id) { setError(data.error ?? 'Création impossible.'); return; }
      setCreateKind(null);
      setDocumentId(data.id);
      await load(data.id);
    } catch { setError('Création impossible.'); }
    finally { setCreating(false); }
  }

  // ------------------------------------------------------------------ Soumission signée
  async function submit() {
    if (!document || !content) return;
    setSubmitting(true); setSubmitError(null);
    try {
      // Dernier brouillon enregistré avant soumission (la version signée doit correspondre).
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const version = contentRef.current?.version ?? document.version;
      await save(content, settings);
      const response = await fetch(`/api/redaction/rh/cv/${document.id}/soumettre`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version,
          certify: declarationAccepted,
          place: signaturePlace || workspace?.identity.city || 'Kinshasa',
          date: kinshasaToday(),
          signature: {
            mode: signature?.mode ?? 'texte',
            image: signature?.dataUrl ?? null,
            text: signature?.text ?? null,
          },
        }),
      });
      const data = await response.json() as { versionId?: string; error?: string };
      if (!response.ok) { setSubmitError(data.error ?? 'Soumission impossible.'); return; }
      setShowSubmit(false);
      setDeclarationAccepted(false);
      await load(document.id);
    } catch { setSubmitError('Soumission impossible.'); }
    finally { setSubmitting(false); }
  }

  // ------------------------------------------------------------------ Rendu
  const activeAdmin = document?.kind === 'administratif';
  const canSubmit = Boolean(document && signature && activeAdmin && !readOnly);
  const isDirty = saveState === 'stale';

  return (
    <div className="space-y-4">
      {!readOnly && <div className="flex flex-wrap items-center gap-2">
        <select aria-label="CV affiché" value={documentId ?? ''} onChange={(event) => setDocumentId(event.target.value || null)}
          className="rounded-xl border border-border bg-background px-3 py-2 text-sm">
          <option value="" disabled>Choisir un CV…</option>
          {adminFr && <option value={adminFr.id}>CV administratif — français</option>}
          {adminEn && <option value={adminEn.id}>CV administratif — anglais</option>}
          {freeCvs.map((item, index) => <option key={item.id} value={item.id}>CV libre {index + 1} — {item.language === 'en' ? 'anglais' : 'français'}</option>)}
        </select>
        {document?.kind === 'libre' && <RhStatusPill tone="slate">Document personnel, non validé par la RH</RhStatusPill>}
        {activeAdmin && <RhStatusPill tone={document?.status === 'soumis' ? 'sky' : 'amber'}>{document?.status === 'soumis' ? 'Soumis — en validation RH' : 'Brouillon'}</RhStatusPill>}
        {overview.openRequests.length > 0 && <p className="text-xs text-muted-foreground">
          {overview.openRequests.length === 1 ? 'Une demande RH est ouverte' : `${overview.openRequests.length} demandes RH ouvertes`}
          {overview.openRequests[0]?.dueDate ? ` — échéance ${formatCvDate(overview.openRequests[0].dueDate, { dateFormat: 'fr' }, 'fr', '')}` : ''}
        </p>}
        <div className="ml-auto flex items-center gap-2">
          {completeness && <div className="flex items-center gap-2" title="Complétion indicative — jamais bloquante">
            <div className="h-2 w-24 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={completeness.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Complétion du CV">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${completeness.percent}%` }} />
            </div>
            <span className="text-xs font-semibold text-muted-foreground">{completeness.percent} %</span>
          </div>}
          {!readOnly && <span className="text-xs text-muted-foreground" aria-live="polite">
            {saving ? 'Enregistrement…' : saveState === 'saved' ? 'Enregistré' : saveState === 'stale' ? 'Conflit : rechargez' : saveState === 'error' ? 'Non enregistré' : ''}
          </span>}
        </div>
      </div>}

      {!readOnly && overview.corrections.length > 0 && <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
        <p className="font-semibold">La RH demande des corrections :</p>
        <ul className="mt-1 list-inside list-disc space-y-1">
          {overview.corrections.map((item) => <li key={item.versionId}>{item.reason}</li>)}
        </ul>
      </div>}

      {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">{error}</p>}

      {loading && <p className="text-sm text-muted-foreground">Chargement…</p>}

      {!loading && !workspace && !readOnly && (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center">
          <FilePlus2 className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">
            {adminFr || freeCvs.length > 0 ? 'Choisissez un CV ci-dessus.' : 'Aucun CV pour le moment. Créez votre CV administratif (un par langue) ou un CV libre (4 maximum).'}
          </p>
          {!adminFr && <button type="button" onClick={() => { setCreateKind('administratif'); setCreateLanguage('fr'); }}
            className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Créer le CV administratif (français)</button>}
          {!adminEn && <button type="button" onClick={() => { setCreateKind('administratif'); setCreateLanguage('en'); }}
            className="mt-4 ml-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold">Créer le CV administratif (anglais)</button>}
          {freeCvs.length < MAX_FREE_CVS && <button type="button" onClick={() => setCreateKind('libre')}
            className="mt-4 ml-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold">Créer un CV libre</button>}
        </div>
      )}

      {createKind && (
        <div role="dialog" aria-modal="true" aria-label="Créer un CV" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-card p-5 shadow-xl">
            <h2 className="text-lg font-bold">Créer un CV {createKind === 'libre' ? 'libre' : 'administratif'}</h2>
            {createKind === 'administratif' ? (
              <div className="mt-3 space-y-2 text-sm">
                <p>Le CV administratif est le document de référence : circuit de validation RH, référence CV-AAAA-NNNN et QR de vérification. Un par langue.</p>
                <label className="block text-xs font-semibold">Langue
                  <select value={createLanguage} onChange={(event) => setCreateLanguage(event.target.value as 'fr' | 'en')} className="mt-1 block w-full rounded-lg border border-border px-2.5 py-1.5 text-sm">
                    <option value="fr">Français</option><option value="en">Anglais</option>
                  </select>
                </label>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Un CV libre est personnel : pas de circuit RH ni de QR, pied de page « Document personnel, non validé par la RH ». {MAX_FREE_CVS} au maximum.</p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setCreateKind(null)} className="rounded-xl border border-border px-3 py-2 text-sm">Annuler</button>
              <button type="button" disabled={creating} onClick={createDocument} className="rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                {creating ? 'Création…' : 'Créer'}</button>
            </div>
          </div>
        </div>
      )}

      {workspace && document && model && (
        <div className={`grid gap-4 ${showPreview ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''}`}>
          {/* Colonne édition */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div role="tablist" aria-label="Étapes du CV" className="flex flex-wrap gap-1">
                {([['contenu', 'Contenu'], ['apparence', 'Apparence'], ['signature', 'Signature'], ['pieces', 'Pièces'], ['versions', 'Versions']] as [Tab, string][]).map(([value, label]) => (
                  <button key={value} role="tab" aria-selected={tab === value} type="button" onClick={() => setTab(value)}
                    className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${tab === value ? 'bg-primary text-primary-foreground' : 'border border-border'}`}>{label}</button>
                ))}
              </div>
              <button type="button" onClick={() => setShowPreview((value) => !value)} aria-pressed={showPreview}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">
                {showPreview ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showPreview ? 'Masquer l’aperçu' : 'Afficher l’aperçu'}
              </button>
              {!readOnly && <button type="button" onClick={() => void saveDraftNow()} disabled={saving || !workspace}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Enregistrer le brouillon
              </button>}
            </div>

            {tab === 'contenu' && content && <div className="space-y-3">
              {coherence.length > 0 && <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-3.5 w-3.5" /> Contrôles de cohérence (non bloquants)</p>
                <ul className="mt-1 list-inside list-disc space-y-0.5">{coherence.map((note, index) => <li key={index}>{note.message}</li>)}</ul>
              </div>}

              {content.sections.map((section, sectionIndex) => {
                const isCollapsed = collapsed[section.id] ?? true;
                const sectionTitle = section.title || DEFAULT_TITLES[section.kind] || 'Section';
                return (
                  <section key={section.id} className={`rounded-2xl border bg-card ${section.visible ? 'border-border' : 'border-dashed opacity-70'}`}>
                    <div className="flex flex-wrap items-center gap-1.5 p-2.5">
                      {!readOnly && <button type="button" draggable onDragStart={() => setDragging(section.id)} onDragOver={(event) => event.preventDefault()}
                        onDrop={() => setDragging(null)}
                        aria-label={`Réordonner « ${sectionTitle} »`} className="cursor-grab rounded p-1 text-muted-foreground"><GripVertical className="h-4 w-4" /></button>}
                      <button type="button" aria-expanded={!isCollapsed} onClick={() => setCollapsed((previous) => ({ ...previous, [section.id]: !isCollapsed }))}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left">
                        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
                        <span className="truncate text-sm font-bold">{sectionTitle}</span>
                        {section.visible === false && <span className="text-[11px] text-muted-foreground">(masquée)</span>}
                      </button>
                      {!readOnly && <div className="flex gap-1">
                        <button type="button" aria-label="Monter la section" title="Monter la section" disabled={sectionIndex === 0}
                          onClick={() => moveSection(section.id, -1)} className="rounded-lg border border-border p-1.5 text-muted-foreground disabled:opacity-30">
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" aria-label="Descendre la section" title="Descendre la section" disabled={sectionIndex === content.sections.length - 1}
                          onClick={() => moveSection(section.id, 1)} className="rounded-lg border border-border p-1.5 text-muted-foreground disabled:opacity-30">
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" aria-label={section.visible === false ? 'Afficher la section' : 'Masquer la section'} title={section.visible === false ? 'Afficher' : 'Masquer'}
                          onClick={() => patchSection(section.id, { visible: !section.visible })} className="rounded-lg border border-border p-1.5 text-muted-foreground">
                          {section.visible === false ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        <button type="button" aria-label="Renommer la section" onClick={() => { setRenaming(section.id); setRenameValue(sectionTitle); }}
                          className="rounded-lg border border-border p-1.5 text-muted-foreground"><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label="Supprimer la section"
                          onClick={() => updateContent({ sections: content.sections.filter((item) => item.id !== section.id) })}
                          className="rounded-lg border border-red-200 p-1.5 text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>}
                    </div>
                    {renaming === section.id && <div className="flex gap-2 px-2.5 pb-2">
                      <input aria-label="Nouveau titre de la section" value={renameValue} maxLength={80} onChange={(event) => setRenameValue(event.target.value)}
                        className="flex-1 rounded-lg border border-border px-2.5 py-1.5 text-sm" />
                      <button type="button" onClick={() => { patchSection(section.id, { title: renameValue.trim() }); setRenaming(null); }}
                        className="rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground">OK</button>
                    </div>}
                    {!isCollapsed && <div className="space-y-2 px-2.5 pb-2.5">
                      {section.entries.filter((entry) => entry.visible === false).length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {section.entries.filter((entry) => entry.visible === false).length} entrée(s) masquée(s) (non imprimée(s)) :{' '}
                          <button type="button" className="underline" onClick={() => patchSection(section.id, { entries: section.entries.map((entry) => ({ ...entry, visible: true })) })}>tout afficher</button>
                        </p>
                      )}
                      {section.entries.map((entry, index) => (
                        <div key={entry.id}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={() => onDropEntry(section.id, entry.id)}
                          className={entry.visible === false ? 'opacity-60' : ''}>
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-1">
                              <CvEntryFields
                                entry={entry} kind={section.kind} language={document.language} aiEnabled={aiEnabled && !readOnly}
                                onChange={(patch) => patchEntry(section.id, entry.id, patch)}
                                onRemove={() => removeEntry(section.id, entry.id)}
                                onAi={readOnly ? undefined : (action, text) => requestAi(entry.id, action, text)}
                              />
                              {!readOnly && <div className="flex flex-col gap-1">
                                <button type="button" aria-label="Monter l'entrée" disabled={index === 0} onClick={() => moveEntry(section.id, entry.id, -1)} className="rounded-lg border border-border p-1 disabled:opacity-30 sm:hidden"><ArrowUp className="h-3.5 w-3.5" /></button>
                                <button type="button" aria-label="Descendre l'entrée" disabled={index === section.entries.length - 1} onClick={() => moveEntry(section.id, entry.id, 1)} className="rounded-lg border border-border p-1 disabled:opacity-30 sm:hidden"><ArrowDown className="h-3.5 w-3.5" /></button>
                                <button type="button" aria-label="Dupliquer l'entrée" onClick={() => duplicateEntry(section.id, entry.id)} className="hidden rounded-lg border border-border p-1 text-muted-foreground sm:block"><Copy className="h-3.5 w-3.5" /></button>
                              </div>}
                            </div>
                            {aiProposal?.entryId === entry.id && (
                              <div className="rounded-xl border border-sky-300 bg-sky-50 p-3 text-xs text-sky-950">
                                <p className="flex items-center gap-1.5 font-semibold"><Sparkles className="h-3.5 w-3.5" /> Proposition « {CV_AI_ACTION_LABELS[aiProposal.action]} » — à vous de décider</p>
                                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                  <div><p className="font-semibold">Original</p><div className="mt-1 rounded-lg border border-sky-200 bg-white p-2" dangerouslySetInnerHTML={{ __html: aiProposal.original }} /></div>
                                  <div><p className="font-semibold">Proposition</p><div className="mt-1 rounded-lg border border-sky-200 bg-white p-2" dangerouslySetInnerHTML={{ __html: aiProposal.proposition }} /></div>
                                </div>
                                <div className="mt-2 flex gap-2">
                                  <button type="button" onClick={acceptAiProposal} className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground">Remplacer</button>
                                  <button type="button" onClick={() => setAiProposal(null)} className="rounded-lg border border-border bg-white px-3 py-1.5">Garder l&apos;original</button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                      {!readOnly && <button type="button" onClick={() => addEntry(section.id)} className="inline-flex items-center gap-1 rounded-xl border border-dashed border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                        <Plus className="h-3.5 w-3.5" /> Ajouter une entrée</button>}
                    </div>}
                  </section>
                );
              })}

              {!readOnly && <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-semibold text-muted-foreground" htmlFor="cv-new-section">Ajouter une section :</label>
                <select id="cv-new-section" value={newSectionKind} onChange={(event) => setNewSectionKind(event.target.value as CvSectionKind | '')}
                  className="rounded-xl border border-border bg-background px-2.5 py-1.5 text-sm">
                  <option value="">Choisir un type…</option>
                  {(Object.keys(DEFAULT_TITLES) as CvSectionKind[]).filter((kind) => !content.sections.some((section) => section.kind === kind)).map((kind) => (
                    <option key={kind} value={kind}>{DEFAULT_TITLES[kind]}</option>
                  ))}
                </select>
                <button type="button" disabled={!newSectionKind} onClick={addCustomSection} className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold disabled:opacity-40">Ajouter</button>
              </div>}
            </div>}

            {tab === 'apparence' && <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
              <h3 className="text-sm font-bold">Modèle et couleurs</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-semibold text-muted-foreground">Modèle</span>
                  <select value={settings.template} disabled={readOnly} onChange={(event) => updateSettings({ template: event.target.value as CvSettings['template'] })}
                    className="mt-1 block w-full rounded-lg border border-border px-2.5 py-1.5 text-sm">
                    <option value="classique">Classique</option><option value="wab">WAB</option><option value="sobre">Sobre</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-muted-foreground">Couleur d&apos;accent</span>
                  <select value={settings.accent} disabled={readOnly} onChange={(event) => updateSettings({ accent: event.target.value as CvSettings['accent'] })}
                    className="mt-1 block w-full rounded-lg border border-border px-2.5 py-1.5 text-sm">
                    <option value="rouge">Rouge WAB</option><option value="bleu">Bleu</option><option value="vert">Vert</option><option value="violet">Violet</option><option value="ardoise">Ardoise</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-muted-foreground">Photo</span>
                  <select value={settings.photo} disabled={readOnly} onChange={(event) => updateSettings({ photo: event.target.value as CvSettings['photo'] })}
                    className="mt-1 block w-full rounded-lg border border-border px-2.5 py-1.5 text-sm">
                    <option value="ronde">Ronde</option><option value="carree">Carrée</option><option value="masquee">Masquée</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="font-semibold text-muted-foreground">Format des dates</span>
                  <select value={settings.dateFormat} disabled={readOnly} onChange={(event) => updateSettings({ dateFormat: event.target.value as CvSettings['dateFormat'] })}
                    className="mt-1 block w-full rounded-lg border border-border px-2.5 py-1.5 text-sm">
                    <option value="fr">05/03/2024</option><option value="long">mars 2024</option><option value="iso">2024-03</option>
                  </select>
                </label>
                <label className="block text-xs sm:col-span-2">
                  <span className="font-semibold text-muted-foreground">Densité</span>
                  <select value={settings.density} disabled={readOnly} onChange={(event) => updateSettings({ density: event.target.value as CvSettings['density'] })}
                    className="mt-1 block w-full rounded-lg border border-border px-2.5 py-1.5 text-sm">
                    <option value="compact">Compacte</option><option value="normal">Normale</option><option value="aere">Aérée</option>
                  </select>
                </label>
              </div>
              <p className="text-xs text-muted-foreground">La photo provient de votre profil collaborateur (fiche RH). Elle n&apos;est pas modifiable ici.</p>
            </div>}

            {tab === 'signature' && <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <h3 className="text-sm font-bold">Signature manuscrite</h3>
              {readOnly ? (
                <p className="text-sm text-muted-foreground">Signature du document : mode « {workspace.signature?.mode ?? '—'} », enregistrée le {workspace.signature?.updatedAt ?? '—'}.</p>
              ) : signature ? (
                <div className="flex flex-wrap items-center gap-3">
                  {signature.dataUrl
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={signature.dataUrl} alt="Ma signature enregistrée" className="max-h-24 rounded-xl border border-border bg-white object-contain p-2" />
                    : <p className="rounded-xl border border-border bg-white px-4 py-3 font-serif italic">{signature.text}</p>}
                  <div className="text-xs text-muted-foreground">
                    <p>Mode : {signature.mode === 'dessin' ? 'dessin' : signature.mode === 'import' ? 'photo importée' : 'nom dactylographié'}</p>
                    <p className="mt-1">Réutilisée dans tous vos CV. Jamais appliquée automatiquement à vos contrats.</p>
                  </div>
                </div>
              ) : <p className="text-sm text-muted-foreground">Aucune signature enregistrée. Dessinez, importez une photo (détourage automatique sur nos serveurs) ou dactylographiez votre nom en écriture manuscrite.</p>}
              {!readOnly && !signatureOpen && <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setSignatureDraft({ mode: 'dessin', png: null, text: '' })} className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold">
                  <PenLine className="h-4 w-4" /> {signature ? 'Remplacer' : 'Dessiner'}</button>
                <button type="button" onClick={() => setSignatureDraft({ mode: 'import', png: null, text: '' })} className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold">
                  <ImageIcon className="h-4 w-4" /> Importer une photo</button>
                <button type="button" onClick={() => setSignatureDraft({ mode: 'texte', png: null, text: '' })} className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold">
                  <Pencil className="h-4 w-4" /> Dactylographier</button>
              </div>}
              {signatureDraft && <div className="space-y-3 rounded-xl border border-border p-3">
                {signatureDraft.mode === 'dessin' && <DrawSignature onValidated={(png) => void saveSignature('dessin', png, '')} onClose={() => setSignatureDraft(null)} />}
                {signatureDraft.mode === 'import' && <CvSignatureImport onValidated={(png) => void saveSignature('import', png, '')} onClose={() => setSignatureDraft(null)} />}
                {signatureDraft.mode === 'texte' && <TypedSignature onValidated={(text) => void saveSignature('texte', null, text)} onClose={() => setSignatureDraft(null)} />}
                <label className="block text-xs">
                  <span className="font-semibold text-muted-foreground">Fait à (lieu)</span>
                  <input value={signaturePlace} maxLength={80} onChange={(event) => setSignaturePlace(event.target.value)}
                    className="mt-0.5 block w-full max-w-xs rounded-lg border border-border px-2.5 py-1.5 text-sm" />
                </label>
              </div>}
            </div>}

            {tab === 'pieces' && <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <h3 className="text-sm font-bold">Pièces justificatives (facultatif)</h3>
              <p className="text-xs text-muted-foreground">Diplômes, attestations… PDF ou image, 5 Mo maximum. Jamais imprimées dans le CV ; la RH peut les marquer « Pièce vue ».</p>
              {workspace.attachments.length > 0 && <ul className="space-y-1.5">
                {workspace.attachments.map((attachment) => (
                  <li key={attachment.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm">
                    <FilePlus2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate font-medium">{attachment.title}</span>
                    <span className="text-xs text-muted-foreground">{attachment.kind} · {attachment.fileType.toUpperCase()} · {(attachment.size / 1024 / 1024).toFixed(1)} Mo</span>
                    {attachment.seen ? <RhStatusPill tone="green">Justifié</RhStatusPill> : <RhStatusPill tone="slate">Non vue</RhStatusPill>}
                    {!readOnly && <a href={`/api/redaction/rh/cv/pieces/${attachment.id}/fichier`} className="text-xs font-semibold text-primary underline">Télécharger</a>}
                  </li>
                ))}
              </ul>}
              {!readOnly && <div className="space-y-2 rounded-xl border border-dashed border-border p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block text-xs">
                    <span className="font-semibold text-muted-foreground">Titre</span>
                    <input value={attachmentTitle} maxLength={150} onChange={(event) => setAttachmentTitle(event.target.value)}
                      className="mt-0.5 block w-full rounded-lg border border-border px-2.5 py-1.5 text-sm" placeholder="Diplôme de licence…" />
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold text-muted-foreground">Type</span>
                    <select value={attachmentKind} onChange={(event) => setAttachmentKind(event.target.value as typeof attachmentKind)} className="mt-0.5 block w-full rounded-lg border border-border px-2.5 py-1.5 text-sm">
                      <option value="diplome">Diplôme</option><option value="attestation">Attestation</option><option value="autre">Autre</option>
                    </select>
                  </label>
                </div>
                <input type="file" accept="application/pdf,image/png,image/jpeg" aria-label="Fichier de la pièce (PDF ou image, 5 Mo maximum)"
                  onChange={(event) => setAttachmentFile(event.target.files?.[0] ?? null)} className="block w-full text-xs" />
                <button type="button" disabled={attachmentBusy || !attachmentFile || !attachmentTitle.trim()} onClick={uploadAttachment}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                  {attachmentBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Envoyer la pièce</button>
              </div>}
            </div>}

            {tab === 'versions' && <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
              <h3 className="text-sm font-bold">Versions</h3>
              {workspace.versions.length === 0 && <p className="text-sm text-muted-foreground">Aucune version soumise pour l&apos;instant. Le brouillon n&apos;est visible que de vous.</p>}
              <ul className="space-y-2">
                {workspace.versions.map((version) => (
                  <li key={version.id} className="rounded-xl border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{version.reference ?? 'Version soumise'}</span>
                      <RhStatusPill tone={CV_VERSION_STATUS_TONES[version.status]}>{CV_VERSION_STATUS_LABELS[version.status]}</RhStatusPill>
                      <span className="text-xs text-muted-foreground">
                        {version.submittedAt ? `Soumise le ${formatCvDate(version.submittedAt, { dateFormat: 'fr' }, 'fr', '')}` : ''}
                        {version.validatedAt ? ` · Validée le ${formatCvDate(version.validatedAt, { dateFormat: 'fr' }, 'fr', '')}` : ''}
                      </span>
                      <a href={`/mon-rh/cv/version/${version.id}`} className="ml-auto text-xs font-semibold text-primary underline">Consulter</a>
                    </div>
                    {version.correctionReason && <p className="mt-1 text-xs text-amber-900">Correction demandée : {version.correctionReason}</p>}
                  </li>
                ))}
              </ul>
            </div>}

            {!readOnly && activeAdmin && <div className="rounded-2xl border border-border bg-card p-4">
              <h3 className="text-sm font-bold">Soumettre à la validation RH</h3>
              {showSubmit ? (
                <div className="mt-2 space-y-3">
                  <p className="text-xs leading-5 text-muted-foreground">
                    Vous certifiez sur l&apos;honneur l&apos;exactitude des informations. La version soumise est figée et horodatée ;
                    la RH ne peut pas la modifier, seulement la valider ou demander une correction motivée.
                  </p>
                  <label className="block text-xs">
                    <span className="font-semibold text-muted-foreground">Signature</span>
                    <span className="mt-1 block">{signature?.dataUrl
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={signature.dataUrl} alt="Signature" className="max-h-16 rounded-lg border border-border bg-white object-contain p-1" />
                      : signature ? <span className="font-serif italic">{signature.text}</span>
                      : <em className="text-red-700">Aucune signature enregistrée — enregistrez-en une avant de soumettre.</em>}</span>
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold text-muted-foreground">Fait à</span>
                    <input value={signaturePlace} maxLength={80} onChange={(event) => setSignaturePlace(event.target.value)} className="mt-0.5 block w-full max-w-xs rounded-lg border border-border px-2.5 py-1.5 text-sm" />
                  </label>
                  <label className="flex items-start gap-2 text-xs">
                    <input type="checkbox" checked={declarationAccepted} onChange={(event) => setDeclarationAccepted(event.target.checked)} className="mt-0.5" />
                    <span>Je certifie sur l&apos;honneur l&apos;exactitude et l&apos;authenticité des informations de ce CV.</span>
                  </label>
                  {submitError && <p role="alert" className="text-xs font-medium text-red-700">{submitError}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={submitting || !canSubmit || !declarationAccepted} onClick={submit}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                      {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Soumettre signée</button>
                    <button type="button" onClick={() => setShowSubmit(false)} className="rounded-xl border border-border px-3 py-2 text-sm">Annuler</button>
                  </div>
                  {!signature && <p className="text-xs text-muted-foreground">Enregistrez d&apos;abord une signature (onglet Signature).</p>}
                </div>
              ) : (
                <button type="button" disabled={!canSubmit} onClick={() => setShowSubmit(true)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                  title={canSubmit ? undefined : 'Enregistrez une signature pour pouvoir soumettre.'}>
                  <Send className="h-4 w-4" /> Soumettre à la RH
                </button>
              )}
              {completeness && completeness.missing.length > 0 && !showSubmit && <p className="mt-2 text-xs text-muted-foreground">
                Suggestions (non bloquant) : {completeness.missing.join(' · ')}
              </p>}
            </div>}
          </div>

          {/* Colonne aperçu */}
          {showPreview && <div className="lg:sticky lg:top-4 lg:self-start">
            <CvPreview
              model={model}
              fileNameBase={cvFileNameBase({ identity: { firstName: model.identity.firstName, lastName: model.identity.lastName }, kind: document.kind })}
              allowExport={readOnly ? { pdf: true, png: true } : document.status === 'soumis' ? { pdf: false, png: false } : { pdf: true, png: true }}
              statusBadge={document.status === 'soumis' ? { label: 'Soumis — en validation', tone: 'sky' } : { label: labels.brouillon, tone: 'amber' }}
            />
            {readOnly && <p className="mt-2 text-xs text-muted-foreground">Consultation RH : le contenu n&apos;est pas modifiable. Les exports ci-dessus sont journalisés.</p>}
          </div>}
        </div>
      )}

      {aiBusy && <div aria-live="polite" className="fixed bottom-4 right-4 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs shadow-lg">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> L&apos;assistant rédige une proposition…
      </div>}
    </div>
  );
}

const DEFAULT_TITLES: Partial<Record<CvSectionKind, string>> = {
  profil: 'Profil professionnel', experience: 'Expérience professionnelle', formation: 'Formation',
  langues: 'Langues', competences: 'Compétences', certificats: 'Certificats', projets: 'Projets',
  benevolat: 'Bénévolat', realisations: 'Réalisations', interets: 'Centres d’intérêt', references: 'Références',
  liens: 'Liens', personnalisee: 'Section personnalisée', declaration: 'Déclaration',
};


function emptyEntry(): CvEntry {
  return { id: uid(), title: '', subtitle: '', start: '', end: '', current: false, location: '', link: '', level: '', text: '', visible: true };
}

function emptyIdentity(): CvIdentityView {
  return { firstName: '', lastName: '', jobTitle: '', team: null, startDate: null, email: '', phone: '', city: '', languages: '', photo: null };
}

function kinshasaToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kinshasa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** Signature « dessin » réutilisant le canvas local existant. */
function DrawSignature({ onValidated, onClose }: { onValidated: (png: string) => void; onClose: () => void }) {
  const [png, setPng] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <VisualSignature onChange={setPng} />
      <div className="flex gap-2">
        <button type="button" disabled={!png} onClick={() => png && onValidated(png)} className="rounded-xl bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">Valider ce dessin</button>
        <button type="button" onClick={onClose} className="rounded-xl border border-border px-3 py-1.5 text-sm">Annuler</button>
      </div>
    </div>
  );
}

/** Signature dactylographiée en écriture manuscrite (police cursives, taille paramétrable). */
function TypedSignature({ onValidated, onClose }: { onValidated: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState('');
  return (
    <div className="space-y-2">
      <label className="block text-xs">
        <span className="font-semibold text-muted-foreground">Votre nom (tels qu&apos;il doit être signé)</span>
        <input value={text} maxLength={60} onChange={(event) => setText(event.target.value)} placeholder="Prénom Nom"
          className="mt-0.5 block w-full max-w-xs rounded-lg border border-border px-2.5 py-1.5 text-sm" />
      </label>
      {text.trim() && (
        <p className="rounded-xl border border-border bg-white px-4 py-3 text-2xl italic" style={{ fontFamily: '"Segoe Script","Bradley Hand",cursive' }}>{text.trim()}</p>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={!text.trim()} onClick={() => onValidated(text.trim())} className="rounded-xl bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">Valider</button>
        <button type="button" onClick={onClose} className="rounded-xl border border-border px-3 py-1.5 text-sm">Annuler</button>
      </div>
    </div>
  );
}