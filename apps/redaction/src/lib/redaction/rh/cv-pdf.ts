/**
 * Module CV — rendu PDF vectoriel des pages calculées par cv-layout : texte sélectionnable,
 * liens cliquables, fichier léger. Même moteur de mise en page que le Canvas (aperçu et PNG) ;
 * seule la mesure de texte diffère (métriques jsPDF), donc chaque sortie reste cohérente.
 */
import { GRADIENT_STEPS, PAGE_W, WATERMARK_ANGLE, type CvOp, type CvPage, type CvTextStyle } from './cv-layout';
import { gradientBands, hexToRgb, roundImagePng } from './cv-render';

type JsPdf = Awaited<ReturnType<typeof createPdf>>;

async function createPdf() {
  const { jsPDF } = await import('jspdf');
  return new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4', compress: true });
}

function fontFamily(font: CvTextStyle['font']): 'helvetica' | 'times' {
  return font === 'serif' ? 'times' : 'helvetica';
}

function fontStyle(style: CvTextStyle): 'normal' | 'bold' | 'italic' | 'bolditalic' {
  if (style.bold && style.italic) return 'bolditalic';
  if (style.bold) return 'bold';
  if (style.italic) return 'italic';
  return 'normal';
}

/** Mesure de texte avec les métriques jsPDF : la pagination du PDF suit les mêmes règles que l'aperçu. */
export function createCvPdfMeasure(pdf: JsPdf): (text: string, style: CvTextStyle) => number {
  return (text, style) => {
    pdf.setFont(fontFamily(style.font), fontStyle(style));
    pdf.setFontSize(style.size);
    return pdf.getTextWidth(text);
  };
}

function setColor(pdf: JsPdf, hex: string) {
  const [r, g, b] = hexToRgb(hex);
  pdf.setTextColor(r, g, b);
}

function fillColor(pdf: JsPdf, hex: string) {
  const [r, g, b] = hexToRgb(hex);
  pdf.setFillColor(r, g, b);
}

function drawColor(pdf: JsPdf, hex: string) {
  const [r, g, b] = hexToRgb(hex);
  pdf.setDrawColor(r, g, b);
}

/** Dessine une page complète dans le PDF ; les images rondes sont pré-découpées (coins transparents). */
export async function drawCvPageToPdf(pdf: JsPdf, ops: CvOp[]): Promise<void> {
  for (const op of ops) {
    switch (op.t) {
      case 'text': {
        pdf.setFont(fontFamily(op.font), fontStyle(op));
        pdf.setFontSize(op.size);
        setColor(pdf, op.color);
        let x = op.x;
        if (op.align === 'right' || op.align === 'center') {
          const width = pdf.getTextWidth(op.text);
          x = op.align === 'right' ? op.x - width : op.x - width / 2;
        }
        if (op.link) pdf.textWithLink(op.text, x, op.y, { url: op.link });
        else pdf.text(op.text, x, op.y);
        if (op.underline) {
          const width = pdf.getTextWidth(op.text);
          pdf.setLineWidth(Math.max(0.5, op.size * 0.055));
          drawColor(pdf, op.color);
          pdf.line(x, op.y + op.size * 0.14, x + width, op.y + op.size * 0.14);
        }
        break;
      }
      case 'rect': {
        fillColor(pdf, op.color);
        if (op.round) pdf.roundedRect(op.x, op.y, op.w, op.h, Math.min(op.round, op.w / 2), Math.min(op.round, op.h / 2), 'F');
        else pdf.rect(op.x, op.y, op.w, op.h, 'F');
        break;
      }
      case 'grad': {
        // Dégradé en bandes : même rendu que le Canvas (jsPDF n'a pas de gradient natif).
        const bandWidth = op.w / GRADIENT_STEPS;
        for (const band of gradientBands(op.from, op.to)) {
          fillColor(pdf, band.color);
          pdf.rect(op.x + band.position * op.w, op.y, bandWidth + 0.6, op.h, 'F');
        }
        break;
      }
      case 'image': {
        // Photo ronde : PNG pré-découpé (coins transparents) pour un rendu identique à l'aperçu.
        const src = op.round ? ((await roundImagePng(op.src)) ?? op.src) : op.src;
        pdf.addImage(src, 'PNG', op.x, op.y, op.w, op.h, undefined, 'FAST');
        break;
      }
      case 'line': {
        pdf.setLineWidth(op.width);
        drawColor(pdf, op.color);
        pdf.line(op.x1, op.y1, op.x2, op.y2);
        break;
      }
      case 'icon': {
        pdf.setLineWidth(Math.max(0.8, op.size * 0.09));
        drawColor(pdf, op.color);
        const { CV_ICONS } = await import('./cv-layout');
        for (const primitive of CV_ICONS[op.name]) {
          if (primitive.k === 'line') pdf.line(op.x + primitive.x1 * op.size, op.y + primitive.y1 * op.size, op.x + primitive.x2 * op.size, op.y + primitive.y2 * op.size);
          else if (primitive.k === 'rect') pdf.rect(op.x + primitive.x * op.size, op.y + primitive.y * op.size, primitive.w * op.size, primitive.h * op.size, 'S');
          else pdf.circle(op.x + primitive.cx * op.size, op.y + primitive.cy * op.size, primitive.r * op.size, 'S');
        }
        break;
      }
      case 'watermark': {
        pdf.saveGraphicsState?.();
        try {
          // Opacité via GState si disponible ; sinon couleur claire, jamais de contenu masqué.
          const GStateCtor = (pdf as unknown as { GState?: new (options: { opacity: number }) => unknown }).GState;
          if (GStateCtor) pdf.setGState(new GStateCtor({ opacity: 0.16 }) as never);
        } catch { /* opacité optionnelle */ }
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(30);
        setColor(pdf, '#a4213d');
        pdf.text(op.text, PAGE_W / 2, 421, { angle: (-WATERMARK_ANGLE * 180) / Math.PI, align: 'center' });
        pdf.restoreGraphicsState?.();
        break;
      }
    }
  }
}

/** PDF vectoriel complet : une page A4 par page calculée, texte sélectionnable et liens cliquables. */
export async function renderCvPdfToBlob(pages: CvPage[]): Promise<Blob> {
  const pdf = await createPdf();
  for (let index = 0; index < pages.length; index += 1) {
    if (index > 0) pdf.addPage();
    await drawCvPageToPdf(pdf, pages[index].ops);
  }
  return pdf.output('blob');
}