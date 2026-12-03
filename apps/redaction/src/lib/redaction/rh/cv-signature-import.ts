/**
 * Module CV — conversion serveur d'une photo ou d'un scan de signature en PNG transparent.
 * Le traitement se fait sur notre serveur (sharp, déjà installé), sans envoyer la signature —
 * la donnée la plus sensible du dossier — à un service extérieur.
 * Étapes : détection d'un fond déjà transparent, sinon normalisation du fond (papier blanc, crème,
 * quadrillé, ombre légère), seuil automatique (Otsu), transparence proportionnelle à l'encre
 * (bords lissés et non crénelés), suppression des petites taches, recadrage serré et couleur
 * d'encre au choix : originale, noire ou bleue.
 */
import 'server-only';
import sharp from 'sharp';

export type CvSignatureInk = 'originale' | 'noire' | 'bleue';
export type CvSignatureWeight = 'fin' | 'normal' | 'epais';

export interface CvSignatureImportResult {
  dataUrl: string;
  hadTransparency: boolean;
  width: number;
  height: number;
}

const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const INK_NOIRE: [number, number, number] = [28, 38, 53];
const INK_BLEUE: [number, number, number] = [31, 58, 147];
const GAMMA: Record<CvSignatureWeight, number> = { fin: 1.45, normal: 1, epais: 0.7 };

/** Seuil automatique d'Otsu sur l'histogramme d'une image de niveau de gris. */
export function otsuThreshold(histogram: Int32Array, total: number): number {
  let sum = 0;
  for (let i = 0; i < 256; i += 1) sum += i * histogram[i];
  let sumB = 0;
  let wB = 0;
  let max = 0;
  let threshold = 127;
  for (let t = 0; t < 256; t += 1) {
    wB += histogram[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * histogram[t];
    const diff = sumB / wB - (sum - sumB) / wF;
    const between = wB * wF * diff * diff;
    if (between > max) { max = between; threshold = t; }
  }
  return threshold;
}

function parseImageDataUrl(value: unknown): Buffer | null {
  if (typeof value !== 'string') return null;
  const match = value.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const bytes = Buffer.from(match[2], 'base64');
  return bytes.length > 0 && bytes.length <= MAX_INPUT_BYTES ? bytes : null;
}

async function trimAndPad(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer).ensureAlpha()
    .trim({ threshold: 1 })
    .extend({ top: 10, bottom: 10, left: 10, right: 10, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .resize({ height: 720, withoutEnlargement: true })
    .png()
    .toBuffer();
}

/**
 * Convertit une signature importée en PNG transparent. Renvoie null si l'image est illisible.
 * L'aperçu avant/après (damier) et le réglage « plus fin / plus épais » sont côté client ;
 * le collaborateur valide toujours le résultat avant de l'enregistrer.
 */
export async function processSignatureImport(
  value: unknown,
  options: { ink?: CvSignatureInk; weight?: CvSignatureWeight } = {},
): Promise<CvSignatureImportResult | null> {
  const bytes = parseImageDataUrl(value);
  if (!bytes) return null;
  const ink = options.ink ?? 'originale';
  const gamma = GAMMA[options.weight ?? 'normal'] ?? 1;

  // Normalisation : orientation EXIF, puis fond aplatni sur blanc (papiers crème, quadrillés, ombres).
  const flattened = await sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'none' })
    .rotate().flatten({ background: '#ffffff' }).png().toBuffer().catch(() => null);
  if (!flattened) return null;

  // Détection : un fond déjà transparent est gardé tel quelle (recadrage seulement).
  const withAlpha = await sharp(flattened, { limitInputPixels: 40_000_000 }).ensureAlpha()
    .raw().toBuffer({ resolveWithObject: true });
  let minAlpha = 255;
  for (let i = 3; i < withAlpha.data.length; i += 4) if (withAlpha.data[i] < minAlpha) minAlpha = withAlpha.data[i];
  if (minAlpha < 250) {
    const source = await sharp(withAlpha.data, { raw: withAlpha.info }).png().toBuffer();
    const trimmed = await trimAndPad(source);
    const meta = await sharp(trimmed).metadata();
    return { dataUrl: `data:image/png;base64,${trimmed.toString('base64')}`, hadTransparency: true, width: meta.width ?? 0, height: meta.height ?? 0 };
  }

  // Seuillage automatique : histogramme réduit (Otsu) → plancher de bruit adaptatif.
  const graySmall = await sharp(flattened).resize({ width: 480, withoutEnlargement: true }).grayscale()
    .raw().toBuffer({ resolveWithObject: true });
  const histogram = new Int32Array(256);
  for (let i = 0; i < graySmall.data.length; i += 1) histogram[graySmall.data[i]] += 1;
  const inkDarkness = 255 - otsuThreshold(histogram, graySmall.data.length);
  const floor = Math.min(60, Math.max(12, Math.round(inkDarkness * 0.45)));

  // Transparence proportionnelle à l'encre : gamma de réglage, puis plancher de bruit (papier).
  const gray = await sharp(flattened).grayscale().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = gray.info;
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v += 1) {
    lut[v] = Math.max(0, Math.min(255, Math.round(255 * Math.pow((255 - v) / 255, gamma))));
  }
  const alpha = Buffer.alloc(width * height);
  const span = 255 - floor;
  for (let i = 0; i < alpha.length; i += 1) {
    const shaped = lut[gray.data[i]];
    alpha[i] = shaped <= floor ? 0 : Math.round(((shaped - floor) * 255) / span);
  }

  // Suppression des petites taches : médiane 3×3 sur le plan alpha.
  const cleanAlpha = await sharp(alpha, { raw: { width, height, channels: 1 } }).median(3).raw().toBuffer();

  // Couleur d'encre au choix, composition RGBA puis recadrage serré.
  const color = ink === 'originale'
    ? await sharp(flattened).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    : null;
  const [r, g, b] = ink === 'noire' ? INK_NOIRE : ink === 'bleue' ? INK_BLEUE : [0, 0, 0];
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0, p = 0; i < alpha.length; i += 1, p += 4) {
    if (color) {
      rgba[p] = color.data[i * 3];
      rgba[p + 1] = color.data[i * 3 + 1];
      rgba[p + 2] = color.data[i * 3 + 2];
    } else {
      rgba[p] = r; rgba[p + 1] = g; rgba[p + 2] = b;
    }
    rgba[p + 3] = cleanAlpha[i];
  }
  const trimmed = await trimAndPad(await sharp(rgba, { raw: { width, height, channels: 4 } }).png().toBuffer());
  const meta = await sharp(trimmed).metadata();
  if (!meta.width || !meta.height) return null;
  return { dataUrl: `data:image/png;base64,${trimmed.toString('base64')}`, hadTransparency: false, width: meta.width, height: meta.height };
}