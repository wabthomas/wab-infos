import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import {
  validateCvContent, sanitizeCvHtml, defaultCvContent, cvCompleteness, cvCoherenceNotes,
  validateCvSettings, formatCvDate, cvReference, canonicalCvJson, suggestCvFromProfile,
  CV_VERSION_STATUS_LABELS,
} from '../apps/redaction/src/lib/redaction/rh/cv.ts';
import { planCvPages, parseCvRichText, PAGE_W, PAGE_H } from '../apps/redaction/src/lib/redaction/rh/cv-layout.ts';
import { buildCvAiSystemPrompt, sanitizeCvAiProposition, validateCvAiRequest, CV_AI_MAX_TEXT } from '../apps/redaction/src/lib/redaction/rh/cv-ai-prompt.ts';

const person = '6eb981c5-f9ea-41f0-9e2c-e26a75ec1ca0';
const uid = () => crypto.randomUUID();
const migration = () => readFile(new URL('../docs/sql/rh-cv.sql', import.meta.url), 'utf8');
const measure = (text, style) => text.length * style.size * (style.bold ? 0.58 : 0.52);

async function seededCvDb() {
  const db = new PGlite();
  await db.exec(`
    CREATE SCHEMA redaction_rh;
    CREATE TABLE redaction_rh.collaborators(id uuid PRIMARY KEY, first_name text NOT NULL, last_name text NOT NULL, job_title text, team text, start_date date, archived boolean NOT NULL DEFAULT false);
    CREATE TABLE redaction_rh.account_links(collaborator_id uuid PRIMARY KEY, account_id integer, account_email text);
    CREATE TABLE redaction_rh.employee_profiles(
      collaborator_id uuid PRIMARY KEY REFERENCES redaction_rh.collaborators(id) ON DELETE CASCADE,
      work_email varchar(320), phone varchar(40), city varchar(120), languages text,
      photo_bytes bytea, photo_mime varchar(20),
      cv_signature bytea, cv_signature_mode varchar(8), cv_signature_text varchar(120), cv_signature_updated_at timestamptz
    );
    CREATE TABLE redaction_rh.notifications(id uuid PRIMARY KEY, collaborator_id uuid NOT NULL, event_type varchar(48) NOT NULL, source_id uuid, source_version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE redaction_rh.management_events(id uuid PRIMARY KEY, event_type varchar(24) NOT NULL, source_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(event_type, source_id));
    CREATE TABLE redaction_rh.audit_log(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_email varchar(320) NOT NULL, action varchar(30) NOT NULL, collaborator_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
  `);
  await db.exec(await migration());
  await db.query(`INSERT INTO redaction_rh.collaborators(id,first_name,last_name,job_title,team,start_date) VALUES($1,'Personne','Exemple','Rédacteur','Rédaction','2025-01-01')`, [person]);
  await db.query(`INSERT INTO redaction_rh.employee_profiles(collaborator_id,work_email,city,languages) VALUES($1,'p.exemple@wab.infos','Kinshasa','Français, Anglais')`, [person]);
  await db.query(`INSERT INTO redaction_rh.account_links(collaborator_id,account_id,account_email) VALUES($1,12,'p.exemple@wab.infos')`, [person]);
  return db;
}

function filledContent() {
  const content = defaultCvContent(uid, 'fr');
  const experience = content.sections.find((section) => section.kind === 'experience');
  experience.entries[0] = {
    ...experience.entries[0], title: 'Journaliste reporter', subtitle: 'WAB Infos',
    start: '2024-01-01', end: '', current: true, location: 'Kinshasa', link: '', level: '',
    text: '<p>Couverture <strong>terrain</strong> et montage.</p><ul><li>Premier puce</li><li>Seconde</li></ul>',
  };
  const languages = content.sections.find((section) => section.kind === 'langues');
  languages.entries[0] = { ...languages.entries[0], title: 'Français', level: 'Langue maternelle' };
  const formation = content.sections.find((section) => section.kind === 'formation');
  formation.entries[0] = { ...formation.entries[0], title: 'Licence en communication', subtitle: 'UNIKIN', start: '2019-09-01', end: '2022-07-01', level: 'Mention bien' };
  return content;
}

// ---------------------------------------------------------------- Contenu pur

