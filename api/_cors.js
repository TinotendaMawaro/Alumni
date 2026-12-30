// Cross-site access for the /api functions. The site is hosted on cPanel
// while these functions run on Vercel, so browsers need CORS headers.
// Files starting with "_" are not exposed as endpoints by Vercel.
//
// ALLOWED_ORIGINS (optional, comma separated) replaces the default list.

const DEFAULT_ORIGINS = 'https://schotoalumni.co.zw,https://www.schotoalumni.co.zw';

export const isAllowedOrigin = (origin) =>
  (process.env.ALLOWED_ORIGINS || DEFAULT_ORIGINS)
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean)
    .includes(origin);

/** Sets the CORS headers. Returns true if the request was a preflight and is finished. */
export const handleCors = (req, res, methods) => {
  const origin = req.headers?.origin;
  res.setHeader('Vary', 'Origin');
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', `${methods}, OPTIONS`);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method !== 'OPTIONS') return false;
  res.status(204).end();
  return true;
};
