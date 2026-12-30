import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

import {
  buildPublicJobsRss,
  createAdminEmployer,
  createAdminJob,
  createPublicJobAlert,
  createPublicJobReport,
  deleteAdminAlert,
  ensureEmploiSchema,
  estimatePublicSalary,
  getAdminApplicationCv,
  getEmploiAdminDashboard,
  getEmploiMediaById,
  getObservedSalaryIndex,
  getPublicCompanyPage,
  getPublicJobAvailability,
  getPublicJobBySlug,
  getPublicPlacePage,
  getPublicSitemapIndex,
  getPublicSitemapSection,
  getSimilarPublicJobs,
  listAdminAlerts,
  listAdminApplications,
  listAdminEmployers,
  listAdminJobs,
  listAdminReports,
  listPublicCategories,
  recordPublicJobView,
  saveEmploiMedia,
  searchPublicJobs,
  setEmployerLogoIfEmpty,
  submitPublicApplication,
  trackPublicApplication,
  unsubscribeJobAlert,
  updateAdminApplication,
  updateAdminJob,
  updateAdminReportStatus,
} from '../apps/redaction/src/lib/redaction/rh/emploi-db';
import {
  cleanRawOfferText,
  formatCleanOfferHtml,
  formatOcrFallbackHtml,
  isPlaceholderOfferText,
  stripAggregatorMentions,
} from '../apps/redaction/src/lib/redaction/rh/emploi-ai';
import { plainTextToHtml, sanitizeRichHtml } from '../apps/web/src/lib/emploi/rich-text';
import { buildAdminRhNavStructure } from '../apps/redaction/src/lib/redaction/rh/rh-admin-nav';
import { buildAdminAccountGroups } from '../apps/redaction/src/lib/redaction/rh/account-menu';
import { rhScreenInfo } from '../apps/redaction/src/lib/redaction/rh/rh-screens';
import {
  isAfricaFriendlyRemoteLocation,
  isSafePublicImportUrl,
  OFFICIAL_EMPLOI_SOURCES,
  parseFlexibleDate,
  parseHimalayasJobsJson,
  parseJobicyJson,
  parseMediaCongoDetail,
  parseMediaCongoDetailHtml,
  parseMediaCongoListingHtml,
  parseOnemDetailHtml,
  parseOnemListingHtml,
  parseRemoteOkJson,
  parseRemotiveJson,
  parseRssFeedXml,
  parseSuccessFactorsDetail,
  parseSuccessFactorsDetailHtml,
  parseSuccessFactorsListingHtml,
  parseWeWorkRemotelyRss,
} from '../apps/redaction/src/lib/redaction/rh/emploi-ingest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('emploi-db (PGlite) : cycle complet RH Emploi + portail public autonome', async () => {
  const pg = new PGlite();
  try {
    await ensureEmploiSchema(pg);

    // 1. Seed catégories & employeur par défaut
    const cats = await listPublicCategories(pg);
    assert.ok(cats.length >= 13);
    assert.ok(cats.some((c) => c.slug === 'journalisme-medias'));

    const employers = await listAdminEmployers(pg);
    assert.equal(employers.length, 1);
    assert.equal(employers[0].slug, 'wab-infos');

    // 2. Créer un employeur & une offre brouillon -> publiée
    const emp2 = await createAdminEmployer(
      {
        name: 'Congo Digital Lab',
        industry: 'Tech',
        city: 'Kinshasa',
        isVerified: true,
      },
      pg,
    );
    assert.equal(emp2.slug, 'congo-digital-lab');

    const draftJob = await createAdminJob(
      {
        title: 'Développeur Fullstack Senior',
        employerId: emp2.id,
        categorySlug: 'informatique-tech',
        contractType: 'CDI',
        workMode: 'HYBRID',
        city: 'Kinshasa',
        salaryMin: 1500,
        salaryMax: 2200,
        salaryCurrency: 'USD',
        salaryPeriod: 'MONTH',
        salaryDisclosed: true,
        summary: 'Piloter nos plateformes web à Kinshasa.',
        description: 'Développement Next.js et PostgreSQL.',
        responsibilities: ['Concevoir les APIs'],
        requirements: ['3 ans d’expérience'],
        benefits: ['Mutuelle santé'],
        status: 'DRAFT',
      },
      'admin@wab-infos.com',
      pg,
    );
    assert.equal(draftJob.status, 'DRAFT');

    // Un brouillon n'apparaît pas dans la recherche publique
    const beforePub = await searchPublicJobs({}, pg);
    assert.equal(beforePub.items.length, 0);

    // Publication
    const published = await updateAdminJob(
      draftJob.id,
      { status: 'APPROVED' },
      'admin@wab-infos.com',
      pg,
    );
    assert.equal(published?.status, 'APPROVED');

    // Recherche publique + fiche détail + disponibilité + vues idempotentes
    const afterPub = await searchPublicJobs({ q: 'Fullstack', city: 'Kinshasa' }, pg);
    assert.equal(afterPub.items.length, 1);
    assert.equal(afterPub.items[0].slug, published.slug);
    assert.equal(afterPub.items[0].employer?.name, 'Congo Digital Lab');
    assert.equal(afterPub.items[0].category?.slug, 'informatique-tech');
    assert.equal(afterPub.items[0].summary, 'Piloter nos plateformes web à Kinshasa.');
    const similar = await getSimilarPublicJobs(published.slug, pg);
    assert.ok(Array.isArray(similar));

    const detail = await getPublicJobBySlug(published.slug, pg);
    assert.ok(detail);
    assert.equal(detail.employer?.name, 'Congo Digital Lab');

    const avail = await getPublicJobAvailability(published.slug, pg);
    assert.equal(avail.state, 'live');

    const v1 = await recordPublicJobView(published.slug, '10.0.0.1|UA', pg);
    const v2 = await recordPublicJobView(published.slug, '10.0.0.1|UA', pg);
    assert.equal(v1.counted, true);
    assert.equal(v2.counted, false);

    // 3. Candidature avec CV binaire + anti-doublon + suivi + gestion RH
    const pdfBytes = Buffer.from('%PDF-1.4 sample cv content');
    const applyRes = await submitPublicApplication(
      published.slug,
      {
        guestName: 'Jean Mukendi',
        guestEmail: 'jean@example.com',
        phone: '+243990000001',
        city: 'Kinshasa',
        coverLetter: 'Très motivé.',
        consent: true,
      },
      { fileName: 'jean-cv.pdf', mimeType: 'application/pdf', bytes: pdfBytes },
      pg,
    );
    assert.equal(applyRes.duplicate, false);
    assert.ok(applyRes.trackToken);

    const dupApply = await submitPublicApplication(
      published.slug,
      {
        guestName: 'Jean Mukendi',
        guestEmail: 'JEAN@example.com',
        consent: true,
      },
      { fileName: 'jean-cv.pdf', mimeType: 'application/pdf', bytes: pdfBytes },
      pg,
    );
    assert.equal(dupApply.duplicate, true);
    assert.equal(dupApply.trackToken, applyRes.trackToken);

    // Téléchargement CV côté RH + passage en SHORTLISTED
    const apps = await listAdminApplications({ jobId: published.id }, pg);
    assert.equal(apps.length, 1);
    assert.equal(apps[0].hasCv, true);

    const cvFile = await getAdminApplicationCv(apps[0].id, pg);
    assert.equal(cvFile?.fileName, 'jean-cv.pdf');
    assert.equal(cvFile?.bytes.toString(), '%PDF-1.4 sample cv content');

    const updatedApp = await updateAdminApplication(
      apps[0].id,
      { status: 'INTERVIEW', notes: 'Entretien lundi 10h' },
      'rh@wab-infos.com',
      pg,
    );
    assert.equal(updatedApp?.status, 'INTERVIEW');

    const tracked = await trackPublicApplication(applyRes.trackToken, pg);
    assert.equal(tracked?.status, 'INTERVIEW');
    assert.equal(tracked?.employerViewed, true);
    assert.ok((tracked?.timeline.length ?? 0) >= 2);

    // 4. Alertes, signalements, SEO, RSS, salaires & dashboard RH
    const alertCreated = await createPublicJobAlert(
      {
        email: 'candidat@example.com',
        keywords: ['dev', 'react'],
        city: 'Kinshasa',
        consent: true,
      },
      pg,
    );
    assert.equal((await listAdminAlerts(pg)).length, 1);
    await unsubscribeJobAlert(alertCreated.unsubscribeToken, pg);
    assert.equal((await listAdminAlerts(pg))[0].isActive, false);
    assert.equal(await deleteAdminAlert(alertCreated.alert.id, pg), true);

    await createPublicJobReport(
      published.slug,
      { reason: 'FEE_REQUEST', details: 'Test report' },
      pg,
    );
    const reports = await listAdminReports(pg);
    assert.equal(reports.length, 1);
    await updateAdminReportStatus(reports[0].id, 'RESOLVED', pg);

    const companyPage = await getPublicCompanyPage(emp2.slug, pg);
    assert.equal(companyPage?.openJobs, 1);
    const placePage = await getPublicPlacePage('informatique-tech', 'Kinshasa', pg);
    assert.equal(placePage?.total, 1);
    assert.equal(placePage?.indexable, false);

    const sitemapIdx = await getPublicSitemapIndex(pg);
    assert.equal(sitemapIdx.sections[0].count, 1);
    const sitemapJobs = await getPublicSitemapSection('jobs', 1, pg);
    assert.equal(sitemapJobs.entries[0].path, `/emploi/${published.slug}`);

    const rss = await buildPublicJobsRss('https://wab-infos.com', 10, pg);
    assert.ok(rss.includes(`<link>https://wab-infos.com/emploi/${published.slug}</link>`));

    const salaryIdx = await getObservedSalaryIndex({}, pg);
    assert.equal(salaryIdx.postingsAnalyzed, 1);
    const salaryEst = await estimatePublicSalary({ categorySlug: 'informatique-tech' }, pg);
    assert.equal(salaryEst.insufficientData, true);

    const adminJobs = await listAdminJobs({}, pg);
    assert.equal(adminJobs.length, 1);
    const dash = await getEmploiAdminDashboard(pg);
    assert.equal(dash.activeJobs, 1);
    assert.equal(dash.interviewApplications, 1);

    // 5. Stockage média local (images / PDF / logo employeur) & persistance sur offre
    const imgMedia = await saveEmploiMedia(
      {
        kind: 'IMAGE',
        fileName: 'avis-enabel.jpg',
        mimeType: 'image/jpeg',
        bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]),
        sourceUrl: 'https://example.org/avis.jpg',
      },
      pg,
    );
    const pdfMedia = await saveEmploiMedia(
      {
        kind: 'DOCUMENT',
        fileName: 'tdr.pdf',
        mimeType: 'application/pdf',
        bytes: Buffer.from('%PDF-1.4 tdr document'),
        label: 'Termes de référence',
      },
      pg,
    );
    const logoMedia = await saveEmploiMedia(
      {
        kind: 'LOGO',
        fileName: 'congo-logo.png',
        mimeType: 'image/png',
        bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]),
      },
      pg,
    );
    await setEmployerLogoIfEmpty(emp2.id, logoMedia.url, pg);
    await updateAdminJob(
      draftJob.id,
      { images: [imgMedia], attachments: [pdfMedia] },
      'admin@wab-infos.com',
      pg,
    );
    const loadedMedia = await getEmploiMediaById(pdfMedia.id, pg);
    assert.equal(loadedMedia?.fileName, 'tdr.pdf');
    assert.equal(loadedMedia?.mimeType, 'application/pdf');
    const detailWithMedia = await getPublicJobBySlug(published.slug, pg);
    assert.equal(detailWithMedia?.employer?.logo, logoMedia.url);
    assert.equal(detailWithMedia?.images.length, 1);
    assert.equal(detailWithMedia?.attachments.length, 1);
  } finally {
    await pg.close();
  }
});

