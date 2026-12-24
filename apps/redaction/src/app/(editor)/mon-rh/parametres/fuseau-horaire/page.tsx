import { TimezoneSettingsView } from '@/components/redaction/rh/settings-subpages';
import { loadInitialSecuritySummary } from '@/lib/redaction/rh/settings-server';

export const dynamic = 'force-dynamic';

export default async function TimezoneSettingsPage() {
  const security = await loadInitialSecuritySummary();
  return <TimezoneSettingsView initialTimezone={security.timezone} />;
}
