import { youtubePerformanceEnabled } from '@/lib/redaction/rh/youtube-performance-server';
import { RecordSheets } from '@/components/redaction/rh/record-sheets';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { offlineOwner } from '@/lib/redaction/rh/offline-queue';
import { MySubmissions } from '@/components/redaction/rh/my-submissions';
import { kinshasaToday } from '@/lib/redaction/rh/activities';
import { getMyPrestationMonthStats } from '@/lib/redaction/rh/database';
import { PrestationMonthStats } from '@/components/redaction/rh/month-stats';

export const dynamic = 'force-dynamic';

export default async function MyActivitiesPage() {
  const principal = await requireRhPrincipal();
  const month = kinshasaToday().slice(0, 7);
  const stats = await getMyPrestationMonthStats(principal, month).catch(() => null);
  return <div className="space-y-5">{stats && <PrestationMonthStats month={month} stats={stats} />}<MySubmissions youtubeEnabled={youtubePerformanceEnabled()} owner={offlineOwner(principal.id, principal.email)} today={kinshasaToday()} /><RecordSheets type="prestations" /></div>;
}