test('navigation RH, écrans et pages App Router Emploi sont en place dans apps/redaction', async () => {
  const nav = buildAdminRhNavStructure({
    capabilities: {
      teamRead: true,
      hrManage: true,
      financeRead: true,
      financeManage: true,
      accessManage: true,
    },
    flags: { rhEnabled: true, financeEnabled: true },
  });
  const emploiGroup = nav.groups.find((g) => g.id === 'emploi');
  assert.ok(emploiGroup);
  assert.deepEqual(
    emploiGroup.items.map((i) => i.href),
    ['/rh/emploi', '/rh/emploi/candidatures', '/rh/emploi/entreprises', '/rh/emploi/alertes'],
  );

  const accountGroups = buildAdminAccountGroups({
    flags: {
      rhEnabled: true,
      rolesEnabled: true,
      serviceCardsEnabled: true,
      chatEnabled: true,
      financeEnabled: true,
      withdrawalsEnabled: true,
      documentsEnabled: true,
      contractsEnabled: true,
      disputesEnabled: true,
      notificationsEnabled: true,
      cvEnabled: true,
      youtubeEnabled: true,
    },
    capabilities: {
      teamRead: true,
      hrManage: true,
      financeRead: true,
      financeManage: true,
      accessManage: true,
    },
    rhOnly: false,
    hasPerson: true,
  });
  assert.ok(accountGroups.some((g) => g.title === 'Recrutement & Emploi'));

  const screen = rhScreenInfo('/rh/emploi/candidatures');
  assert.equal(screen?.parent, '/rh/emploi');
  assert.equal(screen?.title, 'Candidatures reçues');

  const files = [
    'apps/redaction/src/app/api/redaction/public/emploi/[...path]/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/jobs/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/jobs/[id]/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/employers/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/employers/[id]/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/applications/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/applications/[id]/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/applications/[id]/cv/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/alerts/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/reports/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/import-sources/route.ts',
    'apps/redaction/src/app/api/redaction/rh/emploi/import-reliefweb/route.ts',
    'apps/redaction/src/app/(editor)/rh/emploi/page.tsx',
    'apps/redaction/src/app/(editor)/rh/emploi/candidatures/page.tsx',
    'apps/redaction/src/app/(editor)/rh/emploi/entreprises/page.tsx',
    'apps/redaction/src/app/(editor)/rh/emploi/alertes/page.tsx',
    'apps/redaction/src/lib/redaction/rh/emploi-ocr.ts',
  ];
  for (const rel of files) {
    assert.ok(existsSync(path.join(ROOT, rel)), `Fichier manquant : ${rel}`);
  }

  const [configWeb, aiSrc] = await Promise.all([
    readFile(path.join(ROOT, 'apps/web/src/lib/emploi/config.ts'), 'utf8'),
    readFile(path.join(ROOT, 'apps/redaction/src/lib/redaction/rh/emploi-ai.ts'), 'utf8'),
  ]);
  assert.doesNotMatch(configWeb, /wab-?market/i);
  assert.match(configWeb, /\/api\/redaction\/public\/emploi/);
  assert.match(aiSrc, /ocrOfferImages/);
});

