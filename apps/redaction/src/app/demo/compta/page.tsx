import { redirect } from 'next/navigation';

/**
 * Démo comptable : page statique autonome (`public/demo/compta.html`).
 * Elle ne dépend ni du serveur de dev, ni de la base, ni des bundles client,
 * ce qui la rend utilisable immédiatement (y compris en `file://`).
 */
export default function DemoComptaPage() {
  redirect('/demo/compta.html');
}
