import { StatsBarChart } from './stats-charts';
import { monthLabel } from '@/lib/redaction/rh/monthly-report';
import type { MyPrestationMonthStats, MyPresenceMonthStats } from '@/lib/redaction/rh/database';

const TYPE_CHART_LABELS: Record<string, string> = {
  debat: 'Débat', decryptage: 'Décryptage', actualite: 'Actualité', reportage: 'Reportage',
  interview: 'Interview', podcast: 'Podcast', autre: 'Autre', non_precise: 'Non précisé',
};

function StatTile({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl bg-muted/60 p-3"><p className="text-[11px] text-muted-foreground">{label}</p><p className="mt-0.5 text-lg font-bold tabular-nums">{value}</p></div>;
}

/** Statistiques mensuelles des prestations déclarées : totaux et répartition par type d'émission. */
export function PrestationMonthStats({ month, stats }: { month: string; stats: MyPrestationMonthStats }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold">Statistiques du mois</h2>
        <span className="text-xs text-muted-foreground">{monthLabel(month)}</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <StatTile label="Prestations" value={stats.total} />
        <StatTile label="Validées" value={stats.approved} />
        <StatTile label="En attente" value={stats.pending} />
      </div>
      <div className="mt-3">
        <StatsBarChart data={stats.byType.map((item) => ({ label: TYPE_CHART_LABELS[item.type] ?? item.type, value: item.total }))} />
      </div>
    </section>
  );
}

/** Statistiques mensuelles du pointage : jours signés, complétude et jours par semaine. */
export function PresenceMonthStats({ month, stats }: { month: string; stats: MyPresenceMonthStats }) {
  const weekLabel = (week: string) => {
    const [, monthPart, day] = week.split('-');
    return `${day}/${monthPart}`;
  };
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold">Statistiques du mois</h2>
        <span className="text-xs text-muted-foreground">{monthLabel(month)}</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <StatTile label="Jours pointés" value={stats.days} />
        <StatTile label="Pointages complets" value={stats.complete} />
        <StatTile label="Sorties manquantes" value={stats.incomplete} />
      </div>
      <div className="mt-3">
        <StatsBarChart data={stats.weeks.map((item) => ({ label: weekLabel(item.week), value: item.days }))} />
      </div>
    </section>
  );
}