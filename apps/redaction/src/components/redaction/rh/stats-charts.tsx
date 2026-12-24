'use client';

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
            activeDot={{ r: 4 }}
          />
          <Area
            type="monotone"
            dataKey="declarations"
            name="Déclarations"
            stroke="#c41e3a"
            strokeWidth={2}
            fill="url(#rhGradDeclarations)"
            activeDot={{ r: 4 }}
          />
          <Area
            type="monotone"
            dataKey="releves"
            name="Relevés enregistrés"
            stroke="#0e7490"
            strokeWidth={2}
            fill="url(#rhGradReleves)"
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
          />
          <Bar
            dataKey={retKey}
            name="Retraits payés"
            fill="#c41e3a"
            radius={[5, 5, 0, 0]}
            barSize={16}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
