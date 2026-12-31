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
import { sendCard } from './_mail.js';

export default async function handler(req, res) {
  if (handleCors(req, res, 'POST')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'A valid email is required' });
  try {
    const { status, body } = await sendCard(email, { resend: !!req.body?.resend });
    return res.status(status).json(body);
  } catch (err) {
    console.error('membership-email failed', err);
    return res.status(500).json({ error: 'The email could not be sent right now.' });
  }
}
