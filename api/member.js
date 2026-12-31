// Member sign-in. POST { email } starts it, POST { email, code } finishes it.
// With MEMBER_EMAIL_CODES=on (Vercel) members must enter a code sent to
// their inbox. While it is off, a paid email address is enough.
import { handleCors } from './_cors.js';
import { emailCodesOn, serverRpc } from './_db.js';
import { sendSignInCode } from './_mail.js';

const NOT_MEMBER =
  'No paid membership was found for this email. Please complete your membership payment to join the Community.';

export default async function handler(req, res) {
  if (handleCors(req, res, 'POST')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').replace(/\D/g, '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });

  try {
    if (emailCodesOn() && !code) {
      const r = await serverRpc('server_member_code', { p_email: email });
      if (r.status === 'not_member') return res.status(404).json({ error: NOT_MEMBER });
      if (r.status !== 'ok') return res.status(429).json({ error: 'Too many codes requested. Please try again in an hour.' });
      if (!(await sendSignInCode({ to: email, name: r.name, code: r.code }))) {
        return res.status(502).json({ error: 'We could not send your code right now. Please try again or contact support.' });
      }
      return res.status(200).json({ status: 'code_sent' });
    }

    const r = await serverRpc('server_member_login', { p_email: email, p_code: code, p_require_code: emailCodesOn() });
    if (r.status === 'ok') return res.status(200).json({ status: 'ok', member: r.member });
    if (r.status === 'wrong') return res.status(401).json({ error: 'That code is not correct. Please check it and try again.' });
    if (r.status === 'expired') return res.status(401).json({ error: 'That code has expired. Please ask for a new one.' });
    return res.status(404).json({ error: NOT_MEMBER });
  } catch (err) {
    console.error('member sign-in failed', err);
    return res.status(500).json({ error: 'Could not verify membership right now. Please try again.' });
  }
}
