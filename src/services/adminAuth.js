// =====================================================================
// Admin authentication
// ---------------------------------------------------------------------
// Passwords are checked inside the database (supabase/security.sql), so
// no password, hash or list of accounts ever reaches the browser. A
// successful login returns a session token that is sent with every
// request; the database uses it to allow admin-only actions.
//
// First login uses a one-time setup code, issued from the Supabase SQL
// Editor, and then asks the admin to choose their own password.
// =====================================================================
import { getSupabase, isDemoMode, setAdminToken } from './supabase';

export const PASSWORD_MIN_LENGTH = 8;

// Returns an error string if the password is too weak, otherwise null.
export const validatePassword = (password) => {
  if (!password || password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`;
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must contain both letters and numbers.';
  }
  return null;
};

const call = async (fn, args) => {
  const { data, error } = await getSupabase().rpc(fn, args);
  if (error) {
    if (error.code === 'PGRST202') {
      return { status: 'error', message: 'Admin login is being upgraded. Please contact the IT administrator.' };
    }
    return { status: 'error', message: 'Could not sign in right now. Please try again.' };
  }
  if (data?.status === 'ok') {
    setAdminToken(data.token);
    return { status: 'ok', admin: { name: data.name, email: data.email } };
  }
  return data || { status: 'error', message: 'Could not sign in right now. Please try again.' };
};

/** @returns {status:'ok',admin} | {status:'must_set_password',email,name} | {status:'error',message} */
export const authenticateAdmin = async (email, password) => {
  // Demo mode has no database: it only ever shows sample data on this device.
  if (isDemoMode) return { status: 'ok', admin: { name: 'Demo Admin', email: email.trim().toLowerCase() } };
  return call('admin_login', { p_email: email, p_password: password });
};

/** Exchange a one-time setup code for a permanent password, and sign in. */
export const setAdminPassword = async (email, setupCode, password, name) => {
  const problem = validatePassword(password);
  if (problem) return { status: 'error', message: problem };
  return call('admin_set_password', { p_email: email, p_code: setupCode, p_password: password, p_name: name });
};

export const logoutAdmin = async () => {
  if (isDemoMode) return;
  try {
    await getSupabase().rpc('admin_logout');
  } catch {
    /* the session also expires by itself */
  } finally {
    setAdminToken(null);
  }
};