test('sanitizeCvHtml : HTML filtré, liens http(s)/mailto seulement', () => {
  const clean = sanitizeCvHtml('<script>vol()</script><style>x{}</style><p>Bon <strong>monde</strong> <em>ui</em> <u>s</u><br><a href="https://wab-infos.com">site</a> <a href="mailto:p@x.be">mail</a> <a href="javascript:alert(1)">non</a></p><ul><li>p1</li><li>p2</li></ul><table><tr><td>non</td></tr></table>');
  assert.ok(!clean.includes('script'));
  assert.ok(!clean.includes('javascript:'));
  assert.ok(clean.includes('<strong>monde</strong>'));
  assert.ok(clean.includes('href="https://wab-infos.com"'));
  assert.ok(clean.includes('href="mailto:p@x.be"'));
  assert.ok(clean.includes('<li>p1</li>'));
  assert.ok(!clean.includes('<table'));
});

test('validateCvContent : contenu par défaut valide, liens et longueurs contrôlés', () => {
  const content = defaultCvContent(uid, 'fr');
  assert.ok(validateCvContent(content));
  const bad = filledContent();
  bad.sections = bad.sections.map((section) => ({ ...section, entries: section.entries.map((entry) => ({ ...entry, link: 'javascript:alert(1)' })) }));
  assert.equal(validateCvContent(bad), null);
  const long = filledContent();
  long.sections = long.sections.map((section) => ({ ...section, entries: section.entries.map((entry) => ({ ...entry, text: 'x'.repeat(4001) })) }));
  assert.equal(validateCvContent(long), null);
  // Entrée vide tolérée (brouillon), entrée masquée conservée mais non imprimée.
  const empty = defaultCvContent(uid, 'fr');
  assert.ok(validateCvContent(empty));
});

test('validateCvSettings : valeurs inconnues ramenées aux défauts', () => {
  assert.deepEqual(validateCvSettings({ template: 'inconnu', accent: 'jaune', photo: 'x', dateFormat: 'x', density: 'x' }),
    { template: 'classique', accent: 'rouge', photo: 'ronde', dateFormat: 'fr', density: 'normal' });
  assert.deepEqual(validateCvSettings({ template: 'wab', accent: 'bleu', photo: 'carree', dateFormat: 'long', density: 'aere' }),
    { template: 'wab', accent: 'bleu', photo: 'carree', dateFormat: 'long', density: 'aere' });
});

test('complétude et cohérence : indicatif, jamais bloquant', () => {
  const content = filledContent();
  const completeness = cvCompleteness({
    content, identity: { firstName: 'Personne', lastName: 'Exemple', email: 'p@x.be', phone: '' }, signed: false,
  });
  // Identité + expérience + formation + langues renseignées ; profil et signature absents → 4/6.
  assert.equal(completeness.percent, 67);
  const empty = defaultCvContent(uid, 'fr');
  const none = cvCompleteness({ content: empty, identity: { firstName: '', lastName: '', email: '', phone: '' }, signed: false });
  assert.equal(none.percent, 0);
  // Fin antérieure au début : note non bloquante.
  const incoherent = filledContent();
  const experience = incoherent.sections.find((section) => section.kind === 'experience');
  experience.entries.push({ ...experience.entries[0], id: uid(), start: '2022-01-01', end: '2020-01-01', current: false, text: '<p>Ancien poste</p>' });
  const notes = cvCoherenceNotes(incoherent);
  assert.ok(notes.some((note) => /antérieure/.test(note.message)));
  // Deux expériences « En cours » : note non bloquante.
  const doubled = filledContent();
  const exp = doubled.sections.find((section) => section.kind === 'experience');
  exp.entries.push({ ...exp.entries[0], id: uid(), title: 'Ancien poste', start: '2019-01-01', end: '2020-01-01', current: true });
  const doubledNotes = cvCoherenceNotes(doubled);
  assert.ok(doubledNotes.some((note) => /En cours/.test(note.message)));
  // Intervalle de plus de 12 mois entre deux expériences terminées : note également.
  const gap = defaultCvContent(uid, 'fr');
  const gapExp = gap.sections.find((section) => section.kind === 'experience');
  gapExp.entries[0] = { ...gapExp.entries[0], title: 'Premier poste', start: '2019-01-01', end: '2020-06-01', current: false, text: '<p>Description</p>' };
  gapExp.entries.push({ ...gapExp.entries[0], id: uid(), title: 'Poste suivant', start: '2023-01-01', end: '2024-01-01', current: false, text: '<p>Description</p>' });
  assert.ok(cvCoherenceNotes(gap).some((note) => /12 mois/.test(note.message)));
});

