export function looksLikeHtml(value: string) {
  return /<\/?(p|br|strong|b|em|i|u|h[1-3]|ul|ol|li|a|div)\b/i.test(value);
}

/** Decode common entities so "&nbsp;" never shows as literal text. */
export function decodeHtmlEntities(value: string) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#160;/gi, ' ')
    .replace(/&#x0*a0;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCharCode(n) : _;
    });
}

export function htmlToPlainText(value: string) {
  return decodeHtmlEntities(
    value
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|h[1-6]|li|div|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \u00a0]+/g, ' ')
    .trim();
}

export function isEmptyRichText(value: string) {
  return htmlToPlainText(value).length === 0;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function applyInlineMarkdown(value: string) {
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/~~(.+?)~~/g, '<u>$1</u>')
    .replace(/(^|[^*])\*(?!\*)([^*]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/(^|[^_])_([^_]+)_/g, '$1<em>$2</em>');
}

export function plainTextToHtml(text: string) {
  const normalized = text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/([A-Za-zÀ-ÿ]{2,})-\n([a-zà-ÿ]{2,})/g, '$1$2');
  const lines = normalized.split('\n');
  const blocks: string[] = [];
  let list: { type: 'ul' | 'ol'; items: string[] } | null = null;
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (!paragraphLines.length) return;
    const joined = paragraphLines.join(' ').replace(/[ \t]{2,}/g, ' ').trim();
    paragraphLines = [];
    if (joined) {
      blocks.push(`<p>${applyInlineMarkdown(joined)}</p>`);
    }
  };

  const flushList = () => {
    if (!list) return;
    if (list.items.length) {
      blocks.push(`<${list.type}>${list.items.map((item) => `<li>${item}</li>`).join('')}</${list.type}>`);
    }
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      flushParagraph();
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    const standaloneBold = /^\*\*(.+)\*\*$/.exec(trimmed);
    const isNumberedSection = /^\d+\.\s+[A-ZÀ-Ÿ].{2,75}$/.test(trimmed) && !/[.!?]$/.test(trimmed);
    const numbered = !isNumberedSection ? /^(\d+)[.)]\s+(.+)$/.exec(trimmed) : null;
    const bullet = /^[-*•▪◦]\s+(.+)$/.exec(trimmed);

    if (heading) {
      flushList();
      flushParagraph();
      const tag = heading[1].length === 1 ? 'h2' : 'h3';
      blocks.push(`<${tag}>${applyInlineMarkdown(heading[2])}</${tag}>`);
      continue;
    }
    if (standaloneBold) {
      flushList();
      flushParagraph();
      blocks.push(`<h3>${escapeHtml(standaloneBold[1])}</h3>`);
      continue;
    }
    const sectionTitle =
      isNumberedSection ||
      (trimmed.length >= 3 &&
        trimmed.length <= 72 &&
        (/[:：]\s*$/.test(trimmed) ||
          (/^[A-ZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸŒÆ0-9][A-ZÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸŒÆ0-9\s'’-]{2,}$/.test(trimmed) &&
            !/[.!?]$/.test(trimmed))));
    if (sectionTitle) {
      flushList();
      flushParagraph();
      blocks.push(`<h3>${escapeHtml(trimmed.replace(/[:：]\s*$/, '').trim())}</h3>`);
      continue;
    }
    if (numbered) {
      flushParagraph();
      if (list?.type !== 'ol') {
        flushList();
        list = { type: 'ol', items: [] };
      }
      list.items.push(applyInlineMarkdown(numbered[2]));
      continue;
    }
    if (bullet) {
      flushParagraph();
      if (list?.type !== 'ul') {
        flushList();
        list = { type: 'ul', items: [] };
      }
      list.items.push(applyInlineMarkdown(bullet[1]));
      continue;
    }
    if (list && list.items.length > 0 && /^[a-zà-ÿ(]/.test(trimmed)) {
      list.items[list.items.length - 1] = `${list.items[list.items.length - 1]} ${applyInlineMarkdown(trimmed)}`;
      continue;
    }
    flushList();
    if (paragraphLines.length > 0) {
      const prevLine = paragraphLines[paragraphLines.length - 1];
      if (/[.!?]$/.test(prevLine) && prevLine.length < 62 && /^[A-ZÀ-Ÿ]/.test(trimmed)) {
        flushParagraph();
      }
    }
    paragraphLines.push(trimmed);
  }
  flushList();
  flushParagraph();
  return blocks.join('') || `<p>${applyInlineMarkdown(normalized)}</p>`;
}

function isBoldStyle(el: HTMLElement) {
  const weight = (el.style.fontWeight || '').toLowerCase();
  return weight === 'bold' || weight === 'bolder' || Number.parseInt(weight, 10) >= 600;
}

function isItalicStyle(el: HTMLElement) {
  return (el.style.fontStyle || '').toLowerCase() === 'italic';
}

function isUnderlineStyle(el: HTMLElement) {
  return (el.style.textDecoration || '').toLowerCase().includes('underline');
}

function sanitizeHref(href: string) {
  const trimmed = href.trim();
  if (/^(https?:|mailto:|tel:)/i.test(trimmed)) return trimmed;
  return '';
}

function looksLikeListItem(el: HTMLElement) {
  const className = `${el.className || ''} ${el.getAttribute('style') || ''}`;
  return /MsoListParagraph/i.test(className) || /mso-list/i.test(className);
}

