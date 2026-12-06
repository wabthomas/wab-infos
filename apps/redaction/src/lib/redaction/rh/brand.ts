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
