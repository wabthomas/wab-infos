/**
 * Module CV — rendu Canvas des pages calculées par cv-layout : aperçu écran et PNG 300 dpi.
 * Même moteur que le PDF (cv-pdf.ts) : seules la mesure de texte et le dessin diffèrent.
 */
import { CV_ICONS, GRADIENT_STEPS, PAGE_H, PAGE_W, WATERMARK_ANGLE, type CvOp, type CvPage, type CvTextStyle } from './cv-layout';

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const value = Number.parseInt(full, 16);
  return Number.isFinite(value) ? [(value >> 16) & 255, (value >> 8) & 255, value & 255] : [0, 0, 0];
}

/** Dégradé déterministe en bandes : identique sur Canvas et dans le PDF (pas de gradient natif jsPDF). */
export function gradientBands(from: string, to: string, steps = GRADIENT_STEPS): Array<{ position: number; color: string }> {
  const [r1, g1, b1] = hexToRgb(from);
  const [r2, g2, b2] = hexToRgb(to);
  return Array.from({ length: steps }, (_, index) => {
    const t = steps === 1 ? 0 : index / (steps - 1);
    const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
    return { position: t, color: `#${[mix(r1, r2), mix(g1, g2), mix(b1, b2)].map((c) => c.toString(16).padStart(2, '0')).join('')}` };
  });
}

export function canvasFont(style: CvTextStyle): string {
  const family = style.font === 'serif' ? 'Georgia, "Times New Roman", serif' : 'Arial, Helvetica, sans-serif';
  return `${style.italic ? 'italic ' : ''}${style.bold ? 'bold ' : ''}${style.size}px ${family}`;
}

export const CV_IMAGE_TIMEOUT_MS = 8_000;

/** Une image qui ne se charge pas (fichier tronqué, format non décodable) rend null après huit secondes : l'export ne reste jamais bloqué. */
export function loadCvImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (value: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), CV_IMAGE_TIMEOUT_MS);
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = src;
  });
}

async function collectImages(ops: CvOp[]): Promise<Map<string, HTMLImageElement>> {
  const sources = [...new Set(ops.filter((op): op is Extract<CvOp, { t: 'image' }> => op.t === 'image').map((op) => op.src))];
  const loaded = await Promise.all(sources.map(loadCvImage));
  const images = new Map<string, HTMLImageElement>();
  sources.forEach((source, index) => { const image = loaded[index]; if (image) images.set(source, image); });
  return images;
}

function drawIcon(ctx: CanvasRenderingContext2D, op: Extract<CvOp, { t: 'icon' }>) {
  ctx.save();
  ctx.strokeStyle = op.color;
  ctx.lineWidth = Math.max(0.8, op.size * 0.09);
  ctx.lineCap = 'round';
  for (const primitive of CV_ICONS[op.name]) {
    ctx.beginPath();
    if (primitive.k === 'line') {
      ctx.moveTo(op.x + primitive.x1 * op.size, op.y + primitive.y1 * op.size);
      ctx.lineTo(op.x + primitive.x2 * op.size, op.y + primitive.y2 * op.size);
      ctx.stroke();
    } else if (primitive.k === 'rect') {
      ctx.strokeRect(op.x + primitive.x * op.size, op.y + primitive.y * op.size, primitive.w * op.size, primitive.h * op.size);
    } else {
      ctx.arc(op.x + primitive.cx * op.size, op.y + primitive.cy * op.size, primitive.r * op.size, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Dessine une page complète (opérations déjà positionnées par le moteur commun). */
export function drawCvPage(ctx: CanvasRenderingContext2D, ops: CvOp[], images: Map<string, HTMLImageElement>) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.textBaseline = 'alphabetic';
  for (const op of ops) {
    switch (op.t) {
      case 'text': {
        ctx.font = canvasFont(op);
        ctx.fillStyle = op.color;
        ctx.textAlign = op.align ?? 'left';
        ctx.fillText(op.text, op.x, op.y);
        if (op.underline) {
          const width = ctx.measureText(op.text).width;
          const start = op.align === 'right' ? op.x - width : op.align === 'center' ? op.x - width / 2 : op.x;
          ctx.save();
          ctx.strokeStyle = op.color;
          ctx.lineWidth = Math.max(0.5, op.size * 0.055);
          ctx.beginPath();
          ctx.moveTo(start, op.y + op.size * 0.14);
          ctx.lineTo(start + width, op.y + op.size * 0.14);
          ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'rect': {
        ctx.fillStyle = op.color;
        if (op.round) {
          const radius = Math.min(op.round, op.w / 2, op.h / 2);
          ctx.beginPath();
          ctx.roundRect(op.x, op.y, op.w, op.h, radius);
          ctx.fill();
        } else ctx.fillRect(op.x, op.y, op.w, op.h);
        break;
      }
      case 'grad': {
        for (const band of gradientBands(op.from, op.to)) {
          ctx.fillStyle = band.color;
          ctx.fillRect(op.x + band.position * op.w, op.y, op.w / GRADIENT_STEPS + 0.6, op.h);
        }
        break;
      }
      case 'image': {
        const image = images.get(op.src);
        if (!image) break;
        ctx.save();
        if (op.round) {
          ctx.beginPath();
          ctx.arc(op.x + op.w / 2, op.y + op.h / 2, Math.min(op.w, op.h) / 2, 0, Math.PI * 2);
          ctx.clip();
        }
        ctx.drawImage(image, op.x, op.y, op.w, op.h);
        ctx.restore();
        break;
      }
      case 'line': {
        ctx.save();
        ctx.strokeStyle = op.color;
        ctx.lineWidth = op.width;
        ctx.beginPath();
        ctx.moveTo(op.x1, op.y1);
        ctx.lineTo(op.x2, op.y2);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'icon':
        drawIcon(ctx, op);
        break;
      case 'watermark': {
        ctx.save();
        ctx.translate(PAGE_W / 2, PAGE_H / 2);
        ctx.rotate(WATERMARK_ANGLE);
        ctx.textAlign = 'center';
        ctx.font = canvasFont({ size: 30, font: 'sans', bold: true });
        ctx.fillStyle = 'rgba(164,33,61,0.14)';
        ctx.fillText(op.text, 0, 0);
        ctx.restore();
        break;
      }
    }
  }
}

/** Rend chaque page sur son propre Canvas ; `scale` = pixels par point (300 dpi ≈ 4.168). */
export async function renderCvPagesToCanvas(pages: CvPage[], scale: number): Promise<HTMLCanvasElement[]> {
  const canvases: HTMLCanvasElement[] = [];
  for (const page of pages) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(PAGE_W * scale);
    canvas.height = Math.round(PAGE_H * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas indisponible.');
    ctx.scale(scale, scale);
    drawCvPage(ctx, page.ops, await collectImages(page.ops));
    canvases.push(canvas);
  }
  return canvases;
}

/** PNG rond (coins transparents) : même rendu dans le PDF que dans l'aperçu. */
export async function roundImagePng(src: string, size = 320): Promise<string | null> {
  const image = await loadCvImage(src);
  if (!image) return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  const ratio = Math.max(size / image.naturalWidth, size / image.naturalHeight);
  const width = image.naturalWidth * ratio;
  const height = image.naturalHeight * ratio;
  ctx.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  return canvas.toDataURL('image/png');
}

export const CV_PNG_SCALE = 2480 / PAGE_W; // 300 dpi : 2480 × 3508 px par page A4.