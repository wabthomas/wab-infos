#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const eq = line.indexOf('=');
    const key = line.slice(0, eq).trim();
    if (!key || process.env[key]) continue;
    const value = line
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    process.env[key] = value;
  }
}

loadEnvFile(path.join(repoRoot, 'apps/redaction/.env.local'));
loadEnvFile(path.join(repoRoot, 'apps/web/.env.local'));
loadEnvFile(path.join(repoRoot, '.env'));

function resolveModule(pkgName) {
  const bases = [
    path.join(repoRoot, 'apps/redaction/package.json'),
    path.join(repoRoot, 'apps/web/package.json'),
    path.join(repoRoot, 'package.json'),
  ];
  for (const base of bases) {
    if (!fs.existsSync(base)) continue;
    try {
      const req = createRequire(base);
      return req(pkgName);
    } catch {
      // try next workspace package.json
    }
  }
  throw new Error(`Module introuvable: ${pkgName}`);
}

function parseArgs(argv) {
  const out = { title: '', body: '', status: 'test' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--title' && argv[i + 1]) out.title = argv[++i];
    else if (arg === '--body' && argv[i + 1]) out.body = argv[++i];
    else if (arg === '--status' && argv[i + 1]) out.status = argv[++i];
  }
  if (!out.title) {
    out.title =
      out.status === 'recovered'
        ? 'Wab-infos relancé automatiquement'
        : out.status === 'down'
          ? 'ALERTE : Wab-infos hors ligne (503)'
          : 'Test alerte monitoring Wab-infos';
  }
  if (!out.body) {
    const now = new Date().toISOString();
    out.body =
      out.status === 'recovered'
        ? `Le processus web (port 3010) avait cessé de répondre et a été relancé automatiquement par le watchdog à ${now}.`
        : out.status === 'down'
          ? `Le site https://wab-infos.com ne répond pas sur le port 3010 malgré une tentative de relance automatique à ${now}.`
          : `Le watchdog automatique (2 min) et les alertes d'incident Wab-infos sont opérationnels (${now}).`;
  }
  return out;
}

async function sendAlertEmail({ title, body }) {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) {
    return { ok: false, skipped: true, reason: 'smtp_not_configured' };
  }

  const recipients = (
    process.env.OPS_ALERT_EMAIL ||
    [process.env.NEXT_PUBLIC_CONTACT_EMAIL, 'binwabthomas@gmail.com'].filter(Boolean).join(',')
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    return { ok: false, skipped: true, reason: 'no_recipients' };
  }

  const nodemailer = resolveModule('nodemailer');
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  const info = await transporter.sendMail({
    from: `"Monitoring Wab-infos" <${user}>`,
    to: [...new Set(recipients)].join(', '),
    subject: `[Wab-infos Monitoring] ${title}`,
    text: `${title}\n\n${body}\n\nSite: https://wab-infos.com\n`,
  });

  return {
    ok: true,
    recipients: [...new Set(recipients)].length,
    messageId: info.messageId || null,
  };
}

function resolveServiceAccount() {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (json) {
    try {
      const parsed = JSON.parse(json);
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
        };
      }
    } catch {
      return null;
    }
  }
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim()?.replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) return null;
  return { projectId, clientEmail, privateKey };
}

async function sendAdminPush({ title, body }) {
  const sa = resolveServiceAccount();
  const strapiUrl = (process.env.STRAPI_URL || process.env.NEXT_PUBLIC_STRAPI_URL || 'https://cms.app.wab-infos.com').replace(/\/$/, '');
  const strapiToken = process.env.STRAPI_API_TOKEN?.trim();
  if (!sa || !strapiToken) {
    return { ok: false, skipped: true, reason: 'fcm_or_strapi_not_configured' };
  }

  const adminEmails = (process.env.OPS_ALERT_EMAIL || 'binwabthomas@gmail.com,contact@wab-infos.com')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const tokens = new Set();
  for (const email of adminEmails) {
    try {
      const qs = new URLSearchParams({
        'filters[userEmail][$eq]': email,
        'pagination[pageSize]': '20',
        'fields[0]': 'fcmToken',
      });
      const res = await fetch(`${strapiUrl}/api/editor-push-subscriptions?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${strapiToken}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) continue;
      const data = await res.json();
      for (const row of data.data || []) {
        if (row.fcmToken) tokens.add(row.fcmToken);
      }
    } catch {
      // continue to next admin email
    }
  }

  if (tokens.size === 0) {
    return { ok: false, skipped: true, reason: 'no_admin_push_tokens' };
  }

  const { cert, getApps, initializeApp } = resolveModule('firebase-admin/app');
  const { getMessaging } = resolveModule('firebase-admin/messaging');
  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({
          credential: cert(sa),
        });
  const messaging = getMessaging(app);

  let sent = 0;
  let failed = 0;
  for (const token of tokens) {
    try {
      await messaging.send({
        token,
        notification: { title, body },
        data: { title, body, url: 'https://wab-infos.com' },
        android: { priority: 'high' },
      });
      sent += 1;
    } catch {
      failed += 1;
    }
  }

  return { ok: sent > 0, sent, failed };
}

const args = parseArgs(process.argv.slice(2));
const [emailRes, pushRes] = await Promise.allSettled([
  sendAlertEmail(args),
  sendAdminPush(args),
]);

const summary = {
  ok:
    (emailRes.status === 'fulfilled' && emailRes.value.ok) ||
    (pushRes.status === 'fulfilled' && pushRes.value.ok),
  status: args.status,
  email:
    emailRes.status === 'fulfilled'
      ? emailRes.value
      : { ok: false, error: emailRes.reason?.message || 'email_failed' },
  push:
    pushRes.status === 'fulfilled'
      ? pushRes.value
      : { ok: false, error: pushRes.reason?.message || 'push_failed' },
};

console.log(JSON.stringify(summary));
process.exit(summary.ok ? 0 : 1);