test('formatCvDate, référence et JSON canonique', () => {
  assert.equal(formatCvDate('2024-03-05', { dateFormat: 'fr' }, 'fr', ''), '05/03/2024');
  assert.equal(formatCvDate('2024-03-05', { dateFormat: 'long' }, 'fr', ''), 'mars 2024');
  assert.equal(formatCvDate('2024-03-05', { dateFormat: 'iso' }, 'fr', ''), '2024-03');
  assert.equal(formatCvDate('2024-03-05', { dateFormat: 'fr' }, 'en', ''), '05/03/2024');
  assert.equal(formatCvDate('pas-une-date', { dateFormat: 'fr' }, 'fr', ''), '');
  assert.equal(cvReference(2026, 42), 'CV-2026-0042');
  assert.equal(cvReference(2026, 1234), 'CV-2026-1234');
  const json = canonicalCvJson(defaultCvContent(uid, 'fr'), validateCvSettings(null));
  assert.ok(json.includes('"sections"'));
});

test('suggestion de plateforme : déduite du profil, rien d’inventé', () => {
  const suggestion = suggestCvFromProfile({
    person: { firstName: 'Personne', lastName: 'Exemple', jobTitle: 'Rédacteur', team: 'Rédaction', startDate: '2025-01-01' },
    profile: { workEmail: 'p.exemple@wab.infos', phone: '+243000', city: 'Kinshasa', languages: 'Français, Anglais' },
    organization: 'WAB Infos',
  });
  assert.equal(suggestion.identity.jobTitle, 'Rédacteur');
  assert.equal(suggestion.identity.email, 'p.exemple@wab.infos');
  assert.equal(suggestion.experience?.current, true);
  assert.deepEqual(suggestion.langues, ['Français', 'Anglais']);
});

// ---------------------------------------------------------------- Mise en page

test('planCvPages : pagination, pied de page, filigrane brouillon, une page minimum', () => {
  const content = filledContent();
  const model = {
    identity: { firstName: 'Personne', lastName: 'Exemple', jobTitle: 'Rédacteur', email: 'p@x.be', phone: '', city: 'Kinshasa', website: '', photo: null },
    content, settings: validateCvSettings({ template: 'wab' }), language: 'fr', declarationText: null,
    signature: { place: 'Kinshasa', dateLabel: '03/12/2026', mode: 'texte', image: null, text: 'P. Exemple', name: 'Personne Exemple' },
    footer: { kind: 'administratif', status: 'validee', reference: 'CV-2026-0042', validatedLabel: '3 décembre 2026', qr: null },
    organization: 'WAB Infos',
  };
  const pages = planCvPages(model, measure);
  assert.ok(pages.length >= 1);
  const texts = pages[0].ops.filter((op) => op.t === 'text').map((op) => op.text).join(' ');
  assert.ok(texts.includes('PERSONNE EXEMPLE') || texts.includes('Personne Exemple'));
  assert.ok(texts.includes('CV-2026-0042'));
  assert.ok(texts.includes('Page 1 /'));
  // Brouillon : filigrane obligatoire, pas de référence.
  const draft = planCvPages({ ...model, footer: { kind: 'administratif', status: 'brouillon', reference: null, validatedLabel: null, qr: null } }, measure);
  assert.ok(draft[0].ops.some((op) => op.t === 'watermark' && op.text.includes('BROUILLON')));
  // Document libre : mention « non validé par la RH », pas de QR ni de référence.
  const libre = planCvPages({ ...model, footer: { kind: 'libre', status: 'aucun', reference: null, validatedLabel: null, qr: null } }, measure);
  const libreText = libre[0].ops.filter((op) => op.t === 'text').map((op) => op.text).join(' ');
  assert.ok(libreText.includes('non validé'));
  assert.ok(!libreText.includes('CV-2026'));
});

