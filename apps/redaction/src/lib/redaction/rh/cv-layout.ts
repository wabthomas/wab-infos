/**
 * Module CV — moteur de mise en page A4 pur : un seul calcul de positions, deux sorties.
 * Le Canvas (aperçu écran et PNG 300 dpi) et jsPDF (PDF vectoriel, texte sélectionnable)
 * fournissent chacun leur mesure de texte ; la pagination, les gardes de veuve/orpheline
 * et les pieds de page sont identiques d'une sortie à l'autre.
 * Géométrie en points : A4 = 595 × 842 pt ; le PNG 300 dpi correspond à 2480 × 3508 px.
 * Les opérations sont relatives au haut de leur bloc ; la pagination les décale d'un seul offset.
 */
import {
  CV_ACCENTS, CV_SECTION_LABELS, cvLabels, formatCvDate,
  type CvContent, type CvEntry, type CvLabels, type CvLanguage, type CvSectionKind, type CvSettings,
} from './cv';

export const PAGE_W = 595;
export const PAGE_H = 842;
export const MARGIN_X = 48;
export const CONTENT_W = PAGE_W - 2 * MARGIN_X;
export const FOOTER_LINE_Y = PAGE_H - 58;
export const CONTENT_BOTTOM = FOOTER_LINE_Y - 18;
/** Filigrane et dégradé : mêmes constantes pour le Canvas et le PDF (rendus identiques). */
export const WATERMARK_ANGLE = -Math.PI / 8;
export const GRADIENT_STEPS = 48;
const PAGE_TOP = 52;

export type CvFont = 'sans' | 'serif';
export interface CvTextStyle { size: number; font: CvFont; bold?: boolean; italic?: boolean }
export type CvMeasure = (text: string, style: CvTextStyle) => number;

export type CvOp =
  | { t: 'text'; text: string; x: number; y: number; size: number; font: CvFont; bold?: boolean; italic?: boolean; underline?: boolean; color: string; align?: 'left' | 'center' | 'right'; link?: string }
  | { t: 'rect'; x: number; y: number; w: number; h: number; color: string; round?: number }
  | { t: 'grad'; x: number; y: number; w: number; h: number; from: string; to: string }
  | { t: 'image'; src: string; x: number; y: number; w: number; h: number; round?: boolean }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { t: 'icon'; name: CvIconName; x: number; y: number; size: number; color: string }
  | { t: 'watermark'; text: string };

export interface CvPage { ops: CvOp[] }

/** Run inline issu du HTML filtré d'une entrée (gras, italique, souligné, lien). */
export interface CvRun { text: string; bold?: boolean; italic?: boolean; underline?: boolean; link?: string }
export interface CvBlock { type: 'paragraph' | 'bullet'; runs: CvRun[] }

/**
 * Analyse du HTML déjà filtré (sanitizeCvHtml) en blocs : paragraphes et puces.
 * Fonction pure, sans DOM ; les seules balises possibles sont celles de la liste blanche.
 */
