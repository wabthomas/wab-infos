'use client';

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface StatsBarDatum { label: string; value: number }

/** Palette de la charte Wab-infos (rouge → bleu), comme les graphiques de la rédaction. */
const PALETTE = ['#c41e3a', '#9e172e', '#1d3557', '#2563eb', '#0e7490', '#b45309', '#4d7c0f', '#7c3aed'];

const TOOLTIP_STYLE = { fontSize: 12, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--foreground)' } as const;

/** Barres horizontales ou verticales ; données vides → encadré pointillé, jamais un graphique vide. */
export function StatsBarChart({ data, height = 190, horizontal = false, colors }: { data: StatsBarDatum[]; height?: number; horizontal?: boolean; colors?: string[] }) {
  if (!data.length) {
    return <div className="flex items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 text-sm text-muted-foreground" style={{ height }}>Aucune donnée pour la période.</div>;
  }
  const palette = colors ?? PALETTE;
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        {horizontal ? (
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border)" />
            <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="label" width={128} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: 'var(--muted)', opacity: 0.4 }} contentStyle={TOOLTIP_STYLE} labelStyle={{ fontWeight: 600 }} />
            <Bar dataKey="value" name="Valeur" radius={[0, 6, 6, 0]} barSize={15}>
              {data.map((item, index) => <Cell key={`${item.label}-${index}`} fill={palette[index % palette.length]} />)}
            </Bar>
          </BarChart>
        ) : (
          <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" interval={0} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: 'var(--muted)', opacity: 0.4 }} contentStyle={TOOLTIP_STYLE} labelStyle={{ fontWeight: 600 }} />
            <Bar dataKey="value" name="Valeur" radius={[6, 6, 0, 0]} barSize={30}>
              {data.map((item, index) => <Cell key={`${item.label}-${index}`} fill={palette[index % palette.length]} />)}
            </Bar>
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}