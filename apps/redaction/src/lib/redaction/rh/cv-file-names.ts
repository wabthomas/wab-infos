/**
 * Module CV — noms de fichiers d'export, partagés par l'aperçu et la route d'export serveur.
 * Document validé : CV-Prénom-Nom(.pdf|.png) ; document libre : préfixe « libre- », filigrané.
 */
export function cvFileNameBase(model: {
  identity: { firstName: string; lastName: string };
  kind: 'administratif' | 'libre';
}): string {
  const name = `${model.identity.firstName} ${model.identity.lastName}`.trim().replace(/\s+/g, '-');
  return model.kind === 'libre' ? `libre-${name || 'cv'}` : `CV-${name || 'cv'}`;
}

/** Modèle d'entrée unique des rendus Canvas et PDF (aperçu écran, PNG, PDF vectoriel). */
export type { CvRenderModel } from './cv-layout';