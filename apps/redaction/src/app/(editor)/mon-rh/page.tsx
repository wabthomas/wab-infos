import { redirect } from 'next/navigation';
import { MyRhDashboard } from '@/components/redaction/rh/my-rh-dashboard';
import {
  getMyCollaborator,
  getMyDailyTasks,
  getMyDashboardStats,
  listMyDisputes,
  listMyDocuments,
  listMyNotifications,
  myWithdrawalView,
} from '@/lib/redaction/rh/database';
import { kinshasaToday } from '@/lib/redaction/rh/activities';
import { getMyRhDashboardAnalytics } from '@/lib/redaction/rh/dashboard-stats';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { listMyCurrencyPreferences } from '@/lib/redaction/rh/extras-db';
import { getProfileExtras } from '@/lib/redaction/rh/profile-extras-db';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { myYoutubePerformances } from '@/lib/redaction/rh/youtube-performance-db';
import { youtubePerformanceEnabled } from '@/lib/redaction/rh/youtube-performance-server';
import { sendFestiveWishPushIfNeeded } from '@/lib/redaction/rh/festive-push';

export const dynamic = 'force-dynamic';

export default async function MyRhPage() {
  const principal = await requireRhPrincipal().catch(() => null);
  if (!principal) redirect('/profil');
  void sendFestiveWishPushIfNeeded().catch(() => undefined);
  const person = await getMyCollaborator(principal).catch(() => null);
  if (!person) redirect('/profil');

  const flags = await getRhFlags();
  const ytEnabled = youtubePerformanceEnabled();
  const [withdrawalView, documents, currencyPreferences, analytics, performances, dashboardStats, notifications, disputes, profileExtras] = await Promise.all([
    flags.withdrawalsEnabled ? myWithdrawalView(principal).catch(() => null) : Promise.resolve(null),
    flags.documentsEnabled ? listMyDocuments(principal).catch(() => []) : Promise.resolve([]),
    flags.financeEnabled && flags.withdrawalsEnabled ? listMyCurrencyPreferences(principal).catch(() => []) : Promise.resolve([]),
    getMyRhDashboardAnalytics(person.id, flags.financeEnabled).catch(() => ({
      dailyActivity: [],
      prestationBreakdown: [],
      monthlyFinance: [],
    })),
    ytEnabled ? myYoutubePerformances(principal).catch(() => []) : Promise.resolve([]),
    getMyDashboardStats(principal).catch(() => ({ presences: 0, prestations: 0 })),
    flags.notificationsEnabled ? listMyNotifications(principal).catch(() => []) : Promise.resolve([]),
    flags.disputesEnabled ? listMyDisputes(principal).catch(() => []) : Promise.resolve([]),
    getProfileExtras(principal).catch(() => null),
  ]);

  const customFullName = profileExtras?.displayName?.trim();
  const displayPerson = customFullName
    ? {
        ...person,
        firstName: customFullName.split(/\s+/)[0] || person.firstName,
        lastName: customFullName.split(/\s+/).slice(1).join(' ') || person.lastName,
        hasPhoto: person.hasPhoto || Boolean(profileExtras?.hasAvatar),
      }
    : person;

  return (
    <MyRhDashboard
      person={displayPerson}
      balances={(withdrawalView?.balances ?? []).filter((balance) => currencyPreferences.every((preference) => preference.currency !== balance.currency || preference.enabled))}
      withdrawals={withdrawalView?.withdrawals ?? []}
      presencesCount={dashboardStats.presences}
      prestationsCount={dashboardStats.prestations}
      documentsCount={documents.length}
      notifications={notifications}
      openDisputesCount={disputes.filter((d) => d.status === 'open').length}
      analytics={analytics}
      youtubeEnabled={ytEnabled}
      youtubePerformances={performances.filter((item) => item.status === 'approved' && item.submissionStatus === 'approved')}
      dailyTasks={await getMyDailyTasks(principal, kinshasaToday()).catch(() => null)}
      flags={flags}
    />
  );
}
