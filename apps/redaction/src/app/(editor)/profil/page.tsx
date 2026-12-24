import { requireEditorialPageUser } from '@/lib/redaction/editorial-access';
import Image from 'next/image';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import Link from 'next/link';
import { BarChart3, BookUser, ChevronRight, FileText, Globe, MessageSquare, PenLine, Users } from 'lucide-react';
import { getEditorProfile, getEditorStats, requireRedactionUser } from '@/lib/redaction/strapi-editor';
import { getStrapiMediaUrl } from '@/lib/utils';
import { RH_GRADIENT_HERO } from '@/lib/redaction/rh/brand';
import { ProfileAppVersion } from '@/components/redaction/profile-app-version';
import { ProfileLogoutButton } from '@/components/redaction/profile-logout-button';
import { ProfilePushSettings } from '@/components/redaction/profile-push-settings';
import { ThemeSettings } from '@/components/redaction/theme-settings';

function initials(name: string): string {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'W';
}

/** Pastilles pastel, comme les écrans « Mon compte » de la Gestion RH. */
const TONES = {
  blue: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
  violet: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  green: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  rose: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
  amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  teal: 'bg-teal-500/10 text-teal-700 dark:text-teal-300',
  sky: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
} as const;

type Tone = keyof typeof TONES;

/** Rubrique d'écran « Mon compte » : titre en petites majuscules + cartes groupées. */
function AccountSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 px-2 text-[13px] font-bold text-muted-foreground">{title}</h2>
      <ul className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">{children}</ul>
    </section>
  );
}

/** Ligne d'écran « Mon compte » : pastille d'icône pastel, libellé, texte d'appui, chevron. */
function AccountRow({ href, icon: Icon, tone, label, text, external = false }: {
  href: string;
  icon: typeof FileText;
  tone: Tone;
  label: string;
  text?: string;
  external?: boolean;
}) {
  const body = (
    <>
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${TONES[tone]}`}><Icon className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{label}</span>
        {text && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{text}</span>}
      </span>
      {external
        ? <Globe className="h-4 w-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
        : <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/70" aria-hidden="true" />}
    </>
  );
  return (
    <li className="border-b border-border/70 last:border-b-0">
      {external ? (
        <a href={href} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-muted/60 active:bg-muted">{body}</a>
      ) : (
        <Link href={href}
          className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-muted/60 active:bg-muted">{body}</Link>
      )}
    </li>
  );
}

export default async function RedactionProfilePage() {
  const user = await requireEditorialPageUser();
  const [{ author, isSuperAdmin }, stats] = await Promise.all([
    getEditorProfile(user),
    getEditorStats(user),
  ]);

  // L'absence de base configurée ou d'identité RH ne doit pas bloquer le profil existant.
  let hasRh = false;
  let hasRhAdmin = isSuperAdmin;
  try {
    const rights = await getRhCapabilities();
    hasRhAdmin = isSuperAdmin || rights.hrManage || rights.financeManage;
  } catch { /* accès fermé */ }
  try { hasRh = !!(await getMyCollaborator(await requireRhPrincipal())); } catch { /* accès fermé */ }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://wab-infos.com').replace(/\/$/, '');
  const avatarSrc = author.avatar?.url
    ? getStrapiMediaUrl(author.avatar.url) ?? author.avatar.url
    : null;
  const rolePill = isSuperAdmin ? 'Administrateur' : author.role || 'Rédacteur';

  return (
    <div className="space-y-5 max-lg:bg-muted/30 max-lg:pb-4 lg:rounded-3xl lg:bg-muted/40 lg:p-4">
      <div className={`relative overflow-hidden rounded-b-[2rem] lg:rounded-t-2xl ${RH_GRADIENT_HERO} px-5 pt-[max(1.75rem,env(safe-area-inset-top))] pb-20 text-white shadow-lg`}>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/80">WAB Infos · Rédaction</p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">Profil</h1>
        <p className="mt-0.5 text-xs text-white/80">Votre compte rédaction</p>
      </div>

      <div className="space-y-5 px-3 sm:px-4 lg:px-0">
        {/* Carte d'identité, comme « Mon compte » côté RH : photo (ou initiales), raccourci d'édition, rôle. */}
        <section className="relative z-10 -mt-14">
          <Link
            href="/profil/modifier"
            className="flex items-center gap-4 rounded-3xl border border-border bg-card p-5 shadow-md transition-colors hover:border-primary/30"
          >
            <span className="relative shrink-0">
              <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full ring-2 ring-background sm:h-20 sm:w-20">
                {avatarSrc ? (
                  <Image
                    src={avatarSrc}
                    alt=""
                    width={160}
                    height={160}
                    className="h-full w-full object-cover"
                    unoptimized
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary to-primary/70 text-lg font-bold text-primary-foreground">
                    {initials(author.name)}
                  </span>
                )}
              </span>
              <span className="absolute -bottom-0.5 -right-0.5 grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
                <PenLine className="h-3.5 w-3.5" />
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-display text-lg font-bold sm:text-xl">{author.name}</span>
              <span className="mt-0.5 block truncate text-sm font-semibold text-primary">@{author.slug}</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">{user.email}</span>
              <span className="mt-2 inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{rolePill}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </section>

        <section aria-label="Statistiques rédaction" className="grid grid-cols-4 divide-x divide-border/70 py-1 text-center">
          <StatItem label="Articles" value={stats.totalArticles} />
          <StatItem label="Publiés" value={stats.publishedCount} />
          <StatItem label="Brouillons" value={stats.draftCount} />
          <StatItem label="Vues" value={stats.totalViews.toLocaleString('fr-FR')} />
        </section>

        <AccountSection title="Rédaction">
          <AccountRow href="/articles" icon={FileText} tone="blue"
            label={isSuperAdmin ? 'Tous les articles' : 'Mes articles'} text="Contenus, brouillons et publiés" />
          <AccountRow href="/comments" icon={MessageSquare} tone="amber"
            label="Commentaires" text="Modération des réactions" />
          <AccountRow href="/stats" icon={BarChart3} tone="green"
            label="Statistiques" text="Audience et performances" />
          <AccountRow href="/nouveau" icon={PenLine} tone="violet"
            label="Nouvel article" text="Écrire et publier" />
        </AccountSection>

        {(hasRh || hasRhAdmin) && (
          <AccountSection title="Mon espace">
            {hasRh && <AccountRow href="/mon-rh" icon={BookUser} tone="teal"
              label="Mon espace RH" text="Fiche, congés, paie et documents" />}
            {hasRhAdmin && <AccountRow href="/rh" icon={Users} tone="rose"
              label="Ressources humaines" text="Gestion des collaborateurs" />}
            <AccountRow href={`${siteUrl}/auteur/${author.slug}`} icon={Globe} tone="sky" external
              label="Ma page publique" text="Page auteur sur le site" />
          </AccountSection>
        )}

        <ThemeSettings />

        <div id="notifications" className="scroll-mt-20"><ProfilePushSettings /></div>

        <ProfileLogoutButton />

        <ProfileAppVersion />
      </div>
    </div>
  );
}

function StatItem({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="px-1 py-1.5">
      <p className="font-display text-xl font-bold tabular-nums text-foreground">{value}</p>
      <p className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground">{label}</p>
    </div>
  );
}
