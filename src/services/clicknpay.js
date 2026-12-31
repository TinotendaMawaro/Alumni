// ClickNPay is only reached through our server (/api/clicknpay). The server
// creates the order, records the payment and decides whether it was paid.
import { apiUrl } from './apiBase.js';

const RETURN_URL =
  import.meta.env.VITE_CLICKNPAY_RETURN_URL ||
  (typeof window !== 'undefined' ? `${window.location.origin}/payment-return` : '');

const call = async (action, body) => {
  const response = await fetch(`${apiUrl('/api/clicknpay')}?action=${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Payment gateway returned an unexpected response');
  }
  if (!response.ok || data.error) {
    throw new Error(data.error || `Payment request failed (status ${response.status})`);
  }
  return data;
};

/** Start a payment. Returns { paymeUrl, reference }. */
export const startClickNPayPayment = ({ name, email, whatsapp, amount, currency, methodName }) =>
  call('create', { name, email, whatsapp, amount: Number(amount), currency, methodName, returnUrl: RETURN_URL });

/**
 * Ask the server to check a payment with ClickNPay and record the result.
 * Returns { status: 'paid' | 'pending' | 'failed', member }. With signIn the
 * member also gets a session token for the Community.
 */
export const confirmClickNPayPayment = (reference, { signIn = false } = {}) =>
  call('confirm', { reference, signIn });
