import 'server-only';
import { db } from './database';
import { RH_FONTS, RH_GRADIENT_STOPS, RH_PALETTE } from './rh-charte';

export interface RhEmailBrand {
  companyName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  logoUrl: string | null;
  siteUrl: string;
}

export interface RhEmailSection {
  label: string;
  value: string;
}

const DEFAULTS: RhEmailBrand = {
  companyName: 'Wab-infos',
  address: 'Kinshasa, République Démocratique du Congo',
  phone: '',
  email: 'redaction@wab-infos.com',
  website: 'https://wab-infos.com',
  logoUrl: null,
  siteUrl: 'https://app.wab-infos.com',
};

let cache: { at: number; value: RhEmailBrand } | null = null;

function appBase(): string {
  return (process.env.REDACTION_APP_URL || process.env.NEXT_PUBLIC_REDACTION_URL || 'https://app.wab-infos.com').replace(/\/$/, '');
}

export async function loadRhEmailBrand(): Promise<RhEmailBrand> {
  if (cache && Date.now() - cache.at < 60_000) return cache.value;
  const brand: RhEmailBrand = { ...DEFAULTS, siteUrl: appBase() };
  try {
    const settings = await db().query("SELECT setting_key,setting_value FROM redaction_rh.organization_settings WHERE setting_key IN ('companyName','companyAddress','companyPhone','companyEmail','companyWebsite')");
    const values = Object.fromEntries(settings.rows.map((row) => [row.setting_key, String(row.setting_value || '').trim()]));
    brand.companyName = values.companyName || brand.companyName;
    brand.address = values.companyAddress || brand.address;
    brand.phone = values.companyPhone || '';
    brand.email = values.companyEmail || brand.email;
    brand.website = values.companyWebsite || brand.website;
    const asset = await db().query("SELECT octet_length(file_bytes) AS size, extract(epoch from updated_at)::bigint AS stamp FROM redaction_rh.organization_assets WHERE asset_key='company-logo'");
    if (asset.rows[0]?.size) brand.logoUrl = `${brand.siteUrl}/api/redaction/rh/organisation/logo-public?v=${asset.rows[0].stamp ?? Date.now()}`;
  } catch { /* base non migrée : valeurs par défaut */ }
  cache = { at: Date.now(), value: brand };
  return brand;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]!));
}

/** Degré de la charte, identique à celui du PDF et de l'écran. */
const GRADIENT = `linear-gradient(90deg,${RH_GRADIENT_STOPS[0]} 0%,${RH_GRADIENT_STOPS[1]} 55%,${RH_GRADIENT_STOPS[2]} 100%)`;

