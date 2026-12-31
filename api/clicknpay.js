// ClickNPay payments. The server creates each order and asks ClickNPay
// itself whether it was paid, so a browser can never mark a payment as paid.
//   POST ?action=create   { name, email, whatsapp, amount, currency, returnUrl }
//   POST ?action=confirm  { reference, signIn }
import { randomBytes } from 'node:crypto';
import { handleCors, isAllowedOrigin } from './_cors.js';
import { emailCodesOn, serverRpc } from './_db.js';
import { sendCard } from './_mail.js';

const CLICKNPAY_BASE = 'https://backendservices.clicknpay.africa:2081';
const DEFAULT_RETURN_URL = 'https://schotoalumni.co.zw/payment-return';

const gateway = async (path, options = {}) => {
  const response = await fetch(`${CLICKNPAY_BASE}${path}`, { headers: { 'Content-Type': 'application/json' }, ...options });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!response.ok) throw new Error(data.message || data.error || 'ClickNPay request failed');
  return data;
};

// Return payers to the site they started on, but only to a trusted one.
const pickReturnUrl = (requested) => {
  try {
    if (isAllowedOrigin(new URL(requested).origin)) return requested;
  } catch {
    /* missing or invalid */
  }
  return process.env.CLICKNPAY_RETURN_URL || process.env.VITE_CLICKNPAY_RETURN_URL || DEFAULT_RETURN_URL;
};

const create = async (body, res) => {
  // Our own merchant ID only: never one supplied by the browser.
  const publicUniqueId = process.env.CLICKNPAY_PUBLIC_UNIQUE_ID || process.env.VITE_CLICKNPAY_PUBLIC_UNIQUE_ID;
  if (!publicUniqueId) return res.status(500).json({ error: 'Online payment is not configured' });

  const name = String(body.name || '').trim().slice(0, 120);
  const email = String(body.email || '').trim().toLowerCase();
  const whatsapp = String(body.whatsapp || '').trim().slice(0, 40);
  const amount = Math.round(Number(body.amount) * 100) / 100;
  const currency = body.currency === 'ZWL' ? 'ZWL' : 'USD';
  if (!name) return res.status(400).json({ error: 'Please enter your name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (!(amount > 0)) return res.status(400).json({ error: 'A valid amount is required' });

  const reference = `CNP-${Date.now()}-${randomBytes(6).toString('hex').toUpperCase()}`;
  const description = `Alumni Membership for ${name}`;
  const data = await gateway('/payme/orders', {
    method: 'POST',
    body: JSON.stringify({
      channel: 'AUTOMATED',
      clientReference: reference,
      currency,
      customerCharged: true,
      customerPhoneNumber: whatsapp,
      customerEmail: email,
      description,
      multiplePayments: false,
      orderYpe: 'DYNAMIC',
      productsList: [{ description, id: 0, price: amount, productName: description, quantity: 1 }],
      publicUniqueId,
      returnUrl: pickReturnUrl(body.returnUrl),
    }),
  });
  const paymeUrl = data.paymeURL || data.paymeUrl || data.payme_url;
  if (!paymeUrl) return res.status(502).json({ error: 'Payment gateway did not return a payment URL' });

  const saved = data.clientReference || reference;
  await serverRpc('server_payment_create', {
    p_payment: {
      name, email, whatsapp: whatsapp || null, amount, currency, reference: saved,
      methodName: String(body.methodName || '').slice(0, 80) || null,
      transactionId: data.correlator || data.openapiGatewayReference || saved, raw: data,
    },
  });
  return res.status(200).json({ paymeUrl, reference: saved });
};

const confirm = async (body, res) => {
  const reference = String(body.reference || '').trim();
  if (!reference) return res.status(400).json({ error: 'Payment reference is required' });

  const data = await gateway(`/payme/orders/${encodeURIComponent(reference)}`);
  const raw = String(data.status || data.orderStatus || 'PENDING').toUpperCase();
  const status = ['SUCCESS', 'SUCCEEDED'].includes(raw) ? 'paid' : ['FAILED', 'ERROR'].includes(raw) ? 'failed' : 'pending';

  const r = await serverRpc('server_payment_confirm', {
    p_reference: reference, p_status: status, p_raw: data, p_codes_on: emailCodesOn(),
  });
  if (!r.found) return res.status(404).json({ error: 'We could not find this payment. Please contact support.' });
  if (r.status === 'paid') await sendCard(r.member.email).catch((err) => console.error('card email failed', err));

  const member = r.member ? { ...r.member } : null;
  if (member && !body.signIn) delete member.token;
  return res.status(200).json({ status: r.status, member });
};

export default async function handler(req, res) {
  if (handleCors(req, res, 'POST')) return;
  if (req.method !== 'POST') return res.status(400).json({ error: 'Invalid request' });
  const body = req.body || {};
  try {
    if (req.query.action === 'create') return await create(body, res);
    if (req.query.action === 'confirm') return await confirm(body, res);
    return res.status(400).json({ error: 'Invalid request' });
  } catch (err) {
    console.error('clicknpay failed', err);
    return res.status(502).json({ error: 'The payment service could not be reached. Please try again.' });
  }
}
