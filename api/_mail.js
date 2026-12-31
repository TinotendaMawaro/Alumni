// Emails sent through https://resend.com: the member card and sign-in codes.
import { serverRpc } from './_db.js';

const RESEND_URL = 'https://api.resend.com/emails';
const RESEND_COOLDOWN_MS = 60 * 60 * 1000; // a member can re-request once an hour

const env = (k) => process.env[k] || '';
const pad = (n) => String(n).padStart(4, '0');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const mailConfigured = () => !!env('RESEND_API_KEY');

const send = async ({ to, subject, html, text }) => {
  const sent = await fetch(RESEND_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env('MAIL_FROM') || 'SHT Alumni <members@schotoalumni.co.zw>', to: [to], subject, html, text }),
  });
  if (!sent.ok) console.error('Resend error', sent.status, await sent.text().catch(() => ''));
  return sent.ok;
};

const cardHtml = ({ name, code, since, photo, site }) => {
  const initials = esc(
    String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?'
  );
  const avatar = photo
    ? `<img src="${esc(photo)}" width="72" height="72" alt="" style="display:block;width:72px;height:72px;border-radius:50%;border:3px solid #facc15;object-fit:cover">`
    : `<div style="width:72px;height:72px;border-radius:50%;border:3px solid #facc15;background:#7c3aed;color:#fff;font:700 26px/72px Arial,sans-serif;text-align:center">${initials}</div>`;

  return `<!DOCTYPE html><html><body style="margin:0;background:#0f0a1f;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#e2e8f0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
  <tr><td style="padding:0 4px 18px;font:700 20px Arial,sans-serif;color:#fff">Welcome to the Alumni Community, ${esc(String(name || '').split(' ')[0] || 'member')}!</td></tr>
  <tr><td style="padding:0 4px 20px;font:14px/1.6 Arial,sans-serif;color:#cbd5e1">
    Thank you for becoming a member of the School of Hospitality &amp; Tourism Alumni. Your official membership number is
    <strong style="color:#facc15;font-family:'Courier New',monospace">${esc(code)}</strong>. Here is your digital member card:
  </td></tr>
  <tr><td>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#3b0764;background-image:linear-gradient(135deg,#2e1065,#5b21b6 55%,#1e1b4b);border:2px solid #facc15;border-radius:18px">
      <tr><td style="padding:22px 24px 6px">
        <div style="font:700 10px Arial,sans-serif;letter-spacing:3px;color:#facc15;text-transform:uppercase">School of Hospitality &amp; Tourism</div>
        <div style="font:700 13px Arial,sans-serif;color:#fff;letter-spacing:1px;margin-top:2px">ALUMNI MEMBER</div>
      </td></tr>
      <tr><td style="padding:14px 24px">
        <table role="presentation" cellpadding="0" cellspacing="0"><tr>
          <td valign="middle">${avatar}</td>
          <td valign="middle" style="padding-left:16px">
            <div style="font:700 18px Arial,sans-serif;color:#fff">${esc(name)}</div>
            <div style="font:12px Arial,sans-serif;color:#cbd5e1;margin-top:3px">Member since ${esc(since)}</div>
          </td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:6px 24px 22px">
        <div style="font:10px Arial,sans-serif;letter-spacing:2px;color:#a5b4fc;text-transform:uppercase">Membership No.</div>
        <div style="font:700 28px 'Courier New',monospace;color:#facc15;letter-spacing:3px">${esc(code)}</div>
        <div style="font:700 11px Arial,sans-serif;color:#6ee7b7;margin-top:6px">&#9679; ACTIVE MEMBER</div>
      </td></tr>
    </table>
  </td></tr>
  <tr><td align="center" style="padding:24px 0 8px">
    <a href="${esc(site)}/?view=community" style="display:inline-block;background:#facc15;color:#2e1065;font:700 14px Arial,sans-serif;text-decoration:none;padding:13px 26px;border-radius:12px">Enter the Alumni Community</a>
  </td></tr>
  <tr><td style="padding:12px 4px 0;font:12px/1.6 Arial,sans-serif;color:#94a3b8">
    Sign in to the Community with this email address to join professional discussions, find opportunities and use the alumni marketplace.
    You can download your card any time from the Community.
  </td></tr>
</table></td></tr></table></body></html>`;
};

/** Email a member their card. Returns { status, body } for an HTTP response. */
export const sendCard = async (email, { resend = false } = {}) => {
  if (!mailConfigured()) return { status: 501, body: { error: 'Email delivery is not configured' } };
  const m = await serverRpc('server_card', { p_email: email, p_mark_sent: false });
  if (!m?.membershipNumber) return { status: 404, body: { error: 'No issued membership for this email' } };

  const last = Date.parse(m.sentAt || '');
  if (Number.isFinite(last)) {
    if (!resend) return { status: 200, body: { ok: true, skipped: 'already sent' } };
    if (Date.now() - last < RESEND_COOLDOWN_MS) {
      return { status: 429, body: { error: 'Your card was emailed recently. Please check your inbox (and spam folder).' } };
    }
  }

  const photo = /^https:\/\//.test(m.photo || '') ? m.photo : null; // mail apps block inline images
  const code = `SCH${pad(m.membershipNumber)}`;
  const since = new Date(m.memberSince || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const site = (env('SITE_URL') || 'https://schotoalumni.co.zw').replace(/\/$/, '');
  const ok = await send({
    to: m.email,
    subject: `Your SHT Alumni membership: ${code}`,
    html: cardHtml({ name: m.name || email.split('@')[0], code, since, photo, site }),
    text: `Welcome to the Alumni Community! Your membership number is ${code} (member since ${since}). Enter the Community: ${site}/?view=community`,
  });
  if (!ok) return { status: 502, body: { error: 'The email could not be sent right now.' } };
  await serverRpc('server_card', { p_email: email, p_mark_sent: true }).catch(() => {});
  return { status: 200, body: { ok: true } };
};

export const sendSignInCode = ({ to, name, code }) =>
  send({
    to,
    subject: `${code} is your SHT Alumni sign-in code`,
    html: `<p>Hello ${esc(name)},</p><p>Your sign-in code is:</p><p style="font:700 32px 'Courier New',monospace;letter-spacing:6px">${esc(code)}</p><p>It expires in 10 minutes. If you did not ask for it, you can ignore this email. Never share this code.</p>`,
    text: `Hello ${name}, your SHT Alumni sign-in code is ${code}. It expires in 10 minutes. Never share this code.`,
  });
