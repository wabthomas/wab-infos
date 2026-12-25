import { redirect } from 'next/navigation';
import { RhDashboard } from '@/components/redaction/rh/rh-dashboard';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { adminRoleBadge } from '@/lib/redaction/rh/account-menu';
import { loadRhProfileDetails } from '@/lib/redaction/rh/settings-server';
import { getRhDashboardAnalytics } from '@/lib/redaction/rh/dashboard-stats';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { requireRedactionUser } from '@/lib/redaction/strapi-editor';
import {
  adminWithdrawalView,
  countRhQueues,
  listCollaborators,
  listOpenDisputes,
  listWithdrawalsToProcess,
} from '@/lib/redaction/rh/database';
import { youtubePerformanceEnabled } from '@/lib/redaction/rh/youtube-performance-server';
import { sendFestiveWishPushIfNeeded } from '@/lib/redaction/rh/festive-push';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import type { RhCurrency } from '@/lib/redaction/rh/money';

export const dynamic = 'force-dynamic';

export default async function RhPage() {
  void sendFestiveWishPushIfNeeded().catch(() => undefined);
  let capabilities;
  try {
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  if (!capabilities.hrManage && !capabilities.financeManage && !capabilities.accessManage) {
    if (capabilities.financeRead) redirect('/rh/remunerations');
    if (capabilities.teamRead) redirect('/rh/equipe');
    redirect('/');
  }

  const flags = await getRhFlags();
  const collaborators = (await listCollaborators().catch(() => [])).filter((person) => !person.archived);

  // Révision 5b : compteurs et retraits à traiter lus par les requêtes « file » de toute l’équipe
  // (une requête chacune) ; les soldes restent calculés par dossier. Une erreur de lecture donne
  // « null » (non disponible), jamais un zéro inventé.
  const [queueCounts, queuedWithdrawals, withdrawalViews, openDisputes, analytics] = await Promise.all([
    countRhQueues(flags.withdrawalsEnabled).catch(() => null),
    flags.withdrawalsEnabled ? listWithdrawalsToProcess().catch(() => []) : Promise.resolve([]),
    flags.withdrawalsEnabled
      ? Promise.all(
          collaborators.map((person) =>
            adminWithdrawalView(person.id).catch(() => ({ balances: [], withdrawals: [] }))
          )
        )
      : Promise.resolve([]),
    flags.disputesEnabled ? listOpenDisputes().catch(() => []) : Promise.resolve([]),
    getRhDashboardAnalytics(capabilities).catch(() => ({
      dailyActivity: [],
      teamDistribution: [],
      monthlyFinance: [],
      recentActivities: [],
      todayAttendanceCount: 0,
    })),
  ]);

  const totals = new Map<RhCurrency, bigint>();
  const pendingWithdrawals: Array<{
    id: string;
    collaborator: string;
    amountMinor: string;
    currency: RhCurrency;
    status: string;
  }> = [];

  withdrawalViews.forEach((view) => {
    for (const balance of view.balances) {
      if (balance.available === null) continue;
      totals.set(balance.currency, (totals.get(balance.currency) ?? BigInt(0)) + BigInt(balance.available));
    }
  });

  for (const withdrawal of queuedWithdrawals) {
    pendingWithdrawals.push({
      id: withdrawal.id,
      collaborator: `${withdrawal.firstName} ${withdrawal.lastName}`,
      amountMinor: withdrawal.amountMinor,
      currency: withdrawal.currency,
      status: withdrawal.status,
    });
  }

  // Salutation : prénom de la fiche RH liée, sinon identifiant du compte (jamais inventé).
  const [person, user] = await Promise.all([
    requireRhPrincipal().then((principal) => getMyCollaborator(principal)).catch(() => null),
    requireRedactionUser().catch(() => null),
  ]);
  const account = user?.username?.trim();
  const fallbackFirstName = person?.firstName ?? (account ? account.charAt(0).toLocaleUpperCase('fr') + account.slice(1) : null);
  const accountProfile = await loadRhProfileDetails({ user, person, capabilities });
  const firstName =
    accountProfile.fullName?.trim().split(/\s+/)[0] || fallbackFirstName;

  return (
    <RhDashboard
      firstName={firstName}
      accountProfile={{
        fullName: accountProfile.fullName,
        clientId: accountProfile.clientId,
        hasPhoto: accountProfile.hasPhoto,
      }}
      roleBadge={adminRoleBadge(capabilities)}
      capabilities={capabilities}
      youtubeEnabled={youtubePerformanceEnabled()}
      collaborators={collaborators.length}
      absencesPending={queueCounts?.absences ?? null}
      submissionsPending={queueCounts?.submissions ?? null}
      withdrawalsPending={queueCounts ? queueCounts.withdrawals : null}
      disputesOpen={openDisputes.length}
      balances={[...totals.entries()].map(([currency, available]) => ({
        currency,
        available: available.toString(),
      }))}
      pendingWithdrawals={pendingWithdrawals.slice(0, 8)}
      analytics={analytics}
    />
  );
}
