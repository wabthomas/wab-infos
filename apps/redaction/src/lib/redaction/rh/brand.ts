/**
 * Charte graphique RH (révision 4) : rouge WAB → bordeaux → bleu nuit. Classes Tailwind complètes
 * (détectées telles quelles) partagées par les en-têtes, les accueils, le Chat RH et son bouton flottant.
 * Module pur : utilisable côté serveur, client et dans les tests.
 */
export const RH_BRAND = { red: '#c41e3a', wine: '#9e172e', navy: '#1d3557' } as const;

/** Bandeaux financiers : dégradé dominé par le bleu, rouge de la charte réservé aux accents. */
export const RH_FINANCE_BRAND = { blue: '#1d4ed8', royal: '#2563eb', navy: '#14213d', deep: '#0b2545' } as const;
export const RH_GRADIENT_FINANCE = 'bg-gradient-to-br from-[#2563eb] via-[#14213d] to-[#0b2545]';
export const RH_FINANCE_ACCENT = 'text-[#1d4ed8] dark:text-sky-300';

/** Barre de titre des écrans (horizontal). */
export const RH_GRADIENT_BAR = 'bg-gradient-to-r from-[#c41e3a] via-[#9e172e] to-[#1d3557]';
/** Bandeau d’accueil (diagonal, identique à l’accueil collaborateur d’origine). */
export const RH_GRADIENT_HERO = 'bg-gradient-to-br from-[#c41e3a] via-[#9e172e] to-[#1d3557]';
/** Boutons ronds (Chat RH, envoi, nouvelle discussion). */
export const RH_GRADIENT_BUTTON = 'bg-gradient-to-br from-[#c41e3a] to-[#1d3557]';
/** Texte / icônes d’accent lisibles en clair et en sombre. */
export const RH_ACCENT_TEXT = 'text-[#c41e3a] dark:text-rose-400';

export type Greeting = 'Bonjour' | 'Bon après-midi' | 'Bonsoir';

/** Salutation selon l’heure de l’appareil : 5 h – 11 h 59 Bonjour ; 12 h – 17 h 59 Bon après-midi ; sinon Bonsoir. */
export function greetingFor(hour: number): Greeting {
  if (hour >= 5 && hour < 12) return 'Bonjour';
  if (hour >= 12 && hour < 18) return 'Bon après-midi';
  return 'Bonsoir';
}

/** « Bonjour Thomas » ; sans prénom connu : « Bonjour ». */
export function greetingText(hour: number, firstName?: string | null): string {
  const name = firstName?.trim();
  return name ? `${greetingFor(hour)}, ${name}` : greetingFor(hour);
}
