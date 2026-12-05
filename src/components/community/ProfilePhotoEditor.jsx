import { useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import Avatar from './Avatar';
import { uploadProfilePhoto, removeProfilePhoto, useProfilePhoto, validatePhotoFile } from '../../services/profiles';

/** The signed-in member's own avatar, with controls to add, change or remove their photo. */
const ProfilePhotoEditor = ({ member, onToast }) => {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const photo = useProfilePhoto(member.email);

  const pick = () => inputRef.current?.click();

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file
    if (!file) return;
    const problem = validatePhotoFile(file);
    if (problem) {
      onToast?.(problem, 'error');
      return;
    }
    setBusy(true);
    try {
      await uploadProfilePhoto(member.email, file, member.name);
      onToast?.('Profile photo updated! 📸', 'success');
    } catch (err) {
      onToast?.(err.message || 'Could not upload your photo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const onRemove = async () => {
    setBusy(true);
    try {
      await removeProfilePhoto(member.email);
      onToast?.('Profile photo removed.', 'info');
    } catch (err) {
      onToast?.(err.message || 'Could not remove your photo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
      <div className="relative">
        <Avatar name={member.name} email={member.email} size="xl" />
        {busy && (
          <span className="absolute inset-0 rounded-full bg-black/60 flex items-center justify-center">
            <Loader2 className="w-6 h-6 text-white animate-spin" />
          </span>
        )}
        <button
          type="button"
          onClick={pick}
          disabled={busy}
          className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-yellow-400 hover:bg-yellow-300 text-purple-950 border-2 border-slate-900 shadow-lg flex items-center justify-center disabled:opacity-60"
          title={photo ? 'Change profile photo' : 'Add a profile photo'}
          aria-label={photo ? 'Change profile photo' : 'Add a profile photo'}
        >
          <Camera className="w-4 h-4" />
        </button>
      </div>

      {photo ? (
        <button
          type="button"
          onClick={onRemove}
          disabled={busy}
          className="text-[10px] font-bold text-slate-400 hover:text-rose-300 flex items-center gap-1 disabled:opacity-60"
        >
          <Trash2 className="w-3 h-3" /> Remove photo
        </button>
      ) : (
        <button
          type="button"
          onClick={pick}
          disabled={busy}
          className="text-[10px] font-bold text-yellow-300 hover:text-yellow-200 disabled:opacity-60"
        >
          Add photo
        </button>
      )}

      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
    </div>
  );
};

export default ProfilePhotoEditor;
