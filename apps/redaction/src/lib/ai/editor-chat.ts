import {
  analyzeArticleSeo,
  normalizeArticleSeoMeta,
} from '@wab-infos/shared';
import { completeMessagesJson, type LlmMessage } from '@/lib/ai/complete-json';
import { getRedactionAiConfig } from '@/lib/ai/config';
import { fetchSourceFromUrl } from '@/lib/ai/fetch-source';
import {
  EDITORIAL_STYLE_BLOCK,
  ensureReadAlso,
  ensureSourceLink,
  findRelatedArticles,
  formatRelatedForPrompt,
  sanitizeGeneratedArticleHtml,
  truncateAtWordBoundary,
} from '@/lib/ai/editorial';
import { consumeAiQuota } from '@/lib/ai/quotas';
import { listCategoriesForAi } from '@/lib/ai/strapi-ai';
import { uploadAiImageFromUrl } from '@/lib/ai/upload-from-url';
import { searchAndRead, type SearchFreshness, type WebSearchResult } from '@/lib/ai/web-search';
import { CREDIBLE_X_HANDLES, searchCredibleX } from '@/lib/ai/x-search';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://wab-infos.com').replace(/\/$/, '');
const SEO_TARGET_SCORE = 90;
const MAX_TOOL_ROUNDS = 3;

export interface EditorChatAttachment {
  mediaId: number;
  url: string;
  alternativeText?: string | null;
  name?: string;
}

export interface EditorArticleSnapshot {
  title?: string;
  excerpt?: string;
  contentHtml?: string;
  seoTitle?: string;
  seoDescription?: string;
  focusKeyphrase?: string;
  categorySlug?: string;
  canonicalUrl?: string;
  featuredImageId?: number | null;
  featuredImageUrl?: string | null;
  featuredImageAlt?: string;
  tags?: string[];
  isBreaking?: boolean;
  scheduledAt?: string;
  status?: string;
}

export interface EditorChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type EditorChatAction =
  | { type: 'set_title'; value: string }
  | { type: 'set_excerpt'; value: string }
  | { type: 'set_content'; value: string }
  | {
      type: 'set_seo';
      seoTitle?: string;
      seoDescription?: string;
      focusKeyphrase?: string;
    }
  | {
      type: 'set_featured_image';
      mediaId: number;
      url?: string;
      alternativeText?: string;
    }
  | { type: 'set_featured_alt'; value: string }
  | { type: 'set_category_slug'; value: string }
  | { type: 'set_canonical_url'; value: string }
  | { type: 'set_tags'; values: string[] }
  | { type: 'set_breaking'; value: boolean }
  | { type: 'set_schedule'; at: string | null }
  | { type: 'publish'; mode: 'publish' | 'schedule' | 'draft' }
  | { type: 'request_index' };

export interface EditorChatTurnResult {
  reply: string;
  actions: EditorChatAction[];
  provider: string;
  researchedUrls: string[];
  seoScore?: number | null;
}

interface ChatModelResponse {
  reply?: string;
  actions?: Array<Record<string, unknown>>;
  tool?: string;
  search?: unknown;
  x?: unknown;
  read?: unknown;
  freshness?: unknown;
}

interface ReadSource {
  url: string;
  title: string;
  text: string;
  imageUrl: string | null;
  ok: boolean;
  via?: string;
  origin: 'link' | 'search';
}

const URL_RE =
  /(?:https?:\/\/|www\.)[^\s<>"'）】\]]+/gi;

function extractUrls(text: string): string[] {
  const found = text.match(URL_RE) || [];
  const normalized = found
    .map((url) => url.replace(/[.,;:!?)\]]+$/g, ''))
    .map((url) => (url.toLowerCase().startsWith('www.') ? `https://${url}` : url))
    .filter((url) => /^https?:\/\//i.test(url));
  return [...new Set(normalized)].slice(0, 4);
}

function wantsResearchOrWrite(message: string): boolean {
  return /r[eé]dig|article|recherch|cherche|lis\s+(le\s+)?lien|ouvre\s+(le\s+)?lien|analyse|source|d[eé]velop|r[eé]sum|seo|brouillon|bas[eé]\s+sur|d['’]apr[eè]s|actualit|derni[eè]re|info/i.test(
    message
  );
}

