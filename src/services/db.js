// =====================================================================
// Tiny table helper used by the Alumni Community features.
// ---------------------------------------------------------------------
// With Supabase configured every call goes to the database. In demo mode
// (no VITE_SUPABASE_* env vars) rows are kept in this browser's
// localStorage instead, so the whole Community can be tried locally.
// Rows always use the database's snake_case column names.
// =====================================================================

import { getSupabase, isDemoMode } from './supabase';
import { assertProfessional } from '../utils/language';

// Free text written by members. The database checks the same columns.
const TEXT_COLUMNS = ['body', 'title', 'name', 'description', 'organisation', 'location', 'price_note'];
const checkLanguage = (row) => assertProfessional(...TEXT_COLUMNS.map((c) => row[c]));

const demoKey = (table) => `sht_demo_${table}`;

const readTable = (table) => {
  try {
    return JSON.parse(localStorage.getItem(demoKey(table)) || '[]');
  } catch {
    return [];
  }
};

const writeTable = (table, rows) => {
  try {
    localStorage.setItem(demoKey(table), JSON.stringify(rows));
  } catch {
    throw new Error('This browser is out of storage space for demo data. Delete some posts or photos and try again.');
  }
};

const matches = (row, match) => Object.entries(match).every(([k, v]) => row[k] === v);

const compare = (order) => (a, b) => {
  for (const [col, ascending] of order) {
    const x = a[col];
    const y = b[col];
    if (x === y) continue;
    if (x === undefined || x === null) return 1;
    if (y === undefined || y === null) return -1;
    const r = x > y ? 1 : -1;
    return ascending ? r : -r;
  }
  return 0;
};

const fail = (error, fallback) => {
  throw new Error(error?.message || fallback);
};

/**
 * Read rows.
 * @param {string} table
 * @param {{ order?: [string, boolean][], gt?: [string, any], eq?: object }} opts
 */
export const selectRows = async (table, { order = [], gt, eq } = {}) => {
  if (isDemoMode) {
    let rows = readTable(table);
    if (eq) rows = rows.filter((r) => matches(r, eq));
    if (gt) rows = rows.filter((r) => r[gt[0]] > gt[1]);
    return rows.sort(compare(order));
  }
  let q = getSupabase().from(table).select('*');
  if (eq) Object.entries(eq).forEach(([k, v]) => { q = q.eq(k, v); });
  if (gt) q = q.gt(gt[0], gt[1]);
  order.forEach(([col, ascending]) => { q = q.order(col, { ascending }); });
  const { data, error } = await q;
  if (error) fail(error, `Failed to load ${table}`);
  return data || [];
};

/** Insert one row and return it as stored. */
export const insertRow = async (table, row) => {
  checkLanguage(row);
  if (isDemoMode) {
    const now = new Date().toISOString();
    const stored = { created_at: now, updated_at: now, ...row };
    writeTable(table, [...readTable(table), stored]);
    return stored;
  }
  const { data, error } = await getSupabase().from(table).insert([row]).select();
  if (error) fail(error, `Failed to save to ${table}`);
  return data?.[0] || row;
};

/** Insert or replace the row that has the same values in `keys`. */
export const upsertRow = async (table, row, keys = ['id']) => {
  if (isDemoMode) {
    const match = Object.fromEntries(keys.map((k) => [k, row[k]]));
    const rows = readTable(table);
    const i = rows.findIndex((r) => matches(r, match));
    const now = new Date().toISOString();
    if (i >= 0) {
      rows[i] = { ...rows[i], ...row, id: rows[i].id, updated_at: now };
      writeTable(table, rows);
      return rows[i];
    }
    const stored = { created_at: now, updated_at: now, ...row };
    writeTable(table, [...rows, stored]);
    return stored;
  }
  const { data, error } = await getSupabase()
    .from(table)
    .upsert(row, { onConflict: keys.join(',') })
    .select();
  if (error) fail(error, `Failed to save to ${table}`);
  return data?.[0] || row;
};

/** Update every row matching `match`; returns the updated rows. */
export const updateRows = async (table, match, changes) => {
  if (isDemoMode) {
    const updated = [];
    const rows = readTable(table).map((r) => {
      if (!matches(r, match)) return r;
      const next = { ...r, ...changes };
      updated.push(next);
      return next;
    });
    writeTable(table, rows);
    return updated;
  }
  let q = getSupabase().from(table).update(changes);
  Object.entries(match).forEach(([k, v]) => { q = q.eq(k, v); });
  const { data, error } = await q.select();
  if (error) fail(error, `Failed to update ${table}`);
  return data || [];
};

/** Delete every row matching `match`. */
export const deleteRows = async (table, match) => {
  if (!Object.keys(match).length) throw new Error('Refusing to delete without a filter.');
  if (isDemoMode) {
    writeTable(table, readTable(table).filter((r) => !matches(r, match)));
    return;
  }
  let q = getSupabase().from(table).delete();
  Object.entries(match).forEach(([k, v]) => { q = q.eq(k, v); });
  const { error } = await q;
  if (error) fail(error, `Failed to delete from ${table}`);
};
