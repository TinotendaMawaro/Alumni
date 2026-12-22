import { useState } from 'react';
import { createPortal } from 'react-dom';
import { UserPlus, UserCheck, Loader2, X, Users } from 'lucide-react';
import Avatar from './Avatar';
import { useFollows, follow, unfollow } from '../../services/follows';

const lower = (s) => String(s || '').trim().toLowerCase();

/** Follow / Following toggle for another member. Hidden for yourself. */
const FollowButton = ({ viewer, email, name, size = 'sm', onToast }) => {
  const { available, loaded, isFollowing } = useFollows();
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState(false);

  if (!viewer?.email || !email || lower(viewer.email) === lower(email) || !loaded || !available) return null;

  const following = isFollowing(viewer.email, email);

  const toggle = async (e) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      if (following) await unfollow(viewer, { email, name });
      else {
        await follow(viewer, { email, name });
        onToast?.(`You're now following ${name?.split(' ')[0] || 'this member'}.`, 'success');
      }
    } catch (err) {
      onToast?.(err.message || 'Could not update follow.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const pad = size === 'xs' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]';
  const Icon = busy ? Loader2 : following ? UserCheck : UserPlus;

  return (
    <button
      type="button"
      onClick={toggle}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      disabled={busy}
      aria-pressed={following}
      className={`inline-flex items-center gap-1 rounded-full font-bold border transition flex-shrink-0 ${pad} ${
        following
          ? hover
            ? 'bg-rose-500/15 text-rose-200 border-rose-400/40'
            : 'bg-white/5 text-slate-200 border-white/15'
          : 'bg-yellow-400 text-purple-950 border-yellow-400 hover:bg-yellow-300'
      }`}
    >
      <Icon className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} strokeWidth={2.2} />
      {following ? (hover ? 'Unfollow' : 'Following') : 'Follow'}
    </button>
  );
};

/** "12 followers · 4 following" for a member; each opens the list. */
export const FollowStats = ({ viewer, email, onToast, className = '' }) => {
  const { available, loaded, followersOf, followingOf } = useFollows();
  const [open, setOpen] = useState(null); // 'followers' | 'following'
  if (!loaded || !available) return null;

  const followers = followersOf(email);
  const following = followingOf(email);
  const people =
    open === 'followers'
      ? followers.map((r) => ({ email: r.follower, name: r.followerName }))
      : following.map((r) => ({ email: r.following, name: r.followingName }));

  return (
    <>
      <span className={`inline-flex items-center gap-2 text-[11px] text-slate-300 ${className}`}>
        <button type="button" onClick={() => setOpen('followers')} className="hover:text-white">
          <span className="font-black text-white">{followers.length}</span> follower{followers.length === 1 ? '' : 's'}
        </button>
        <span className="text-slate-500">·</span>
        <button type="button" onClick={() => setOpen('following')} className="hover:text-white">
          <span className="font-black text-white">{following.length}</span> following
        </button>
      </span>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpen(null)}>
            <div className="w-full max-w-sm bg-slate-900 border border-white/10 rounded-3xl p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-black text-white capitalize">{open}</h3>
                <button type="button" onClick={() => setOpen(null)} className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center" aria-label="Close">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">
                {people.length === 0 && (
                  <p className="text-xs text-slate-400 text-center py-6 flex flex-col items-center gap-2">
                    <Users className="w-6 h-6 text-slate-500" />
                    {open === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
                  </p>
                )}
                {people.map((p) => (
                  <div key={p.email} className="flex items-center gap-2.5">
                    <Avatar name={p.name || p.email} email={p.email} size="sm" />
                    <span className="text-xs font-semibold text-slate-100 truncate flex-1">{p.name || p.email.split('@')[0]}</span>
                    <FollowButton viewer={viewer} email={p.email} name={p.name} size="xs" onToast={onToast} />
                  </div>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default FollowButton;
