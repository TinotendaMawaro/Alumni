// =====================================================================
// Alumni Community — members following each other
// ---------------------------------------------------------------------
// One row per (follower, followed) pair in `community_follows`. A small
// shared store keeps every follow in memory so all Follow buttons, counts
// and the "Following" feed update together.
// If the table has not been created yet, `available` is false and the UI
// simply hides follow controls.
// =====================================================================

import { useEffect, useSyncExternalStore } from 'react';
import { selectRows, insertRow, deleteRows } from './db';
import { generateId } from '../utils/dbMapper';

const TABLE = 'community_follows';
const lower = (s) => String(s || '').trim().toLowerCase();

let state = { loaded: false, available: true, rows: [] };
let loadPromise = null;
const listeners = new Set();

const emit = () => listeners.forEach((l) => l());
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const setState = (next) => {
  state = { ...state, ...next };
  emit();
};

const fromDb = (r) => ({
  id: r.id,
  follower: lower(r.follower_email),
  followerName: r.follower_name || '',
  following: lower(r.following_email),
  followingName: r.following_name || '',
  createdAt: r.created_at,
});

export const loadFollows = (force = false) => {
  if (loadPromise && !force) return loadPromise;
  loadPromise = (async () => {
    try {
      const rows = (await selectRows(TABLE)).map(fromDb);
      setState({ loaded: true, available: true, rows });
    } catch (err) {
      console.warn('Follows unavailable:', err.message);
      setState({ loaded: true, available: false, rows: [] });
    }
    return state;
  })();
  return loadPromise;
};

export const follow = async (viewer, target) => {
  const me = lower(viewer.email);
  const them = lower(target.email);
  if (!me || !them || me === them) return;
  if (state.rows.some((r) => r.follower === me && r.following === them)) return;
  const row = fromDb(
    await insertRow(TABLE, {
      id: generateId('fol'),
      follower_email: me,
      follower_name: viewer.name || '',
      following_email: them,
      following_name: target.name || '',
    })
  );
  setState({ rows: [...state.rows, row] });
};

export const unfollow = async (viewer, target) => {
  const me = lower(viewer.email);
  const them = lower(target.email);
  await deleteRows(TABLE, { follower_email: me, following_email: them });
  setState({ rows: state.rows.filter((r) => !(r.follower === me && r.following === them)) });
};

/** React hook giving live follow data and helpers. */
export const useFollows = () => {
  useEffect(() => {
    loadFollows();
  }, []);
  const s = useSyncExternalStore(subscribe, () => state);
  return {
    loaded: s.loaded,
    available: s.available,
    isFollowing: (me, them) => s.rows.some((r) => r.follower === lower(me) && r.following === lower(them)),
    followersOf: (email) => s.rows.filter((r) => r.following === lower(email)),
    followingOf: (email) => s.rows.filter((r) => r.follower === lower(email)),
  };
};
