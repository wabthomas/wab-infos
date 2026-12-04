import { redirect } from 'next/navigation';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { youtubePerformanceEnabled } from '@/lib/redaction/rh/youtube-performance-server';
import { myYoutubePerformances } from '@/lib/redaction/rh/youtube-performance-db';
import { StatsBarChart } from '@/components/redaction/rh/stats-charts';

export const dynamic = 'force-dynamic';

const STATUS_LABELS: Record<string, string> = { pending: 'En attente', approved: 'Validée', rejected: 'Refusée' };

function countLabel(value: string | null): string {
  return value === null ? '—' : BigInt(value).toLocaleString('fr-FR');
}

export default async function MyYoutubePage() {
  const principal = await requireRhPrincipal().catch(() => null);
  if (!principal) redirect('/profil');
  if (!youtubePerformanceEnabled()) redirect('/mon-rh');
  const performances = await myYoutubePerformances(principal).catch(() => []);
  const validated = performances.filter((item) => item.status === 'approved' && item.submissionStatus === 'approved');
  const sum = (key: 'views' | 'likes' | 'comments') =>
    validated.some((item) => item[key] !== null)
      ? validated.reduce((total, item) => total + BigInt(item[key] ?? '0'), BigInt(0)).toLocaleString('fr-FR')
      : '—';
  const chart = validated
    .filter((item) => item.views !== null)
    .sort((a, b) => Number(b.views) - Number(a.views))
    .slice(0, 8)
    .map((item) => ({ label: item.title.length > 26 ? `${item.title.slice(0, 25)}…` : item.title, value: Number(item.views) }));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([['Vues cumulées', sum('views')], ['J’aime cumulés', sum('likes')], ['Commentaires cumulés', sum('comments')], ['Vidéos validées', String(validated.length)]] as Array<[string, string]>).map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-3 shadow-sm"><p className="text-[11px] text-muted-foreground">{label}</p><p className="mt-0.5 text-lg font-bold tabular-nums">{value}</p></div>
        ))}
      </div>
      {chart.length > 0 && <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <h2 className="text-sm font-bold">Vues par vidéo</h2>
        <div className="mt-2"><StatsBarChart data={chart} horizontal height={Math.max(150, chart.length * 34)} /></div>
      </section>}
      <div className="space-y-2">
        {performances.length === 0 && <p className="text-sm text-muted-foreground">Aucune vidéo associée à vos prestations pour le moment.</p>}
        {performances.map((item) => (
          <article key={item.id} className="rounded-xl border border-border bg-card p-3.5 text-sm shadow-sm">
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">{item.title} ↗</a>
            <p className="mt-1 text-muted-foreground">{item.role} · {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${item.submissionDate}T12:00:00Z`))} · {STATUS_LABELS[item.status] ?? item.status}{item.unavailableAt ? ' · vidéo indisponible, chiffres exclus du cumul' : ''}</p>
            <p className="mt-1 tabular-nums">Vues {countLabel(item.views)} · J’aime {countLabel(item.likes)} · Commentaires {countLabel(item.comments)}</p>
          </article>
        ))}
      </div>
    </div>
  );
}