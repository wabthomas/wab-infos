'use client';

import { fetchRedaction } from '@/lib/redaction/public-path';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LogOut } from 'lucide-react';

/** Déconnexion en ligne « Mon compte » : pastille rouge, libellé rouge, état occupé. */
export function ProfileLogoutButton() {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function logout() {
    setLoggingOut(true);
    try {
      await fetchRedaction('/api/redaction/auth/logout', { method: 'POST' });
    } finally {
      try { localStorage.removeItem('redaction-offline-owner'); } catch { /* stockage indisponible */ }
      router.replace('/login');
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      onClick={() => void logout()}
      disabled={loggingOut}
      className="flex w-full items-center gap-4 rounded-3xl border border-border bg-card px-4 py-3.5 text-left shadow-sm transition-colors hover:bg-red-600/5 disabled:opacity-60"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400">
        <LogOut className="h-5 w-5" />
      </span>
      <span className="flex-1 text-[15px] font-semibold text-red-600 dark:text-red-400">
        {loggingOut ? 'Déconnexion…' : 'Se déconnecter'}
      </span>
    </button>
  );
}