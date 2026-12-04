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
import type { CvEntry } from '@/lib/redaction/rh/cv';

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
export function CvEntryFields({ entry, kind, onChange, onRemove, onAi, aiEnabled }: CvEntryFieldsProps) {
  const hasText = kind !== 'langues' && kind !== 'contact';
  const isEducation = kind === 'formation';
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Entrée {entry.title.trim() || '—'}</p>
        <div className="flex gap-1">
          <button type="button" aria-label="Masquer cette entrée (non imprimée)" title="Masquer sans supprimer" disabled={entry.visible === false}
            onClick={() => onChange({ visible: false })} className="rounded-lg border border-border p-1.5 text-muted-foreground disabled:opacity-30"><X className="h-3.5 w-3.5" /></button>
          <button type="button" aria-label="Supprimer cette entrée" onClick={onRemove}
            className="rounded-lg border border-red-200 p-1.5 text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <CvField label={isEducation ? 'Diplôme ou formation' : kind === 'langues' ? 'Langue' : 'Poste / intitulé'} value={entry.title} maxLength={120} onChange={(title) => onChange({ title })} />
        <CvField label={isEducation ? 'Établissement' : kind === 'langues' ? 'Pays (facultatif)' : 'Employeur / structure'} value={entry.subtitle} maxLength={150} onChange={(subtitle) => onChange({ subtitle })} />
        {kind !== 'langues' && kind !== 'contact' && <>
          <CvField label="Du" type="date" value={entry.start} onChange={(start) => onChange({ start })} />
          <CvField label="Au" type="date" value={entry.current ? '' : entry.end} onChange={(end) => onChange({ end })} />
          <label className="flex items-center gap-2 text-xs sm:col-span-2">
            <input type="checkbox" checked={entry.current} onChange={(event) => onChange({ current: event.target.checked })} />
            <span>En cours</span>
          </label>
        </>}
        {kind !== 'langues' && <CvField label="Lieu (facultatif)" value={entry.location} maxLength={120} onChange={(location) => onChange({ location })} />}
        {isEducation && <CvField label="Niveau ou mention (facultatif)" value={entry.level} maxLength={120} onChange={(level) => onChange({ level })} />}
        {kind !== 'langues' && kind !== 'contact' && <CvField label="Lien (facultatif, https:// ou mailto:)" type="url" value={entry.link} maxLength={400} placeholder="https://…" onChange={(link) => onChange({ link })} />}
      </div>
      {hasText && <div className="space-y-1.5">
        <CvRichTextEditor value={entry.text} placeholder="Décrivez vos missions, réalisations…" onChange={(text) => onChange({ text })} />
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