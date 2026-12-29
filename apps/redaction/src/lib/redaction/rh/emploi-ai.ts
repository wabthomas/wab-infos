import 'server-only';
import {
  DEFAULT_EMPLOI_CATEGORIES,
  EMPLOI_CONTRACT_TYPES,
  EMPLOI_SENIORITIES,
  EMPLOI_WORK_MODES,
  slugifyEmploi,
  type EmploiContractType,
  type EmploiSeniority,
  type EmploiSkillInfo,
  type EmploiWorkMode,
} from './emploi-types';

export interface EmploiAiStructuredOffer {
  title: string;
  employerName: string;
  summary: string;
  descriptionHtml: string;
  responsibilities: string[];
  requirements: string[];
  benefits: string[];
  skills: EmploiSkillInfo[];
  languages: string[];
  educationLevel: string | null;
  experienceYearsMin: number | null;
  experienceYearsMax: number | null;
  contractType: EmploiContractType;
  workMode: EmploiWorkMode;
  seniority: EmploiSeniority;
  city: string | null;
  categorySlug: string;
  expiresAt: string | null;
  applyEmail: string | null;
  applyUrl: string | null;
  applyInstructions: string | null;
}

interface RawAiOfferJson {
  title?: string;
  employerName?: string;
  summary?: string;
  descriptionHtml?: string;
  responsibilities?: unknown;
  requirements?: unknown;
  benefits?: unknown;
  skills?: unknown;
  languages?: unknown;
  educationLevel?: string | null;
  experienceYearsMin?: number | null;
  experienceYearsMax?: number | null;
  contractType?: string;
  workMode?: string;
  seniority?: string;
  city?: string | null;
  categorySlug?: string;
  expiresAt?: string | null;
  applyEmail?: string | null;
  applyUrl?: string | null;
  applyInstructions?: string | null;
}

const VALID_CATEGORIES = new Set(DEFAULT_EMPLOI_CATEGORIES.map((c) => c.slug));

const GENERIC_AGGREGATOR_EMPLOYERS = new Set([
  'mediacongo',
  'media congo',
  'mediacongo emplois',
  'organisme rdc',
  'employer',
  'employeur rdc',
  'inconnu',
]);

