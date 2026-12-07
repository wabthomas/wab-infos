/**
 * Déclinaison écran / e-mail / PDF de la charte RH.
 * Une seule source de vérité pour les couleurs et les polices, afin que le
 * rapport affiché, l'e-mail reçu et le document officiel ne divergent jamais.
 */
export const RH_PALETTE = {
  red: '#c41e3a',
  wine: '#9e172e',
  navy: '#1d3557',
  ink: '#111827',
  body: '#374151',
  muted: '#6b7280',
  line: '#e2e6ec',
  wash: '#f8f9fb',
  canvas: '#eef1f5',
  rose: '#f6d6dc',
  roseWash: '#fdf2f4',
  amberWash: '#fff7ed',
  amberLine: '#fed7aa',
  amberText: '#9a3412',
} as const;

/** Même empilement que le PDF : titre serif (Playfair), texte sans serif. */
export const RH_FONTS = {
  display: "'Playfair Display',Georgia,'Times New Roman',serif",
  text: "Inter,Helvetica,Arial,sans-serif",
  pdfDisplay: 'times',
  pdfText: 'helvetica',
} as const;

type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

export function mixHex(from: string, to: string, ratio: number): string {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  const value = a.map((channel, index) => Math.round(channel + (b[index] - channel) * ratio));
  return rgbToHex([value[0], value[1], value[2]]);
}

/** Degré de la charte, repère visuel commun aux trois déclinaisons. */
export const RH_GRADIENT_STOPS = [RH_PALETTE.red, '#e04a62', RH_PALETTE.rose] as const;