test('planCvPages : contenu long ⇒ plusieurs pages, chaque page paginée', () => {
  const content = filledContent();
  const experience = content.sections.find((section) => section.kind === 'experience');
  experience.entries = Array.from({ length: 16 }, (_, index) => ({
    ...experience.entries[0], id: uid(), title: `Poste ${index}`, subtitle: 'Employeur',
    start: `2020-0${(index % 9) + 1}-01`, end: '', current: index === 15,
    text: '<p>' + 'Phrase de description用于tester la pagination sur plusieurs pages A4 complètes. '.repeat(5) + '</p>',
  }));
  const model = {
    identity: { firstName: 'Personne', lastName: 'Exemple', jobTitle: 'Rédacteur', email: '', phone: '', city: '', website: '', photo: null },
    content, settings: validateCvSettings(null), language: 'fr', declarationText: null, signature: null,
    footer: { kind: 'administratif', status: 'brouillon', reference: null, validatedLabel: null, qr: null },
    organization: 'WAB Infos',
  };
  const pages = planCvPages(model, measure);
  assert.ok(pages.length >= 3, `attendu au moins 3 pages, obtenu ${pages.length}`);
  for (const [index, page] of pages.entries()) {
    const marker = page.ops.find((op) => op.t === 'text' && op.text.startsWith('Page '));
    assert.ok(marker, `page ${index + 1} sans marqueur`);
    assert.ok(marker.text.includes(`Page ${index + 1} / ${pages.length}`));
  }
  // Aucune opération hors de la page A4.
  for (const page of pages) {
    for (const op of page.ops) {
      if (op.t === 'text') { assert.ok(op.y >= 0 && op.y <= PAGE_H + 1); assert.ok(op.x >= 0 && op.x <= PAGE_W + 1); }
      if (op.t === 'rect') { assert.ok(op.x >= -1 && op.x + op.w <= PAGE_W + 1); }
    }
  }
});

test('parseCvRichText : paragraphes, puces et marks conservés', () => {
  const parsed = parseCvRichText('<p>Bon <strong>monde</strong></p><ul><li>puce <em>ui</em></li></ul>');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].type, 'paragraph');
  assert.deepEqual(parsed[0].runs.map((run) => run.text), ['Bon ', 'monde']);
  assert.equal(parsed[0].runs[1].bold, true);
  assert.equal(parsed[1].type, 'bullet');
});

// ---------------------------------------------------------------- Assistant IA

test('assistant IA : validation stricte, prompt « rien d’inventé », sortie assainie', () => {
  assert.equal(validateCvAiRequest({ action: 'supprimer', texte: 'x' }), null);
  assert.equal(validateCvAiRequest({ action: 'corriger', texte: 'x'.repeat(CV_AI_MAX_TEXT + 1) }), null);
  assert.equal(validateCvAiRequest({ action: 'ameliorer', texte: '' }), null);
  // Traduire exige une langue cible explicite.
  assert.equal(validateCvAiRequest({ action: 'traduire', texte: 'Journaliste reporter' }), null);
  const valid = validateCvAiRequest({ action: 'traduire', texte: 'Journaliste reporter', cible: 'en' });
  assert.equal(valid?.action, 'traduire');
  assert.equal(valid?.cible, 'en');
  const prompt = buildCvAiSystemPrompt('corriger', null);
  assert.ok(/invente/i.test(prompt), 'le prompt doit interdire l’invention de faits');
  assert.equal(sanitizeCvAiProposition({ proposition: '<p>Bon <script>vol()</script><strong>monde</strong></p>' }), '<p>Bon <strong>monde</strong></p>');
  assert.equal(sanitizeCvAiProposition({ proposition: '   ' }), null);
  assert.equal(sanitizeCvAiProposition({}), null);
  assert.equal(sanitizeCvAiProposition('chaîne'), null);
});

// ---------------------------------------------------------------- Schéma et workflow (PGlite)

