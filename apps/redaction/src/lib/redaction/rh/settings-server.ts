import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getUserSecuritySummary, type UserSecuritySummary } from '@/lib/redaction/rh/user-security-db';

export async function loadInitialSecuritySummary(): Promise<UserSecuritySummary> {
  try {
    const principal = await requireRhPrincipal();
    return await getUserSecuritySummary(principal);
  } catch {
    return {
      timezone: 'Africa/Kinshasa',
      pinEnabled: false,
      pinProtectSensitive: false,
      pinUpdatedAt: null,
      totpEnabled: false,
      totpPendingSecret: null,
      totpQrDataUrl: null,
      totpEnabledAt: null,
      recoveryCodesRemaining: 0,
      biometricFingerprint: false,
      biometricFaceId: false,
      biometricProtectSensitive: false,
      passkeys: [],
    };
  }
}
