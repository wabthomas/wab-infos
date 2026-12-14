import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { RhOfflineSync } from '@/components/redaction/rh/offline-sync';
import { RhScreenshotPolicySync } from '@/components/redaction/rh/rh-screenshot-policy';
import { offlineOwner } from '@/lib/redaction/rh/offline-queue';
import { RedactionShell } from '@/components/redaction/redaction-shell';
import { RedactionPushSetup } from '@/components/redaction/redaction-push-setup';
import { SIDEBAR_COOKIE } from '@/lib/redaction/sidebar-pref';
import { isRhOnlyUser } from '@/lib/redaction/editorial-access';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import {
  countPendingComments,
  getEditorProfile,
  requireRedactionUser,
} from '@/lib/redaction/strapi-editor';
import { getStrapiMediaUrl } from '@/lib/utils';

export default async function RedactionEditorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let shellProps: {
    authorName: string;
    owner: string;
    avatarUrl?: string;
    isSuperAdmin: boolean;
    pendingComments: number;
    rhOnly: boolean;
  };

  try {
    const user = await requireRedactionUser();
    const rhOnly = await isRhOnlyUser(user);
    if (rhOnly) {
      // Do not load editorial profile or editorial notifications for RH-only accounts.
      shellProps = { owner: offlineOwner(user.id, user.email), authorName: 'Mon espace RH', isSuperAdmin: false, pendingComments: 0, rhOnly: true };
    } else {
      const [{ author, isSuperAdmin }, pendingComments] = await Promise.all([
        getEditorProfile(user),
        countPendingComments(),
      ]);
      shellProps = {
        owner: offlineOwner(user.id, user.email),
        authorName: author.name,
        avatarUrl: author.avatar?.url
          ? getStrapiMediaUrl(author.avatar.url) ?? author.avatar.url
          : undefined,
        isSuperAdmin,
        pendingComments,
        rhOnly: false,
      };
    }
  } catch {
    redirect('/login');
  }

  // Accès RH pour la navigation desktop : espace personnel lié et/ou gestion RH.
  let rhAccess = false;
  let rhAdmin = false;
  let rhCapabilities: Awaited<ReturnType<typeof getRhCapabilities>> | null = null;
  let rhFlags: Awaited<ReturnType<typeof getRhFlags>> | null = null;
  try {
    const principal = await requireRhPrincipal();
    rhAccess = Boolean(await getMyCollaborator(principal));
  } catch { /* pas de dossier RH personnel */ }
  try {
    rhCapabilities = await getRhCapabilities();
    rhAdmin = Boolean(rhCapabilities.hrManage || rhCapabilities.financeManage || rhCapabilities.accessManage || rhCapabilities.teamRead);
    if (rhAdmin) {
      rhFlags = await getRhFlags();
    }
  } catch { /* pas d'accès gestion RH */ }

  const cookieStore = await cookies();
  const sidebarCollapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === '1';

  return (
    <>
      <RedactionPushSetup />
      <RhOfflineSync owner={shellProps.owner} />
      <RhScreenshotPolicySync />
      <RedactionShell
        managementNotificationsEnabled={process.env.REDACTION_RH_MANAGEMENT_NOTIFICATIONS_ENABLED === 'true'}
        authorName={shellProps.authorName}
        avatarUrl={shellProps.avatarUrl}
        isSuperAdmin={shellProps.isSuperAdmin}
        rhOnly={shellProps.rhOnly}
        rhAccess={rhAccess}
        rhAdmin={rhAdmin}
        rhCapabilities={rhCapabilities}
        rhFlags={rhFlags}
        initialPendingComments={shellProps.pendingComments}
        initialSidebarCollapsed={sidebarCollapsed}
      >
        {children}
      </RedactionShell>
    </>
  );
}
