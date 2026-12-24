import { RecordSheets } from '@/components/redaction/rh/record-sheets';
import { RhRapportsTabs } from '@/components/redaction/rh/rh-rapports-tabs';
import { redirect } from 'next/navigation';
import { Reports } from '@/components/redaction/rh/reports';
import { MonthlyReports } from '@/components/redaction/rh/monthly-reports';
import { kinshasaToday } from '@/lib/redaction/rh/activities';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';

export default async function RhReportsPage() {
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  if (!capabilities.hrManage) redirect('/rh');
  const flags = await getRhFlags();
  const today = kinshasaToday();
  return (
    <RhRapportsTabs
      monthly={capabilities.accessManage ? <MonthlyReports today={today} /> : undefined}
      exportsPanel={<Reports today={today} />}
      sheets={<RecordSheets admin allowPayments={capabilities.financeRead && flags.withdrawalsEnabled} />}
    />
  );
}