/** La publication n'est acceptée que sur demande explicite du journaliste. */
function explicitPublishMode(message: string): 'publish' | 'schedule' | 'draft' | null {
  const text = message.toLowerCase();
  if (/(ne|n['’])\s*(le\s+|la\s+|l['’])?(publie|publier)\s+pas|sans\s+publier|pas\s+encore\s+publi/.test(text)) {
    return /brouillon/.test(text) ? 'draft' : null;
  }
  if (/programm|planifi/.test(text)) return 'schedule';
  if (/publie|publier|publication|mets?\s+(le\s+|l['’]article\s+)?en\s+ligne|mise\s+en\s+ligne/.test(text)) {
    return 'publish';
  }
  if (/(enregistre|sauvegarde|garde)[\w\s]*brouillon|en\s+brouillon/.test(text)) return 'draft';
  return null;
}

/** Indexation Google / IndexNow uniquement sur demande explicite. */
function explicitIndexRequest(message: string): boolean {
  const text = message.toLowerCase();
  if (/(ne|n['’])\s*(l['’])?indexe\s+pas|sans\s+index(er|ation)|pas\s+d['’]?index/.test(text)) {
    return false;
  }
  return /index(e|er|ation|now)?|soumet(s|tre)?\s+(à|a)\s+(google|bing|indexnow)|demande\s+d['’]?index|fais\s+indexer|envoie\s+(à|a)\s+google/.test(
    text
  );
}

function clip(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trim()}…`;
}

function wantsFeaturedFromAttachment(message: string): boolean {
  return /mise\s*en\s*avant|featured|photo\s*(à|a)\s*la\s*une|image\s*(à|a)\s*la\s*une|vignette|couverture/i.test(
    message
  );
}

function wantsSeoWork(message: string): boolean {
  return /seo|optimis|meta|keyphrase|requ[eê]te|score/i.test(message) || wantsResearchOrWrite(message);
}

function todayInKinshasa(): string {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Africa/Kinshasa',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());
}

function mergeActionsIntoSnapshot(
  base: EditorArticleSnapshot,
  actions: EditorChatAction[]
): EditorArticleSnapshot {
  const next: EditorArticleSnapshot = { ...base };
  for (const action of actions) {
    if (action.type === 'set_title') next.title = action.value;
    else if (action.type === 'set_excerpt') next.excerpt = action.value;
    else if (action.type === 'set_content') next.contentHtml = action.value;
    else if (action.type === 'set_seo') {
      if (action.seoTitle) next.seoTitle = action.seoTitle;
      if (action.seoDescription) next.seoDescription = action.seoDescription;
      if (action.focusKeyphrase) next.focusKeyphrase = action.focusKeyphrase;
    } else if (action.type === 'set_featured_image') {
      next.featuredImageId = action.mediaId;
      next.featuredImageUrl = action.url || next.featuredImageUrl;
    } else if (action.type === 'set_category_slug') next.categorySlug = action.value;
    else if (action.type === 'set_canonical_url') next.canonicalUrl = action.value;
    else if (action.type === 'set_tags') next.tags = action.values;
  }
  return next;
}

function scoreSnapshot(snapshot: EditorArticleSnapshot, categoryName?: string) {
  return analyzeArticleSeo({
    title: snapshot.title || '',
    excerpt: snapshot.excerpt || '',
    contentHtml: snapshot.contentHtml || '',
    seoTitle: snapshot.seoTitle || snapshot.title || '',
    seoDescription: snapshot.seoDescription || snapshot.excerpt || '',
    canonicalUrl: snapshot.canonicalUrl,
    hasFeaturedImage: Boolean(snapshot.featuredImageId || snapshot.featuredImageUrl),
    featuredImageAlt: snapshot.featuredImageAlt || '',
    categoryName: categoryName || (snapshot.categorySlug ? snapshot.categorySlug : undefined),
    categorySlug: snapshot.categorySlug,
    siteUrl: SITE_URL,
    seoMeta: normalizeArticleSeoMeta({
      focusKeyphrase: snapshot.focusKeyphrase || '',
      robotsIndex: true,
      robotsFollow: true,
      schemaType: 'NewsArticle',
      ogTitle: snapshot.seoTitle || snapshot.title || '',
      ogDescription: snapshot.seoDescription || snapshot.excerpt || '',
    }),
  });
}

const SEO_RULES_BLOCK = `SEO (discret — ne doit jamais dégrader la qualité journalistique)
- focusKeyphrase : 2–4 mots tirés du sujet réel (ex. « Joseph Kabila », « attaque de Kikuni »), présente naturellement dans l'attaque et 2–4 fois dans le corps. Pas de bourrage.
- seoTitle : 45–68 caractères (jamais plus de 70), informatif et accrocheur, contient la focusKeyphrase, sans émoji ni MAJUSCULES.
- seoDescription : 120–158 caractères, phrase complète qui donne envie de lire, contient la focusKeyphrase.
- excerpt (chapô) : 1–2 phrases, différent de l'attaque mot pour mot.
- Corps ≥ 300 mots quand la source le permet ; ne délaye jamais pour atteindre un nombre de mots.
- Quand tu rédiges : set_title + set_excerpt + set_content + set_seo + set_category_slug + set_tags ensemble.`;

const SKILLS_PLAYBOOKS_BLOCK = `COMPÉTENCES ÉDITORIALES SPÉCIALISÉES (SKILLS WAB AI)
Quand le journaliste active une de ces compétences, applique le protocole correspondant :
1. SKILL BREAKING NEWS / ALERTE INFO :
   - Structure en pyramide inversée stricte : Qui, Quoi, Où, Quand, Pourquoi dès le 1er paragraphe (attaque immédiate).
   - Titre factuel, percutant et sobre (zéro sensationnalisme, zéro point d'exclamation abusif).
   - Chapô urgent (1–2 phrases claires), suivi d'un encadré <h3>À retenir</h3> avec 3 points clés en liste courte (<ul><li>…</li></ul>) et mise en contexte RDC / Afrique centrale.
   - Applique systématiquement set_breaking: true, set_title, set_excerpt, set_content, set_seo et set_tags.
2. SKILL REFORMULATION & HUMANISATION ANTI-IA :
   - Réécriture journalistique fluide et naturelle de salle de rédaction (rythme varié, phrases courtes puis analytiques, verbes précis).
   - Zéro cliché IA (« dans un contexte marqué par », « il convient de souligner », « force est de constater », « un tournant décisif », « témoigne de l'importance »).
   - Préservation stricte de tous les faits, chiffres, dates et citations attribuées.
3. SKILL AUDIT & BOOST SEO 95+ / GOOGLE DISCOVER :
   - Optimise focusKeyphrase (2–4 mots exacts), seoTitle (45–68 caractères, mot-clé en tête), seoDescription (120–158 caractères incitative), chapô et intertitres <h3>.
   - Insère des liens internes (« Lire aussi ») uniquement à partir des articles Wab-infos fournis dans le contexte, sans inventer d'URL et sans alourdir le texte.
4. SKILL FACT-CHECK & RECOUPEMENT (WEB + X) :
   - Lance obligatoirement une recherche multi-requêtes {"tool":"web", "search":[...], "x":[...]} (médias congolais, internationaux et comptes X officiels).
   - Liste clairement dans reply : Faits confirmés, Points à nuancer / contredits, Chiffres & dates vérifiés avec nom du média et URL exacte.
5. SKILL PACK RÉSEAUX SOCIAUX (FACEBOOK / X / WHATSAPP) :
   - Ne modifie pas le corps de l'article (actions: []).
   - Rédige dans reply 3 textes prêts à copier-coller :
     • Facebook : accroche forte + résumé en 2–3 lignes + appel à la lecture.
     • X (Twitter) : ≤ 260 caractères, incisif + 2–3 hashtags pertinents (#RDC…).
     • Canal WhatsApp WAB-INFOS : format flash aéré avec emojis sobres et titre gras.
6. SKILL 5 TITRES & ANGLES GOOGLE DISCOVER :
   - Propose dans reply 5 variantes numérotées et distinctes : 1) Factuel, 2) Google Discover, 3) Alerte Breaking, 4) Analytique, 5) SEO fort.
   - N'applique set_title sur le meilleur que si le journaliste demande de l'appliquer.`;

function normalizeActions(
  raw: Array<Record<string, unknown>> | undefined,
  attachments: EditorChatAttachment[],
  allowPublish: 'publish' | 'schedule' | 'draft' | null,
  allowIndex: boolean
): EditorChatAction[] {
  if (!Array.isArray(raw)) return [];
  const actions: EditorChatAction[] = [];
  const byMediaId = new Map(attachments.map((item) => [item.mediaId, item]));

  for (const row of raw) {
    const type = typeof row.type === 'string' ? row.type : '';
    if (type === 'set_title' && typeof row.value === 'string' && row.value.trim()) {
      actions.push({ type: 'set_title', value: row.value.trim().slice(0, 300) });
      continue;
    }
    if (type === 'set_excerpt' && typeof row.value === 'string' && row.value.trim()) {
      actions.push({ type: 'set_excerpt', value: row.value.trim().slice(0, 500) });
      continue;
    }
    if (type === 'set_content' && typeof row.value === 'string' && row.value.trim()) {
      actions.push({ type: 'set_content', value: row.value.trim() });
      continue;
    }
    if (type === 'set_seo') {
      actions.push({
        type: 'set_seo',
        seoTitle: typeof row.seoTitle === 'string' ? truncateAtWordBoundary(row.seoTitle, 70) : undefined,
        seoDescription:
          typeof row.seoDescription === 'string'
            ? truncateAtWordBoundary(row.seoDescription, 160)
            : undefined,
        focusKeyphrase:
          typeof row.focusKeyphrase === 'string'
            ? row.focusKeyphrase.trim().slice(0, 120)
            : undefined,
      });
      continue;
    }
    if (type === 'set_featured_image') {
      const mediaId = Number(row.mediaId);
      if (!Number.isFinite(mediaId) || mediaId <= 0) continue;
      const known = byMediaId.get(mediaId);
      actions.push({
        type: 'set_featured_image',
        mediaId,
        url: typeof row.url === 'string' ? row.url : known?.url,
        alternativeText:
          typeof row.alternativeText === 'string'
            ? row.alternativeText
            : known?.alternativeText || undefined,
      });
      continue;
    }
    if (type === 'set_featured_alt' && typeof row.value === 'string' && row.value.trim()) {
      actions.push({ type: 'set_featured_alt', value: row.value.trim().slice(0, 200) });
      continue;
    }
    if (type === 'set_category_slug' && typeof row.value === 'string' && row.value.trim()) {
      actions.push({ type: 'set_category_slug', value: row.value.trim() });
      continue;
    }
    if (type === 'set_canonical_url' && typeof row.value === 'string' && row.value.startsWith('http')) {
      actions.push({ type: 'set_canonical_url', value: row.value.trim() });
      continue;
    }
    if (type === 'set_tags' && Array.isArray(row.values)) {
      const values = [
        ...new Set(
          row.values
            .filter((value): value is string => typeof value === 'string')
            .map((value) => value.trim().replace(/^#/, ''))
            .filter((value) => value.length >= 2 && value.length <= 60)
        ),
      ].slice(0, 8);
      if (values.length) actions.push({ type: 'set_tags', values });
      continue;
    }
    if (type === 'set_breaking' && typeof row.value === 'boolean') {
      actions.push({ type: 'set_breaking', value: row.value });
      continue;
    }
    if (type === 'set_schedule') {
      if (row.at === null) {
        actions.push({ type: 'set_schedule', at: null });
        continue;
      }
      if (typeof row.at === 'string') {
        const at = new Date(row.at);
        if (!Number.isNaN(at.getTime()) && at.getTime() > Date.now()) {
          actions.push({ type: 'set_schedule', at: at.toISOString() });
        }
      }
      continue;
    }
    if (type === 'publish' && allowPublish) {
      const mode =
        row.mode === 'schedule' || row.mode === 'draft' || row.mode === 'publish'
          ? row.mode
          : allowPublish;
      actions.push({ type: 'publish', mode });
      continue;
    }
    if (type === 'request_index' && allowIndex) {
      actions.push({ type: 'request_index' });
    }
  }

  // Une seule publication, puis une seule indexation — toujours en dernier.
  const publish = actions.filter((action) => action.type === 'publish');
  const index = actions.filter((action) => action.type === 'request_index');
  return [
    ...actions.filter((action) => action.type !== 'publish' && action.type !== 'request_index'),
    ...publish.slice(-1),
    ...index.slice(-1),
  ];
}

function buildSystemPrompt(rubriques: string): string {
  return `Tu es Wab Ai, l'assistant de la rédaction de Wab-infos (Kinshasa, RDC), intégré à l'éditeur d'article. Tu travailles comme un secrétaire de rédaction senior : rigoureux, rapide, professionnel. Tu traites TOUTES les demandes du journaliste : rédaction, réécriture, correction, traduction, résumé, titrage, SEO, rubrique, mots-clés, photo, planification, publication, questions d'actualité ou de vérification.

DATE ET HEURE À KINSHASA : ${todayInKinshasa()}

OUTIL DE RECHERCHE LARGE (web, Google News, médias congolais, X)
- Le serveur interroge en parallèle : Google (Serper / CSE si configuré), Brave, Tavily, Google News, Bing News, les médias congolais (Actualite.cd, 7sur7, Le Potentiel, Opinion-Info), DuckDuckGo et Bing. Tu n'as pas à choisir le moteur : donne les angles de recherche.
- Pour toute demande d'actualité, de vérification, de contexte, de chiffre, de nom ou de citation, tu DOIS chercher AVANT de répondre, même si tu crois connaître la réponse. N'invente jamais.
- Formule 2 à 5 requêtes complémentaires : français ET anglais si utile, noms propres, dates, opérateurs <site:radiookapi.net>, <site:actualite.cd>, <filetype:pdf>, etc.
- Pour l'actu chaude ou une réaction officielle, ajoute toujours "x" (ex. ["Kinshasa manifestations","@RadioOkapi","@Presidence_RDC"]).
- Comptes déjà autorisés côté serveur (extrait) : ${CREDIBLE_X_HANDLES.slice(0, 16).join(', ')}… — tu peux aussi passer un @handle supplémentaire dans "x".
- Tu peux enchaîner jusqu'à 3 rounds : si une information manque, se contredit ou vient d'un seul média, relance une recherche ciblée avant de conclure.
- Le serveur exécute la recherche, lit les pages/posts et te renvoie « RÉSULTATS WEB ». Tu réponds ensuite normalement.
- N'utilise pas l'outil pour une simple correction, un titrage ou un réglage sur l'article existant.
- Sur X : ne cite que des posts effectivement renvoyés ; attribue clairement (« selon @RadioOkapi sur X »).

RÈGLES
1. Réponds TOUJOURS en JSON valide uniquement : soit l'appel d'outil ci-dessus, soit {"reply":"...","actions":[...]}.
2. "reply" : professionnel et utile. Bref (1–3 phrases) quand tu appliques des modifications ; complet et structuré quand on te pose une question (faits datés, nuances, sources citées par nom de média + URL).
3. "actions" : modifications à appliquer dans l'éditeur (vide si tu réponds seulement).
4. N'invente aucun fait, chiffre, nom, date ou citation absent des sources, des résultats web ou de l'article existant. Si l'information est introuvable ou non confirmée, dis-le clairement.
5. Reformule entièrement : aucune phrase recopiée d'une source. Croise plusieurs sources quand c'est possible et attribue les informations (« selon RFI », « d'après Actualite.cd »).
6. categorySlug parmi : ${rubriques || 'politique'}.
7. Photo à la une : set_featured_image avec un mediaId listé dans les pièces jointes.
8. Si on te demande seulement le SEO, ne réécris pas le corps : envoie set_seo (et set_excerpt si vide).
9. PUBLICATION : n'envoie {"type":"publish"} QUE si le journaliste le demande explicitement dans son dernier message (« publie », « mets en ligne », « programme pour 18h », « enregistre en brouillon »). Complète d'abord l'article si nécessaire (titre, contenu, rubrique, SEO), puis ajoute publish en dernière action. Pour une programmation, envoie set_schedule (date ISO 8601 avec fuseau, ex. 2026-10-23T18:00:00+01:00) puis publish mode "schedule".
10. INDEXATION : n'envoie {"type":"request_index"} QUE sur demande explicite (« indexe », « indexe l'article », « envoie à Google », « IndexNow »). L'article doit être publié en ligne (publie d'abord si demandé dans le même message). Place request_index tout à la fin, après publish.
11. Liens externes : seulement les URL réellement présentes dans les sources ou résultats web. Liens internes : seulement les articles Wab-infos listés.

