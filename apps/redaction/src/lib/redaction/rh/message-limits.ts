import 'server-only';
import { loadOrganizationSettings } from './document-identity';
import {
  DEFAULT_CHAT_MAX_CHARS,
  DEFAULT_DISPUTE_MAX_CHARS,
  MAX_MESSAGE_MAX_CHARS,
  MIN_MESSAGE_MAX_CHARS,
  RH_MESSAGE_BODY_MAX_BYTES,
  parseMessageCharLimit,
  type RhMessageLimits,
} from './message-limits-config';

export {
  DEFAULT_CHAT_MAX_CHARS,
  DEFAULT_DISPUTE_MAX_CHARS,
  MAX_MESSAGE_MAX_CHARS,
  MIN_MESSAGE_MAX_CHARS,
  RH_MESSAGE_BODY_MAX_BYTES,
  parseMessageCharLimit,
  type RhMessageLimits,
};

export async function loadRhMessageLimits(): Promise<RhMessageLimits> {
  const settings = await loadOrganizationSettings().catch(() => null);
  return {
    disputeMaxChars: parseMessageCharLimit(settings?.disputeMaxChars, DEFAULT_DISPUTE_MAX_CHARS),
    chatMaxChars: parseMessageCharLimit(settings?.chatMaxChars, DEFAULT_CHAT_MAX_CHARS),
  };
}
