import { BiometricSettingsView } from '@/components/redaction/rh/settings-subpages';
import { loadInitialSecuritySummary } from '@/lib/redaction/rh/settings-server';

export const dynamic = 'force-dynamic';

export default async function BiometricSettingsPage() {
  const security = await loadInitialSecuritySummary();
  return <BiometricSettingsView initial={security} />;
}