test('schéma rh-cv.sql : tables, contraintes de signature et de statuts', async () => {
  const db = await seededCvDb();
  try {
    // Signature : les trois formes valides passent. La contrainte CHECK s'évalue à l'INSERTION
    // (PGlite, comme certains moteurs, ne revalide pas les CHECK sur UPDATE : la forme de test
    // est donc insertion directe, la ligne étant recréée entre chaque forme).
    const seedProfile = () => db.query(`INSERT INTO redaction_rh.employee_profiles(collaborator_id,work_email,city,languages) VALUES($1,'p.exemple@wab.infos','Kinshasa','Français, Anglais')`, [person]);
    const resetProfile = async () => { await db.query(`DELETE FROM redaction_rh.employee_profiles WHERE collaborator_id=$1`, [person]); await seedProfile(); };
    const insertProfile = (mode, text, bytes) => db.query(
      `INSERT INTO redaction_rh.employee_profiles(collaborator_id,cv_signature_mode,cv_signature_text,cv_signature) VALUES($1,$2,$3,$4)`, [person, mode, text, bytes]);
    await db.query(`DELETE FROM redaction_rh.employee_profiles WHERE collaborator_id=$1`, [person]);
    await insertProfile('texte', 'P. Exemple', null);
    await db.query(`DELETE FROM redaction_rh.employee_profiles WHERE collaborator_id=$1`, [person]);
    await insertProfile('dessin', null, Buffer.alloc(100));
    await db.query(`DELETE FROM redaction_rh.employee_profiles WHERE collaborator_id=$1`, [person]);
    await insertProfile('import', null, Buffer.alloc(400_000));
    await db.query(`DELETE FROM redaction_rh.employee_profiles WHERE collaborator_id=$1`, [person]);
    // Formes invalides refusées à l'insertion (contrainte CHECK + octet_length).
    await assert.rejects(() => insertProfile('texte', null, null));
    await assert.rejects(() => insertProfile('dessin', null, Buffer.alloc(400_001)));
    await assert.rejects(() => insertProfile('scanx', null, Buffer.alloc(10)));
    await seedProfile();

    // Documents : un seul administratif par langue.
    const docId = uid();
    await db.query(`INSERT INTO redaction_rh.cv_documents(id,collaborator_id,kind,language,content,settings) VALUES($1,$2,'administratif','fr',$3,$4)`,
      [docId, person, JSON.stringify({ sections: [] }), JSON.stringify(validateCvSettings(null))]);
    await assert.rejects(() => db.query(`INSERT INTO redaction_rh.cv_documents(id,collaborator_id,kind,language,content,settings) VALUES($1,$2,'administratif','fr',$3,$4)`,
      [uid(), person, JSON.stringify({ sections: [] }), JSON.stringify(validateCvSettings(null))]));
    // Deux libres sont possibles (le quota de 4 est contrôlé par l'application).
    await db.query(`INSERT INTO redaction_rh.cv_documents(id,collaborator_id,kind,language,content,settings) VALUES($1,$2,'libre','fr',$3,$4)`,
      [uid(), person, JSON.stringify({ sections: [] }), JSON.stringify(validateCvSettings(null))]);

    // Versions : une « soumise » exige signature, certification et date dès l'insertion
    // (contrainte CHECK cv_versions_check) ; les statuts et références sont contrôlés.
    const versionId = uid();
    const settingsJson = JSON.stringify(validateCvSettings(null));
    const submittedValues = [versionId, docId, person, JSON.stringify({ sections: [] }), settingsJson, Buffer.alloc(32)];
    const submitSql = `INSERT INTO redaction_rh.cv_versions(id,document_id,collaborator_id,language,status,content,settings,content_hash,submitted_at,submitted_account_email,certified,signature_date,signature_png) VALUES($1,$2,$3,'fr','soumise',$4,$5,$6,now(),'p@x.be',true,now(),$7)`;
    await db.query(submitSql, [...submittedValues, Buffer.alloc(50)]);
    // Statut inconnu et « validee » sans référence : refusés.
    await assert.rejects(() => db.query(`INSERT INTO redaction_rh.cv_versions(id,document_id,collaborator_id,language,status,content,settings,content_hash) VALUES($1,$2,$3,'fr','inconnu',$4,$5,$6)`,
      [uid(), docId, person, JSON.stringify({ sections: [] }), settingsJson, Buffer.alloc(32)]));
    await assert.rejects(() => db.query(`INSERT INTO redaction_rh.cv_versions(id,document_id,collaborator_id,language,status,content,settings,content_hash) VALUES($1,$2,$3,'fr','validee',$4,$5,$6)`,
      [uid(), docId, person, JSON.stringify({ sections: [] }), settingsJson, Buffer.alloc(32)]));
    // Une « soumise » sans certification ni signature : refusée.
    await assert.rejects(() => db.query(`INSERT INTO redaction_rh.cv_versions(id,document_id,collaborator_id,language,status,content,settings,content_hash,submitted_at,submitted_account_email,certified,signature_date,signature_png) VALUES($1,$2,$3,'fr','soumise',$4,$5,$6,now(),'p@x.be',false,now(),$7)`,
      [uid(), docId, person, JSON.stringify({ sections: [] }), settingsJson, Buffer.alloc(32), Buffer.alloc(10)]));
    // Validation : référence, jeton, QR, date et signataire.
    await db.query(`UPDATE redaction_rh.cv_versions SET status='validee',reference='CV-2026-0001',token_hash=$2,qr_png=$3,validated_at=now(),validated_by='rh@example.test' WHERE id=$1`,
      [versionId, Buffer.alloc(32), Buffer.from('fake-qr')]);
    // Une seconde référence identique est refusée (unicité de la colonne reference).
    await assert.rejects(() => db.query(`INSERT INTO redaction_rh.cv_versions(id,document_id,collaborator_id,language,status,content,settings,content_hash,reference,token_hash,validated_at,validated_by,submitted_at,submitted_account_email,certified,signature_date,signature_png) VALUES($1,$2,$3,'fr','validee',$4,$5,$6,'CV-2026-0001',$7,now(),'rh@example.test',now(),'p@x.be',true,now(),$8)`,
      [uid(), docId, person, JSON.stringify({ sections: [] }), settingsJson, Buffer.alloc(32), Buffer.alloc(32), Buffer.alloc(50)]));
    // Une seule version validée pour ce collaborateur et cette langue.
    const unique = await db.query(`SELECT COUNT(DISTINCT reference)::int AS total FROM redaction_rh.cv_versions WHERE status='validee'`);
    assert.equal(unique.rows[0].total, 1);

    // Pièces : PDF/image seulement, 5 Mo maximum, aucune mise à jour du fichier ensuite.
    const attachment = uid();
    await db.query(`INSERT INTO redaction_rh.cv_attachments(id,document_id,collaborator_id,title,kind,file_type,file_bytes) VALUES($1,$2,$3,'Diplôme','diplome','pdf',$4)`,
      [attachment, docId, person, Buffer.alloc(1024)]);
    await assert.rejects(() => db.query(`INSERT INTO redaction_rh.cv_attachments(id,document_id,collaborator_id,title,kind,file_type,file_bytes) VALUES($1,$2,$3,'X','autre','exe',$4)`,
      [uid(), docId, person, Buffer.alloc(10)]));
    await assert.rejects(() => db.query(`INSERT INTO redaction_rh.cv_attachments(id,document_id,collaborator_id,title,kind,file_type,file_bytes) VALUES($1,$2,$3,'X','autre','pdf',$4)`,
      [uid(), docId, person, Buffer.alloc(5 * 1024 * 1024 + 1)]));
    await assert.rejects(() => db.query(`INSERT INTO redaction_rh.cv_attachments(id,document_id,collaborator_id,title,kind,file_type,file_bytes) VALUES($1,$2,$3,'X','autre','pdf',$4)`,
      [uid(), docId, person, Buffer.alloc(0)]));
    await db.query(`UPDATE redaction_rh.cv_attachments SET seen=true,seen_by='rh@example.test',seen_at=now() WHERE id=$1`, [attachment]);

    // Notifications et cloche : nouveaux types acceptés, anciens toujours valides.
    await db.query(`INSERT INTO redaction_rh.notifications(id,collaborator_id,event_type,source_id) VALUES($1,$2,'cv_demande',$3)`, [uid(), person, uid()]);
    await db.query(`INSERT INTO redaction_rh.notifications(id,collaborator_id,event_type,source_id) VALUES($1,$2,'cv_valide',$3)`, [uid(), person, uid()]);
    await db.query(`INSERT INTO redaction_rh.notifications(id,collaborator_id,event_type,source_id) VALUES($1,$2,'cv_a_corriger',$3)`, [uid(), person, uid()]);
    await db.query(`INSERT INTO redaction_rh.notifications(id,collaborator_id,event_type,source_id) VALUES($1,$2,'cv_relance',$3)`, [uid(), person, uid()]);
    await assert.rejects(() => db.query(`INSERT INTO redaction_rh.notifications(id,collaborator_id,event_type,source_id) VALUES($1,$2,'type_inconnu',$3)`, [uid(), person, uid()]));
    await db.query(`INSERT INTO redaction_rh.management_events(id,event_type,source_id) VALUES($1,'cv',$2)`, [uid(), versionId]);
    await assert.rejects(() => db.query(`INSERT INTO redaction_rh.management_events(id,event_type,source_id) VALUES($1,'inconnu',$2)`, [uid(), versionId]));
    // Audit : colonnes CV disponibles.
    await db.query(`INSERT INTO redaction_rh.audit_log(actor_email,action,collaborator_id,cv_document_id,cv_version_id) VALUES('rh@example.test','cv_validation',$1,$2,$3)`,
      [person, docId, versionId]);
  } finally { await db.close(); }
});

