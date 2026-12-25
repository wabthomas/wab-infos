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
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

export interface SeasonalWishDetails {
  key: string;
  wish: string;
  emoji: string;
  title: string;
  message: string;
}

/** Détails complets (vœu, icône emoji, notification push) pour les grandes célébrations, sinon null. */
export function seasonalWishDetailsForDate(date: Date): SeasonalWishDetails | null {
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();

  if (month === 11 && day >= 24 && day <= 26) {
    return {
      key: `${year}-christmas`,
      wish: 'Joyeux Noël',
      emoji: '🤶',
      title: 'Joyeux Noël 🤶',
      message: 'Toute la famille WAB-INFOS vous souhaite un merveilleux Noël rempli de joie, de paix et de réussite !',
    };
  }
  if (month === 11 && day === 31) {
    return {
      key: `${year}-new-year-eve`,
      wish: 'Bon réveillon',
      emoji: '🥂',
      title: 'Bon réveillon 🥂',
      message: 'Très belle soirée de Saint-Sylvestre à toute l’équipe WAB-INFOS !',
    };
  }
  if (month === 0 && day >= 1 && day <= 7) {
    return {
      key: `${year}-new-year`,
      wish: 'Bonne et heureuse année',
      emoji: '🎉',
      title: `Bonne et heureuse année ${year} 🎉`,
      message: `WAB-INFOS vous présente ses meilleurs vœux de santé, de succès et d’inspiration pour ${year} !`,
    };
  }
  if (month === 1 && day === 14) {
    return {
      key: `${year}-valentine`,
      wish: 'Bonne Saint-Valentin',
      emoji: '❤️',
      title: 'Bonne Saint-Valentin ❤️',
      message: 'Belle journée placée sous le signe du partage, de l’amitié et de la bienveillance !',
    };
  }
  if (month === 2 && day === 8) {
    return {
      key: `${year}-womens-day`,
      wish: 'Bonne journée des droits des femmes',
      emoji: '💐',
      title: 'Bonne journée des droits des femmes 💐',
      message: 'WAB-INFOS célèbre l’engagement, le talent et le leadership de toutes les femmes !',
    };
  }
  if (month === 4 && day === 1) {
    return {
      key: `${year}-labor-day`,
      wish: 'Bonne fête du Travail',
      emoji: '💼',
      title: 'Bonne fête du Travail 💼',
      message: 'Merci à toute l’équipe WAB-INFOS pour votre travail et votre engagement au quotidien !',
    };
  }
  if (month === 5 && day === 30) {
    return {
      key: `${year}-independence`,
      wish: 'Bonne fête de l’Indépendance',
      emoji: '🇨🇩',
      title: 'Bonne fête de l’Indépendance 🇨🇩',
      message: 'Excellente fête nationale du 30 juin à toute la communauté WAB-INFOS !',
    };
  }
  if (month === 7 && day === 1) {
    return {
      key: `${year}-parents-day`,
      wish: 'Bonne fête des Parents',
      emoji: '💐',
      title: 'Bonne fête des Parents 💐',
      message: 'Très belle fête à tous les parents de la grande famille WAB-INFOS !',
    };
  }

  const easter = easterSunday(year);
  const easterDate = new Date(year, easter.month, easter.day);
  const currentMid = new Date(year, month, day);
  const diffDays = Math.round((currentMid.getTime() - easterDate.getTime()) / 86_400_000);
  if (diffDays === 0 || diffDays === 1) {
    return {
      key: `${year}-easter`,
      wish: 'Joyeuses Pâques',
      emoji: '🐣',
      title: 'Joyeuses Pâques 🐣',
      message: 'Toute l’équipe WAB-INFOS vous souhaite de très joyeuses fêtes de Pâques !',
    };
  }
  if (diffDays === 49 || diffDays === 50) {
    return {
      key: `${year}-pentecost`,
      wish: 'Joyeuse Pentecôte',
      emoji: '🕊️',
      title: 'Joyeuse Pentecôte 🕊️',
      message: 'Très belle fête de Pentecôte à vous et à vos proches !',
    };
  }

  return null;
}

/** Retourne un vœu festif lors des grandes célébrations, sinon null. */
export function seasonalWishForDate(date: Date): string | null {
  return seasonalWishDetailsForDate(date)?.wish ?? null;
}

/** Salutation dynamique : vœu + icône après le nom lors des fêtes (ex. Joyeux Noël, Thomas 🤶), sinon selon l’heure. */
export function smartGreetingText(date: Date, firstName?: string | null): string {
  const details = seasonalWishDetailsForDate(date);
  const name = firstName?.trim();
  if (details) {
    return name ? `${details.wish}, ${name} ${details.emoji}` : `${details.wish} ${details.emoji}`;
  }
  return greetingText(date.getHours(), name);
}
