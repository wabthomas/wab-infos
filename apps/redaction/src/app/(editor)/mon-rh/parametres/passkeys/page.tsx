import { PasskeysSettingsView } from '@/components/redaction/rh/settings-subpages';
import { loadInitialSecuritySummary } from '@/lib/redaction/rh/settings-server';

export const dynamic = 'force-dynamic';

export default async function PasskeysSettingsPage() {
  const security = await loadInitialSecuritySummary();
  return <PasskeysSettingsView initial={security} />;
}
