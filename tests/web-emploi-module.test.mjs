import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFile(path.join(ROOT, rel), 'utf8');

function loadTsModule(relPath, customMocks = {}) {
  const fullPath = path.join(ROOT, relPath);
  const source = ts.sys.readFile(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (customMocks[specifier]) return customMocks[specifier];
    if (specifier === '@/lib/emploi/config') {
      return loadTsModule('apps/web/src/lib/emploi/config.ts', customMocks);
    }
    return require(specifier);
  };
  const fn = new Function('require', 'module', 'exports', transpiled.outputText);
  fn(localRequire, mod, mod.exports);
  return mod.exports;
}

test('liste blanche proxy /api/emploi autorise uniquement les routes publiques sûres vers RH', () => {
  const { isAllowedEmploiProxyPath, getEmploiApiBaseUrl, getPublishJobHref } = loadTsModule(
    'apps/web/src/lib/emploi/config.ts'
  );

  // GET publics autorisés
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs']), true);
  assert.equal(isAllowedEmploiProxyPath('GET', ['media', '550e8400-e29b-41d4-a716-446655440000']), true);
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs', 'categories']), true);
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs', 'salary-index']), true);
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs', 'comptable-kinshasa-123']), true);
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs', 'comptable-kinshasa-123', 'similar']), true);
  assert.equal(isAllowedEmploiProxyPath('GET', ['job-applications', 'track', 'tok_abc123']), true);
  assert.equal(isAllowedEmploiProxyPath('GET', ['job-alerts', 'unsubscribe', 'unsub_123']), true);
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs-seo', 'availability', 'slug-1']), true);
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs-seo', 'companies', 'rawbank']), true);
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs-seo', 'places', 'finance', 'kinshasa']), true);

  // POST publics autorisés
  assert.equal(isAllowedEmploiProxyPath('POST', ['jobs', 'comptable-1', 'view']), true);
  assert.equal(isAllowedEmploiProxyPath('POST', ['jobs', 'comptable-1', 'report']), true);
  assert.equal(isAllowedEmploiProxyPath('POST', ['jobs', 'comptable-1', 'apply']), true);
  assert.equal(isAllowedEmploiProxyPath('POST', ['job-alerts']), true);
  assert.equal(isAllowedEmploiProxyPath('POST', ['jobs-ai', 'salary-estimate']), true);

  // Routes privées, admin, méthodes non supportées & path traversal bloqués
  assert.equal(isAllowedEmploiProxyPath('GET', ['users', 'me']), false);
  assert.equal(isAllowedEmploiProxyPath('GET', ['employers', 'me']), false);
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs', 'saved']), false);
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs', 'saved', 'mine']), false);
  assert.equal(isAllowedEmploiProxyPath('GET', ['job-alerts', 'mine']), false);
  assert.equal(isAllowedEmploiProxyPath('DELETE', ['jobs', 'comptable-1']), false);
  assert.equal(isAllowedEmploiProxyPath('POST', ['jobs', '..', 'apply']), false);
  assert.equal(isAllowedEmploiProxyPath('GET', ['jobs', 'a/b']), false);

  // Pointe vers l'API RH de wab-infos, sans aucune dépendance wab-market
  assert.ok(getEmploiApiBaseUrl().endsWith('/api/redaction/public/emploi'));
  assert.equal(getPublishJobHref(), '/contact?sujet=emploi');
});

