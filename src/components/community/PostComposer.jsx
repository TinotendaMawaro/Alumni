import { useState } from 'react';
import { Send, Megaphone } from 'lucide-react';
import Avatar from './Avatar';
import { MEMBER_CATEGORIES, CATEGORY_MAP } from '../../data/community';

const MAX = 1000;

const PostComposer = ({ viewer, onPublish, busy }) => {
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('general');
  const [asAnnouncement, setAsAnnouncement] = useState(false);
  const isAdmin = !!viewer?.isAdmin;

  const submit = async (e) => {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;
    const created = await onPublish(text, category, { asAnnouncement: isAdmin && asAnnouncement });
    if (created) {
      setBody('');
      setAsAnnouncement(false);
    }
  };

  return (
    <form onSubmit={submit} className="glass p-4 rounded-2xl border border-white/15">
      <div className="flex gap-3">
        <Avatar name={viewer.name} email={viewer.email} size="md" />
        <div className="flex-1 min-w-0">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, MAX))}
            rows={3}
            placeholder={isAdmin ? 'Share an update or announcement with the Circle…' : `What's on your mind, ${viewer.name?.split(' ')[0] || 'friend'}?`}
            className="input-field resize-none w-full"
          />

          <div className="flex flex-wrap items-center gap-2 mt-3">
            {!asAnnouncement && (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-2.5 py-1.5"
              >
                {MEMBER_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.label}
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
              disabled={busy || !body.trim()}
              className="btn btn-secondary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
              <span>{asAnnouncement ? 'Announce' : 'Post'}</span>
            </button>
          </div>
          {!asAnnouncement && (
            <p className="text-[10px] text-slate-500 mt-1.5">{CATEGORY_MAP[category]?.hint}</p>
          )}
        </div>
      </div>
    </form>
  );
};

export default PostComposer;