export function parseCvRichText(html: string): CvBlock[] {
  const blocks: CvBlock[] = [];
  let current: CvRun[] = [];
  let type: CvBlock['type'] = 'paragraph';
  const stack: Array<{ bold?: boolean; italic?: boolean; link?: string }> = [];
  const flush = () => { if (current.length) { blocks.push({ type, runs: current }); current = []; } };
  const tokens = (html || '').match(/<\/?[a-zA-Z][^>]*>|[^<]+/g) ?? [];
  for (const token of tokens) {
    if (token.startsWith('<')) {
      const closing = token.startsWith('</');
      const name = (token.match(/^<\/?([a-zA-Z][a-zA-Z0-9]*)/)?.[1] ?? '').toLowerCase();
      if (closing) {
        // Fermeture : on dépile jusqu'à la balise correspondante (pile simple, HTML bien formé de TipTap).
        stack.pop();
        if (name === 'li') { flush(); type = 'paragraph'; }
        continue;
      }
      if (name === 'br') { current.push({ text: '\n' }); continue; }
      if (name === 'li') { flush(); type = 'bullet'; stack.push({}); continue; }
      if (name === 'p') { flush(); stack.push({}); continue; }
      if (name === 'ul' || name === 'ol') { continue; }
      const top = stack[stack.length - 1] ?? {};
      if (name === 'strong' || name === 'b') stack.push({ ...top, bold: true });
      else if (name === 'em' || name === 'i') stack.push({ ...top, italic: true });
      else if (name === 'u') stack.push({ ...top });
      else if (name === 'a') {
        const href = (token.match(/href\s*=\s*"([^"]*)"/i)?.[1] ?? '').replace(/&amp;/g, '&');
        stack.push({ ...top, link: /^https?:\/\//i.test(href) || /^mailto:/i.test(href) ? href : undefined });
      } else stack.push({ ...top });
      continue;
    }
    const top = stack[stack.length - 1];
    current.push({
      text: token.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"),
      bold: top?.bold, italic: top?.italic, underline: undefined, link: top?.link,
    });
  }
  flush();
  return blocks;
}

/** Icônes vectorielles partagées (boîte unitaire 0..1) : mêmes tracés sur Canvas et dans le PDF. */
export type CvIconName = 'mail' | 'phone' | 'pin' | 'globe';
export type CvIconPrimitive =
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { k: 'rect'; x: number; y: number; w: number; h: number }
  | { k: 'circle'; cx: number; cy: number; r: number };
export const CV_ICONS: Record<CvIconName, CvIconPrimitive[]> = {
  mail: [
    { k: 'rect', x: 0.06, y: 0.22, w: 0.88, h: 0.56 },
    { k: 'line', x1: 0.06, y1: 0.22, x2: 0.5, y2: 0.56 },
    { k: 'line', x1: 0.94, y1: 0.22, x2: 0.5, y2: 0.56 },
  ],
  phone: [
    { k: 'rect', x: 0.3, y: 0.04, w: 0.4, h: 0.92 },
    { k: 'circle', cx: 0.5, cy: 0.82, r: 0.05 },
  ],
  pin: [
    { k: 'circle', cx: 0.5, cy: 0.34, r: 0.26 },
    { k: 'line', x1: 0.33, y1: 0.55, x2: 0.5, y2: 0.96 },
    { k: 'line', x1: 0.67, y1: 0.55, x2: 0.5, y2: 0.96 },
  ],
  globe: [
    { k: 'circle', cx: 0.5, cy: 0.5, r: 0.44 },
    { k: 'line', x1: 0.06, y1: 0.5, x2: 0.94, y2: 0.5 },
    { k: 'line', x1: 0.5, y1: 0.06, x2: 0.5, y2: 0.94 },
  ],
};

export interface CvIdentity {
  firstName: string; lastName: string; jobTitle: string;
  email: string; phone: string; city: string; website: string;
  photo: string | null;
}

export interface CvSignatureRender {
  place: string; dateLabel: string; mode: 'dessin' | 'import' | 'texte';
  image: string | null; text: string; name: string;
}

export interface CvFooterRender {
  kind: 'administratif' | 'libre';
  status: import('./cv').CvFooterStatus;
  reference: string | null;
  validatedLabel: string | null;
  qr: string | null;
}

export interface CvRenderModel {
  identity: CvIdentity;
  content: CvContent;
  settings: CvSettings;
  language: CvLanguage;
  declarationText: string | null;
  signature: CvSignatureRender | null;
  footer: CvFooterRender;
  organization: string;
}

interface Block { height: number; ops: CvOp[]; keep: 'none' | 'title' | 'entry' }

const DENSITY_FACTOR: Record<CvSettings['density'], number> = { compact: 0.82, normal: 1, aere: 1.22 };
const COMPACT_KINDS: readonly CvSectionKind[] = ['langues', 'competences', 'interets', 'liens'];
const DATED_KINDS: ReadonlySet<CvSectionKind> = new Set<CvSectionKind>([
  'experience', 'formation', 'realisations', 'projets', 'benevolat', 'certificats', 'references',
]);

function entryHasContent(entry: CvEntry): boolean {
  return Boolean(entry.title.trim() || entry.subtitle.trim() || entry.location.trim() || entry.level.trim()
    || entry.link.trim() || entry.start || entry.end || entry.text.replace(/<[^>]*>/g, '').trim());
}

function textOp(text: string, x: number, y: number, style: CvTextStyle, color: string, extra: Partial<Extract<CvOp, { t: 'text' }>> = {}): CvOp {
  return { t: 'text', text, x, y, size: style.size, font: style.font, bold: style.bold, italic: style.italic, color, ...extra };
}

function shiftOp(op: CvOp, dy: number): CvOp {
  if (!dy) return op;
  switch (op.t) {
    case 'text': case 'rect': case 'grad': case 'image': case 'icon': return { ...op, y: op.y + dy };
    case 'line': return { ...op, y1: op.y1 + dy, y2: op.y2 + dy };
    default: return op;
  }
}

interface LaidLine { items: Array<{ text: string; style: CvTextStyle; link?: string; width: number }> }

/** Découpe des runs en lignes ajustées (césures au mot, puis au caractère pour les mots trop longs). */
function flowRuns(runs: CvRun[], maxWidth: number, base: CvTextStyle, measure: CvMeasure): LaidLine[] {
  const lines: LaidLine[] = [];
  let items: LaidLine['items'] = [];
  let width = 0;
  const push = () => { if (items.length) lines.push({ items }); items = []; width = 0; };
  const add = (text: string, style: CvTextStyle, link?: string) => {
    const wordWidth = measure(text, style);
    items.push({ text, style, link, width: wordWidth });
    width += wordWidth;
  };
  for (const run of runs) {
    const style: CvTextStyle = { size: base.size, font: base.font, bold: run.bold || base.bold, italic: run.italic || base.italic };
    for (const part of run.text.split(/(\s+)/)) {
      if (part === '') continue;
      if (part === '\n') { push(); continue; }
      const isSpace = /^\s+$/.test(part);
      let word = part;
      while (!isSpace && measure(word, style) > maxWidth && word.length > 1) {
        let cut = word.length;
        while (cut > 1 && measure(word.slice(0, cut), style) > maxWidth) cut -= 1;
        const head = word.slice(0, cut);
        if (width > 0 && width + measure(head, style) > maxWidth) push();
        add(head, style, run.link);
        word = word.slice(cut);
      }
      if (!word) continue;
      if (!isSpace && width > 0 && width + measure(word, style) > maxWidth) push();
      add(word, style, run.link);
    }
  }
  push();
  return lines;
}

function lineOps(line: LaidLine, x0: number, y: number, color: string, linkColor?: string): CvOp[] {
  const out: CvOp[] = [];
  let x = x0;
  for (const item of line.items) {
    const style: CvTextStyle = { size: item.style.size, font: item.style.font, bold: item.style.bold, italic: item.style.italic };
    out.push(textOp(item.text, x, y, style, item.link && linkColor ? linkColor : color, item.link ? { link: item.link, underline: true } : {}));
    x += item.width;
  }
  return out;
}

export function planCvPages(model: CvRenderModel, measure: CvMeasure): CvPage[] {
  const { identity, content, settings, language, footer } = model;
  const labels = cvLabels(language);
  const accent = CV_ACCENTS[settings.accent];
  const density = DENSITY_FACTOR[settings.density];
  const body: CvTextStyle = { size: 9.2, font: 'sans' };
  const lineHeight = Math.max(11, Math.round(body.size * 1.45 * density));

  // ---------------------------------------------------------------- En-tête
  const nameStyle: CvTextStyle = { size: 20, font: settings.template === 'sobre' ? 'sans' : 'serif', bold: true };
  const showPhoto = settings.photo !== 'masquee' && settings.template !== 'sobre'
    && Boolean(identity.photo?.startsWith('data:image/'));
  const photoSize = settings.template === 'wab' ? 76 : 72;
  const textX = showPhoto && settings.template === 'classique' ? MARGIN_X + photoSize + 18 : MARGIN_X;
  const nameMaxWidth = (settings.template === 'wab' && showPhoto ? PAGE_W - MARGIN_X - photoSize - 18 : PAGE_W - MARGIN_X) - textX;
  const name = `${identity.firstName} ${identity.lastName}`.trim().toUpperCase();
  const nameLines: string[] = [];
  {
    let line = '';
    for (const word of name.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && measure(candidate, nameStyle) > nameMaxWidth) { nameLines.push(line); line = word; } else line = candidate;
    }
    if (line) nameLines.push(line);
    if (!nameLines.length) nameLines.push(identity.firstName || identity.lastName ? '' : 'CV');
  }
  const contacts: Array<[CvIconName, string]> = (
    [['mail', identity.email], ['phone', identity.phone], ['pin', identity.city], ['globe', identity.website]] as Array<[CvIconName, string]>
  ).filter(([, value]) => value.trim()).map(([icon, value]) => [icon, value.trim()] as [CvIconName, string]);
  const contactStyle: CvTextStyle = { size: 8.4, font: 'sans' };
  const contactRows: Array<Array<[CvIconName, string]>> = [[]];
  let contactWidth = 0;
  for (const contact of contacts) {
    const itemWidth = 12 + Math.min(measure(contact[1], contactStyle), 220) + 14;
    if (contactWidth + itemWidth > nameMaxWidth && contactRows[contactRows.length - 1].length) { contactRows.push([]); contactWidth = 0; }
    contactRows[contactRows.length - 1].push(contact);
    contactWidth += itemWidth;
  }
  const headerTop = 26;
  const headerHeight = headerTop + nameLines.length * 24 + (identity.jobTitle.trim() ? 20 : 4) + contactRows.length * 13 + 12;
  const bandHeight = settings.template === 'sobre' ? 0 : Math.max(settings.template === 'wab' ? 124 : 114, headerHeight + 8);
  const headerOps: CvOp[] = [];
  if (settings.template === 'classique') {
    headerOps.push({ t: 'rect', x: 0, y: 0, w: PAGE_W, h: bandHeight, color: '#f7f2f1' });
    headerOps.push({ t: 'line', x1: 0, y1: bandHeight, x2: PAGE_W, y2: bandHeight, color: accent, width: 3 });
  } else if (settings.template === 'wab') {
    headerOps.push({ t: 'grad', x: 0, y: 0, w: PAGE_W, h: bandHeight, from: '#a4213d', to: '#1d4ed8' });
  }
  if (showPhoto) {
    headerOps.push({ t: 'image', src: identity.photo as string, x: settings.template === 'wab' ? PAGE_W - MARGIN_X - photoSize : MARGIN_X, y: 22, w: photoSize, h: photoSize, round: settings.photo === 'ronde' });
  }
  const nameColor = settings.template === 'wab' ? '#ffffff' : '#1c2635';
  let cursorY = headerTop;
  for (const line of nameLines) {
    if (line) headerOps.push(textOp(line, textX, cursorY + 17, nameStyle, nameColor));
    cursorY += 24;
  }
  if (identity.jobTitle.trim()) {
    headerOps.push(textOp(identity.jobTitle.trim(), textX, cursorY + 11, { size: 10.5, font: 'sans' }, settings.template === 'wab' ? '#eef2ff' : '#5b6472'));
    cursorY += 20;
  } else cursorY += 4;
  const contactColor = settings.template === 'wab' ? '#e5e7eb' : '#5b6472';
  for (const row of contactRows) {
    let x = textX;
    for (const [icon, value] of row) {
      headerOps.push({ t: 'icon', name: icon, x, y: cursorY + 2, size: 9, color: contactColor });
      headerOps.push(textOp(value, x + 12, cursorY + 9.5, contactStyle, contactColor));
      x += 12 + Math.min(measure(value, contactStyle), 220) + 14;
    }
    cursorY += 13;
  }
  if (settings.template === 'sobre') {
    headerOps.push({ t: 'line', x1: MARGIN_X, y1: headerHeight + 6, x2: PAGE_W - MARGIN_X, y2: headerHeight + 6, color: '#dddddd', width: 1 });
  }
  const firstTop = settings.template === 'sobre' ? headerHeight + 20 : bandHeight + 22;

  // ---------------------------------------------------------------- Blocs de contenu
  const blocks: Block[] = [];
  const sectionGap = Math.round(14 * density);
  const leftColWidth = 100;
  const rightX = MARGIN_X + leftColWidth + 12;
  const rightWidth = PAGE_W - MARGIN_X - rightX;

  function compactEntryOps(entry: CvEntry, kind: CvSectionKind): { ops: CvOp[]; height: number } {
    const out: CvOp[] = [];
    let height = 0;
    const title = entry.title.trim() || (kind === 'liens' ? '' : '');
    if (title) {
      out.push(textOp(title, MARGIN_X, height + 10, { size: 9.8, font: 'sans', bold: true }, '#1c2635'));
      height += 14;
    }
    if (kind === 'liens' && entry.link) {
      out.push(textOp(entry.link, MARGIN_X, height + 10, { size: 8.6, font: 'sans' }, accent, { link: entry.link, underline: true }));
      height += 12;
    }
    const level = entry.level.trim();
    if (level && (kind === 'langues' || kind === 'competences')) {
      const levelWidth = measure(level, { size: 8.4, font: 'sans' }) + 14;
      out.push({ t: 'rect', x: PAGE_W - MARGIN_X - levelWidth, y: 0, w: levelWidth, h: 14, color: '#eef1f5', round: 7 });
      out.push(textOp(level, PAGE_W - MARGIN_X - levelWidth / 2, 10, { size: 8.4, font: 'sans' }, '#46505f', { align: 'center' }));
    }
    return { ops: out, height: Math.max(height, 15) + 3 };
  }

  function standardEntryOps(entry: CvEntry, kind: CvSectionKind): { ops: CvOp[]; height: number } {
    const out: CvOp[] = [];
    const leftStyle: CvTextStyle = { size: 8.4, font: 'sans' };
    const start = formatCvDate(entry.start, settings, language, labels.enCours);
    const end = entry.current ? labels.enCours : formatCvDate(entry.end, settings, language, labels.enCours);
    // La colonne des dates n’a de sens que pour les rubriques datées : ailleurs, le texte reprend toute la largeur.
    const dated = DATED_KINDS.has(kind);
    const leftLines = dated ? [start && end ? `${start} – ${end}` : (start || end), entry.location.trim()].filter(Boolean) : [];
    const bodyX = leftLines.length ? rightX : MARGIN_X;
    const bodyWidth = leftLines.length ? rightWidth : CONTENT_W;
    let leftHeight = 0;
    leftLines.forEach((line) => {
      out.push(textOp(line, MARGIN_X, leftHeight + 10, leftStyle, '#5b6472'));
      leftHeight += 11.5;
    });
    let rightHeight = 0;
    if (entry.title.trim()) {
      for (const line of flowRuns([{ text: entry.title.trim() }], bodyWidth, { size: 10.2, font: 'sans', bold: true }, measure)) {
        out.push(...lineOps(line, bodyX, rightHeight + 10.5, '#1c2635'));
        rightHeight += 13.5;
      }
    }
    if (entry.subtitle.trim()) {
      for (const line of flowRuns([{ text: entry.subtitle.trim() }], bodyWidth, { size: 9.2, font: 'sans' }, measure)) {
        out.push(...lineOps(line, bodyX, rightHeight + 9.5, '#5b6472'));
        rightHeight += 12;
      }
    }
    for (const block of parseCvRichText(entry.text)) {
      const indent = block.type === 'bullet' ? 10 : 0;
      const runs: CvRun[] = block.type === 'bullet' ? [{ text: '•  ' }, ...block.runs] : block.runs;
      for (const line of flowRuns(runs, bodyWidth - indent, body, measure)) {
        out.push(...lineOps(line, bodyX + indent, rightHeight + 11, '#333c49', accent));
        rightHeight += lineHeight;
      }
      rightHeight += 3;
    }
    if (entry.link) {
      out.push(textOp(entry.link, bodyX, rightHeight + 10, { size: 8.4, font: 'sans' }, accent, { link: entry.link, underline: true }));
      rightHeight += 13;
    }
    return { ops: out, height: Math.max(leftHeight, rightHeight) + 8 };
  }

  for (const section of content.sections) {
    if (!section.visible) continue;
    const entries = section.entries.filter((entry) => entry.visible !== false && entryHasContent(entry));
    if (section.kind === 'declaration') {
      if (!entries.length) {
        // Déclaration administrative : texte de certification, lieu, date, signature, nom.
        const declText = model.declarationText || labels.declarationText;
        const declOps: CvOp[] = [];
        let declHeight = 0;
        for (const block of parseCvRichText(declText)) {
          for (const line of flowRuns(block.runs, CONTENT_W, { size: 9, font: 'sans', italic: true }, measure)) {
            declOps.push(...lineOps(line, MARGIN_X, declHeight + 10, '#333c49'));
            declHeight += lineHeight;
          }
          declHeight += 3;
        }
        declHeight += 6;
        if (model.signature) {
          const signature = model.signature;
          declOps.push(textOp(`${labels.faitA} ${signature.place.trim() || '—'}, ${signature.dateLabel}`, MARGIN_X, declHeight + 10, { size: 9.2, font: 'sans' }, '#333c49'));
          declHeight += 18;
          if (signature.mode === 'texte' && signature.text.trim()) {
            declOps.push(textOp(signature.text.trim(), MARGIN_X, declHeight + 22, { size: 18, font: 'serif', italic: true }, '#1c2635'));
            declHeight += 28;
          } else if (signature.image?.startsWith('data:image/')) {
            declOps.push({ t: 'image', src: signature.image, x: MARGIN_X, y: declHeight, w: 168, h: 56 });
            declHeight += 58;
          }
          if (signature.name.trim()) {
            declOps.push(textOp(signature.name.trim(), MARGIN_X, declHeight + 11, { size: 9.6, font: 'sans', bold: true }, '#1c2635'));
            declHeight += 15;
          }
        }
        blocks.push({ height: declHeight, keep: 'entry', ops: declOps });
        continue;
      }
    } else if (!entries.length) continue;
    const title = (section.title.trim() || CV_SECTION_LABELS[section.kind][language]).toUpperCase();
    blocks.push({
      height: Math.round(18 * density) + 4,
      keep: 'title',
      ops: [
        textOp(title, MARGIN_X, 10, { size: 10.4, font: 'sans', bold: true }, accent),
        { t: 'line', x1: MARGIN_X, y1: 15, x2: PAGE_W - MARGIN_X, y2: 15, color: '#e3e6ea', width: 0.8 },
      ],
    });
    for (const entry of entries) {
      const laid = COMPACT_KINDS.includes(section.kind) ? compactEntryOps(entry, section.kind) : standardEntryOps(entry, section.kind);
      blocks.push({ height: laid.height, keep: 'entry', ops: laid.ops });
    }
    blocks[blocks.length - 1] = { ...blocks[blocks.length - 1], height: blocks[blocks.length - 1].height + sectionGap };
  }

  // ---------------------------------------------------------------- Pagination
  const pages: CvPage[] = [];
  // L'en-tête occupe le haut de la première page ; les blocs suivent, puis les pieds de page.
  let current: CvOp[] = [...headerOps];
  let pageNumber = 1;
  let cursor = firstTop;
  const topOf = (page: number) => (page === 1 ? firstTop : PAGE_TOP);
  const capacityOf = (page: number) => CONTENT_BOTTOM - topOf(page);
  const flush = () => {
    current.push(...footerOps(pageNumber, 0));
    pages.push({ ops: current });
    current = [];
    pageNumber += 1;
    cursor = topOf(pageNumber);
  };
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block.height > capacityOf(pageNumber)) {
      // Bloc plus grand qu'une page (texte long) : tranches successives, jamais de trou ni de coupure de titre seul.
      let offset = 0;
      while (offset < block.height) {
        const room = Math.max(30, CONTENT_BOTTOM - cursor);
        const slice = Math.min(room, block.height - offset);
        current.push(...block.ops
          .filter((op) => 'y' in op && op.y >= offset - 0.5 && op.y < offset + slice - 0.5)
          .map((op) => shiftOp(op, cursor - offset)));
        offset += slice;
        cursor += slice;
        if (cursor >= CONTENT_BOTTOM - 2 && offset < block.height) flush();
      }
      continue;
    }
    if (cursor + block.height > CONTENT_BOTTOM && cursor > topOf(pageNumber)) flush();
    // Garde anti-orpheline : un titre de rubrique ne reste jamais seul en bas de page.
    if (block.keep === 'title' && index + 1 < blocks.length && cursor + block.height + 24 > CONTENT_BOTTOM) flush();
    current.push(...block.ops.map((op) => shiftOp(op, cursor)));
    cursor += block.height;
  }
  if (current.length || !pages.length) flush();
  const total = pages.length;
  pages.forEach((page, index) => {
    // Pieds de page : le total n'est connu qu'après pagination ; le repère neutre est remplacé ici.
    page.ops = page.ops.map((op) => (op.t === 'text' && op.text === '\u0000page' ? { ...op, text: `${labels.page} ${index + 1} / ${total}` } : op));
    if (footer.status === 'brouillon' || footer.status === 'a_corriger') page.ops.push({ t: 'watermark', text: labels.brouillon });
  });
  return pages;

  function footerOps(page: number, _total: number): CvOp[] {
    const out: CvOp[] = [{ t: 'line', x1: MARGIN_X, y1: FOOTER_LINE_Y, x2: PAGE_W - MARGIN_X, y2: FOOTER_LINE_Y, color: '#d8dce1', width: 0.8 }];
    const left = footer.kind === 'libre'
      ? labels.personnelNonValide
      : footer.status === 'validee' && footer.reference
        ? `${labels.reference} ${footer.reference}${footer.validatedLabel ? ` · ${labels.valideLe} ${footer.validatedLabel}` : ''}`
        : footer.status === 'soumis' ? 'CV soumis — en attente de validation RH'
          : footer.status === 'a_corriger' ? 'CV à corriger — signature retirée'
            : 'Brouillon — non validé';
    out.push(textOp(left, MARGIN_X, FOOTER_LINE_Y + 15, { size: 7.8, font: 'sans' }, '#7a828e'));
    let pageX = PAGE_W - MARGIN_X;
    if (footer.qr?.startsWith('data:image/') && page === 1) {
      out.push({ t: 'image', src: footer.qr, x: PAGE_W - MARGIN_X - 40, y: FOOTER_LINE_Y + 5, w: 40, h: 40 });
      pageX -= 48;
    }
    // Marqueur neutre remplacé après pagination (le total n'est pas connu avant).
    out.push({ t: 'text', text: '\u0000page', x: pageX, y: FOOTER_LINE_Y + 15, size: 7.8, font: 'sans', color: '#7a828e', align: 'right' });
    return out;
  }
}