'use client';

/**
 * Retour unique pour la flèche ← et le bouton retour du téléphone (révision 3, A bis).
 *
 * Les deux passent par l’historique du navigateur, si bien qu’ils donnent toujours le même résultat :
 * 1. un panneau ouvert ajoute une « couche » d’historique : le retour la consomme et ferme le panneau ;
 * 2. une couche « garde » (changements non enregistrés) demande confirmation avant de partir ;
 * 3. un écran ouvert sans écran précédent (notification, rechargement) reçoit sa page parente juste
 *    avant lui dans l’historique : le `goBack()` natif de l’APK et la flèche y aboutissent.
 *
 * L’entrée parente est volontairement inscrite sans l’état interne de Next (`_N`) : en y revenant,
 * le routeur recharge proprement la page parente au lieu de réafficher l’écran courant.
 */
import { useEffect, useRef } from 'react';
import { getRedactionBasePath } from '@/lib/redaction/public-path';

type Layer = { id: number; onBack: () => void; path: string };

const layers: Layer[] = [];
let nextId = 1;
let ignoredPops = 0;
let listening = false;
let seededDocument = false;
let seeded = false;
let inAppNavigations = 0;

function currentPath(): string { return window.location.pathname; }

function ensureListener() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('popstate', () => {
    if (ignoredPops > 0) { ignoredPops -= 1; return; }
    const top = layers.pop();
    if (top) top.onBack();
  });
}

/** Ajoute une couche d’historique (même URL) ; le prochain retour appellera `onBack`. */
export function pushBackLayer(onBack: () => void): number {
  ensureListener();
  const id = nextId++;
  const state = (window.history.state ?? {}) as Record<string, unknown>;
  // L’état Next (__NA) est conservé : revenir sur l’entrée précédente réaffiche la même page.
  window.history.pushState({ ...state, __wabLayer: id }, '', window.location.href);
  layers.push({ id, onBack, path: currentPath() });
  return id;
}

/** Fermeture par l’interface (croix, enregistrement) : retire la couche sans changer d’écran. */
export function releaseBackLayer(id: number) {
  const index = layers.findIndex((layer) => layer.id === id);
  if (index < 0) return;
  const [layer] = layers.splice(index, 1);
  // On ne recule que si la couche est encore au sommet et qu’aucune navigation n’a eu lieu.
  if (index === layers.length && layer.path === currentPath() && (window.history.state as { __wabLayer?: number } | null)?.__wabLayer === id) {
    ignoredPops += 1;
    window.history.back();
  }
}

/** Couche liée à l’ouverture d’un panneau : le retour du téléphone ou la flèche le ferment. */
export function useBackLayer(open: boolean, onBack: () => void) {
  const handler = useRef(onBack);
  handler.current = onBack;
  useEffect(() => {
    if (!open) return;
    let id = pushBackLayer(() => { id = 0; handler.current(); });
    return () => { if (id) releaseBackLayer(id); };
  }, [open]);
}

/**
 * Garde « changements non enregistrés » : au retour, demande confirmation. Si l’utilisateur reste,
 * la garde est réinstallée ; s’il part, le retour continue vers l’écran précédent.
 */
export function useUnsavedChangesGuard(dirty: boolean, message = 'Quitter sans enregistrer vos modifications ?') {
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (!dirty) return;
    let id = 0;
    const install = () => {
      id = pushBackLayer(() => {
        id = 0;
        if (!dirtyRef.current) { window.history.back(); return; }
        if (window.confirm(message)) { dirtyRef.current = false; window.history.back(); }
        else install();
      });
    };
    install();
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', beforeUnload);
    return () => { window.removeEventListener('beforeunload', beforeUnload); if (id) releaseBackLayer(id); };
  }, [dirty, message]);
}

/** À appeler à chaque changement d’écran dans l’application (après le premier affichage). */
export function noteInAppNavigation() { inAppNavigations += 1; }

/**
 * Premier affichage d’un écran RH sans écran précédent dans l’application : insère la page parente
 * dans l’historique, juste avant l’écran courant. Une seule fois par chargement de document.
 */
export function seedParentHistory(parent: string | null) {
  if (seededDocument || typeof window === 'undefined') return;
  seededDocument = true;
  if (!parent) return;
  const attempt = (retry: boolean) => {
    const state = window.history.state as Record<string, unknown> | null;
    // Attendre que Next ait inscrit son propre état sur l’entrée courante.
    if (!state?.__NA) { if (retry) window.setTimeout(() => attempt(false), 300); return; }
    if (inAppNavigations > 0 || state.__wabSeeded) return;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.history.replaceState({ _N: true, __wabParent: true }, '', `${getRedactionBasePath()}${parent}`);
    window.history.pushState({ ...state, __wabSeeded: true }, '', current);
    seeded = true;
  };
  window.setTimeout(() => attempt(true), 0);
}

/** Flèche ← : même chemin que le bouton retour du téléphone (historique), sinon page parente. */
export function goBackRh(parent: string | null, push: (href: string) => void) {
  if (layers.length || seeded || inAppNavigations > 0 || window.history.length > 1) { window.history.back(); return; }
  if (parent) push(parent);
}

declare global {
  interface Window { __wabHandleBack?: () => boolean }
}

/**
 * Point d’entrée pour l’APK (niveau 2) : `MainActivity` pourra appeler `window.__wabHandleBack()`
 * avant son propre `goBack()`. Renvoie false sur l’accueil d’un espace (l’application peut se fermer).
 */
export function installNativeBackHandler(getParent: () => string | null, push: (href: string) => void) {
  window.__wabHandleBack = () => {
    const parent = getParent();
    if (!layers.length && !parent) return false;
    goBackRh(parent, push);
    return true;
  };
  return () => { delete window.__wabHandleBack; };
}
