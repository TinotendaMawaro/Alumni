import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { avatarGradient, initialsOf } from '../../data/community';
import { useProfilePhoto } from '../../services/profiles';

const SIZES = {
  sm: 'w-8 h-8 text-[11px]',
  md: 'w-10 h-10 text-xs',
  lg: 'w-12 h-12 text-sm',
  xl: 'w-20 h-20 text-xl',
  '2xl': 'w-28 h-28 text-3xl',
};

/** Full-screen view of a member's photo. */
export const PhotoLightbox = ({ src, name, onClose, full = false }) => {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${name || 'Member'} profile photo`}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
        aria-label="Close photo"
      >
        <X className="w-5 h-5" />
      </button>
      <figure className="flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
        <img
          src={src}
          alt={full ? name || 'Photo' : name ? `${name}'s profile photo` : 'Profile photo'}
          className={
            full
              ? 'max-w-[92vw] max-h-[82vh] rounded-2xl object-contain shadow-2xl'
              : 'w-72 h-72 sm:w-96 sm:h-96 max-w-[85vw] max-h-[85vw] rounded-3xl object-cover shadow-2xl border border-white/10'
          }
        />
        {name && <figcaption className="text-sm font-bold text-white">{name}</figcaption>}
      </figure>
    </div>,
    document.body
  );
};

/**
 * Member avatar: shows the member's profile photo when they have one,
 * otherwise coloured initials. Clicking a photo opens it full size.
 */
const Avatar = ({ name, email, size = 'md', src, viewable = true, className = '' }) => {
  const stored = useProfilePhoto(email);
  const photo = src || stored;
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);

  useEffect(() => setBroken(false), [photo]);

  const base = `${SIZES[size] || SIZES.md} rounded-full flex-shrink-0 ${className}`;

  if (!photo || broken) {
    return (
      <span
        className={`${base} bg-gradient-to-br ${avatarGradient(email || name || '')} text-white font-black flex items-center justify-center shadow-inner`}
        aria-hidden="true"
      >
        {initialsOf(name)}
      </span>
    );
  }

  const img = (
    <img
      src={photo}
      alt={name ? `${name}'s profile photo` : 'Profile photo'}
      onError={() => setBroken(true)}
      className={`${base} object-cover bg-slate-800 ring-1 ring-white/15 shadow-inner`}
      loading="lazy"
    />
  );

  if (!viewable) return img;

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="rounded-full flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-300"
        title={name ? `View ${name}'s photo` : 'View photo'}
      >
        {img}
      </button>
      {open && <PhotoLightbox src={photo} name={name} onClose={() => setOpen(false)} />}
    </>
  );
};

export default Avatar;
