import 'server-only';
import nodemailer from 'nodemailer';

/** Même configuration SMTP que l’envoi de documents RH ; null si l’envoi n’est pas configuré. */
export function rhMailTransport() {
  const pass = process.env.SMTP_PASS?.trim();
  if (!pass) return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST?.trim() || 'mail.wab-infos.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE !== 'false',
    auth: { user: process.env.SMTP_USER?.trim() || 'newsletter@wab-infos.com', pass },
  });
}

export const rhMailFrom = () => process.env.SMTP_FROM?.trim() || 'Wab-infos RH <newsletter@wab-infos.com>';

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string));
}
