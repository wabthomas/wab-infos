import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const {
  WHATSAPP_EVENTS, WHATSAPP_EVENT_INFO, WHATSAPP_CONSENT_TEXT, WHATSAPP_CONSENT_VERSION, WHATSAPP_TEMPLATES,
  WHATSAPP_AUTH_TEMPLATE, WHATSAPP_AUTH_TEMPLATE_KEY,
  normalizeWhatsAppNumber, formatInternationalPhoneInput, formatWhatsAppNumber, maskWhatsAppNumber, formatWhatsAppAmount,
  whatsAppOptInFromRow, whatsAppCanSend, whatsAppEnabledForRow, whatsAppTemplateFor, whatsAppEventUrl, whatsAppCategory,
  whatsAppEventForNotification,
} = await import('../apps/redaction/src/lib/redaction/rh/whatsapp.ts');

const { validateWhatsAppSettings, whatsAppMessagePayload } = await import('../apps/redaction/src/lib/redaction/rh/whatsapp-settings.ts');

const settings = { phoneNumberId: '123456789', graphVersion: 'v23.0', templateLanguage: 'fr' };

test('les événements demandés existent avec un libellé et une catégorie', () => {
  assert.deepEqual([...WHATSAPP_EVENTS], ['paiement', 'prestation_validee', 'rapport_disponible', 'retrait_reussi', 'retrait_echoue', 'retrait_annule', 'nouveau_message']);
  assert.deepEqual(WHATSAPP_EVENT_INFO.map((info) => info.category), ['paiements', 'prestations', 'documents', 'paiements', 'paiements', 'paiements', 'chat']);
});

test('un numéro international est normalisé, jamais inventé', () => {
  assert.equal(normalizeWhatsAppNumber('+243 970 123 456'), '243970123456');
  assert.equal(normalizeWhatsAppNumber('243-970-123-456'), '243970123456');
  assert.equal(normalizeWhatsAppNumber('(243) 970 123 456'), '243970123456');
  assert.equal(normalizeWhatsAppNumber('0970123456'), null, 'un numéro national sans indicatif est refusé');
  assert.equal(normalizeWhatsAppNumber('12345'), null);
  assert.equal(normalizeWhatsAppNumber(null), null);
  assert.equal(normalizeWhatsAppNumber('2439701234567890123'), null);
  assert.equal(formatWhatsAppNumber('243970123456'), '+243970123456');
});

test('le numéro journalisé est masqué', () => {
  const masked = maskWhatsAppNumber('243970123456');
  assert.equal(masked, '243 •••••• 56');
  assert.equal(maskWhatsAppNumber('12345'), '•••••');
});

test('le consentement doit être daté et à la version courante', () => {
  const base = { consented: true, version: WHATSAPP_CONSENT_VERSION, consentedAt: '2026-12-01T08:00:00.000Z', number: '243970123456' };
  assert.equal(whatsAppCanSend(whatsAppOptInFromRow(base)), true);
  assert.equal(whatsAppCanSend(whatsAppOptInFromRow({ ...base, consentedAt: null })), false);
  assert.equal(whatsAppCanSend(whatsAppOptInFromRow({ ...base, consented: false })), false);
  assert.equal(whatsAppCanSend(whatsAppOptInFromRow({ ...base, version: 0 })), false, 'une ancienne version du texte est à reconfirmer');
  assert.equal(whatsAppCanSend(whatsAppOptInFromRow({ ...base, number: '0970' })), false);
});

test('le texte de consentement cite le canal, l’émetteur et le retrait possible', () => {
  assert.match(WHATSAPP_CONSENT_TEXT, /WhatsApp/);
  assert.match(WHATSAPP_CONSENT_TEXT, /Wab-infos/);
  assert.match(WHATSAPP_CONSENT_TEXT, /retirer cet accord/i);
});

test('chaque événement a un modèle Meta nommé et un écran cible', () => {
  for (const event of WHATSAPP_EVENTS) {
    const content = whatsAppTemplateFor({ event, firstName: 'Amina', amount: null, currency: null, includeAmount: false, currencyFirst: true });
    assert.match(content.key, /^wab_rh_[a-z_]+$/);
    assert.ok(content.key.length <= 512);
    assert.deepEqual(content.parameters, ['Amina']);
    assert.match(whatsAppEventUrl(event), /^\/mon-rh\/[a-z-]+$/);
    assert.ok(WHATSAPP_TEMPLATES.some((template) => template.key === content.key));
  }
  assert.equal(whatsAppCategory('nouveau_message'), 'chat');
  assert.equal(whatsAppCategory('prestation_validee'), 'prestations');
  assert.equal(whatsAppCategory('rapport_disponible'), 'documents');
  assert.equal(whatsAppCategory('retrait_echoue'), 'paiements');
});

