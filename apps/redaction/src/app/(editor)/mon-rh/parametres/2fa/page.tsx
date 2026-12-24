import { TwoFactorSettingsView } from '@/components/redaction/rh/settings-subpages';
import { loadInitialSecuritySummary } from '@/lib/redaction/rh/settings-server';

export const dynamic = 'force-dynamic';

export default async function TwoFactorSettingsPage() {
  const security = await loadInitialSecuritySummary();
  return <TwoFactorSettingsView initial={security} />;
}
