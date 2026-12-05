// =====================================================================
// Image helpers: validate, shrink in the browser, and upload.
// ---------------------------------------------------------------------
// Uploads go to a public Supabase Storage bucket. If Storage is not set
// up (or in demo mode) the shrunken image is returned as a data: URL so
// it can be stored inline instead.
// =====================================================================

import { getSupabase, isDemoMode } from './supabase';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const validateImageFile = (file) => {
  if (!file) return 'Please choose a photo.';
  if (!file.type?.startsWith('image/')) return 'Please choose an image file (JPG, PNG, WebP…).';
  if (file.size > MAX_FILE_BYTES) return 'That photo is larger than 10 MB. Please choose a smaller one.';
  return null;
};

const loadImage = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file could not be read as an image.'));
    };
    img.src = url;
  });

/**
 * Shrink an image to fit `maxSide` px (optionally centre-cropped square)
 * and re-encode it as JPEG.
 */
export const resizeImage = async (file, { maxSide = 1280, square = false, quality = 0.82 } = {}) => {
  const problem = validateImageFile(file);
  if (problem) throw new Error(problem);
  const img = await loadImage(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;

  let sx = 0;
  let sy = 0;
  let sw = w;
  let sh = h;
  if (square) {
    const side = Math.min(w, h);
    sx = (w - side) / 2;
    sy = (h - side) / 2;
    sw = side;
    sh = side;
  }
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const outW = Math.round(sw * scale);
  const outH = Math.round(sh * scale);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // flatten transparent PNGs
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process the image.'))), 'image/jpeg', quality)
  );
};

export const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Could not process the image.'));
    r.readAsDataURL(blob);
  });

const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'file';

/**
 * Upload a JPEG blob and return a URL for it.
 * @param {Blob} blob
 * @param {{ bucket: string, prefix?: string }} opts
 */
export const uploadImage = async (blob, { bucket, prefix = 'img' }) => {
  if (isDemoMode) return blobToDataUrl(blob);

  const client = getSupabase();
  const path = `${slug(prefix)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await client.storage
    .from(bucket)
    .upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });

  if (error) {
    console.warn(`Upload to Storage bucket "${bucket}" failed, storing inline:`, error.message);
    return blobToDataUrl(blob);
  }
  return client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
};

/** Only allow http(s) links to be rendered as clickable URLs. */
export const safeHttpUrl = (value) => {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};
