import { createClient } from '@supabase/supabase-js';

const getRuntimeGlobal = (name) => {
  if (typeof globalThis !== 'undefined' && Object.prototype.hasOwnProperty.call(globalThis, name)) {
    return globalThis[name];
  }
  if (typeof window !== 'undefined' && Object.prototype.hasOwnProperty.call(window, name)) {
    return window[name];
  }
  return undefined;
};

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || getRuntimeGlobal('__supabase_url') || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || getRuntimeGlobal('__supabase_anon_key') || '';
const tableName = import.meta.env.VITE_SUPABASE_TABLE || getRuntimeGlobal('__supabase_table') || 'alumni';

export const isDemoMode = !supabaseUrl || !supabaseAnonKey;

// The signed-in admin's session token, kept in memory only. The database
// checks it (see supabase/security.sql) before allowing admin actions.
let adminToken = null;
export const setAdminToken = (token) => { adminToken = token || null; };

// The signed-in member's session token (services/community.js stores it).
let memberToken = null;
export const setMemberToken = (token) => { memberToken = token || null; };

const fetchWithTokens = (url, options = {}) => {
  if (!adminToken && !memberToken) return fetch(url, options);
  const headers = new Headers(options.headers);
  if (adminToken) headers.set('x-admin-token', adminToken);
  if (memberToken) headers.set('x-member-token', memberToken);
  return fetch(url, { ...options, headers });
};

let supabase;

if (!isDemoMode) {
  supabase = createClient(supabaseUrl, supabaseAnonKey, { global: { fetch: fetchWithTokens } });
}

export const getSupabase = () => supabase;

export const getAlumniTable = () => supabase.from(tableName);

export const initAuth = async () => {
  if (isDemoMode) return;
  // Supabase doesn't require explicit anonymous auth initialization
};

export { supabase, tableName };
