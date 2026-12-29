'use client';

import { useState } from 'react';
import { Bell, CheckCircle2, Loader2 } from 'lucide-react';
import { useToast } from '@/components/ui/toast';
import { emploiClient, EmploiApiError } from '@/lib/emploi/client';

export function JobAlertBox({
  defaultKeywords = '',
  defaultCity = '',
}: {
  defaultKeywords?: string;
  defaultCity?: string;
}) {
  const { success, error } = useToast();
  const [email, setEmail] = useState('');
  const [keywords, setKeywords] = useState(defaultKeywords);
  const [city, setCity] = useState(defaultCity);
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!email.trim() || !email.includes('@')) {
      error('Adresse e-mail invalide', 'Indiquez une adresse e-mail valide.');
      return;
    }
    if (!consent) {
      error('Consentement requis', "Merci d'accepter de recevoir les alertes emploi.");
      return;
    }
    setSaving(true);
    try {
      await emploiClient.createJobAlert({
        email: email.trim(),
        keywords: keywords
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        city: city.trim() || undefined,
        frequency: 'DAILY',
        channels: ['EMAIL'],
        consent: true,
      });
      setDone(true);
      success('Alerte activée', 'Vous recevrez les nouvelles offres par e-mail.');
    } catch (caught) {
      const msg =
        caught instanceof EmploiApiError
          ? caught.message
          : "Impossible de créer l'alerte pour le moment.";
      error('Erreur alerte emploi', msg);
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-sm text-emerald-900 dark:text-emerald-200">
        <p className="flex items-center gap-2 font-bold">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
          Alerte emploi activée
        </p>
        <p className="mt-1.5 leading-relaxed opacity-90">
          Nous vous enverrons les offres correspondant à « {keywords || 'toutes les offres'} »
          {city ? ` à ${city}` : ''}. Chaque e-mail contient un lien de désinscription.
        </p>
      </div>
    );
  }

  return (
    <div className="card-elevated rounded-2xl p-5">
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-sm font-bold text-foreground">
          <Bell className="h-4 w-4 text-primary" aria-hidden /> Créer une alerte emploi
        </p>
        <input
          type="text"
          value={keywords}
          onChange={(event) => setKeywords(event.target.value)}
          placeholder="Métier, mot-clé (ex. comptable)"
          aria-label="Mots-clés de l'alerte"
          className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <input
          type="text"
          value={city}
          onChange={(event) => setCity(event.target.value)}
          placeholder="Ville (ex. Kinshasa)"
          aria-label="Ville de l'alerte"
          className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="Votre adresse e-mail"
          aria-label="E-mail pour les alertes"
          className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <label className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-0.5 rounded border-border accent-primary"
          />
          <span>
            J’accepte de recevoir des alertes emploi par e-mail (désinscription possible à tout
            moment — loi RDC n° 23/010).
          </span>
        </label>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={saving}
          className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-60"
        >
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
          Recevoir les offres
        </button>
      </div>
    </div>
  );
}
