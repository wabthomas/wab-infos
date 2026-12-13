'use client';

export function PaymentToggleCard({
  checked,
  onChange,
  title,
  subtitle,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  title: string;
  subtitle: string;
  disabled?: boolean;
}) {
  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
        checked ? 'border-emerald-500/40 bg-emerald-500/[0.05]' : 'border-border bg-background'
      }`}
    >
      <div className="min-w-0">
        <p className="text-xs font-bold text-foreground">{title}</p>
        <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{subtitle}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50 ${
          checked ? 'bg-emerald-600' : 'bg-muted-foreground/30'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function EnvironmentModeControl({
  mode,
  onChange,
  sandboxHint,
  liveHint,
}: {
  mode: 'sandbox' | 'live';
  onChange: (next: 'sandbox' | 'live') => void;
  sandboxHint?: string;
  liveHint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-background p-3.5 space-y-2">
      <p className="text-xs font-bold text-foreground">Environnement API</p>
      <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1">
        <button
          type="button"
          onClick={() => onChange('sandbox')}
          className={`rounded-md px-2.5 py-1.5 text-xs font-bold transition ${
            mode === 'sandbox'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Sandbox
        </button>
        <button
          type="button"
          onClick={() => onChange('live')}
          className={`rounded-md px-2.5 py-1.5 text-xs font-bold transition ${
            mode === 'live'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Live (Prod)
        </button>
      </div>
      {(sandboxHint || liveHint) && (
        <p className="text-[10px] text-muted-foreground">
          {mode === 'live' ? liveHint : sandboxHint}
        </p>
      )}
    </div>
  );
}
