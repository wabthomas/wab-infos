export const RH_BRAND = { red: '#c41e3a', wine: '#9e172e', navy: '#1d3557' } as const;

export const RH_FINANCE_BRAND = { blue: '#1d4ed8', royal: '#2563eb', navy: '#14213d', deep: '#0b2545' } as const;
export const RH_GRADIENT_FINANCE = 'bg-gradient-to-br from-[#2563eb] via-[#14213d] to-[#0b2545]';
export const RH_FINANCE_ACCENT = 'text-[#1d4ed8] dark:text-sky-300';

export const RH_GRADIENT_BAR = 'bg-gradient-to-r from-[#c41e3a] via-[#9e172e] to-[#1d3557]';
export const RH_GRADIENT_HERO = 'bg-gradient-to-br from-[#c41e3a] via-[#9e172e] to-[#1d3557]';
export const RH_GRADIENT_BUTTON = 'bg-gradient-to-br from-[#c41e3a] to-[#1d3557]';
export const RH_ACCENT_TEXT = 'text-[#c41e3a] dark:text-rose-400';

export type Greeting = 'Bonjour' | 'Bon après-midi' | 'Bonsoir';

export function greetingFor(hour: number): Greeting {
  if (hour >= 5 && hour < 12) return 'Bonjour';
  if (hour >= 12 && hour < 18) return 'Bon après-midi';
  return 'Bonsoir';
}

export function greetingText(hour: number, firstName?: string | null): string {
  const name = firstName?.trim();
  return name ? `${greetingFor(hour)}, ${name}` : greetingFor(hour);
}

/** Calcule le dimanche de Pâques (calendrier grégorien, algorithme de Meeus/Jones/Butcher). */
export function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1; // 0-indexed
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

/** Retourne un vœu festif lors des grandes célébrations, sinon null. */
export function seasonalWishForDate(date: Date): string | null {
  const year = date.getFullYear();
  const month = date.getMonth(); // 0 = Janvier, 11 = Décembre
  const day = date.getDate();

  if (month === 11 && day >= 24 && day <= 26) return 'Joyeux Noël';
  if (month === 11 && day === 31) return 'Bon réveillon';
  if (month === 0 && day >= 1 && day <= 7) return 'Bonne et heureuse année';
  if (month === 1 && day === 14) return 'Bonne Saint-Valentin';
  if (month === 2 && day === 8) return 'Bonne journée des droits des femmes';
  if (month === 4 && day === 1) return 'Bonne fête du Travail';
  if (month === 5 && day === 30) return 'Bonne fête de l’Indépendance';
  if (month === 7 && day === 1) return 'Bonne fête des Parents';

  const easter = easterSunday(year);
  const easterDate = new Date(year, easter.month, easter.day);
  const currentMid = new Date(year, month, day);
  const diffDays = Math.round((currentMid.getTime() - easterDate.getTime()) / 86_400_000);
  if (diffDays === 0 || diffDays === 1) return 'Joyeuses Pâques';
  if (diffDays === 49 || diffDays === 50) return 'Joyeuse Pentecôte';

  return null;
}

/** Salutation dynamique : vœu lors des fêtes (Noël, Nouvel An, Pâques…), sinon selon l’heure. */
export function smartGreetingText(date: Date, firstName?: string | null): string {
  const wish = seasonalWishForDate(date);
  const base = wish ?? greetingFor(date.getHours());
  const name = firstName?.trim();
  return name ? `${base}, ${name}` : base;
}