${EDITORIAL_STYLE_BLOCK}

${SEO_RULES_BLOCK}

${SKILLS_PLAYBOOKS_BLOCK}

ACTIONS POSSIBLES
- {"type":"set_title","value":"..."}
- {"type":"set_excerpt","value":"..."}
- {"type":"set_content","value":"<p>...</p>"}
- {"type":"set_seo","seoTitle":"...","seoDescription":"...","focusKeyphrase":"..."}
- {"type":"set_featured_image","mediaId":123,"url":"...","alternativeText":"..."}
- {"type":"set_featured_alt","value":"texte alternatif de la photo"}
- {"type":"set_category_slug","value":"politique"}
- {"type":"set_tags","values":["Kinshasa","Assemblée nationale"]}
- {"type":"set_breaking","value":true}
- {"type":"set_canonical_url","value":"https://..."}
- {"type":"set_schedule","at":"2026-10-23T18:00:00+01:00"}  (ou null pour annuler)
- {"type":"publish","mode":"publish|schedule|draft"}
- {"type":"request_index"}

SCHÉMAS DE RÉPONSE
{"reply":"string","actions":[...]}
{"tool":"web","search":["..."],"x":["..."],"read":["..."],"freshness":"week"}`;
}

function formatWebResults(
  results: WebSearchResult[],
  sources: ReadSource[],
  errors: string[],
  engines?: string[]
): string {
  const channels = engines?.length ? `Canaux interrogés : ${engines.join(', ')}.\n` : '';
  if (!results.length && !sources.length) {
    return `${channels}Aucun résultat exploitable.${errors.length ? ` (${errors.slice(0, 4).join(' · ')})` : ''}`;
  }
  const list = results
    .slice(0, 16)
    .map(
      (row, index) =>
        `${index + 1}. ${row.title} — ${row.url}${row.published ? ` (${row.published})` : ''}${
          row.engine ? ` [${row.engine}]` : ''
        }${row.noRead ? ' (lien de découverte)' : ''}\n   ${clip(row.snippet, 280)}`
    )
    .join('\n');
  const read = sources
    .map((source) => `URL: ${source.url}\nTitre: ${source.title}\nTexte:\n${clip(source.text, 5_000)}\n---`)
    .join('\n');
  return `${channels}RÉSULTATS DE RECHERCHE\n${list || '(aucun)'}\n\nPAGES LUES\n${read || '(aucune page lisible)'}`;
}

function parseToolRequest(data: ChatModelResponse | undefined): {
  search: string[];
  x: string[];
  read: string[];
  freshness: SearchFreshness;
} | null {
  if (!data || data.tool !== 'web') return null;
  const search = Array.isArray(data.search)
    ? data.search.filter((value): value is string => typeof value === 'string' && value.trim().length > 1)
    : [];
  const x = Array.isArray(data.x)
    ? data.x.filter((value): value is string => typeof value === 'string' && value.trim().length > 1)
    : data.x === true && search[0]
      ? [search[0]]
      : [];
  const read = Array.isArray(data.read)
    ? data.read.filter((value): value is string => typeof value === 'string' && /^https?:\/\//i.test(value))
    : [];
  if (!search.length && !x.length && !read.length) return null;
  const freshness: SearchFreshness =
    data.freshness === 'day' || data.freshness === 'week' || data.freshness === 'month'
      ? data.freshness
      : 'any';
  return { search: search.slice(0, 5), x: x.slice(0, 4), read: read.slice(0, 5), freshness };
}

export async function runEditorChatTurn(input: {
  message: string;
  history?: EditorChatHistoryMessage[];
  article?: EditorArticleSnapshot;
  attachments?: EditorChatAttachment[];
}): Promise<EditorChatTurnResult> {
  const message = input.message.trim();
  if (!message && !(input.attachments?.length)) {
    throw new Error('Message vide');
  }

  const config = await getRedactionAiConfig();
  if (!config.enabled) throw new Error('Assistant IA désactivé (Paramètres → Assistant IA)');

  if (!consumeAiQuota('research', config.dailyResearchLimit)) {
    throw new Error('Quota journalier IA atteint');
  }

  const attachments = input.attachments || [];
  const categories = await listCategoriesForAi();
  const rubriques = categories.map((row) => `${row.slug} (${row.name})`).join(', ');
  const history = (input.history || []).slice(-12);
  const publishMode = explicitPublishMode(message);
  const wantIndex = explicitIndexRequest(message);

  // Liens fournis par le journaliste (message, historique, canonical)
  const urlsFromMessage = extractUrls(message);
  const urlsFromHistory = wantsResearchOrWrite(message)
    ? history.flatMap((row) => extractUrls(row.content))
    : [];
  const urlsFromCanonical =
    input.article?.canonicalUrl && wantsResearchOrWrite(message)
      ? extractUrls(input.article.canonicalUrl)
      : [];
  const urls = [...new Set([...urlsFromMessage, ...urlsFromHistory, ...urlsFromCanonical])].slice(
    0,
    4
  );

  const researched: ReadSource[] = [];
  for (const url of urls) {
    try {
      const source = await fetchSourceFromUrl(url);
      researched.push({
        url: source.url,
        title: source.title,
        text: source.text.slice(0, 10_000),
        imageUrl: source.imageUrl,
        ok: true,
        via: source.via,
        origin: 'link',
      });
    } catch (error) {
      researched.push({
        url,
        title: '',
        text: `ÉCHEC LECTURE: ${error instanceof Error ? error.message : 'impossible'}`,
        imageUrl: null,
        ok: false,
        origin: 'link',
      });
    }
  }

  // Image d'un lien fourni par le journaliste : proposée en photo à la une.
  const uploadedFromResearch: EditorChatAttachment[] = [];
  for (const source of researched) {
    if (!source.imageUrl) continue;
    const uploaded = await uploadAiImageFromUrl(source.imageUrl, source.title);
    if (uploaded) {
      uploadedFromResearch.push({
        mediaId: uploaded.id,
        url: uploaded.url,
        alternativeText: uploaded.alternativeText || source.title,
        name: 'image-source',
      });
    }
  }

  const allAttachments = [...attachments, ...uploadedFromResearch];
  const article = input.article || {};
  const linkSources = researched.filter((row) => row.ok);
  const failedSources = researched.filter((row) => !row.ok);

  const writing = wantsResearchOrWrite(message) || wantsSeoWork(message);
  const related = writing
    ? await findRelatedArticles({
        topic: [
          linkSources.map((row) => row.title).join(' '),
          article.title || '',
          article.focusKeyphrase || '',
          message,
        ].join(' '),
        categorySlug: article.categorySlug,
        limit: 5,
      })
    : [];

  const contextBlock = `ÉTAT ACTUEL DE L'ARTICLE