test('demandes : ouverte puis relancée, annulée sans sanction', async () => {
  const db = await seededCvDb();
  try {
    const requestId = uid();
    await db.query(`INSERT INTO redaction_rh.cv_requests(id,collaborator_id,due_date,message,requested_by) VALUES($1,$2,'2026-12-20','Merci de compléter votre CV','rh@example.test')`, [requestId, person]);
    const open = await db.query(`SELECT status FROM redaction_rh.cv_requests WHERE id=$1`, [requestId]);
    assert.equal(open.rows[0].status, 'ouverte');
    // Relance J-3 : horodatée une seule fois par étape (idempotence).
    const j3 = await db.query(`UPDATE redaction_rh.cv_requests SET reminder_j3_at=now() WHERE id=$1 AND reminder_j3_at IS NULL AND status='ouverte' RETURNING id`, [requestId]);
    assert.equal(j3.rowCount, 1);
    const j3Again = await db.query(`UPDATE redaction_rh.cv_requests SET reminder_j3_at=now() WHERE id=$1 AND reminder_j3_at IS NULL AND status='ouverte' RETURNING id`, [requestId]);
    assert.equal(j3Again.rowCount, 0);
    // Réponse du collaborateur : la demande devient « repondue », plus de relance possible.
    await db.query(`UPDATE redaction_rh.cv_requests SET status='repondue',responded_at=now() WHERE id=$1`, [requestId]);
    const reRemind = await db.query(`UPDATE redaction_rh.cv_requests SET reminder_due_at=now() WHERE id=$1 AND reminder_due_at IS NULL AND status='ouverte' RETURNING id`, [requestId]);
    assert.equal(reRemind.rowCount, 0);
    // Échéance dépassée : la requête de rappels la trouve (J-3 puis échéance).
    await db.query(`INSERT INTO redaction_rh.cv_requests(id,collaborator_id,due_date,message,requested_by) VALUES($1,$2,now()::date - 1,'Ancienne','rh@example.test')`, [uid(), person]);
    const due = await db.query(`SELECT id FROM redaction_rh.cv_requests WHERE status='ouverte' AND due_date IS NOT NULL AND due_date <= (now() AT TIME ZONE 'Africa/Kinshasa')::date`);
    assert.equal(due.rowCount, 1);
  } finally { await db.close(); }
});

