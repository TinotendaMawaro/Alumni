// Where the /api functions live. Leave VITE_API_BASE_URL empty when the site
// and the functions share a host (Vercel). Set it to the Vercel address when
// the site is hosted elsewhere (cPanel).
export const apiUrl = (path) =>
  `${(import.meta.env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '')}${path}`;
