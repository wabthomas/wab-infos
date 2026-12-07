import { redirect } from 'next/navigation';
import { MyReports } from '@/components/redaction/rh/my-reports';
import { getRhFlags } from '@/lib/redaction/rh/flags';

export default async function MyReportsPage() {
  if (!(await getRhFlags()).documentsEnabled) redirect('/mon-rh');
  return <MyReports />;
}