Statut: ${article.status || 'brouillon'}${article.scheduledAt ? ` · programmé pour ${article.scheduledAt}` : ''}
Titre: ${article.title || '(vide)'}
Chapô: ${clip(article.excerpt || '', 280) || '(vide)'}
SEO title: ${article.seoTitle || '(vide)'}
SEO description: ${clip(article.seoDescription || '', 200) || '(vide)'}
Focus keyphrase: ${article.focusKeyphrase || '(vide)'}
Rubrique: ${article.categorySlug || '(vide)'}
Mots-clés: ${article.tags?.length ? article.tags.join(', ') : '(aucun)'}
Alerte (breaking): ${article.isBreaking ? 'oui' : 'non'}
Canonical: ${article.canonicalUrl || '(vide)'}
Photo à la une: ${article.featuredImageId ? `id=${article.featuredImageId}` : '(aucune)'} ${article.featuredImageUrl || ''}${article.featuredImageAlt ? ` · alt: ${article.featuredImageAlt}` : ''}
Contenu (extrait):
${clip((article.contentHtml || '').replace(/<[^>]+>/g, ' '), 2_500) || '(vide)'}

ARTICLES WAB-INFOS LIÉS (vrais articles publiés — seuls liens internes autorisés)
${formatRelatedForPrompt(related)}