test('parseurs sources officielles RDC (ONEM, Enabel/CICR, MediaCongo, RSS) & anti-SSRF', () => {
  assert.deepEqual(
    OFFICIAL_EMPLOI_SOURCES.map((s) => s.id),
    [
      'onem',
      'enabel',
      'icrc',
      'mediacongo',
      'himalayas',
      'weworkremotely',
      'remoteok',
      'remotive',
      'jobicy',
    ],
  );

  // 1. ONEM listing + detail
  const onemListHtml = `
    <div class="blog-item bg-light rounded">
      <h4 class="text-primary mb-2"> KAMOA COPPER SA</h4>
      <p><span class="text-dark fw-bold">Date limite</span><br><span>30 January 2027</span></p>
      <p><span class="text-dark fw-bold">N° Offre</span><br>0021021RH1SIJ2025</p>
      <form action="/demandeurs-demploi/offres-demploi/details-offre-demploi" method="POST">
        <input type="hidden" name="offreid" value="2657" />
        <button type="submit" class="h4">Agent-Senior II, Rapports</button>
      </form>
    </div>
  `;
  const onemCards = parseOnemListingHtml(onemListHtml);
  assert.equal(onemCards.length, 1);
  assert.equal(onemCards[0].offreId, '2657');
  assert.equal(onemCards[0].employerName, 'KAMOA COPPER SA');
  assert.equal(onemCards[0].offerNumber, '0021021RH1SIJ2025');
  assert.equal(parseFlexibleDate(onemCards[0].deadlineText), '2027-01-30T23:59:59.000Z');

  const onemDetailHtml = `
    <div>
      <p>Employeur :</p><p>KAMOA COPPER SA</p>
      <p>Classification :</p><p>Travailleur Qualifié (TQ)</p>
      <p>Localisation :</p><p>Dilala</p>
      <p>Nombre de postes :</p><p>3</p>
      <p>Date limite :</p><p>30-01-2027</p>
      <h4>Détails de la Mission</h4>
      <p>Veiller au respect des obligations règlementaires en RDC.</p>
      <p>Inscrivez-vous pour plus de détails sur l’offre</p>
    </div>
  `;
  const onemDet = parseOnemDetailHtml(onemDetailHtml);
  assert.equal(onemDet.city, 'Dilala');
  assert.equal(onemDet.vacancyCount, 3);
  assert.ok(onemDet.missionText?.includes('obligations règlementaires'));
  assert.equal(onemDet.missionText?.includes('Inscrivez-vous'), false);

  // 2. SuccessFactors (Enabel / CICR)
  const sfHtml = `
    <a href="/job/Kisangani-Stagiaire-digitalisation/1468201833/">Stagiaire digitalisation</a>
    <a href="/job/Kisangani-Stagiaire-digitalisation/1468201833/">Stagiaire digitalisation</a>
  `;
  const sfItems = parseSuccessFactorsListingHtml(sfHtml, 'https://jobs.enabel.be');
  assert.equal(sfItems.length, 1);
  assert.equal(sfItems[0].city, 'Kisangani');
  const sfDet = parseSuccessFactorsDetailHtml(
    `<span class="jobdescription"><span>Intro Enabel</span><p>${'B'.repeat(90)} description officielle Enabel complète.</p></span>`,
  );
  assert.ok(sfDet?.includes('description officielle Enabel complète'));
  const sfFull = parseSuccessFactorsDetail(
    `<span class="jobdescription"><span>Contexte RDC</span><span>Mission principale longue ${'C'.repeat(80)}</span>Date limite : 30-01-2027 <a href="/files/tdr.pdf">Télécharger TDR</a></span>`,
    'https://jobs.enabel.be',
  );
  assert.ok(sfFull.description?.includes('Mission principale longue'));
  assert.equal(sfFull.documentUrls[0]?.url, 'https://jobs.enabel.be/files/tdr.pdf');

  // 3. Organisme RDC (images, PDF, email, expiration & suppression mention agrégateur)
  const mcHtml = `
    <table>
      <tr><td></td><td><a href="emploi-societe-45500_fhi360_consultant.html">Consultant AMR OEM45500</a></td><td>FHI360</td><td>Kinshasa</td><td>25.12.2026</td><td></td></tr>
    </table>
  `;
  const mcItems = parseMediaCongoListingHtml(mcHtml);
  assert.equal(mcItems.length, 1);
  assert.equal(mcItems[0].title, 'Consultant AMR');
  assert.equal(mcItems[0].employerName, 'FHI360');
  assert.equal(mcItems[0].city, 'Kinshasa');
  assert.equal(
    parseMediaCongoDetailHtml('<div class="article_ttext"><p>Description complète du poste basé à Kinshasa avec dossier de candidature.</p></div>')?.includes('Description complète'),
    true,
  );
  const mcDet = parseMediaCongoDetail(`
    <div class="emploi_section">Lieu</div>
    <div class="article_ttext"><p>Goma</p></div>
    <!-- END ARTICLE TTEXT -->
    <div class="emploi_section">Organisme</div>
    <div class="article_ttext"><p>SANRU ASBL</p></div>
    <!-- END ARTICLE TTEXT -->
    <div class="emploi_section">Description</div>
    <div class="article_ttext">
      <p>Recrutement d'un auditeur interne. Envoyez votre CV à recrutement@sanru.cd</p>
      <p><img src="dpics/filesmanager/jobaof/2026/12/sanru_01.jpg" /></p>
      <p><a href="dpics/filesmanager/tdr-sanru.pdf">Télécharger les TDR</a></p>
    </div>
    <!-- END ARTICLE TTEXT -->
  `);
  assert.equal(mcDet.expired, false);
  assert.equal(mcDet.employerName, 'SANRU ASBL');
  assert.equal(mcDet.city, 'Goma');
  assert.equal(mcDet.applyEmail, 'recrutement@sanru.cd');
  assert.deepEqual(mcDet.imageUrls, ['https://www.mediacongo.net/dpics/filesmanager/jobaof/2026/12/sanru_01.jpg']);
  assert.equal(mcDet.documentUrls[0]?.url, 'https://www.mediacongo.net/dpics/filesmanager/tdr-sanru.pdf');

  const mcExpired = parseMediaCongoDetail(`<div class="avis_title">Offre d'emploi non valide</div>`);
  assert.equal(mcExpired.expired, true);

  assert.equal(
    stripAggregatorMentions('Offre SANRU ASBL relayée sur MediaCongo Emplois via https://www.mediacongo.net/emploi-1.html'),
    'Offre SANRU ASBL relayée via',
  );

  // 4. RSS + anti-SSRF
  const rssItems = parseRssFeedXml(`
    <rss><channel><item><title>Chargé de projet ONU</title><link>https://drcongo.un.org/fr/jobs/1</link><description>Poste à Goma.</description></item></channel></rss>
  `);
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].title, 'Chargé de projet ONU');

  assert.equal(isSafePublicImportUrl('https://www.onem.cd/feed.xml'), true);
  assert.equal(isSafePublicImportUrl('http://127.0.0.1:4100/jobs'), false);
  assert.equal(isSafePublicImportUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafePublicImportUrl('ftp://example.com/feed.xml'), false);
});

