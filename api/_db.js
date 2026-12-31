// Calls the server-only database functions in supabase/security.sql.
// DB_SERVER_SECRET proves the call comes from our server.
const env = (k) => process.env[k] || '';

export const serverRpc = async (fn, args = {}) => {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL');
  const key = env('SUPABASE_ANON_KEY') || env('VITE_SUPABASE_ANON_KEY');
  const secret = env('DB_SERVER_SECRET');
  if (!url || !key || !secret) throw new Error('The database connection is not configured');
  const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_secret: secret, ...args }),
  });
  if (!res.ok) throw new Error(`Database ${fn} failed (${res.status})`);
  return res.status === 204 ? null : res.json();
};

/** Members confirm their email with a code once this is switched on in Vercel. */
export const emailCodesOn = () => env('MEMBER_EMAIL_CODES').toLowerCase() === 'on';