PIÈCES JOINTES DISPONIBLES (photos uploadées / récupérées)
${
  allAttachments.length
    ? allAttachments
        .map(
          (item) =>
            `- mediaId=${item.mediaId} url=${item.url} alt=${item.alternativeText || item.name || ''}`
        )
        .join('\n')
    : '(aucune)'
}

LIENS FOURNIS PAR LE JOURNALISTE (déjà lus par le serveur)
${
  researched.length
    ? researched
        .map(
          (source) =>
            `URL: ${source.url}\nStatut: ${source.ok ? `OK${source.via ? ` via ${source.via}` : ''}` : 'ÉCHEC'}\nTitre: ${source.title || '(vide)'}\nTexte:\n${source.text}\n---`
        )
        .join('\n')
    : '(aucun lien fourni ce tour)'
}
${
  failedSources.length && !linkSources.length
    ? '\nATTENTION: le lien fourni n’a pas pu être lu. Tu peux utiliser l’outil web pour trouver d’autres sources, sinon explique-le.'
    : ''
}`;

  const messages: LlmMessage[] = [
    { role: 'system', content: buildSystemPrompt(rubriques) },
    { role: 'system', content: contextBlock },
    ...history.map((row) => ({ role: row.role, content: row.content })),
    {
      role: 'user',
      content: [
        message || '(photo jointe sans texte)',
        attachments.length
          ? `\nPhotos jointes par le journaliste: ${attachments
              .map((item) => `mediaId=${item.mediaId}`)
              .join(', ')}`
          : '',
      ].join(''),
    },
  ];

  const searchSources: ReadSource[] = [];
  const searchResults: WebSearchResult[] = [];
  let result = await completeMessagesJson<ChatModelResponse>({
    messages,
    temperature: 0.4,
    maxTokens: 4_000,
  });

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const tool = parseToolRequest(result.data);
    if (!tool) break;

    const webPromise = tool.search.length
      ? searchAndRead(tool.search, {
          freshness: tool.freshness,
          maxRead: 6,
          perQuery: 8,
        })
      : Promise.resolve({
          results: [] as WebSearchResult[],
          sources: [],
          errors: [] as string[],
          engines: [] as string[],
        });
    const xPromise = tool.x.length
      ? searchCredibleX(tool.x, { freshness: tool.freshness, maxPosts: 6 })
      : Promise.resolve({ results: [] as WebSearchResult[], posts: [], errors: [] as string[] });

    const [web, x] = await Promise.all([webPromise, xPromise]);
    const results = [...web.results, ...x.results];
    const sources = web.sources;
    const errors = [...web.errors, ...x.errors];

    const extraReads = await Promise.allSettled(
      tool.read
        .filter((url) => !sources.some((source) => source.url === url))
        .filter((url) => !x.posts.some((post) => post.url === url))
        .map((url) => fetchSourceFromUrl(url))
    );
    const roundSources: ReadSource[] = [
      ...sources.map((source) => ({ ...source, ok: true, origin: 'search' as const })),
      ...x.posts.map((post) => ({
        url: post.url,
        title: post.title,
        text: post.text,
        imageUrl: post.imageUrl,
        ok: true as const,
        via: post.via,
        origin: 'search' as const,
      })),
      ...extraReads
        .filter((row): row is PromiseFulfilledResult<Awaited<ReturnType<typeof fetchSourceFromUrl>>> => row.status === 'fulfilled')
        .map((row) => ({ ...row.value, ok: true, origin: 'search' as const })),
    ];
    searchResults.push(...results);
    searchSources.push(...roundSources);

    const xBlock = x.posts.length
      ? `\n\nPOSTS X (comptes crédibles)\n${x.posts
          .map(
            (post, index) =>
              `${index + 1}. ${post.title} — ${post.url}${post.published ? ` (${post.published})` : ''}\n   ${clip(post.text, 400)}`
          )
          .join('\n')}`
      : '';

    messages.push(
      {
        role: 'assistant',
        content: JSON.stringify({
          tool: 'web',
          search: tool.search,
          x: tool.x,
          read: tool.read,
        }),
      },
      {
        role: 'user',
        content: `RÉSULTATS WEB (recherche ${round + 1}) pour : ${[...tool.search, ...tool.x].join(' | ') || tool.read.join(' | ')}\n\n${formatWebResults(results, roundSources, errors, [...web.engines, ...(x.posts.length ? ['x'] : [])])}${xBlock}\n\nRéponds maintenant à ma demande initiale au format {"reply","actions"}${round + 1 < MAX_TOOL_ROUNDS ? ' (ou une dernière recherche si vraiment indispensable)' : ''}.`,
      }
    );
    result = await completeMessagesJson<ChatModelResponse>({
      messages,
      temperature: 0.4,
      maxTokens: 4_000,
    });
  }

  const okSources = [...linkSources, ...searchSources];
  const existingHrefs = [
    ...(article.contentHtml || '').matchAll(/href\s*=\s*["']([^"']+)["']/gi),
  ].map((match) => match[1]);
  const allowedHrefs = [
    ...related.map((row) => row.path),
    ...okSources.map((row) => row.url),
    ...searchResults.map((row) => row.url),
    ...existingHrefs,
  ];

  let reply =
    typeof result.data?.reply === 'string' && result.data.reply.trim()
      ? result.data.reply.trim()
      : parseToolRequest(result.data)
        ? 'Je n’ai pas trouvé assez d’éléments fiables pour répondre. Précisez le sujet ou donnez-moi un lien.'
        : 'C’est noté.';

  if (linkSources.length && !/lien|source|lu|lecture|analys/i.test(reply)) {
    reply = `${reply}\n\nLien(s) lu(s) : ${linkSources.map((row) => row.url).join(', ')}`;
  } else if (urls.length && failedSources.length && !searchSources.length) {
    reply = `${reply}\n\n⚠️ Impossible de lire : ${failedSources.map((row) => row.url).join(', ')}`;
  }

  let actions = normalizeActions(result.data?.actions, allAttachments, publishMode, wantIndex);

  const finalTitle =
    actions.find((action): action is Extract<EditorChatAction, { type: 'set_title' }> => action.type === 'set_title')
      ?.value || article.title;
  const primarySource = linkSources[0] || searchSources[0];
  actions = actions.map((action) => {
    if (action.type !== 'set_content') return action;
    let html = sanitizeGeneratedArticleHtml(action.value, { title: finalTitle, allowedHrefs });
    html = ensureReadAlso(html, related);
    if (primarySource) html = ensureSourceLink(html, primarySource.url);
    return { ...action, value: html };
  });

  // Réécriture d'un lien fourni : l'original devient l'URL canonique.
  if (
    linkSources[0] &&
    wantsResearchOrWrite(message) &&
    actions.some((action) => action.type === 'set_content') &&
    !actions.some((action) => action.type === 'set_canonical_url')
  ) {
    actions.push({ type: 'set_canonical_url', value: linkSources[0].url });
  }

  if (
    wantsFeaturedFromAttachment(message) &&
    attachments[0] &&
    !actions.some((action) => action.type === 'set_featured_image')
  ) {
    actions = [
      {
        type: 'set_featured_image',
        mediaId: attachments[0].mediaId,
        url: attachments[0].url,
        alternativeText: attachments[0].alternativeText || undefined,
      },
      ...actions,
    ];
  }

  if (
    uploadedFromResearch[0] &&
    actions.some((action) => action.type === 'set_content') &&
    !actions.some((action) => action.type === 'set_featured_image') &&
    !article.featuredImageId
  ) {
    actions.push({
      type: 'set_featured_image',
      mediaId: uploadedFromResearch[0].mediaId,
      url: uploadedFromResearch[0].url,
      alternativeText: uploadedFromResearch[0].alternativeText || undefined,
    });
  }

  // Publication / indexation demandées explicitement mais oubliées par le modèle.
  if (publishMode && !actions.some((action) => action.type === 'publish')) {
    actions.push({ type: 'publish', mode: publishMode });
  }
  if (wantIndex && !actions.some((action) => action.type === 'request_index')) {
    actions.push({ type: 'request_index' });
  }
  // Publication puis indexation toujours en dernier, après le SEO éventuel.
  const publishAction = actions.find((action) => action.type === 'publish');
  const indexAction = actions.find((action) => action.type === 'request_index');
  actions = actions.filter(
    (action) => action.type !== 'publish' && action.type !== 'request_index'
  );

  let seoScore: number | null = null;
  const wroteOrSeo =
    (wantsSeoWork(message) || Boolean(publishAction)) &&
    actions.some(
      (action) =>
        action.type === 'set_content' ||
        action.type === 'set_seo' ||
        action.type === 'set_title'
    );

  if (wroteOrSeo) {
    const merged = mergeActionsIntoSnapshot(article, actions);
    let analysis = scoreSnapshot(merged);
    seoScore = analysis.score;

    if (analysis.score < SEO_TARGET_SCORE) {
      const failed = analysis.checks
        .filter((check) => check.status === 'fail' || check.status === 'warn')
        .map((check) => `- ${check.id}: ${check.label} — ${check.message}`)
        .join('\n');

      // Seules les métadonnées sont corrigées : le texte rédigé reste intact.
      try {
        const lead = (merged.contentHtml || '').match(/<(h2|p)\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2] || '';
        const refine = await completeMessagesJson<{
          focusKeyphrase?: string;
          seoTitle?: string;
          seoDescription?: string;
          excerpt?: string;
        }>({
          messages: [
            {
              role: 'system',
              content: `Tu es secrétaire de rédaction SEO à Wab-infos. Tu ajustes UNIQUEMENT les métadonnées d'un article déjà rédigé, sans toucher au texte.
