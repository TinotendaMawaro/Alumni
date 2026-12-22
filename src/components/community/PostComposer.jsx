import { useEffect, useRef, useState } from 'react';
import { Send, Megaphone, ImagePlus, X, Loader2 } from 'lucide-react';
import Avatar from './Avatar';
import { MEMBER_CATEGORIES, CATEGORY_MAP } from '../../data/community';
import { resizeImage, uploadImage, validateImageFile } from '../../services/media';

const MAX = 1000;

const PostComposer = ({ viewer, onPublish, busy, placeholder, onToast }) => {
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('general');
  const [asAnnouncement, setAsAnnouncement] = useState(false);
  const [photo, setPhoto] = useState(null); // { file, preview }
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const isAdmin = !!viewer?.isAdmin;

  useEffect(() => () => photo && URL.revokeObjectURL(photo.preview), [photo]);

  const pickPhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) {
      onToast?.(problem, 'error');
      return;
    }
    setPhoto({ file, preview: URL.createObjectURL(file) });
  };

  const submit = async (e) => {
    e.preventDefault();
    const text = body.trim();
    if (!text && !photo) return;

    let imageUrl = null;
    if (photo) {
      setUploading(true);
      try {
        const blob = await resizeImage(photo.file, { maxSide: 1280 });
        imageUrl = await uploadImage(blob, { bucket: 'community-media', prefix: `post-${viewer.email}` });
      } catch (err) {
        onToast?.(err.message || 'Could not upload the photo.', 'error');
        setUploading(false);
        return;
      }
      setUploading(false);
    }

    const created = await onPublish(text, category, { asAnnouncement: isAdmin && asAnnouncement, imageUrl });
    if (created) {
      setBody('');
      setPhoto(null);
      setAsAnnouncement(false);
    }
  };

  const working = busy || uploading;

  return (
    <form onSubmit={submit} className="glass p-4 rounded-2xl border border-white/15">
      <div className="flex gap-3">
        <Avatar name={viewer.name} email={viewer.email} size="md" />
        <div className="flex-1 min-w-0">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, MAX))}
            rows={3}
            placeholder={
              placeholder ||
              (isAdmin ? 'Share an update or announcement with the Community…' : `What's on your mind, ${viewer.name?.split(' ')[0] || 'friend'}?`)
            }
            className="input-field resize-none w-full"
          />

          {photo && (
            <div className="relative mt-2 inline-block">
              <img src={photo.preview} alt="Selected photo" className="max-h-56 rounded-xl border border-white/10 object-contain bg-black/30" />
              <button
                type="button"
                onClick={() => setPhoto(null)}
                className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center"
                aria-label="Remove photo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 mt-3">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1.5 text-xs font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 hover:bg-emerald-500/20 rounded-lg px-2.5 py-1.5"
            >
              <ImagePlus className="w-4 h-4" /> Photo
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />

            {!asAnnouncement && (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-2.5 py-1.5"
              >
                {MEMBER_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}

            {isAdmin && (
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-yellow-300 bg-yellow-400/10 border border-yellow-400/30 rounded-lg px-2.5 py-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={asAnnouncement}
                  onChange={(e) => setAsAnnouncement(e.target.checked)}
                  className="rounded border-slate-600 text-yellow-400 focus:ring-yellow-400 bg-slate-900 w-3.5 h-3.5"
                />
                <Megaphone className="w-3.5 h-3.5" /> Pin as announcement
              </label>
            )}

            <span className="text-[10px] text-slate-500 ml-auto">{body.length}/{MAX}</span>

            <button
              type="submit"
              disabled={working || (!body.trim() && !photo)}
              className="btn btn-secondary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{uploading ? 'Uploading…' : asAnnouncement ? 'Announce' : 'Post'}</span>
            </button>
          </div>
          {!asAnnouncement && (
            <p className="text-[10px] text-slate-500 mt-1.5 flex items-center gap-1">
              {(() => { const C = CATEGORY_MAP[category]?.icon; return C ? <C className="w-3 h-3" /> : null; })()}
              {CATEGORY_MAP[category]?.hint}
            </p>
          )}
        </div>
      </div>
    </form>
  );
};

export default PostComposer;
