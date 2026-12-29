import { redirect } from 'next/navigation';
import { RhEmploiAlerts } from '@/components/redaction/rh/rh-emploi-alerts';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';

export default async function RhEmploiAlertsPage() {
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  if (!capabilities.teamRead && !capabilities.hrManage) redirect('/rh');
  return <RhEmploiAlerts canManage={capabilities.hrManage} />;
}