test('buildJobPostingJsonLd et jsonLdToScriptText produisent un schema Google Jobs sûr', () => {
  const { buildJobPostingJsonLd, jsonLdToScriptText } = loadTsModule(
    'apps/web/src/lib/emploi/seo.ts',
    {
      '@/config/site': {
        siteConfig: {
          name: 'Wab-infos',
          url: 'https://wab-infos.com',
        },
      },
    }
  );

  const jsonLd = buildJobPostingJsonLd(
    {
      id: 'job-1',
      slug: 'dev-fullstack-kinshasa',
      title: 'Développeur <script>alert(1)</script> Fullstack',
      summary: 'Poste basé à Kinshasa',
      description: 'Développement Next.js et NestJS',
      status: 'APPROVED',
      contractType: 'CDI',
      workMode: 'REMOTE',
      seniority: 'MID',
      city: 'Kinshasa',
      district: 'Gombe',
      country: 'RD Congo',
      countryCode: 'CD',
      salaryMin: 1200,
      salaryMax: 1800,
      salaryCurrency: 'USD',
      salaryPeriod: 'MONTH',
      salaryDisclosed: true,
      salaryNegotiable: false,
      isRemote: true,
      isPromoted: false,
      isVerifiedEmployer: true,
      publishedAt: '2026-12-20T10:00:00.000Z',
      expiresAt: '2027-01-20T10:00:00.000Z',
      applies: 3,
      views: 42,
      category: { slug: 'informatique', name: 'Informatique' },
      employer: {
        id: 'emp-1',
        slug: 'wab-tech',
        name: 'Wab Tech',
        logo: null,
        isVerified: true,
        city: 'Kinshasa',
        country: 'RD Congo',
      },
      shop: null,
      skills: [],
      requirements: [],
      responsibilities: ['Concevoir les APIs'],
      benefits: [],
      languages: ['Français'],
      educationLevel: null,
      experienceYearsMin: 3,
      experienceYearsMax: 5,
      vacancyCount: 1,
      address: null,
      applyChannels: ['WAB_FORM'],
      applyUrl: null,
      applyInstructions: null,
      requireCoverLetter: false,
      requireCv: true,
      allowGuestApply: true,
      screeningQuestions: null,
    },
    'https://wab-infos.com'
  );

  assert.equal(jsonLd['@type'], 'JobPosting');
  assert.equal(jsonLd.employmentType, 'FULL_TIME');
  assert.equal(jsonLd.jobLocationType, 'TELECOMMUTE');
  assert.equal(jsonLd.url, 'https://wab-infos.com/emploi/dev-fullstack-kinshasa');
  assert.equal(
    jsonLd.hiringOrganization.sameAs,
    'https://wab-infos.com/emploi/entreprises/wab-tech'
  );
  assert.equal(jsonLd.baseSalary.currency, 'USD');
  assert.equal(jsonLd.baseSalary.value.minValue, 1200);
  assert.equal(jsonLd.baseSalary.value.maxValue, 1800);

  const serialized = jsonLdToScriptText(jsonLd);
  assert.equal(serialized.includes('<script>'), false);
  assert.ok(serialized.includes('\\u003cscript>'));
});

test('sanitizeRichHtml et plainTextToHtml nettoient le HTML et structurent le texte brut', () => {
  const { sanitizeRichHtml, plainTextToHtml } = loadTsModule(
    'apps/web/src/lib/emploi/rich-text.ts'
  );

  const cleaned = sanitizeRichHtml(
    '<p>Mission principale&nbsp;: piloter la comptabilité.</p><script>evil()</script><ul><li>Bilan</li></ul>'
  );
  assert.equal(cleaned.includes('<script>'), false);
  assert.equal(cleaned.includes('evil()'), false);
  assert.equal(cleaned.includes('&nbsp;'), false);
  assert.ok(cleaned.includes('Mission principale : piloter la comptabilité.'));

  const html = plainTextToHtml('MISSIONS :\n- Tenir la caisse\n- Produire les états');
  assert.ok(html.includes('<h3>MISSIONS</h3>'));
  assert.ok(html.includes('<ul><li>Tenir la caisse</li><li>Produire les états</li></ul>'));
});