export function renderRhNotificationEmail(input: {
  title: string;
  body: string;
  link: string;
  brand: RhEmailBrand;
  preheader?: string;
  greetingName?: string;
  ctaLabel?: string;
  audience?: 'employee' | 'manager';
  eyebrow?: string;
  sections?: RhEmailSection[];
  footnote?: string;
}): { html: string; text: string } {
  const { brand } = input;
  const title = input.title.slice(0, 140);
  const body = input.body.slice(0, 5000);
  const preheader = escapeHtml(input.preheader || body);
  const year = new Date().getFullYear();
  const websiteLabel = brand.website.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const footerContact = [brand.address, brand.phone, brand.email].filter(Boolean).map(escapeHtml).join(' · ');
  const greetingName = input.greetingName?.trim().slice(0, 60);
  const greeting = greetingName ? `Bonjour ${escapeHtml(greetingName)},` : 'Bonjour,';
  const ctaLabel = input.ctaLabel?.trim().slice(0, 48) || 'Ouvrir Mon espace RH';
  const manager = input.audience === 'manager';
  const badgeLabel = manager ? 'Action requise' : 'Notification';
  const badgeStyle = manager
    ? `background:${RH_PALETTE.amberWash};border:1px solid ${RH_PALETTE.amberLine};color:${RH_PALETTE.amberText};`
    : `background:${RH_PALETTE.roseWash};border:1px solid ${RH_PALETTE.rose};color:${RH_PALETTE.wine};`;
  const eyebrow = (input.eyebrow?.trim() || 'Espace RH').slice(0, 40).toUpperCase();
  const sections = (input.sections ?? []).filter((row) => row.value?.trim()).slice(0, 6);

  const rows = sections.map((row, index) => `
            <tr>
              <td style="padding:11px 0;${index > 0 ? `border-top:1px solid ${RH_PALETTE.line};` : ''}font:600 11px/1.4 ${RH_FONTS.text};letter-spacing:.08em;text-transform:uppercase;color:${RH_PALETTE.muted};">${escapeHtml(row.label)}</td>
              <td align="right" style="padding:11px 0;${index > 0 ? `border-top:1px solid ${RH_PALETTE.line};` : ''}font:700 14px/1.4 ${RH_FONTS.text};color:${RH_PALETTE.ink};">${escapeHtml(row.value)}</td>
            </tr>`).join('');

  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light only" />
  <title>${escapeHtml(title)}</title>
  <style>
    @media only screen and (max-width:620px){
      .rh-shell{padding:12px !important}
      .rh-card{border-radius:16px !important}
      .rh-body{padding:24px 20px !important}
      .rh-head{padding:20px !important}
      .rh-cta a{display:block !important;text-align:center !important}
    }
  </style>
</head>
<body style="margin:0;padding:0;background:${RH_PALETTE.canvas};">
  <div style="display:none;font-size:1px;color:${RH_PALETTE.canvas};line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${RH_PALETTE.canvas};">
    <tr><td class="rh-shell" align="center" style="padding:30px 14px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="rh-card" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid ${RH_PALETTE.line};box-shadow:0 14px 36px rgba(15,23,42,.09);">

        <tr><td style="height:5px;background:${GRADIENT};font-size:0;line-height:0;">&nbsp;</td></tr>

        <tr><td class="rh-head" style="padding:24px 30px 20px;background:#ffffff;border-bottom:1px solid ${RH_PALETTE.line};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td align="left" style="vertical-align:middle;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                <td style="vertical-align:middle;">${brand.logoUrl
                  ? `<img src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.companyName)}" width="52" height="52" style="display:block;width:52px;height:52px;border-radius:14px;object-fit:contain;background:${RH_PALETTE.wash};border:1px solid ${RH_PALETTE.line};" />`
                  : `<span style="display:inline-block;width:52px;height:52px;line-height:52px;text-align:center;border-radius:14px;background:${RH_PALETTE.red};color:#ffffff;font:700 18px ${RH_FONTS.pdfDisplay === 'times' ? 'Georgia,serif' : RH_FONTS.text};">${escapeHtml(brand.companyName.slice(0, 2).toUpperCase())}</span>`}</td>
                <td style="padding-left:13px;vertical-align:middle;">
                  <div style="font:700 17px/1.2 ${RH_FONTS.display};color:${RH_PALETTE.ink};letter-spacing:-.01em;">${escapeHtml(brand.companyName)}</div>
                  <div style="margin-top:4px;font:700 10px/1.2 ${RH_FONTS.text};letter-spacing:.16em;text-transform:uppercase;color:${RH_PALETTE.red};">${eyebrow}</div>
                </td>
              </tr></table>
            </td>
            <td align="right" style="vertical-align:middle;">
              <span style="display:inline-block;padding:6px 11px;border-radius:999px;${badgeStyle}font:700 10px/1 ${RH_FONTS.text};letter-spacing:.08em;text-transform:uppercase;">${badgeLabel}</span>
            </td>
          </tr></table>
        </td></tr>

        <tr><td class="rh-body" style="padding:32px 30px 28px;">
          <p style="margin:0 0 6px;font:600 13px/1.5 ${RH_FONTS.text};color:${RH_PALETTE.muted};">${greeting}</p>
          <h1 style="margin:0 0 14px;font:700 24px/1.32 ${RH_FONTS.display};color:${RH_PALETTE.ink};letter-spacing:-.015em;">${escapeHtml(title)}</h1>
          <div style="width:46px;height:3px;border-radius:999px;background:${RH_PALETTE.red};margin:0 0 18px;font-size:0;line-height:0;">&nbsp;</div>
          <p style="margin:0 0 22px;font:400 15px/1.7 ${RH_FONTS.text};color:${RH_PALETTE.body};white-space:pre-line;">${escapeHtml(body)}</p>
          ${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;border-top:1px solid ${RH_PALETTE.line};border-bottom:1px solid ${RH_PALETTE.line};background:${RH_PALETTE.wash};border-radius:12px;padding:2px 16px;">
            <tr><td style="padding:0 16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table></td></tr>
          </table>` : ''}
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td class="rh-cta" align="left">
            <a href="${escapeHtml(input.link)}" style="display:inline-block;padding:14px 24px;border-radius:12px;background:${RH_PALETTE.red};color:#ffffff;text-decoration:none;font:700 14px/1.2 ${RH_FONTS.text};box-shadow:0 6px 16px rgba(196,30,58,.24);">${escapeHtml(ctaLabel)}</a>
          </td></tr></table>
          ${input.footnote ? `<p style="margin:18px 0 0;font:400 12px/1.65 ${RH_FONTS.text};color:${RH_PALETTE.muted};">${escapeHtml(input.footnote)}</p>` : ''}
          <p style="margin:22px 0 0;padding-top:16px;border-top:1px solid ${RH_PALETTE.line};font:400 11.5px/1.7 ${RH_FONTS.text};color:${RH_PALETTE.muted};">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br /><a href="${escapeHtml(input.link)}" style="color:${RH_PALETTE.red};word-break:break-all;text-decoration:underline;">${escapeHtml(input.link)}</a></p>
        </td></tr>

        <tr><td style="padding:22px 30px 24px;background:${RH_PALETTE.navy};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="vertical-align:top;">
              <div style="font:700 13px/1.4 ${RH_FONTS.display};color:#ffffff;">${escapeHtml(brand.companyName)}</div>
              ${footerContact ? `<div style="margin-top:6px;font:400 11px/1.7 ${RH_FONTS.text};color:rgba(255,255,255,.72);">${footerContact}</div>` : ''}
              <div style="margin-top:2px;font:400 11px/1.7 ${RH_FONTS.text};"><a href="${escapeHtml(brand.website)}" style="color:rgba(255,255,255,.72);text-decoration:underline;">${escapeHtml(websiteLabel)}</a></div>
            </td>
            <td align="right" style="vertical-align:bottom;font:400 10px/1.5 ${RH_FONTS.text};color:rgba(255,255,255,.5);">© ${year}</td>
          </tr></table>
          <div style="margin-top:16px;padding-top:13px;border-top:1px solid rgba(255,255,255,.14);font:400 10px/1.65 ${RH_FONTS.text};color:rgba(255,255,255,.55);">
            Message automatique du service RH. Le rapport est joint en PDF ; aucune donnée bancaire n’est transmise par e-mail. Pour toute question, écrivez à <a href="mailto:${escapeHtml(brand.email)}" style="color:rgba(255,255,255,.8);text-decoration:underline;">${escapeHtml(brand.email)}</a>.
          </div>
        </td></tr>

      </table>
      <div style="max-width:600px;margin:14px auto 0;text-align:center;font:400 10px/1.6 ${RH_FONTS.text};color:${RH_PALETTE.muted};">Cet e-mail vous a été adressé car votre adresse est associée à un compte RH.</div>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    `${brand.companyName} — Espace RH`,
    '',
    greeting,
    '',
    title,
    '',
    body,
    ...(sections.length ? ['', ...sections.map((row) => `${row.label} : ${row.value}`)] : []),
    input.footnote ? `\n${input.footnote}` : '',
    '',
    `${ctaLabel} : ${input.link}`,
    '',
    footerContact,
    brand.website,
    '',
    'Message automatique du service RH. Le rapport est joint en PDF ; aucune donnée bancaire n’est transmise par e-mail.',
  ].filter((line) => line !== undefined).join('\n');
  return { html, text };
}