test('chaque notification de retrait garde son issue', () => {
  assert.equal(whatsAppEventForNotification('retrait'), null, 'retrait seul ne dit pas si c’est payé, refusé ou annulé');
  assert.equal(whatsAppEventForNotification('retrait_reussi'), 'retrait_reussi');
  assert.equal(whatsAppEventForNotification('retrait_echoue'), 'retrait_echoue');
  assert.equal(whatsAppEventForNotification('retrait_annule'), 'retrait_annule');
  assert.equal(whatsAppEventForNotification('remuneration'), 'paiement');
  assert.equal(whatsAppEventForNotification('historical'), 'paiement');
  assert.equal(whatsAppEventForNotification('prestation_approved'), 'prestation_validee');
  assert.equal(whatsAppEventForNotification('prestation_rejected'), null);
  assert.equal(whatsAppEventForNotification('document_available'), 'rapport_disponible');
  assert.equal(whatsAppEventForNotification('absence'), null);
});

test('sans montant, le modèle ne contient aucune variable financière', () => {
  const content = whatsAppTemplateFor({ event: 'retrait_reussi', firstName: 'Amina', amount: '120.00', currency: 'USD', includeAmount: false, currencyFirst: true });
  assert.equal(content.key, 'wab_rh_retrait_reussi');
  assert.equal(content.hasAmount, false);
  assert.deepEqual(content.parameters, ['Amina']);
  const payload = whatsAppMessagePayload(settings, content, '243970123456');
  assert.equal(payload.type, 'template');
  assert.equal(payload.to, '243970123456');
  assert.equal(payload.template.name, 'wab_rh_retrait_reussi');
  assert.deepEqual(payload.template.components, [{ type: 'body', parameters: [{ type: 'text', text: 'Amina' }] }]);
});

test('avec montant, le modèle dédié est choisi et le montant est borné', () => {
  const content = whatsAppTemplateFor({ event: 'retrait_reussi', firstName: 'Amina', amount: '120.00', currency: 'USD', includeAmount: true, currencyFirst: true });
  assert.equal(content.key, 'wab_rh_retrait_reussi_montant');
  assert.equal(content.hasAmount, true);
  assert.deepEqual(content.parameters, ['Amina', '120,00 USD']);
  const cdf = whatsAppTemplateFor({ event: 'paiement', firstName: 'Amina', amount: '250000', currency: 'CDF', includeAmount: true, currencyFirst: false });
  assert.deepEqual(cdf.parameters, ['Amina', '250 000,00 CDF']);
  assert.equal(formatWhatsAppAmount('12.5', 'USD', true), '12,50 USD');
  assert.equal(formatWhatsAppAmount('15000', 'CDF', false), '15 000,00 CDF');
  assert.equal(formatWhatsAppAmount('1234567.89', 'USD', true), '1 234 567,89 USD');
  assert.throws(() => formatWhatsAppAmount('1234567.891', 'USD', true), 'trois décimales refusées');
  assert.throws(() => formatWhatsAppAmount('12 OR 1=1', 'USD', true));
  assert.throws(() => formatWhatsAppAmount('12', 'EUR', true));
  const withoutAmount = whatsAppTemplateFor({ event: 'retrait_reussi', firstName: 'Amina', amount: null, currency: 'USD', includeAmount: true, currencyFirst: true });
  assert.equal(withoutAmount.key, 'wab_rh_retrait_reussi', 'montant introuvable : on n’invente pas de chiffre');
});

test('le prénom ne peut pas casser le modèle', () => {
  const content = whatsAppTemplateFor({ event: 'paiement', firstName: '   ', amount: null, currency: null, includeAmount: false, currencyFirst: true });
  assert.deepEqual(content.parameters, ['cher collaborateur']);
  const long = whatsAppTemplateFor({ event: 'paiement', firstName: 'A'.repeat(200), amount: null, currency: null, includeAmount: false, currencyFirst: true });
  assert.equal(long.parameters[0].length, 60);
});

test('les modèles déclarés couvrent exactement les accents utilisés', () => {
  const keys = WHATSAPP_TEMPLATES.map((template) => template.key);
  assert.equal(new Set(keys).size, keys.length, 'aucun doublon');
  assert.equal(keys.filter((key) => key.endsWith('_montant')).length, 4, 'paiement et les trois issues de retrait');
  for (const template of WHATSAPP_TEMPLATES.filter((item) => item.hasAmount)) {
    assert.match(template.body, /\{\{2\}\} \{\{3\}\}/);
  }
});