test('routes, composants, navigation et sitemap Emploi sont en place dans apps/web', async () => {
  const requiredFiles = [
    'apps/web/src/app/api/emploi/[...path]/route.ts',
    'apps/web/src/app/emploi/layout.tsx',
    'apps/web/src/app/emploi/page.tsx',
    'apps/web/src/app/emploi/[slug]/layout.tsx',
    'apps/web/src/app/emploi/[slug]/page.tsx',
    'apps/web/src/app/emploi/[slug]/postuler/page.tsx',
    'apps/web/src/app/emploi/[slug]/[city]/page.tsx',
    'apps/web/src/app/emploi/entreprises/[slug]/page.tsx',
    'apps/web/src/app/emploi/salaires/page.tsx',
    'apps/web/src/app/emploi/suivi/[token]/page.tsx',
    'apps/web/src/app/emploi/offre-retiree/page.tsx',
    'apps/web/src/app/emploi/feed.rss/route.ts',
    'apps/web/src/app/emploi/sitemap.xml/route.ts',
    'apps/web/src/app/emploi/sitemaps/[file]/route.ts',
    'apps/web/src/app/og/job/[slug]/route.tsx',
    'apps/web/src/components/emploi/emploi-mobile-header.tsx',
    'apps/web/src/components/emploi/emploi-subnav.tsx',
    'apps/web/src/components/emploi/job-apply-view.tsx',
    'apps/web/src/components/emploi/job-card.tsx',
    'apps/web/src/components/emploi/job-description.tsx',
    'apps/web/src/components/emploi/job-alert-box.tsx',
    'apps/web/src/components/emploi/jobs-search-view.tsx',
    'apps/web/src/components/emploi/job-detail-view.tsx',
    'apps/web/src/components/emploi/salary-index-view.tsx',
    'apps/web/src/components/emploi/application-tracking-view.tsx',
  ];

  for (const rel of requiredFiles) {
    assert.ok(existsSync(path.join(ROOT, rel)), `Fichier manquant : ${rel}`);
  }

  const [header, footer, sitemapData, jobCard, jobDetail, jobsSearchView, emploiSubnav, mobileNav, emploiMobileHeader] =
    await Promise.all([
      read('apps/web/src/components/layout/header.tsx'),
      read('apps/web/src/components/layout/footer.tsx'),
      read('apps/web/src/lib/sitemap-data.ts'),
      read('apps/web/src/components/emploi/job-card.tsx'),
      read('apps/web/src/components/emploi/job-detail-view.tsx'),
      read('apps/web/src/components/emploi/jobs-search-view.tsx'),
      read('apps/web/src/components/emploi/emploi-subnav.tsx'),
      read('apps/web/src/components/layout/mobile-bottom-nav.tsx'),
      read('apps/web/src/components/emploi/emploi-mobile-header.tsx'),
    ]);

  assert.match(header, /href="\/emploi"/);
  assert.match(header, /href="\/tv\?tab=live"/);
  assert.match(header, /EmploiMobileHeader/);
  assert.match(emploiMobileHeader, /href="\/"/);
  assert.match(emploiMobileHeader, /Actualités/);
  assert.match(mobileNav, /id:\s*'emploi'/);
  assert.match(mobileNav, /label:\s*'Emploi'/);
  assert.doesNotMatch(mobileNav, /Direct TV/);
  assert.match(mobileNav, /Navigation Emploi mobile/);
  assert.match(mobileNav, /href:\s*'\/'/);
  assert.match(emploiSubnav, /hidden[\s\S]*md:block/);
  assert.match(footer, /href="\/emploi"/);
  assert.match(sitemapData, /\/emploi\/sitemap\.xml/);
  assert.match(sitemapData, /\/emploi\/salaires/);
  assert.match(jobCard, /export function formatSalary/);
  assert.match(jobCard, /export function CompanyLogo/);
  assert.match(jobDetail, /<CompanyLogo/);
  assert.match(jobDetail, /Documents de l&apos;offre/);
  assert.match(jobDetail, /Avis officiel/);
  assert.match(jobDetail, /\/postuler/);
  assert.doesNotMatch(jobDetail, />En bref</);
  assert.doesNotMatch(jobDetail, /Envoyer ma candidature/);
  assert.doesNotMatch(jobDetail, /Offre collectée depuis/);
  assert.doesNotMatch(jobsSearchView, /bg-\[var\(--gradient-hero\)\]/);
  assert.doesNotMatch(emploiSubnav, /bg-\[var\(--gradient-hero\)\]/);
  assert.match(jobsSearchView, /bg-\[#1d3557\] bg-gradient-to-br/);
});
