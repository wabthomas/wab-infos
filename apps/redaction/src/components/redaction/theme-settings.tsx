'use client';

import { WhatsAppAppearancePicker } from '@/components/redaction/app-theme-picker';

export function ThemeSettings({ canManageGlobalDefault = false }: { canManageGlobalDefault?: boolean }) {
  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-4">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">Apparence &amp; Thèmes</p>
        <p className="mt-1 text-sm text-muted-foreground">Personnalisez le mode et le thème visuel de l’application</p>
      </div>
      <WhatsAppAppearancePicker canManageGlobalDefault={canManageGlobalDefault} />
    </section>
  );
}
