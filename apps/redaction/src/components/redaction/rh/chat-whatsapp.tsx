'use client';

import { ExternalLink, Link2 } from 'lucide-react';

export type LinkPreviewData = {
  url: string;
  domain: string;
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
};

/** Pastille de comptage façon WhatsApp : le nombre de messages non lus d'un fil. */
export function UnreadBadge({ count, label }: { count: number; label?: string }) {
  if (count <= 0) return null;
  return <span aria-label={label ?? `${count} message${count > 1 ? 's' : ''} non lu${count > 1 ? 's' : ''}`}
    className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-[#25D366] px-1.5 text-[11px] font-bold leading-none text-white shadow-sm">
    {count > 99 ? '99+' : count}
  </span>;
}

/** Aperçu de lien façon WhatsApp : image, domaine, titre et description. */
export function LinkPreviewCard({ preview, own }: { preview: LinkPreviewData; own?: boolean }) {
  return <a href={preview.url} target="_blank" rel="noopener noreferrer"
    className={`mt-1.5 block overflow-hidden rounded-xl border no-underline ${own ? 'border-white/25 bg-white/10' : 'border-border bg-muted/40'}`}>
    {preview.image && <img src={preview.image} alt="" loading="lazy" className="max-h-52 w-full object-cover" />}
    <span className="block px-3 py-2">
      <span className={`flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide ${own ? 'text-white/75' : 'text-[#128C7E] dark:text-emerald-400'}`}>
        <Link2 className="h-3 w-3" aria-hidden="true" />{preview.domain}
      </span>
      <span className="mt-0.5 block text-sm font-semibold leading-snug">{preview.title ?? preview.domain}</span>
      {preview.description && <span className={`mt-0.5 line-clamp-2 block text-xs leading-snug ${own ? 'text-white/80' : 'text-muted-foreground'}`}>{preview.description}</span>}
      <span className={`mt-1 flex items-center gap-1 text-[10px] ${own ? 'text-white/70' : 'text-muted-foreground'}`}><ExternalLink className="h-3 w-3" aria-hidden="true" />Ouvrir le lien</span>
    </span>
  </a>;
}

/**
 * Rend un message : les liens deviennent cliquables et le premier lien obtient
 * un aperçu. Utilisé côté collaborateur comme côté équipe RH.
 */
export function RichMessage({ body, own, preview }: { body: string; own?: boolean; preview?: LinkPreviewData | null }) {
  if (!body) return null;
  const parts = body.split(/(https?:\/\/[^\s<>"']+)/gi);
  return <>
    <p className="flow-root whitespace-pre-wrap break-words leading-relaxed">
      {parts.map((part, index) => index % 2 === 1
        ? <a key={`${index}-${part.slice(0, 12)}`} href={part} target="_blank" rel="noopener noreferrer" className={`underline decoration-1 underline-offset-2 ${own ? 'text-white' : 'text-[#0a7cff] dark:text-sky-400'}`}>{part}</a>
        : part)}
    </p>
    {preview && <LinkPreviewCard preview={preview} own={own} />}
  </>;
}

/** Petit libellé d'éphémère, affiché à côté de l'en-tête ou du champ. */
export function EphemeralTag({ expiresAt }: { expiresAt: string }) {
  const hours = Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 3_600_000));
  const remaining = hours >= 24 ? `${Math.floor(hours / 24)} j` : hours >= 1 ? `${hours} h` : 'moins d’une heure';
  return <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400" title={`Disparaît dans ${remaining}`}>
    Éphémère · {remaining}
  </span>;
}
