// =====================================================================
// Member profile photos
// ---------------------------------------------------------------------
// Photos are resized in the browser to a small square JPEG, uploaded to
// the public Supabase Storage bucket `avatars`, and their URL is saved in
// `member_profiles` (keyed by lower-cased email). If the bucket is not
// available the small JPEG is stored inline as a data URL instead, so the
// feature still works before Storage is configured.
//
// A tiny in-memory store keeps every known photo so all <Avatar>s update
// together the moment someone uploads a new picture.
// =====================================================================

import { useEffect, useSyncExternalStore } from 'react';
import { getSupabase, isDemoMode } from './supabase';
import { validateImageFile, resizeImage, blobToDataUrl, uploadImage } from './media';

const BUCKET = 'avatars';
const TABLE = 'member_profiles';
const DEMO_KEY = 'sht_member_photos_demo';
const PHOTO_SIZE = 320; // px, square

const normalise = (email) => String(email || '').trim().toLowerCase();

// ---------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------
let photos = {}; // email -> url
let loadPromise = null;
const listeners = new Set();

const emit = () => listeners.forEach((l) => l());
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const setPhoto = (email, url) => {
  const key = normalise(email);
  const next = { ...photos };
  if (url) next[key] = url;
  else delete next[key];
  photos = next;
  emit();
};

const readDemo = () => {
  try {
    return JSON.parse(localStorage.getItem(DEMO_KEY) || '{}');
  } catch {
    return {};
  }
};

const writeDemo = (map) => {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(map));
  } catch {
    throw new Error('Not enough browser storage to save this photo.');
  }
};

/** Load every member photo once (subsequent calls reuse the same request). */
export const loadProfilePhotos = (force = false) => {
  if (loadPromise && !force) return loadPromise;
  loadPromise = (async () => {
    if (isDemoMode) {
      photos = { ...readDemo(), ...photos };
      emit();
      return photos;
    }
    const { data, error } = await getSupabase().from(TABLE).select('email, avatar_url');
    if (error) {
      console.warn('Profile photos unavailable:', error.message);
      return photos;
    }
    const map = {};
    (data || []).forEach((row) => {
      if (row.avatar_url) map[normalise(row.email)] = row.avatar_url;
    });
    photos = { ...map, ...photos };
    emit();
    return photos;
  })();
  return loadPromise;
};

/** React hook: the photo URL for an email (or null), kept live. */
export const useProfilePhoto = (email) => {
  useEffect(() => {
    loadProfilePhotos();
  }, []);
  const all = useSyncExternalStore(subscribe, () => photos);
  return all[normalise(email)] || null;
};

// ---------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------
export const validatePhotoFile = validateImageFile;

/** Resize, upload and save a member's profile photo. Returns the new URL. */
export const uploadProfilePhoto = async (email, file, name = '') => {
  const key = normalise(email);
  if (!key) throw new Error('A member email is required.');
  const problem = validatePhotoFile(file);
  if (problem) throw new Error(problem);

  const blob = await resizeImage(file, { maxSide: PHOTO_SIZE, square: true, quality: 0.85 });

  if (isDemoMode) {
    const url = await blobToDataUrl(blob);
    writeDemo({ ...readDemo(), [key]: url });
    setPhoto(key, url);
    return url;
  }

  const client = getSupabase();
  const url = await uploadImage(blob, { bucket: BUCKET, prefix: key });

  const { error } = await client
    .from(TABLE)
    .upsert({ email: key, name: name || null, avatar_url: url, updated_at: new Date().toISOString() }, { onConflict: 'email' });
  if (error) throw new Error(error.message || 'Could not save your profile photo.');

  setPhoto(key, url);
  return url;
};

/** Remove a member's profile photo (falls back to initials). */
export const removeProfilePhoto = async (email) => {
  const key = normalise(email);
  if (isDemoMode) {
    const map = readDemo();
    delete map[key];
    writeDemo(map);
    setPhoto(key, null);
    return;
  }
  const { error } = await getSupabase()
    .from(TABLE)
    .update({ avatar_url: null, updated_at: new Date().toISOString() })
    .eq('email', key);
  if (error) throw new Error(error.message || 'Could not remove your profile photo.');
  setPhoto(key, null);
};
