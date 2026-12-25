import { requireEditorialPageUser } from '@/lib/redaction/editorial-access';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Mail, ChevronRight } from 'lucide-react';
import { SiteSettingsForm } from '@/components/redaction/site-settings-form';
import { ThemeSettings } from '@/components/redaction/theme-settings';
import { getEditorProfile, isRedactionSuperAdmin, requireRedactionUser } from '@/lib/redaction/strapi-editor';

export default async function RedactionSettingsPage() {
  const user = await requireEditorialPageUser();
  if (!isRedactionSuperAdmin(user)) {
    redirect('/');
  }

  const { author } = await getEditorProfile(user);

  return (
    <div className="space-y-4">
      <div className="lg:hidden">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">Administration</p>
        <h1 className="font-display text-xl font-bold">Paramètres du site</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Bandeau PWA/APK, en-tête, accueil, SEO, notifications, e-mails et assistant IA — {author.name}
        </p>
      </div>

      {/* Les e-mails (newsletter) ont quitté la barre basse mobile : entrée dédiée dans Réglages. */}
      <section aria-label="E-mails">
        <h2 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">E-mails</h2>
        <Link
          href="/newsletter"
          className="flex items-center gap-4 rounded-3xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/30 active:bg-muted/60"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-blue-500/10 text-blue-700 dark:text-blue-300">
            <Mail className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">Newsletter &amp; e-mails</span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">Campagnes, destinataires et envois</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
        </Link>
      </section>

      <ThemeSettings canManageGlobalDefault />

      <SiteSettingsForm authorName={author.name} />
    </div>
  );
}