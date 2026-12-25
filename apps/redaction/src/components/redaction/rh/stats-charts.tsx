'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BarChart3, PieChart as PieChartIcon, Play, TrendingUp, WalletCards } from 'lucide-react';
import { formatMinorUnits } from '@/lib/redaction/rh/money';
import type { YoutubePerformance } from '@/lib/redaction/rh/youtube-performance';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DashboardDailyMetric,
  DashboardMonthlyFinance,
  MyDashboardAnalytics,
} from '@/lib/redaction/rh/dashboard-stats';

export interface StatsBarDatum {
  label: string;
  value: number;
}

/** Palette de la charte Wab-infos (rouge -> bleu), comme les graphiques de la rédaction. */
const PALETTE = ['#c41e3a', '#1d3557', '#0e7490', '#2563eb', '#b45309', '#4d7c0f', '#7c3aed', '#9e172e'];

const TOOLTIP_STYLE = {
  fontSize: 12,
  borderRadius: 12,
  border: '1px solid var(--border)',
  background: 'var(--card)',
  color: 'var(--foreground)',
} as const;

/** Barres horizontales ou verticales ; données vides -> encadré pointillé, jamais un graphique vide. */
export function StatsBarChart({
  data,
  height = 190,
  horizontal = false,
  colors,
}: {
  data: StatsBarDatum[];
  height?: number;
  horizontal?: boolean;
  colors?: string[];
}) {
  if (!data.length) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 text-sm text-muted-foreground"
        style={{ height }}
      >
        Aucune donnée pour la période.
      </div>
    );
  }
  const palette = colors ?? PALETTE;
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        {horizontal ? (
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border)" />
            <XAxis
              type="number"
              allowDecimals={false}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={128}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
              contentStyle={TOOLTIP_STYLE}
              labelStyle={{ fontWeight: 600 }}
            />
            <Bar dataKey="value" name="Valeur" radius={[0, 6, 6, 0]} barSize={15}>
              {data.map((item, index) => (
                <Cell key={`${item.label}-${index}`} fill={palette[index % palette.length]} />
              ))}
            </Bar>
          </BarChart>
        ) : (
          <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="label"
              interval={0}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
              contentStyle={TOOLTIP_STYLE}
              labelStyle={{ fontWeight: 600 }}
            />
            <Bar dataKey="value" name="Valeur" radius={[6, 6, 0, 0]} barSize={30}>
              {data.map((item, index) => (
                <Cell key={`${item.label}-${index}`} fill={palette[index % palette.length]} />
              ))}
            </Bar>
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** Courbe d'activité RH sur 14 jours (Pointages, Déclarations, Relevés). */
export function DashboardActivityChart({
  data,
  height = 225,
}: {
  data: DashboardDailyMetric[];
  height?: number;
}) {
  if (!data.length) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 text-sm text-muted-foreground"
        style={{ height }}
      >
        Aucune activité enregistrée sur les 14 derniers jours.
      </div>
    );
  }
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: -22, bottom: 0 }}>
          <defs>
            <linearGradient id="rhGradPointages" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#1d3557" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#1d3557" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="rhGradDeclarations" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#c41e3a" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#c41e3a" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="rhGradReleves" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0e7490" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#0e7490" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="label"
            minTickGap={18}
            tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ fontWeight: 700, marginBottom: 4 }} />
          <Area
            type="monotone"
            dataKey="pointages"
            name="Pointages"
            stroke="#1d3557"
            strokeWidth={2}
            fill="url(#rhGradPointages)"
            isAnimationActive
            animationDuration={650}
            activeDot={{ r: 4 }}
          />
          <Area
            type="monotone"
            dataKey="declarations"
            name="Déclarations"
            stroke="#c41e3a"
            strokeWidth={2}
            fill="url(#rhGradDeclarations)"
            isAnimationActive
            animationDuration={750}
            activeDot={{ r: 4 }}
          />
          <Area
            type="monotone"
            dataKey="releves"
            name="Relevés enregistrés"
            stroke="#0e7490"
            strokeWidth={2}
            fill="url(#rhGradReleves)"
            isAnimationActive
            animationDuration={850}
            activeDot={{ r: 4 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Répartition donut compacte (équipes / effectifs). */
export function DashboardDonutChart({
  data,
  height = 175,
}: {
  data: StatsBarDatum[];
  height?: number;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  if (!data.length || total === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 text-xs text-muted-foreground"
        style={{ height }}
      >
        Aucune répartition disponible.
      </div>
    );
  }
  return (
    <div className="grid items-center gap-3 sm:grid-cols-12">
      <div style={{ height }} className="sm:col-span-5">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={40}
              outerRadius={64}
              paddingAngle={2}
              stroke="none"
              isAnimationActive
              animationDuration={650}
            >
              {data.map((item, index) => (
                <Cell key={item.label} fill={PALETTE[index % PALETTE.length]} />
              ))}
            </Pie>
            <Tooltip contentStyle={TOOLTIP_STYLE} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-1.5 sm:col-span-7">
        {data.map((item, index) => {
          const share = Math.round((item.value / total) * 100);
          return (
            <li key={item.label} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: PALETTE[index % PALETTE.length] }}
                />
                <span className="truncate font-medium text-foreground">{item.label}</span>
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                <strong className="font-semibold text-foreground">{item.value}</strong> ({share}%)
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Flux mensuels Rémunérations validées vs Retraits payés. */
export function DashboardFinanceChart({
  data,
  currency,
  height = 185,
}: {
  data: DashboardMonthlyFinance[];
  currency: 'USD' | 'CDF';
  height?: number;
}) {
  if (!data.length) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 text-xs text-muted-foreground"
        style={{ height }}
      >
        Aucun flux financier sur les 6 derniers mois.
      </div>
    );
  }
  const remKey = currency === 'USD' ? 'remunerationsUsd' : 'remunerationsCdf';
  const retKey = currency === 'USD' ? 'retraitsUsd' : 'retraitsCdf';
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
            contentStyle={TOOLTIP_STYLE}
            formatter={(val) => `${Number(val ?? 0).toLocaleString('fr-FR')} ${currency}`}
          />
          <Bar
            dataKey={remKey}
            name="Rémunérations validées"
            fill="#1d3557"
            radius={[5, 5, 0, 0]}
            barSize={16}
            isAnimationActive
            animationDuration={650}
          />
          <Bar
            dataKey={retKey}
            name="Retraits payés"
            fill="#c41e3a"
            radius={[5, 5, 0, 0]}
            barSize={16}
            isAnimationActive
            animationDuration={750}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Bloc statistiques animé pour le dashboard collaborateur (/mon-rh). */
export function MyRhStatsChartsCard({
  analytics,
  financeEnabled,
  youtubeEnabled = false,
  youtubePerformances = [],
}: {
  analytics: MyDashboardAnalytics;
  financeEnabled: boolean;
  youtubeEnabled?: boolean;
  youtubePerformances?: YoutubePerformance[];
}) {
  const hasUsd = analytics.monthlyFinance.some((m) => m.remunerationsUsd > 0 || m.retraitsUsd > 0);
  const hasCdf = analytics.monthlyFinance.some((m) => m.remunerationsCdf > 0 || m.retraitsCdf > 0);
  const [tab, setTab] = useState<'activity' | 'finance' | 'breakdown' | 'youtube'>('activity');
  const [currency, setCurrency] = useState<'USD' | 'CDF'>(hasUsd || !hasCdf ? 'USD' : 'CDF');

  const total14dPointages = analytics.dailyActivity.reduce((s, d) => s + d.pointages, 0);
  const total14dDeclarations = analytics.dailyActivity.reduce((s, d) => s + d.declarations, 0);
  const totalPrestations = analytics.prestationBreakdown.reduce((s, item) => s + item.value, 0);
  const viewChart = youtubePerformances
    .filter((item) => item.views !== null)
    .sort((a, b) => Number(b.views) - Number(a.views))
    .slice(0, 5)
    .map((item) => ({ label: item.title.length > 22 ? `${item.title.slice(0, 21)}…` : item.title, value: Number(item.views) }));

  return (
    <section className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-foreground">Mes statistiques</h2>
            <p className="text-[11px] text-muted-foreground">
              {tab === 'activity'
                ? `${total14dPointages} pointage(s) · ${total14dDeclarations} déclaration(s) sur 14 jours`
                : tab === 'finance'
                  ? `Flux mensuels (${currency}) sur 6 mois`
                  : tab === 'youtube'
                    ? `${youtubePerformances.length} vidéo(s) YouTube validée(s)`
                    : `${totalPrestations} prestation(s) suivie(s)`}
            </p>
          </div>
        </div>

        <div role="tablist" aria-label="Graphiques personnels" className="flex flex-wrap items-center gap-1 rounded-xl bg-muted/70 p-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'activity'}
            onClick={() => setTab('activity')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${tab === 'activity' ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            Activité
          </button>
          {financeEnabled && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'finance'}
              onClick={() => setTab('finance')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${tab === 'finance' ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <WalletCards className="h-3.5 w-3.5" aria-hidden="true" />
              Finances
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'breakdown'}
            onClick={() => setTab('breakdown')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${tab === 'breakdown' ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <PieChartIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Statuts
          </button>
          {youtubeEnabled && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'youtube'}
              onClick={() => setTab('youtube')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${tab === 'youtube' ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              YouTube
            </button>
          )}
        </div>
      </div>

      {tab === 'finance' && (
        <div className="mt-3 flex justify-end gap-1">
          {(['USD', 'CDF'] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setCurrency(code)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${currency === code ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}
            >
              {code}
            </button>
          ))}
        </div>
      )}

      <div key={tab} className="mt-3 wab-page-fade-in">
        {tab === 'activity' && <DashboardActivityChart data={analytics.dailyActivity} height={195} />}
        {tab === 'finance' && <DashboardFinanceChart data={analytics.monthlyFinance} currency={currency} height={195} />}
        {tab === 'breakdown' && <DashboardDonutChart data={analytics.prestationBreakdown} height={175} />}
        {tab === 'youtube' && (
          <div className="space-y-3">
            {youtubePerformances.length ? (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    ['Vues', 'views'],
                    ['J’aime', 'likes'],
                    ['Commentaires', 'comments'],
                  ] as const).map(([label, key]) => (
                    <div key={key} className="rounded-xl bg-muted/60 p-2.5">
                      <p className="text-[10px] text-muted-foreground">{label} cumulés</p>
                      <p className="text-base font-bold tabular-nums">
                        {youtubePerformances.every((item) => item[key] === null)
                          ? '—'
                          : youtubePerformances.reduce((sum, item) => sum + BigInt(item[key] ?? '0'), BigInt(0)).toLocaleString('fr-FR')}
                      </p>
                    </div>
                  ))}
                </div>
                {viewChart.length > 0 && <StatsBarChart data={viewChart} horizontal height={Math.max(140, viewChart.length * 32)} />}
                <div className="flex items-center justify-between pt-1 text-xs">
                  <span className="text-muted-foreground">
                    Prime totale :{' '}
                    <strong className="text-foreground">
                      {formatMinorUnits(
                        youtubePerformances.reduce((s, item) => s + BigInt(item.bonusMinor), BigInt(0)),
                        youtubePerformances[0]?.bonusCurrency ?? 'USD',
                      )}
                    </strong>
                  </span>
                  <Link href="/mon-rh/youtube" className="font-semibold text-primary hover:underline">
                    Voir mes vidéos →
                  </Link>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/20 py-8 text-center">
                <p className="text-xs text-muted-foreground">Aucune vidéo YouTube validée pour le moment.</p>
                <Link href="/mon-rh/youtube" className="text-xs font-semibold text-primary hover:underline">
                  Ouvrir mes vidéos →
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