test('nettoyage anomalies description, détection texte factice et recollement de paragraphes', () => {
  // 1. Détection de descriptions factices / listes vides
  assert.equal(
    isPlaceholderOfferText(
      '<h3>Présentation</h3><p>UCP-TRANSFORME lance un appel.</p><h3>Missions principales</h3><p>Aucune description détaillée fournie.</p>',
    ),
    true,
  );
  assert.equal(
    isPlaceholderOfferText('<h3>Missions principales</h3><ul></ul>'),
    true,
  );
  assert.equal(
    isPlaceholderOfferText(
      '<h3>Missions principales</h3><p>Assurer le suivi et l’évaluation du programme sur le terrain à Kinshasa et dans les provinces.</p>',
    ),
    false,
  );

  // 2. Nettoyage OCR : suppression tampons/bruit, coquilles et recollement de paragraphes
  const noisyOcr = [
    '--- Page 1 ---',
    'CE,',
    '% = Pa a',
    'mm pte',
    'AVIS DE RECRUTEMENT',
    'Agence de financementDépartement des opérations',
    'Memisa Belgique est une ONG de coopération qui intervient\r\ndans le domaine de la santé et Pexternalisation des services',
    'et met en ceuvre des programmes de soins à Rinshase.',
    '- Assurer le suivi comptable et financier\r\navec rigueur dans les provinces.',
    'VISE PAR nous LSADITBA Z',
    'ps <<',
    'Zl ll= ner',
  ].join('\n');

  const cleanedOcr = cleanRawOfferText(noisyOcr, { isOcr: true });
  assert.equal(cleanedOcr.includes('--- Page 1 ---'), false);
  assert.equal(cleanedOcr.includes('VISE PAR'), false);
  assert.equal(cleanedOcr.includes('ps <<'), false);
  assert.equal(cleanedOcr.includes('\r'), false);
  assert.ok(cleanedOcr.includes("l'externalisation"));
  assert.ok(cleanedOcr.includes('œuvre'));
  assert.ok(cleanedOcr.includes('Kinshasa'));
  assert.ok(cleanedOcr.includes('financement : Département'));

  const htmlOcr = formatOcrFallbackHtml(noisyOcr);
  assert.ok(htmlOcr.includes('<h3>AVIS DE RECRUTEMENT</h3>'));
  assert.ok(
    htmlOcr.includes(
      '<p>Memisa Belgique est une ONG de coopération qui intervient dans le domaine de la santé et l&#39;externalisation',
    ) ||
      htmlOcr.includes(
        "<p>Memisa Belgique est une ONG de coopération qui intervient dans le domaine de la santé et l'externalisation",
      ),
  );
  assert.ok(htmlOcr.includes('<li>Assurer le suivi comptable et financier avec rigueur dans les provinces.</li>'));
  assert.equal(htmlOcr.includes('<ul></ul>'), false);

  // 3. Suppression CRLF / NBSP / répétition titre dans formatCleanOfferHtml & rich-text
  const wrappedOnem =
    'Contrôleur de Gestion\r\n\u00a0\r\nLe titulaire du poste mettra en œuvre et\r\nmaintiendra à jour les procédures légales.\r\n\r\nClassification : Maitrise\r\nDate limite : 15-01-2027';
  const cleanHtml = formatCleanOfferHtml(wrappedOnem, { title: 'Contrôleur de Gestion' });
  assert.equal(cleanHtml.includes('\r'), false);
  assert.equal(cleanHtml.includes('\u00a0'), false);
  assert.ok(
    cleanHtml.includes(
      '<p>Le titulaire du poste mettra en œuvre et maintiendra à jour les procédures légales.</p>',
    ),
  );
  assert.ok(cleanHtml.includes('<p><strong>Classification :</strong> Maitrise</p>'));

  const webHtml = plainTextToHtml(
    'Première ligne coupée\r\nde la phrase.\r\n\r\n- Point un\r\nsuite du point.\r\n<ul></ul>',
  );
  assert.ok(webHtml.includes('<p>Première ligne coupée de la phrase.</p>'));
  assert.ok(webHtml.includes('<li>Point un suite du point.</li>'));

  const sanitized = sanitizeRichHtml(
    '<h3>Missions</h3>\r\n<ul></ul><p>Texte\u00a0valide.</p><p></p>',
  );
  assert.equal(/<ul>\s*<\/ul>/.test(sanitized), false);
  assert.equal(sanitized.includes('\r'), false);
  assert.equal(sanitized.includes('\u00a0'), false);
});

