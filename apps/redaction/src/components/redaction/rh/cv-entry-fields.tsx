'use client';

/**
 * Module CV — champs d'une entrée de section (dates, titre, lieu, lien, niveau) + éditeur TipTap limité.
 * Aucun fait inventé par l'application ou l'IA : l'utilisateur écrit, l'IA ne propose qu'à la demande.
 */
import { useEffect } from 'react';
import { Link2, Trash2, X } from 'lucide-react';
import { BubbleMenu, EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import { CV_AI_ACTION_LABELS, type CvAiAction } from '@/lib/redaction/rh/cv-ai-prompt';
import { CV_SECTION_SHAPES, type CvEntry, type CvSectionKind } from '@/lib/redaction/rh/cv';

export function CvField({ label, value, onChange, type = 'text', maxLength, placeholder }: {
  label: string; value: string; onChange: (value: string) => void; type?: 'text' | 'date' | 'email' | 'url'; maxLength?: number; placeholder?: string;
}) {
  return (
    <label className="block text-xs">
      <span className="font-semibold text-muted-foreground">{label}</span>
      <input type={type} value={value} maxLength={maxLength} placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="mt-0.5 block w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm" />
    </label>
  );
}

/** Éditeur TipTap limité : gras, italique, souligné, puces, lien http(s)/mailto. Rien d'autre. */
export function CvRichTextEditor({ value, onChange, placeholder, disabled }: {
  value: string; onChange: (html: string) => void; placeholder?: string; disabled?: boolean;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled,
    extensions: [
      StarterKit.configure({ heading: false, codeBlock: false, code: false, blockquote: false, history: false, horizontalRule: false, dropcursor: false }),
      Underline,
      Link.configure({ openOnClick: false, autolink: false, protocols: ['http', 'https', 'mailto'], HTMLAttributes: { rel: 'noopener noreferrer' } }),
    ],
    content: value || '',
    onUpdate: ({ editor: instance }) => onChange(instance.isEmpty ? '' : instance.getHTML()),
    editorProps: {
      attributes: {
        class: 'min-h-[3.5rem] rounded-b-xl border border-t-0 border-border bg-background px-3 py-2 text-sm leading-6 focus:outline-none focus:ring-2 focus:ring-primary/40',
        'aria-label': placeholder ?? 'Texte de la section',
      },
    },
  }, []);

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
    const next = value || '';
    if (!next && editor.isEmpty) return;
    if (next !== editor.getHTML()) editor.commands.setContent(next, false);
  }, [editor, value, disabled]);

  if (!editor) return <div className="min-h-[3.5rem] rounded-xl border border-border bg-muted/40" />;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-0.5 rounded-t-xl border border-border bg-muted/50 px-1.5 py-1" role="toolbar" aria-label="Mise en forme du texte">
        <ToolbarButton active={editor.isActive('bold')} label="Gras" onClick={() => editor.chain().focus().toggleBold().run()}><strong>G</strong></ToolbarButton>
        <ToolbarButton active={editor.isActive('italic')} label="Italique" onClick={() => editor.chain().focus().toggleItalic().run()}><em>I</em></ToolbarButton>
        <ToolbarButton active={editor.isActive('underline')} label="Souligné" onClick={() => editor.chain().focus().toggleUnderline().run()}><span className="underline">S</span></ToolbarButton>
        <ToolbarButton active={editor.isActive('bulletList')} label="Puces" onClick={() => editor.chain().focus().toggleBulletList().run()}>•—</ToolbarButton>
        <button type="button" onClick={() => {
          const previous = editor.getAttributes('link').href as string | undefined;
          const url = window.prompt('Lien (http(s):// ou mailto:) — vide pour supprimer', previous ?? 'https://');
          if (url === null) return;
          if (!url.trim()) { editor.chain().focus().unsetLink().run(); return; }
          if (!/^(https?:\/\/|mailto:)/i.test(url.trim())) { window.alert('Seuls les liens http(s):// et mailto: sont acceptés.'); return; }
          editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
        }} aria-label="Lien" className={`rounded px-1.5 py-0.5 text-xs ${editor.isActive('link') ? 'bg-primary/15 text-primary' : 'text-muted-foreground'}`}><Link2 className="h-3.5 w-3.5" /></button>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

function ToolbarButton({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} aria-pressed={active} title={label} onClick={onClick}
      className={`min-w-7 rounded px-1.5 py-0.5 text-xs ${active ? 'bg-primary/15 font-bold text-primary' : 'text-muted-foreground hover:bg-muted'}`}>
      {children}
    </button>
  );
}

