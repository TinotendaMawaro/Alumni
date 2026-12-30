// =====================================================================
// POST /api/membership-email  { email, resend? }
// ---------------------------------------------------------------------
// Emails a paid member their membership number and digital member card.
//
// The caller only supplies an email address. Everything in the message
// (name, number, date, photo) is read from the database here, and only
// members with a 'paid' payment and an issued number get an email, so
// this cannot be used to send arbitrary mail.
//
// Needs (Vercel → Settings → Environment Variables):
//   RESEND_API_KEY             API key from https://resend.com
//   MAIL_FROM                  e.g. "SHT Alumni <members@schotoalumni.co.zw>"
//                              (the domain must be verified in Resend)
//   VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY  (already used by the app)
//   SITE_URL                   optional, defaults to https://schotoalumni.co.zw
// =====================================================================

import { handleCors } from './_cors.js';

const RESEND_URL = 'https://api.resend.com/emails';
const RESEND_COOLDOWN_MS = 60 * 60 * 1000; // a member can re-request once an hour

const env = (k) => process.env[k] || '';
const pad = (n) => String(n).padStart(4, '0');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const supabase = async (path, init = {}) => {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL');
  const key = env('SUPABASE_ANON_KEY') || env('VITE_SUPABASE_ANON_KEY');
  if (!url || !key) throw new Error('Supabase is not configured');
  const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}`);
  return res.status === 204 ? null : res.json();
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

export default async function handler(req, res) {
  if (handleCors(req, res, 'POST')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKey = env('RESEND_API_KEY');
  if (!apiKey) return res.status(501).json({ error: 'Email delivery is not configured' });

  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'A valid email is required' });

  try {
    const rows = await supabase(
      `payments?select=id,alumni_name,alumni_email,metadata,created_at&status=eq.paid&alumni_email=ilike.${encodeURIComponent(email)}`
    );
    const issued = (rows || [])
      .filter((r) => Number(r?.metadata?.membershipNumber) > 0)
      .sort((a, b) => Number(a.metadata.membershipNumber) - Number(b.metadata.membershipNumber));
    if (!issued.length) return res.status(404).json({ error: 'No issued membership for this email' });

    const row = issued[0];
    const meta = row.metadata || {};
    const last = Date.parse(meta.membershipEmailSentAt || '');
    if (Number.isFinite(last)) {
      if (!req.body?.resend) return res.status(200).json({ ok: true, skipped: 'already sent' });
      if (Date.now() - last < RESEND_COOLDOWN_MS) {
        return res.status(429).json({ error: 'Your card was emailed recently. Please check your inbox (and spam folder).' });
      }
    }

    let photo = null;
    try {
      const prof = await supabase(`member_profiles?select=avatar_url&email=eq.${encodeURIComponent(email)}`);
      const url = prof?.[0]?.avatar_url;
      if (url && /^https:\/\//.test(url)) photo = url; // inline data: URLs are blocked by most mail apps
    } catch {
      /* photo is optional */
    }

    const code = `SCH${pad(meta.membershipNumber)}`;
    const since = new Date(meta.membershipIssuedAt || row.created_at || Date.now()).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'long', year: 'numeric',
    });
    const site = (env('SITE_URL') || 'https://schotoalumni.co.zw').replace(/\/$/, '');

    const sent = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env('MAIL_FROM') || 'SHT Alumni <members@schotoalumni.co.zw>',
        to: [row.alumni_email || email],
        subject: `Your SHT Alumni membership: ${code}`,
        html: cardHtml({ name: row.alumni_name || email.split('@')[0], code, since, photo, site }),
        text: `Welcome to the Alumni Community! Your membership number is ${code} (member since ${since}). Enter the Community: ${site}/?view=community`,
      }),
    });
    if (!sent.ok) {
      const detail = await sent.text().catch(() => '');
      console.error('Resend error', sent.status, detail);
      return res.status(502).json({ error: 'The email could not be sent right now.' });
    }

    try {
      await supabase(`payments?id=eq.${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ metadata: { ...meta, membershipEmailSentAt: new Date().toISOString() } }),
      });
    } catch {
      /* non-fatal */
    }

    return res.status(200).json({ ok: true, membershipCode: code });
  } catch (err) {
    console.error('membership-email failed', err);
    return res.status(500).json({ error: 'The email could not be sent right now.' });
  }
}