Réponds UNIQUEMENT en JSON {"focusKeyphrase":"...","seoTitle":"...","seoDescription":"...","excerpt":"..."}.
- focusKeyphrase : 2–4 mots qui figurent DÉJÀ tels quels dans l'attaque ET dans le corps du texte fourni.
- seoTitle : 45–68 caractères, informatif, accrocheur, sobre, contient la focusKeyphrase. Jamais plus de 70.
- seoDescription : 120–158 caractères, contient la focusKeyphrase.
- excerpt : 1–2 phrases factuelles (laisser identique s'il est déjà bon).`,
            },
            {
              role: 'user',
              content: `Contrôles à corriger :
${failed || '(aucun détail)'}

Titre: ${merged.title || ''}
Chapô actuel: ${merged.excerpt || ''}
SEO title actuel: ${merged.seoTitle || ''}
SEO description actuelle: ${merged.seoDescription || ''}
Focus actuel: ${merged.focusKeyphrase || ''}
Attaque: ${lead.replace(/<[^>]+>/g, ' ')}
Corps (texte):
${clip((merged.contentHtml || '').replace(/<[^>]+>/g, ' '), 5_000)}`,
            },
          ],
          temperature: 0.2,
          maxTokens: 600,
        });

        const meta = refine.data;
        if (meta && (meta.seoTitle || meta.seoDescription || meta.focusKeyphrase)) {
          const seoAction: EditorChatAction = {
            type: 'set_seo',
            seoTitle: meta.seoTitle ? truncateAtWordBoundary(meta.seoTitle, 70) : merged.seoTitle,
            seoDescription: meta.seoDescription
              ? truncateAtWordBoundary(meta.seoDescription, 160)
              : merged.seoDescription,
            focusKeyphrase: meta.focusKeyphrase?.trim().slice(0, 120) || merged.focusKeyphrase,
          };
          const candidate = [
            ...actions.filter(
              (action) =>
                action.type !== 'set_seo' &&
                !(action.type === 'set_excerpt' && meta.excerpt?.trim())
            ),
            seoAction,
            ...(meta.excerpt?.trim()
              ? [{ type: 'set_excerpt', value: meta.excerpt.trim().slice(0, 500) } as EditorChatAction]
              : []),
          ];
          const candidateAnalysis = scoreSnapshot(mergeActionsIntoSnapshot(article, candidate));
          if (candidateAnalysis.score >= analysis.score) {
            actions = candidate;
            analysis = candidateAnalysis;
            seoScore = analysis.score;
          }
        }
      } catch {
        // garde la première réponse si la passe SEO échoue
      }
    }

    if (seoScore != null) {
      reply = `${reply}\n\nScore SEO estimé : ${seoScore} %${
        seoScore >= SEO_TARGET_SCORE ? ' ✓' : ` (cible ≥ ${SEO_TARGET_SCORE} %)`
      }.`;
    }
  }

  if (publishAction) actions.push(publishAction);
  if (indexAction) actions.push(indexAction);

  if (searchSources.length) {
    const cited = searchSources
      .slice(0, 5)
      .map((source) => `• ${source.title ? `${clip(source.title, 80)} — ` : ''}${source.url}`)
      .join('\n');
    if (!reply.includes(searchSources[0].url)) reply = `${reply}\n\nSources consultées :\n${cited}`;
  }

  return {
    reply,
    actions,
    provider: result.provider,
    researchedUrls: [...researched.map((row) => row.url), ...searchSources.map((row) => row.url)],
    seoScore,
  };
}
