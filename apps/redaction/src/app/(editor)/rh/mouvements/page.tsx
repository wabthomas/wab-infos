import { redirect } from 'next/navigation';
import { FinancialMovementsHub } from '@/components/redaction/rh/financial-movements-hub';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';

export const dynamic = 'force-dynamic';

export default async function RhFinancialMovementsPage() {
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  if (!capabilities.financeRead) redirect('/rh');
  const flags = await getRhFlags();
  if (!flags.financeEnabled) redirect('/rh');

  return <FinancialMovementsHub canManage={capabilities.financeManage} />;
}