export interface CvEntryFieldsProps {
  entry: CvEntry;
  kind: string;
  language: 'fr' | 'en';
  onChange: (patch: Partial<CvEntry>) => void;
  onRemove: () => void;
  onAi?: (action: CvAiAction, text: string) => Promise<string | null>;
  aiEnabled: boolean;
}
export function CvEntryFields({ entry, kind, language, onChange, onRemove, onAi, aiEnabled }: CvEntryFieldsProps) {
  const shape = CV_SECTION_SHAPES[kind as CvSectionKind] ?? CV_SECTION_SHAPES.personnalisee;
  const singleDate = kind === 'certificats' || kind === 'realisations';
  const titleLabel = ({
    experience: 'Poste occupé', formation: 'Diplôme ou formation', langues: 'Langue', competences: 'Compétence',
    references: 'Nom et prénom', certificats: 'Certificat obtenu', realisations: 'Réalisation ou publication',
    projets: 'Projet', benevolat: 'Rôle / mission', interets: 'Centre d’intérêt', liens: 'Libellé du lien',
    personnalisee: 'Intitulé', profil: 'Intitulé',
  } as Record<string, string>)[kind] ?? 'Intitulé';
  const subtitleLabel = ({
    experience: 'Entreprise', formation: 'Établissement', references: 'Fonction et organisation',
    certificats: 'Organisme émetteur', realisations: 'Contexte / média', projets: 'Rôle ou contexte',
    benevolat: 'Organisation', personnalisee: 'Sous-titre',
  } as Record<string, string>)[kind] ?? 'Complément';
  const textPlaceholder = ({
    profil: 'Présentez en quelques lignes votre parcours, vos spécialités et vos objectifs.',
    experience: 'Missions, réalisations, résultats mesurables…',
    formation: 'Mention, options, travaux marquants…',
    certificats: 'Précisions utiles sur la certification…',
    realisations: 'Décrivez la réalisation, le média et votre contribution…',
    projets: 'Objectif, votre rôle et les résultats du projet…',
    benevolat: 'Missions et impact de votre engagement…',
    interets: 'Quelques mots sur cet intérêt…',
    references: 'Précisions de contact ou de disponibilité…',
    personnalisee: 'Contenu de la rubrique…',
  } as Record<string, string>)[kind] ?? 'Décrivez cette rubrique…';
  const hasText = Boolean(shape.text);
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{entry.title.trim() || 'Nouvelle entrée'}</p>
        <div className="flex gap-1">
          <button type="button" aria-label="Masquer cette entrée (non imprimée)" title="Masquer sans supprimer" disabled={entry.visible === false}
            onClick={() => onChange({ visible: false })} className="rounded-lg border border-border p-1.5 text-muted-foreground disabled:opacity-30"><X className="h-3.5 w-3.5" /></button>
          <button type="button" aria-label="Supprimer cette entrée" onClick={onRemove}
            className="rounded-lg border border-red-200 p-1.5 text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {shape.title ? <CvField label={titleLabel} value={entry.title} maxLength={160} onChange={(title) => onChange({ title })} /> : null}
        {shape.subtitle ? <CvField label={subtitleLabel} value={entry.subtitle} maxLength={160} onChange={(subtitle) => onChange({ subtitle })} /> : null}
        {shape.dates ? (singleDate ? (
          <CvField label={kind === 'certificats' ? 'Date d’obtention' : 'Date'} type="date" value={entry.start} onChange={(start) => onChange({ start })} />
        ) : (
          <>
            <CvField label="Début" type="date" value={entry.start} onChange={(start) => onChange({ start })} />
            <CvField label="Fin" type="date" value={entry.current ? '' : entry.end} onChange={(end) => onChange({ end })} />
          </>
        )) : null}
        {shape.current && !singleDate ? (
          <label className="flex items-center gap-2 text-xs sm:col-span-2">
            <input type="checkbox" checked={entry.current} onChange={(event) => onChange({ current: event.target.checked })} />
            <span>En cours</span>
          </label>
        ) : null}
        {shape.location ? <CvField label="Lieu (facultatif)" value={entry.location} maxLength={120} onChange={(location) => onChange({ location })} /> : null}
        {shape.level ? <CvField label={kind === 'langues' ? 'Niveau (A1–C2, courant…)' : 'Niveau (facultatif)'} value={entry.level} maxLength={60} onChange={(level) => onChange({ level })} /> : null}
        {shape.link ? <CvField label={shape.link === 'contact' ? 'Contact (mailto:… ou https://…)' : 'Lien (https://…)'} type={shape.link === 'url' ? 'url' : 'text'} value={entry.link} maxLength={400} placeholder={shape.link === 'url' ? 'https://…' : 'mailto:nom@exemple.com'} onChange={(link) => onChange({ link })} /> : null}
      </div>
      {hasText && <div className="space-y-1.5">
        <CvRichTextEditor value={entry.text} placeholder={textPlaceholder} onChange={(text) => onChange({ text })} />
        {onAi && <div className="flex flex-wrap gap-1.5">
          {(['ameliorer', 'corriger', 'raccourcir', 'traduire'] as CvAiAction[]).map((action) => (
            <button key={action} type="button" disabled={!aiEnabled || !entry.text.trim()}
              onClick={async () => {
                const proposition = await onAi(action, entry.text);
                if (proposition !== null) onChange({ text: proposition });
              }}
              className="rounded-lg border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted disabled:opacity-40"
              title={aiEnabled ? 'L’IA propose — vous décidez de remplacer ou de garder l’original.' : 'Assistant IA indisponible : rédigez manuellement.'}>
              ✦ {CV_AI_ACTION_LABELS[action]}
            </button>
          ))}
        </div>}
      </div>}
    </div>
  );
}