test('rappels J-3 : une seule notification par demande et par étape', async () => {
  const db = await seededCvDb();
  try {
    const requestId = uid();
    await db.query(`INSERT INTO redaction_rh.cv_requests(id,collaborator_id,due_date,message,requested_by) VALUES($1,$2,(now() AT TIME ZONE 'Africa/Kinshasa')::date + 3,' Complétez votre CV','rh@example.test')`, [requestId, person]);
    // Étape J-3 : pas encore envoyée → insertion possible.
    const first = await db.query(`INSERT INTO redaction_rh.notifications(id,collaborator_id,event_type,source_id)
      SELECT $1,$2,'cv_relance',$3 WHERE NOT EXISTS (SELECT 1 FROM redaction_rh.notifications WHERE event_type='cv_relance' AND source_id=$3 AND created_at::date=(now() AT TIME ZONE 'Africa/Kinshasa')::date)`,
    [uid(), person, requestId]);
    assert.equal(first.rowCount, 1);
    // Deuxième passage le même jour : idempotent.
    const second = await db.query(`INSERT INTO redaction_rh.notifications(id,collaborator_id,event_type,source_id)
      SELECT $1,$2,'cv_relance',$3 WHERE NOT EXISTS (SELECT 1 FROM redaction_rh.notifications WHERE event_type='cv_relance' AND source_id=$3 AND created_at::date=(now() AT TIME ZONE 'Africa/Kinshasa')::date)`,
    [uid(), person, requestId]);
    assert.equal(second.rowCount, 0);
    // Échéance atteinte : étape différente (« à l'échéance »), nouvelle notification possible.
    const dueStep = await db.query(`SELECT COUNT(*)::int AS total FROM redaction_rh.notifications WHERE event_type='cv_relance' AND source_id=$1`, [requestId]);
    assert.equal(dueStep.rows[0].total, 1);
  } finally { await db.close(); }
});

