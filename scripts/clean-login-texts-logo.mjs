import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/redaction-login-form.tsx';
let text = fs.readFileSync(file, 'utf8');
// Logo visible sur fond coloré : variante couleur dans un écusson blanc, sans textes marketing.
text = text.replace(`          <div className="mb-7 flex flex-col items-center text-center">
            <SiteLogo variant="mono" className="h-16 w-auto sm:h-[4.5rem]" priority />
            <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.3em] text-white/70">Rédaction</p>
            <h1 className="font-display mt-3 text-[1.8rem] font-bold leading-tight tracking-tight text-white sm:text-[2rem]">
              Connexion à la rédaction
            </h1>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-white/75">
              Rédigez, planifiez et publiez l’actualité de {siteConfig.name}.
            </p>
          </div>`, `          <div className="mb-7 flex flex-col items-center text-center">
            <div className="rounded-2xl bg-white p-3 shadow-lg shadow-black/20">
              <SiteLogo variant="color" className="h-16 w-auto sm:h-[4.5rem]" priority />
            </div>
            <h1 className="sr-only">Connexion à l’espace rédaction</h1>
          </div>`);
// Supprimer les titres et sous-titres de la carte.
text = text.replace(`          <div className="rounded-3xl border border-white/15 bg-card p-6 shadow-[0_36px_80px_-40px_rgba(3,7,18,0.9)] sm:p-8">
            <h2 className="font-display text-xl font-bold tracking-tight text-foreground">Connexion</h2>
            <p className="mt-1 text-sm text-muted-foreground">Accédez à votre espace de publication.</p>
`, `          <div className="rounded-3xl border border-white/15 bg-card p-6 shadow-[0_36px_80px_-40px_rgba(3,7,18,0.9)] sm:p-8">
`);
// Supprimer « Connexion sécurisée » du pied de page.
text = text.replace(`            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              Connexion sécurisée
            </span>
`, '');
// Nettoyer l'icône devenue inutile.
text = text.replace('  ShieldCheck,\n', '');
fs.writeFileSync(file, text, 'utf8');
console.log(['Rédaction', 'Connexion à la rédaction', 'Rédigez, planifiez', '>Connexion<', 'Accédez à votre espace', 'Connexion sécurisée'].map((needle) => needle + ':' + text.includes(needle)).join(' '));