test('optimisations ISR & squelettes de chargement sur le portail public /emploi', async () => {
  const [emploiPage, salairesPage, emploiLayout] = await Promise.all([
    readFile(path.join(ROOT, 'apps/web/src/app/emploi/page.tsx'), 'utf8'),
    readFile(path.join(ROOT, 'apps/web/src/app/emploi/salaires/page.tsx'), 'utf8'),
    readFile(path.join(ROOT, 'apps/web/src/app/emploi/layout.tsx'), 'utf8'),
  ]);
  assert.doesNotMatch(emploiPage, /force-dynamic/);
  assert.match(emploiPage, /export const revalidate = 60/);
  assert.doesNotMatch(salairesPage, /force-dynamic/);
  assert.match(salairesPage, /export const revalidate = 300/);
  assert.match(emploiLayout, /\/og\/emploi/);

  assert.ok(existsSync(path.join(ROOT, 'apps/web/src/app/og/emploi/route.tsx')));
  assert.ok(existsSync(path.join(ROOT, 'apps/web/src/app/emploi/loading.tsx')));
  assert.ok(existsSync(path.join(ROOT, 'apps/web/src/app/emploi/[slug]/loading.tsx')));
});

test('parseurs offres Remote Afrique (Himalayas, WeWorkRemotely, RemoteOK, Remotive, Jobicy)', () => {
  assert.equal(isAfricaFriendlyRemoteLocation(['Poland'], [1]), false);
  assert.equal(isAfricaFriendlyRemoteLocation('US Only'), false);
  assert.equal(isAfricaFriendlyRemoteLocation('Worldwide'), true);
  assert.equal(isAfricaFriendlyRemoteLocation(['South Africa', 'Kenya']), true);
  assert.equal(isAfricaFriendlyRemoteLocation([], [1, 2]), true);
  assert.equal(isAfricaFriendlyRemoteLocation([], [-8, -7]), false);

  const him = parseHimalayasJobsJson({
    jobs: [
      {
        title: 'Ignored Poland Role',
        companyName: 'Acme PL',
        locationRestrictions: ['Poland'],
        timezoneRestrictions: [1],
        guid: 'https://himalayas.app/companies/acme/jobs/pl?utm_source=api',
        description: '<p>Restricted to Poland.</p>',
      },
      {
        title: 'Senior Fullstack Engineer',
        companyName: 'AfricaTech',
        companyLogo: 'https://cdn.example.com/logo.png',
        locationRestrictions: ['Africa', 'Nigeria'],
        timezoneRestrictions: [1],
        guid: 'https://himalayas.app/companies/africatech/jobs/fs?utm_source=api',
        applicationLink: 'https://himalayas.app/companies/africatech/jobs/fs?utm_source=api',
        description: '<p>Build distributed platforms across Africa.</p>',
      },
    ],
  });
  assert.equal(him.length, 1);
  assert.equal(him[0].workMode, 'REMOTE');
  assert.equal(him[0].city, 'Télétravail (Afrique)');
  assert.equal(him[0].sourceUrl, 'https://himalayas.app/companies/africatech/jobs/fs');

  const wwr = parseWeWorkRemotelyRss(`
    <rss><channel>
      <item>
        <title>USCo: US Sales</title>
        <region>USA Only</region>
        <link>https://weworkremotely.com/remote-jobs/us-sales</link>
        <guid>https://weworkremotely.com/remote-jobs/us-sales</guid>
      </item>
      <item>
        <media:content url="https://wwr.example.com/logo.png" type="image/png" />
        <title>CloudCo: Support Engineer</title>
        <region>Anywhere in the World</region>
        <type>Full-Time</type>
        <skills>Linux, APIs</skills>
        <description>&lt;p&gt;Help customers globally.&lt;/p&gt;</description>
        <link>https://weworkremotely.com/remote-jobs/support?utm_source=rss</link>
        <guid>https://weworkremotely.com/remote-jobs/support</guid>
      </item>
    </channel></rss>
  `);
  assert.equal(wwr.length, 1);
  assert.equal(wwr[0].employerName, 'CloudCo');
  assert.equal(wwr[0].title, 'Support Engineer');
  assert.equal(wwr[0].employerLogoUrl, 'https://wwr.example.com/logo.png');

  const rok = parseRemoteOkJson([
    { last_updated: 123 },
    { position: 'US Eng', company: 'US', location: 'US Only', url: 'https://remoteok.com/1' },
    {
      position: 'Backend Engineer',
      company: 'GlobalOps',
      location: 'Worldwide',
      url: 'https://remoteok.com/2',
      description: '<p>Scale APIs worldwide.</p>',
    },
  ]);
  assert.equal(rok.length, 1);
  assert.equal(rok[0].sourceKind, 'REMOTEOK');

  const rem = parseRemotiveJson({
    jobs: [
      {
        title: 'EU Designer',
        company_name: 'EUX',
        candidate_required_location: 'Europe Only',
        url: 'https://remotive.com/1',
      },
      {
        title: 'Product Manager',
        company_name: 'WorldCo',
        candidate_required_location: 'Worldwide',
        url: 'https://remotive.com/2',
        description: '<p>Lead product roadmap.</p>',
      },
    ],
  });
  assert.equal(rem.length, 1);
  assert.equal(rem[0].sourceKind, 'REMOTIVE');

  const jobicy = parseJobicyJson({
    jobs: [
      { jobTitle: 'UK Lead', companyName: 'UKCo', jobGeo: 'UK', url: 'https://jobicy.com/1' },
      {
        jobTitle: 'Data Analyst',
        companyName: 'EmeaCo',
        jobGeo: 'EMEA',
        url: 'https://jobicy.com/2',
        jobDescription: '<p>Analyze metrics across EMEA.</p>',
      },
    ],
  });
  assert.equal(jobicy.length, 1);
  assert.equal(jobicy[0].sourceKind, 'JOBICY');
});