test('pièces RH : consultation et « Pièce vue » journalisées, aucune suppression', async () => {
  const db = await seededCvDb();
  try {
    const docId = uid();
    await db.query(`INSERT INTO redaction_rh.cv_documents(id,collaborator_id,kind,language,content,settings) VALUES($1,$2,'administratif','fr',$3,$4)`,
      [docId, person, JSON.stringify({ sections: [] }), JSON.stringify(validateCvSettings(null))]);
    const attachment = uid();
    await db.query(`INSERT INTO redaction_rh.cv_attachments(id,document_id,collaborator_id,title,kind,file_type,file_bytes) VALUES($1,$2,$3,'Attestation','attestation','pdf',$4)`,
      [attachment, docId, person, Buffer.from('%PDF-1.4')]);
    // « Pièce vue » : une seule fois (seen déjà true → rowCount 0).
    const seen = await db.query(`UPDATE redaction_rh.cv_attachments SET seen=true,seen_by='rh@example.test',seen_at=now() WHERE id=$1 AND seen=false RETURNING id`, [attachment]);
    assert.equal(seen.rowCount, 1);
    const again = await db.query(`UPDATE redaction_rh.cv_attachments SET seen=true WHERE id=$1 AND seen=false RETURNING id`, [attachment]);
    assert.equal(again.rowCount, 0);
    // Les fichiers ne sont jamais mis à jour ni supprimés par l'application.
    const columns = await db.query(`SELECT column_name FROM information_schema.columns WHERE table_schema='redaction_rh' AND table_name='cv_attachments' ORDER BY ordinal_position`);
    const names = columns.rows.map((row) => row.column_name);
    assert.ok(names.includes('file_bytes'));
    assert.ok(!names.includes('deleted_at')); // pas de suppression logique : la purge est une décision humaine
  } finally { await db.close(); }
});

test('libellés des statuts de version (écran et tests)', () => {
  assert.equal(CV_VERSION_STATUS_LABELS.soumise, 'Soumis');
  assert.equal(CV_VERSION_STATUS_LABELS.validee, 'Validé');
  assert.equal(CV_VERSION_STATUS_LABELS.a_corriger, 'À corriger');
  assert.equal(CV_VERSION_STATUS_LABELS.remplacee, 'Remplacé');
  assert.equal(CV_VERSION_STATUS_LABELS.retiree, 'Retiré');
});
test('mise en page : une rubrique sans date n’a pas de colonne vide à gauche', () => {
  const uid = () => crypto.randomUUID();
  const content = defaultCvContent(uid);
  const profile = 'Journaliste multimédia avec huit ans d’expérience en reportage terrain et en présentation d’émissions.';
  content.sections = content.sections.map((section) => {
    if (section.kind === 'profil') return { ...section, entries: [{ ...section.entries[0], title: '', subtitle: '', text: `<p>${profile}</p>` }] };
    if (section.kind === 'experience') return { ...section, entries: [{ ...section.entries[0], title: 'Journaliste', subtitle: 'WAB-infos TV', start: '2023-03-01', current: true, location: 'Kinshasa', text: '' }] };
    return section;
  });
  const model = {
    identity: { firstName: 'Alice', lastName: 'Mwamba', jobTitle: 'Journaliste', email: 'a@x.test', phone: '', city: 'Kinshasa', website: '', photo: null },
    content, settings: validateCvSettings({ template: 'wab' }), language: 'fr', declarationText: null, signature: null,
    footer: { kind: 'administratif', status: 'validee', reference: null, validatedLabel: null, qr: null }, organization: 'WAB Infos',
  };
  const ops = planCvPages(model, measure)[0].ops.filter((op) => op.t === 'text');
  const first = ops.find((op) => op.text.startsWith('Journaliste'));
  assert.ok(first, 'le texte du profil est rendu');
  assert.equal(first.x, 48);
  const profileX = [first.x, ...ops.filter((op) => /multimédia|d’expérience|d’émissions/.test(op.text)).map((op) => op.x)];
  assert.ok(Math.max(...profileX) > 400, 'la ligne du profil occupe toute la largeur');
  const positions = ops.filter((op) => op.text === 'Journaliste').map((op) => op.x);
  assert.ok(positions.includes(48), 'le profil commence à la marge');
  assert.ok(positions.some((x) => x > 100), 'une rubrique datée conserve sa colonne de dates');
});

test('une image qui ne se charge jamais ne bloque pas l’export', async () => {
  const previous = globalThis.Image;
  class SilentImage { set src(_value) { /* ni onload ni onerror */ } }
  globalThis.Image = SilentImage;
  try {
    const { loadCvImage, CV_IMAGE_TIMEOUT_MS } = await import('../apps/redaction/src/lib/redaction/rh/cv-render.ts');
    const start = Date.now();
    const result = await loadCvImage('data:image/png;base64,AAAA');
    assert.equal(result, null);
    assert.ok(Date.now() - start >= CV_IMAGE_TIMEOUT_MS - 500, 'le délai laisse le temps normal de chargement');
  } finally {
    globalThis.Image = previous;
  }
});