test('les notifications WhatsApp sont actives par défaut si numéro international valide et pas de refus', () => {
  assert.equal(whatsAppEnabledForRow({ consented: null, version: null, consentedAt: null, number: '+243991234567' }), true);
  assert.equal(whatsAppEnabledForRow({ consented: false, version: WHATSAPP_CONSENT_VERSION, consentedAt: null, number: '+243991234567' }), false);
  assert.equal(whatsAppEnabledForRow({ consented: null, version: null, consentedAt: null, number: '0991234567' }), false);
  assert.equal(whatsAppEnabledForRow({ consented: null, version: null, consentedAt: null, number: null }), false);
  assert.equal(whatsAppEnabledForRow({ consented: true, version: WHATSAPP_CONSENT_VERSION, consentedAt: '2026-12-01T08:00:00.000Z', number: '+243991234567' }), true);
});

test('formatInternationalPhoneInput normalise les numéros locaux RDC 0... en +243...', () => {
  assert.equal(formatInternationalPhoneInput('0991234567'), '+243991234567');
  assert.equal(formatInternationalPhoneInput('081 234 56 78'), '+243812345678');
  assert.equal(formatInternationalPhoneInput('00243 991 234 567'), '+243991234567');
  assert.equal(formatInternationalPhoneInput('243991234567'), '+243991234567');
  assert.equal(formatInternationalPhoneInput('+243991234567'), '+243991234567');
  assert.equal(formatInternationalPhoneInput('12345'), null);
  assert.equal(formatInternationalPhoneInput(''), null);
  assert.equal(WHATSAPP_AUTH_TEMPLATE_KEY, 'wab_rh_code_connexion');
  assert.match(WHATSAPP_AUTH_TEMPLATE.body, /\{\{1\}\}/);
});

test('les réglages refusent un identifiant ou un jeton mal formé', () => {
  assert.equal(validateWhatsAppSettings(null), null);
  assert.equal(validateWhatsAppSettings({ phoneNumberId: 'abc' }), null);
  assert.equal(validateWhatsAppSettings({ phoneNumberId: '123456789', graphVersion: '23' }), null);
  assert.equal(validateWhatsAppSettings({ phoneNumberId: '123456789', businessAccountId: 'abc' }), null);
  const meta = validateWhatsAppSettings({ phoneNumberId: '123456789', graphVersion: 'v23.0', enabled: true });
  assert.equal(meta.enabled, true);
  assert.equal(meta.templateLanguage, 'fr');
  assert.equal(meta.token, undefined, 'un jeton vide ne remplace pas celui enregistré');
  const withAccount = validateWhatsAppSettings({ settings: { phoneNumberId: '123456789', businessAccountId: '987654321', token: 'jeton-factice' } });
  assert.equal(withAccount.businessAccountId, '987654321');
  assert.equal(withAccount.token, 'jeton-factice');
});

test('migration SQL WhatsApp OTP & modification téléphone admin', async () => {
  const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');
  const db = new PGlite();
  try {
    await db.exec(await read('../docs/sql/rh-initial.sql'));
    await db.exec(await read('../docs/sql/rh-whatsapp-login-otp.sql'));
    const person = '01234567-89ab-cdef-0123-456789abcdef';
    await db.query(
      `INSERT INTO redaction_rh.collaborators (id,first_name,last_name,job_title,team,contract_status) VALUES ($1,'A','B','Journaliste','Rédaction','Salarié')`,
      [person],
    );
    await db.query(
      `INSERT INTO redaction_rh.whatsapp_login_codes (id,collaborator_id,account_id,account_email,phone_digits,code_hash,expires_at)
       VALUES ('11111111-1111-4111-8111-111111111111',$1,42,'a@wab-infos.com','243991234567','abc',now()+interval '10 minutes')`,
      [person],
    );
    const res = await db.query(`SELECT account_id, phone_digits, attempts FROM redaction_rh.whatsapp_login_codes WHERE collaborator_id=$1`, [person]);
    assert.equal(res.rows[0].account_id, 42);
    assert.equal(res.rows[0].phone_digits, '243991234567');
    assert.equal(res.rows[0].attempts, 0);
  } finally {
    await db.close();
  }

  const [identityAdmin, waSettingsUi, loginForm] = await Promise.all([
    read('../apps/redaction/src/components/redaction/rh/identity-admin.tsx'),
    read('../apps/redaction/src/components/redaction/rh/rh-whatsapp-settings.tsx'),
    read('../apps/redaction/src/components/redaction/redaction-login-form.tsx'),
  ]);
  assert.match(identityAdmin, /Enregistrer le téléphone/);
  assert.match(waSettingsUi, /WHATSAPP_AUTH_TEMPLATE/);
  assert.match(loginForm, /Recevoir le code sur WhatsApp/);
  assert.match(loginForm, /\/api\/redaction\/auth\/whatsapp\/verify/);
});
