import { RecordSheets } from '@/components/redaction/rh/record-sheets';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { offlineOwner } from '@/lib/redaction/rh/offline-queue';
import { AttendanceSign } from '@/components/redaction/rh/attendance-sign';
import { kinshasaToday } from '@/lib/redaction/rh/activities';
import { getMyPresenceMonthStats } from '@/lib/redaction/rh/database';
import { PresenceMonthStats } from '@/components/redaction/rh/month-stats';

export const dynamic = 'force-dynamic';

export default async function MyAttendancePage() {
  const principal = await requireRhPrincipal();
  const month = kinshasaToday().slice(0, 7);
  const stats = await getMyPresenceMonthStats(principal, month).catch(() => null);
  return <div className="space-y-5">{stats && <PresenceMonthStats month={month} stats={stats} />}<AttendanceSign owner={offlineOwner(principal.id, principal.email)} /><RecordSheets type="presence" /></div>;
}