function appendCleanChildren(source: ParentNode, target: ParentNode, doc: Document) {
  for (const child of Array.from(source.childNodes)) {
    const cleaned = sanitizeNode(child, doc);
    if (cleaned) target.appendChild(cleaned);
  }
}

function wrapIfStyled(el: HTMLElement, inner: DocumentFragment, doc: Document) {
  let node: Node = inner;
  if (isBoldStyle(el)) {
    const strong = doc.createElement('strong');
    strong.appendChild(node);
    node = strong;
  }
  if (isItalicStyle(el)) {
    const em = doc.createElement('em');
    em.appendChild(node);
    node = em;
  }
  if (isUnderlineStyle(el)) {
    const u = doc.createElement('u');
    u.appendChild(node);
    node = u;
  }
  if (looksLikeListItem(el)) {
    const li = doc.createElement('li');
    li.appendChild(node);
    return li;
  }
  return node;
}

function sanitizeNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    return text ? doc.createTextNode(text) : null;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const el = node as HTMLElement;
  const tag = el.tagName;

  if (['SCRIPT', 'STYLE', 'META', 'LINK', 'XML', 'HEAD', 'TITLE'].includes(tag)) {
    return null;
  }

  if (tag === 'BR') return doc.createElement('br');

  if (/^H[1-6]$/.test(tag)) {
    const heading = doc.createElement(tag === 'H1' || tag === 'H2' ? 'h2' : 'h3');
    appendCleanChildren(el, heading, doc);
    return heading.textContent?.trim() ? heading : null;
  }

  if (tag === 'UL' || tag === 'OL' || tag === 'LI' || tag === 'P') {
    const copy = doc.createElement(tag.toLowerCase());
    appendCleanChildren(el, copy, doc);
    return copy.childNodes.length ? copy : null;
  }

  if (tag === 'A') {
    const href = sanitizeHref(el.getAttribute('href') || '');
    const copy = doc.createElement(href ? 'a' : 'span');
    if (href) {
      copy.setAttribute('href', href);
      copy.setAttribute('rel', 'noopener noreferrer');
      copy.setAttribute('target', '_blank');
    }
    appendCleanChildren(el, copy, doc);
    return copy.childNodes.length ? copy : null;
  }

  if (tag === 'STRONG' || tag === 'B') {
    const copy = doc.createElement('strong');
    appendCleanChildren(el, copy, doc);
    return copy.childNodes.length ? copy : null;
  }
  if (tag === 'EM' || tag === 'I') {
    const copy = doc.createElement('em');
    appendCleanChildren(el, copy, doc);
    return copy.childNodes.length ? copy : null;
  }
  if (tag === 'U') {
    const copy = doc.createElement('u');
    appendCleanChildren(el, copy, doc);
    return copy.childNodes.length ? copy : null;
  }

  const inner = doc.createDocumentFragment();
  appendCleanChildren(el, inner, doc);
  if (!inner.childNodes.length) return null;
  return wrapIfStyled(el, inner, doc);
}

export function sanitizeRichHtml(html: string) {
  const source = html
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/&amp;(nbsp|lt|gt|quot|#39|#\d+|#x[0-9a-f]+);/gi, '&$1;')
    .replace(/&amp;amp;/gi, '&amp;')
    .replace(/<(?:ul|ol|p|h[1-6]|li)\b[^>]*>\s*<\/(?:ul|ol|p|h[1-6]|li)>/gi, '')
    .replace(/<(?:ul|ol)\b[^>]*>\s*<\/(?:ul|ol)>/gi, '');

  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    const stripped = source
      .replace(/<(script|style|head|xml)[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<\/(p|div|li|h[1-6])>|<br\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, '');
    return plainTextToHtml(decodeHtmlEntities(stripped));
  }

  const parser = new DOMParser();
  const parsed = parser.parseFromString(source, 'text/html');
  const output = parsed.createElement('div');
  const pendingListItems: HTMLElement[] = [];

  const flushList = () => {
    if (!pendingListItems.length) return;
    const list = parsed.createElement('ul');
    for (const item of pendingListItems) list.appendChild(item);
    output.appendChild(list);
    pendingListItems.length = 0;
  };

  for (const child of Array.from(parsed.body.childNodes)) {
    const cleaned = sanitizeNode(child, parsed);
    if (!cleaned) continue;
    if (
      cleaned.nodeType === Node.ELEMENT_NODE &&
      !cleaned.textContent?.trim() &&
      (cleaned as HTMLElement).tagName !== 'BR'
    ) {
      continue;
    }
    if (cleaned.nodeType === Node.ELEMENT_NODE && (cleaned as HTMLElement).tagName === 'LI') {
      pendingListItems.push(cleaned as HTMLElement);
      continue;
    }
    flushList();
    output.appendChild(cleaned);
  }
  flushList();

  return output.innerHTML
    .replace(/<(?:ul|ol|p|h[1-6]|li)\b[^>]*>\s*<\/(?:ul|ol|p|h[1-6]|li)>/gi, '')
    .trim();
}

export function valueToEditorHtml(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (looksLikeHtml(trimmed)) return sanitizeRichHtml(trimmed);
  return plainTextToHtml(trimmed);
}

export const richTextContentClassName =
  'job-rich-text [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-foreground [&_h3]:mt-3 [&_h3]:text-sm [&_h3]:font-bold [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_strong]:font-semibold [&_a]:text-primary [&_a]:underline';
