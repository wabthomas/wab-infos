'use client';

import { useState, type ReactNode } from 'react';
import { Check, Copy, Loader2, Power, Save, Wallet } from 'lucide-react';

export interface GatewayBadge {
  label: string;
  tone?: 'neutral' | 'primary' | 'success' | 'warning';
}

const badgeToneClass: Record<NonNullable<GatewayBadge['tone']>, string> = {
  neutral: 'bg-muted text-foreground',
  primary: 'bg-primary text-primary-foreground',
  success: 'bg-emerald-600 text-white',
  warning: 'bg-amber-500/15 text-amber-800 dark:text-amber-200',
};

const accentBorderClass = {
  sky: 'border-sky-500/30 from-sky-500/[0.06]',
  emerald: 'border-emerald-500/30 from-emerald-500/[0.06]',
  primary: 'border-primary/30 from-primary/[0.06]',
} as const;

const accentIconClass = {
  sky: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  emerald: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  primary: 'bg-primary/15 text-primary',
} as const;

/** En-tête unifié pour chaque page agrégateur Mobile Money (pawaPay, MaishaPay, SasPay). */
export function GatewayHeroHeader({
  title,
  subtitle,
  accent = 'primary',
  icon,
  badges = [],
  enabled,
  onToggleEnabled,
  onCheckBalances,
  checking = false,
  checkLabel = 'Soldes',
  onSave,
  saveType = 'button',
  saving = false,
  saveLabel = 'Enregistrer',
}: {
  title: string;
  subtitle: ReactNode;
  accent?: keyof typeof accentBorderClass;
  icon: ReactNode;
  badges?: GatewayBadge[];
  enabled?: boolean;
  onToggleEnabled?: (next: boolean) => void;
  onCheckBalances?: () => void;
  checking?: boolean;
  checkLabel?: string;
  onSave?: () => void;
  saveType?: 'button' | 'submit';
  saving?: boolean;
  saveLabel?: string;
}) {
  return (
    <div className={`rounded-2xl border bg-gradient-to-br ${accentBorderClass[accent]} via-card to-card p-5 shadow-sm`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${accentIconClass[accent]}`}>
            {icon}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-base font-bold text-foreground">{title}</h4>
              {badges.map((badge) => (
                <span
                  key={badge.label}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeToneClass[badge.tone ?? 'neutral']}`}
                >
                  {badge.label}
                </span>
              ))}
            </div>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof enabled === 'boolean' && onToggleEnabled && (
            <button
              type="button"
              onClick={() => onToggleEnabled(!enabled)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                enabled
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-border bg-background text-muted-foreground hover:bg-muted'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              {enabled ? 'Passerelle active' : 'Passerelle coupée'}
            </button>
          )}
          {onCheckBalances && (
            <button
              type="button"
              onClick={onCheckBalances}
              disabled={checking}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-bold hover:bg-muted disabled:opacity-50"
            >
              {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />}
              {checkLabel}
            </button>
          )}
          <button
            type={saveType}
            onClick={saveType === 'button' ? onSave : undefined}
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Barre de sous-onglets segmentés à l’intérieur d’une page agrégateur. */
export function GatewaySubTabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: Array<{ id: T; label: string; badge?: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div
      role="tablist"
      className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/40 p-1"
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              active
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span>{item.label}</span>
            {item.badge && (
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Champ d'URL webhook/callback en lecture seule avec bouton Copier et feedback visuel. */
export function CallbackCopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  function copy() {
    void navigator.clipboard?.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-1">
      <label className="block text-xs font-semibold text-foreground">{label}</label>
      <div className="flex gap-1.5">
        <input
          readOnly
          value={value}
          className="h-9 w-full rounded-lg border border-border bg-muted/40 px-2.5 font-mono text-[11px] text-foreground"
        />
        <button
          type="button"
          onClick={copy}
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold hover:bg-muted"
          title="Copier l'URL"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
}
