import { PinSettingsView } from '@/components/redaction/rh/settings-subpages';
import { loadInitialSecuritySummary } from '@/lib/redaction/rh/settings-server';

export const dynamic = 'force-dynamic';

export default async function PinSettingsPage() {
  const security = await loadInitialSecuritySummary();
  return <PinSettingsView initial={security} />;
}
