import { requireEditorialPageUser } from '@/lib/redaction/editorial-access';
import {
  countPendingComments,
  getEditorProfile,
  getEditorStats,
  listEditorArticles,
  requireRedactionUser,
} from '@/lib/redaction/strapi-editor';
import { getEditorSiteSettings } from '@/lib/redaction/site-settings';
import { sendFestiveWishPushIfNeeded } from '@/lib/redaction/rh/festive-push';
import { RedactionDashboardHome } from '@/components/redaction/redaction-dashboard-home';

export default async function RedactionDashboardPage() {
  const user = await requireEditorialPageUser();
  void sendFestiveWishPushIfNeeded().catch(() => undefined);
  const { author, canDeleteAnyArticle, isSuperAdmin } = await getEditorProfile(user);

  const [stats, { articles: latestPublished }, { articles: recentDrafts }, siteSettings, pendingComments] =
    await Promise.all([
      getEditorStats(user),
      listEditorArticles(user, 'published', { omitContent: true, page: 1, pageSize: 5 }),
      listEditorArticles(user, 'draft', { omitContent: true, page: 1, pageSize: 3 }),
      getEditorSiteSettings(),
      countPendingComments(),
    ]);

  return (
    <RedactionDashboardHome
      firstName={author.name.split(' ')[0]}
      authorName={author.name}
      authorDocumentId={author.documentId}
      isSuperAdmin={isSuperAdmin}
      canDeleteAnyArticle={canDeleteAnyArticle}
      stats={stats}
      latestPublished={latestPublished}
      recentDrafts={recentDrafts}
      pendingComments={pendingComments}
      showViews={siteSettings.showArticleViewCounts}
    />
  );
}
