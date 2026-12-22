import { useState } from 'react';
import { Loader2, Settings, Lock, Sparkles, Inbox, LayoutGrid, Hourglass, UserCheck } from 'lucide-react';
import { useFollows } from '../../services/follows';
import PostComposer from './PostComposer';
import PostCard from './PostCard';
import { useCommunity } from '../../hooks/useCommunity';
import { CATEGORIES } from '../../data/community';

/**
 * channelId: null for the main feed, or a channel id for that channel's feed.
 * lockedReason: when set, the composer is replaced by this message (e.g. "join to post").
 */
const CommunityFeed = ({ viewer, onToast, channelId = null, placeholder, lockedReason }) => {
  const { loading, busy, settings, posts, pendingCount, actions } = useCommunity(viewer, { onToast, channelId });
  const [filter, setFilter] = useState('all'); // 'all' | 'following' | category id | 'pending'
  const follows = useFollows();
  const followingSet = new Set(follows.followingOf(viewer?.email).map((r) => r.following));
  const isAdmin = !!viewer?.isAdmin;

  const visiblePosts = posts.filter((p) => {
    if (filter === 'all') return true;
    if (filter === 'pending') return p.status === 'pending';
    if (filter === 'following') return followingSet.has((p.authorEmail || '').toLowerCase());
    return p.category === filter;
  });

  const canPost = (isAdmin || settings?.isOpen) && !lockedReason;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading the Community…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Admin control bar */}
      {isAdmin && settings && !channelId && (
        <div className="glass p-4 rounded-2xl border border-white/15">
          <div className="flex items-center gap-2 mb-3">
            <Settings className="w-4 h-4 text-yellow-300" />
            <h3 className="text-sm font-black text-white">Community Controls</h3>
            {pendingCount > 0 && (
              <span className="ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-200 border border-amber-400/30">
                {pendingCount} pending
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              onClick={() => actions.saveSettings({ isOpen: !settings.isOpen })}
              disabled={busy}
              className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold border transition ${
                settings.isOpen
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
              }`}
            >
              <span>Community is {settings.isOpen ? 'OPEN' : 'CLOSED'}</span>
              <span className="opacity-70">{settings.isOpen ? 'Tap to close' : 'Tap to open'}</span>
            </button>
            <button
              onClick={() => actions.saveSettings({ requireApproval: !settings.requireApproval })}
              disabled={busy}
              className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold border transition ${
                settings.requireApproval
                  ? 'bg-amber-500/15 border-amber-400/30 text-amber-200'
                  : 'bg-white/5 border-white/10 text-slate-300'
              }`}
            >
              <span>Approval {settings.requireApproval ? 'REQUIRED' : 'OFF'}</span>
              <span className="opacity-70">{settings.requireApproval ? 'Posts need review' : 'Instant posting'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Composer */}
      {canPost ? (
        <PostComposer viewer={viewer} onPublish={actions.publish} busy={busy} placeholder={placeholder} onToast={onToast} />
      ) : (
        <div className="glass p-5 rounded-2xl border border-white/10 flex items-center gap-3 text-slate-300">
          <Lock className="w-5 h-5 text-yellow-300 flex-shrink-0" />
          <p className="text-sm">{lockedReason || 'The Community is temporarily closed for new posts by the admins. You can still read along.'}</p>
        </div>
      )}

      {/* Filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        <FilterChip active={filter === 'all'} onClick={() => setFilter('all')} icon={LayoutGrid} label="All" />
        {follows.available && follows.loaded && (
          <FilterChip active={filter === 'following'} onClick={() => setFilter('following')} icon={UserCheck} label={`Following (${followingSet.size})`} />
        )}
        {CATEGORIES.map((c) => (
          <FilterChip key={c.id} active={filter === c.id} onClick={() => setFilter(c.id)} icon={c.icon} label={c.label} />
        ))}
        {isAdmin && pendingCount > 0 && (
          <FilterChip active={filter === 'pending'} onClick={() => setFilter('pending')} icon={Hourglass} label={`Pending (${pendingCount})`} tone="amber" />
        )}
      </div>

      {/* Posts */}
      {visiblePosts.length === 0 ? (
        <div className="glass p-10 rounded-2xl border border-white/10 text-center">
          <Sparkles className="w-8 h-8 mx-auto mb-3 text-yellow-300/70" />
          <p className="text-sm font-bold text-white">
            {filter === 'all' ? 'No posts yet. Be the first!' : filter === 'following' ? 'No posts from people you follow yet.' : 'Nothing here yet.'}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {filter === 'all'
              ? 'Share a win, a job lead, or just say hello to the Community.'
              : filter === 'following'
              ? 'Follow members from their posts or the Members list to see their updates here.'
              : 'Try another category.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visiblePosts.map((post) => (
            <PostCard key={post.id} post={post} viewer={viewer} actions={actions} onToast={onToast} />
          ))}
        </div>
      )}

      {isAdmin && posts.length > 0 && filter === 'all' && (
        <p className="text-[11px] text-slate-500 flex items-center gap-1.5 justify-center pt-2">
          <Inbox className="w-3.5 h-3.5" /> Showing every post, including hidden and pending, as admin.
        </p>
      )}
    </div>
  );
};

const FilterChip = ({ active, onClick, label, icon: Icon, tone = 'purple' }) => (
  <button
    onClick={onClick}
    className={`whitespace-nowrap inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border transition flex-shrink-0 ${
      active
        ? tone === 'amber'
          ? 'bg-amber-400 text-purple-950 border-amber-400'
          : 'bg-yellow-400 text-purple-950 border-yellow-400'
        : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
    }`}
  >
    {Icon && <Icon className="w-3.5 h-3.5" strokeWidth={2} />}
    {label}
  </button>
);

export default CommunityFeed;