export function stripAggregatorMentions(text: string): string {
  if (!text) return '';
  return text
    .replace(/https?:\/\/(?:www\.)?mediacongo\.net[^\s"'<>)]*/gi, '')
    .replace(/Avis de recrutement relay[ée] depuis[^.\n]*\./gi, '')
    .replace(/Offre collect[ée]e depuis[^.\n]*\./gi, '')
    .replace(/Consultez la fiche[^.\n]*Media\s*Congo[^.\n]*\./gi, '')
    .replace(/sur\s+(?:le\s+site\s+)?Media\s*Congo(?:\s+Emplois)?/gi, '')
    .replace(/\bMedia\s*Congo(?:\s+Emplois)?\b/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sanitizeOfferHtml(html: string): string {
  const cleaned = stripAggregatorMentions(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, ''),
  );
  if (!cleaned) return '';
  return cleaned;
}

function toStringList(value: unknown, maxItems = 12): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => stripAggregatorMentions(typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length >= 2)
    .slice(0, maxItems);
}

function normalizeSkills(value: unknown): EmploiSkillInfo[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: EmploiSkillInfo[] = [];
  for (const item of value) {
    const rawName =
      typeof item === 'string'
        ? item.trim()
        : item && typeof item === 'object' && 'name' in item
          ? String((item as { name?: unknown }).name ?? '').trim()
          : '';
    if (!rawName || rawName.length < 2) continue;
    const slug = slugifyEmploi(rawName, 60);
    if (seen.has(slug)) continue;
    seen.add(slug);
    out.push({ slug, name: rawName.slice(0, 80), required: true });
    if (out.length >= 10) break;
  }
  return out;
}

function sanitizeApplyUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  const trimmed = url.trim();
  if (/mediacongo\.net/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeEmail(email: string | null | undefined): string | null {
  if (!email?.trim()) return null;
  const trimmed = email.trim().toLowerCase();
  if (/mediacongo|example\.com|test@/i.test(trimmed)) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : null;
}

function sanitizeIsoDate(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const d = new Date(raw.trim());
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function buildAiSystemPrompt(): string {
  const categoryList = DEFAULT_EMPLOI_CATEGORIES.map((c) => `${c.slug} (${c.name})`).join(', ');
  const contractList = EMPLOI_CONTRACT_TYPES.join(', ');
  const workModeList = EMPLOI_WORK_MODES.join(', ');
  const seniorityList = EMPLOI_SENIORITIES.join(', ');

  return `Tu es un rédacteur RH expert pour Wab-infos Emploi (RD Congo & Afrique centrale).
Ta mission : transformer une annonce d'emploi brute (texte HTML ou affiche/image d'offre) en fiche d'offre d'emploi COMPLÈTE, CLAIRE, BIEN STRUCTURÉE et PROFESSIONNELLE en français.

RÈGLES STRICTES :
1. N'INVENTE JAMAIS aucun fait (ni salaire, ni e-mail, ni date limite, ni adresse absents de la source).
2. INTERDICTION TOTALE de mentionner « MediaCongo », « Media Congo », « mediacongo.net » ou tout autre site agrégateur tiers dans la réponse. Supprime toute référence à ces intermédiaires.
3. IDENTIFIE L'ORGANISATION PROPRIÉTAIRE RÉELLE qui recrute (ex. « Enabel », « ONEM RDC », « PNUD », « GIZ », « CICR », « FHI 360 », « SANRU ASBL », « Memisa Belgique », « Kamoa Copper SA », « Wave Mobile Money », etc.). Mets son nom propre et officiel dans "employerName".
4. Garde TOUTE la substance utile de la source (contexte, objectif du poste, responsabilités, qualifications requises, pièces à fournir, lieu, date limite, modalités de candidature) dans un français soigné et lisible.
5. "descriptionHtml" doit utiliser uniquement du HTML sémantique propre : <h3>, <p>, <ul>, <li>, <strong>. Découpe par sections logiques (Présentation, Missions principales, Profil recherché, Dossier & modalités de candidature). Ne mets ni <h1>, ni <script>, ni <img>.
6. "summary" : 1 à 2 phrases précises (max 240 caractères) résumant le poste, l'organisation et la ville.
7. Extraction des champs structurés :
   - "responsibilities" : liste concise de 3 à 8 missions clés (chaînes de texte).
   - "requirements" : liste concise de 3 à 8 critères/diplômes/expériences requis.
   - "benefits" : avantages mentionnés sinon [].
   - "skills" : 3 à 8 compétences clés (chaînes courtes).
   - "languages" : langues mentionnées (ex. ["Français", "Anglais", "Swahili"]).
   - "educationLevel" : diplôme minimum si précisé sinon null.
   - "experienceYearsMin" / "experienceYearsMax" : entiers si précisés sinon null.
   - "contractType" : strictement parmi [${contractList}].
   - "workMode" : strictement parmi [${workModeList}].
   - "seniority" : strictement parmi [${seniorityList}].
   - "categorySlug" : strictement parmi [${categoryList}].
   - "expiresAt" : date limite ISO 8601 (YYYY-MM-DDT23:59:59Z) si présente dans le texte/image sinon null.
   - "applyEmail" : adresse e-mail officielle de recrutement si présente sinon null.
   - "applyUrl" : URL officielle de candidature de l'employeur (JAMAIS mediacongo.net) sinon null.
   - "applyInstructions" : résumé clair en 1-2 phrases des étapes pour postuler (e-mail, portail, pièces demandées, date limite) si présentes.
8. Réponds UNIQUEMENT avec un objet JSON valide, sans texte ni balise markdown autour.`;
}

async function callGeminiVisionForJob(
  systemPrompt: string,
  userPrompt: string,
  images: Array<{ mimeType: string; bytes: Buffer }>,
): Promise<RawAiOfferJson | null> {
  const { loadAiRuntime } = await import('../../ai/stored-settings');
  const { parseJsonObject } = await import('../../ai/complete-json');
  const runtime = await loadAiRuntime();
  if (!runtime.enabled) return null;
  const gemini = runtime.providers.find((p) => p.name === 'gemini' && p.configured);
  if (!gemini) return null;

  const parts: Array<Record<string, unknown>> = [{ text: userPrompt }];
  for (const img of images.slice(0, 4)) {
    if (!img.bytes.byteLength || !img.mimeType.startsWith('image/')) continue;
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.bytes.toString('base64'),
      },
    });
  }
  if (parts.length <= 1) return null;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${gemini.model}:generateContent?key=${encodeURIComponent(gemini.apiKey)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 3200,
        },
      }),
      signal: AbortSignal.timeout(runtime.timeoutMs || 60_000),
    },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  const text = (json.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('')
    .trim();
  if (!text) return null;
  return parseJsonObject<RawAiOfferJson>(text);
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatOcrFallbackHtml(ocrText: string): string {
  const cleaned = stripAggregatorMentions(ocrText)
    .replace(/^\s*---\s*Page\s+\d+\s*---\s*$/gim, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return '';

  const lines = cleaned.split('\n').map((l) => l.trim()).filter(Boolean);
  const blocks: string[] = [];
  let bullets: string[] = [];

  const flushBullets = () => {
    if (!bullets.length) return;
    blocks.push(`<ul>${bullets.map((b) => `<li>${escapeHtmlText(b)}</li>`).join('')}</ul>`);
    bullets = [];
  };

  for (const line of lines) {
    const bulletMatch = /^(?:[-•▪◦*]|\d+[.)])\s+(.+)$/.exec(line);
    if (bulletMatch && !/^\d+\.\s+[A-ZÀ-Ÿ].{2,60}$/.test(line)) {
      bullets.push(bulletMatch[1].trim());
      continue;
    }

    const isNumberedSection = /^\d+\.\s+[^\n]{3,80}$/.test(line);
    const isColonHeading =
      line.length >= 4 &&
      line.length <= 75 &&
      /[:：]\s*$/.test(line) &&
      !/[.!?]$/.test(line);
    const isCapsHeading =
      line.length >= 4 &&
      line.length <= 75 &&
      /^[A-ZÀ-Ÿ0-9\s'’(),/-]+$/.test(line) &&
      /[A-ZÀ-Ÿ]/.test(line);

    if (isNumberedSection || isColonHeading || isCapsHeading) {
      flushBullets();
      const heading = line.replace(/[:：]\s*$/, '').trim();
      blocks.push(`<h3>${escapeHtmlText(heading)}</h3>`);
      continue;
    }

    flushBullets();
    blocks.push(`<p>${escapeHtmlText(line)}</p>`);
  }

  flushBullets();
  return blocks.join('\n');
}

async function callOpenRouterFreeFallback(
  systemPrompt: string,
  userPrompt: string,
): Promise<RawAiOfferJson | null> {
  const { loadAiRuntime } = await import('../../ai/stored-settings');
  const { parseJsonObject } = await import('../../ai/complete-json');
  const runtime = await loadAiRuntime();
  if (!runtime.enabled) return null;
  const openrouter = runtime.providers.find((p) => p.name === 'openrouter' && p.apiKey);
  if (!openrouter) return null;

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${openrouter.apiKey}`,
    },
    body: JSON.stringify({
      model: 'openrouter/free',
      temperature: 0.2,
      max_tokens: 3200,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(runtime.timeoutMs || 60_000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content?.trim();
  if (!content) return null;
  return parseJsonObject<RawAiOfferJson>(content);
}

function buildOcrFallbackOffer(
  input: {
    rawTitle: string;
    rawEmployerName: string;
    rawCity?: string | null;
    knownApplyUrl?: string | null;
    fallbackCategorySlug?: string;
  },
  ocrText: string,
): EmploiAiStructuredOffer {
  const fallbackEmployer =
    stripAggregatorMentions(input.rawEmployerName).trim() || 'Employeur RDC';
  const fallbackTitle = stripAggregatorMentions(input.rawTitle).trim() || input.rawTitle;
  const emailMatch = /\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/.exec(ocrText);
  const extractedEmail = sanitizeEmail(emailMatch?.[1]);

  return {
    title: fallbackTitle.slice(0, 240),
    employerName: fallbackEmployer.slice(0, 180),
    summary: `${fallbackEmployer} — ${fallbackTitle}`.slice(0, 260),
    descriptionHtml: formatOcrFallbackHtml(ocrText),
    responsibilities: [],
    requirements: [],
    benefits: [],
    skills: [],
    languages: [],
    educationLevel: null,
    experienceYearsMin: null,
    experienceYearsMax: null,
    contractType: 'CDD',
    workMode: 'ON_SITE',
    seniority: 'MID',
    city: input.rawCity ?? null,
    categorySlug:
      input.fallbackCategorySlug && VALID_CATEGORIES.has(input.fallbackCategorySlug)
        ? input.fallbackCategorySlug
        : 'autres',
    expiresAt: null,
    applyEmail: extractedEmail,
    applyUrl: sanitizeApplyUrl(input.knownApplyUrl),
    applyInstructions: extractedEmail
      ? `Consultez l'avis officiel ci-dessous ou adressez votre dossier à ${extractedEmail}.`
      : null,
  };
}

export async function structureJobOfferWithAi(input: {
  rawTitle: string;
  rawEmployerName: string;
  rawCity?: string | null;
  rawText: string;
  inlineImages?: Array<{ mimeType: string; bytes: Buffer }>;
  deadlineHint?: string | null;
  knownApplyUrl?: string | null;
  fallbackCategorySlug?: string;
}): Promise<EmploiAiStructuredOffer | null> {
  const cleanedRawText = stripAggregatorMentions(input.rawText || '').slice(0, 14_000);
  const hasImages = Boolean(input.inlineImages && input.inlineImages.length > 0);
  if (cleanedRawText.length < 30 && !hasImages) {
    return null;
  }

  let ocrText = '';
  let usedOcr = false;
  if (cleanedRawText.length < 400 && hasImages && input.inlineImages) {
    try {
      const { ocrOfferImages } = await import('./emploi-ocr');
      const scanned = await ocrOfferImages(input.inlineImages, { maxPages: 6 });
      ocrText = stripAggregatorMentions(scanned);
      usedOcr = ocrText.length >= 40;
    } catch {
      ocrText = '';
    }
  }

  const effectiveRawText = [
    cleanedRawText.length >= 30 ? cleanedRawText : '',
    ocrText,
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 14_000)
    .trim();

  const systemPrompt = buildAiSystemPrompt();
  const userPrompt = [
    `Titre brut : ${stripAggregatorMentions(input.rawTitle)}`,
    `Entreprise / Organisme détecté : ${stripAggregatorMentions(input.rawEmployerName) || 'À identifier dans le texte'}`,
    input.rawCity ? `Ville / Zone : ${input.rawCity}` : '',
    input.deadlineHint ? `Date limite repérée : ${input.deadlineHint}` : '',
    input.knownApplyUrl && !/mediacongo\.net/i.test(input.knownApplyUrl)
      ? `Lien de candidature officiel connu : ${input.knownApplyUrl}`
      : '',
    usedOcr
      ? "Note : Ce texte provient d'un scan OCR d'affiches d'offre : corrige les éventuelles coquilles OCR évidentes sans jamais inventer de faits, et rédige une Description du poste complète, fluide et structurée en HTML."
      : '',
    '',
    effectiveRawText
      ? `Contenu source :\n${effectiveRawText}`
      : 'Le texte complet de l’offre se trouve sur les images/affiches jointes : transcris-le fidèlement et structure-le.',
  ]
    .filter(Boolean)
    .join('\n');

  let rawJson: RawAiOfferJson | null = null;

  if (effectiveRawText.length >= 40) {
    try {
      const { completeJson } = await import('../../ai/complete-json');
      const result = await completeJson<RawAiOfferJson>({
        system: systemPrompt,
        user: userPrompt,
        temperature: 0.2,
        maxTokens: 3200,
      });
      rawJson = result.data;
    } catch {
      rawJson = await callOpenRouterFreeFallback(systemPrompt, userPrompt).catch(() => null);
    }
  }

  if (!rawJson && effectiveRawText.length < 40 && hasImages && input.inlineImages) {
    rawJson = await callGeminiVisionForJob(systemPrompt, userPrompt, input.inlineImages).catch(
      () => null,
    );
  }

  if (!rawJson || typeof rawJson !== 'object') {
    if (usedOcr && ocrText.length >= 60) {
      return buildOcrFallbackOffer(input, ocrText);
    }
    return null;
  }

  const fallbackTitle = stripAggregatorMentions(input.rawTitle).trim();
  const title = stripAggregatorMentions(rawJson.title || '').trim() || fallbackTitle;
  const candidateEmployer = stripAggregatorMentions(rawJson.employerName || '').trim();
  const fallbackEmployer = stripAggregatorMentions(input.rawEmployerName).trim() || 'Employeur RDC';
  const employerName =
    candidateEmployer && !GENERIC_AGGREGATOR_EMPLOYERS.has(candidateEmployer.toLowerCase())
      ? candidateEmployer
      : fallbackEmployer;

  const descriptionHtml = sanitizeOfferHtml(rawJson.descriptionHtml || '');
  if (!descriptionHtml && cleanedRawText.length < 40) return null;

  const contractRaw = String(rawJson.contractType || '').toUpperCase() as EmploiContractType;
  const contractType: EmploiContractType = EMPLOI_CONTRACT_TYPES.includes(contractRaw)
    ? contractRaw
    : 'CDD';

  const workModeRaw = String(rawJson.workMode || '').toUpperCase() as EmploiWorkMode;
  const workMode: EmploiWorkMode = EMPLOI_WORK_MODES.includes(workModeRaw)
    ? workModeRaw
    : 'ON_SITE';

  const seniorityRaw = String(rawJson.seniority || '').toUpperCase() as EmploiSeniority;
  const seniority: EmploiSeniority = EMPLOI_SENIORITIES.includes(seniorityRaw)
    ? seniorityRaw
    : 'MID';

  const catRaw = String(rawJson.categorySlug || '').trim().toLowerCase();
  const categorySlug = VALID_CATEGORIES.has(catRaw)
    ? catRaw
    : input.fallbackCategorySlug && VALID_CATEGORIES.has(input.fallbackCategorySlug)
      ? input.fallbackCategorySlug
      : 'autres';

  const expMin =
    typeof rawJson.experienceYearsMin === 'number' && Number.isFinite(rawJson.experienceYearsMin)
      ? Math.max(0, Math.min(40, Math.floor(rawJson.experienceYearsMin)))
      : null;
  const expMax =
    typeof rawJson.experienceYearsMax === 'number' && Number.isFinite(rawJson.experienceYearsMax)
      ? Math.max(expMin ?? 0, Math.min(40, Math.floor(rawJson.experienceYearsMax)))
      : null;

  const summaryRaw = stripAggregatorMentions(rawJson.summary || '').trim();
  const summary = summaryRaw.slice(0, 260) || `${employerName} recrute : ${title}`.slice(0, 260);

  return {
    title: title.slice(0, 240),
    employerName: employerName.slice(0, 180),
    summary,
    descriptionHtml,
    responsibilities: toStringList(rawJson.responsibilities, 10),
    requirements: toStringList(rawJson.requirements, 10),
    benefits: toStringList(rawJson.benefits, 8),
    skills: normalizeSkills(rawJson.skills),
    languages: toStringList(rawJson.languages, 6),
    educationLevel: rawJson.educationLevel
      ? stripAggregatorMentions(String(rawJson.educationLevel)).slice(0, 160)
      : null,
    experienceYearsMin: expMin,
    experienceYearsMax: expMax,
    contractType,
    workMode,
    seniority,
    city: rawJson.city ? stripAggregatorMentions(String(rawJson.city)).slice(0, 120) : input.rawCity ?? null,
    categorySlug,
    expiresAt: sanitizeIsoDate(rawJson.expiresAt),
    applyEmail: sanitizeEmail(rawJson.applyEmail),
    applyUrl: sanitizeApplyUrl(rawJson.applyUrl),
    applyInstructions: rawJson.applyInstructions
      ? stripAggregatorMentions(String(rawJson.applyInstructions)).slice(0, 800)
      : null,
  };
}
