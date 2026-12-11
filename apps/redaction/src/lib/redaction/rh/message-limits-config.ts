export const DEFAULT_DISPUTE_MAX_CHARS = 5000;
export const DEFAULT_CHAT_MAX_CHARS = 5000;
export const MIN_MESSAGE_MAX_CHARS = 500;
export const MAX_MESSAGE_MAX_CHARS = 50000;
export const RH_MESSAGE_BODY_MAX_BYTES = 262144;

export type RhMessageLimits = {
  disputeMaxChars: number;
  chatMaxChars: number;
};

export function parseMessageCharLimit(
  raw: unknown,
  fallback: number = DEFAULT_DISPUTE_MAX_CHARS,
): number {
  const num =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim()
        ? Number.parseInt(raw.trim(), 10)
        : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  const rounded = Math.trunc(num);
  if (rounded < MIN_MESSAGE_MAX_CHARS) return MIN_MESSAGE_MAX_CHARS;
  if (rounded > MAX_MESSAGE_MAX_CHARS) return MAX_MESSAGE_MAX_CHARS;
  return rounded;
}
