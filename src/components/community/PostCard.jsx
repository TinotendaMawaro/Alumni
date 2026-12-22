import { useState } from 'react';
import {
  MessageCircle, Pin, PinOff, Trash2, Megaphone, SmilePlus,
  CheckCircle2, EyeOff, Clock, Send,
} from 'lucide-react';
import Avatar, { PhotoLightbox } from './Avatar';
import FollowButton from './FollowButton';
import { CATEGORY_MAP, TONE_CLASSES, REACTIONS, timeAgo } from '../../data/community';
import { reactionIcon } from '../../data/icons';

const ReactionGlyph = ({ value, className = 'w-4 h-4' }) => {
  const r = reactionIcon(value);
  const Icon = r.icon;
  return <Icon className={`${className} ${r.color}`} strokeWidth={1.9} fill={r.fill ? 'currentColor' : 'none'} />;
};

const PostCard = ({ post, viewer, actions, onToast }) => {
  const [showComments, setShowComments] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [viewPhoto, setViewPhoto] = useState(false);

  const cat = CATEGORY_MAP[post.category] || CATEGORY_MAP.general;
  const isAdmin = !!viewer?.isAdmin;
  const isAuthor = (post.authorEmail || '').toLowerCase() === (viewer?.email || '').toLowerCase();
  const canDelete = isAdmin || isAuthor;

  const submitComment = async (e) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text) return;
    const created = await actions.comment(post.id, text);
    if (created) setCommentText('');
  };

  const pickReaction = async (emoji) => {
    setShowPicker(false);
    await actions.react(post.id, emoji);
  };

  const summaryEntries = Object.entries(post.reactionSummary || {}).filter(([, n]) => n > 0);

  return (
    <article
      className={`glass rounded-2xl border ${
        post.isAnnouncement ? 'border-yellow-400/40 bg-yellow-400/[0.04]' : 'border-white/10'
      } ${post.status === 'pending' ? 'opacity-90 ring-1 ring-amber-400/40' : ''} overflow-hidden`}
    >
      {post.isPinned && (
        <div className="flex items-center gap-1.5 px-4 py-1.5 bg-yellow-400/10 border-b border-yellow-400/20 text-[10px] font-bold uppercase tracking-wider text-yellow-300">
          {post.isAnnouncement ? <Megaphone className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
          {post.isAnnouncement ? 'Announcement' : 'Pinned'}
        </div>
      )}

      <div className="p-4">
        {/* Header */}
        <div className="flex items-start gap-3">
          <Avatar name={post.authorName} email={post.authorEmail} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-white text-sm truncate">{post.authorName}</span>
              <FollowButton viewer={viewer} email={post.authorEmail} name={post.authorName} size="xs" onToast={onToast} />
              {post.authorMembership && (
                <span className="text-[10px] font-mono font-bold text-yellow-300 bg-yellow-400/10 border border-yellow-400/25 px-1.5 py-0.5 rounded">
                  {post.authorMembership}
                </span>
              )}
              <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${TONE_CLASSES[cat.tone]}`}>
                <cat.icon className="w-3 h-3" strokeWidth={2} /> {cat.label}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
              <span>{timeAgo(post.createdAt)}</span>
              {post.status === 'pending' && (
                <span className="flex items-center gap-1 text-amber-300"><Clock className="w-3 h-3" /> Pending approval</span>
              )}
              {post.status === 'hidden' && (
                <span className="flex items-center gap-1 text-rose-300"><EyeOff className="w-3 h-3" /> Hidden</span>
              )}
            </div>
          </div>

          {/* Moderation / author controls */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {isAdmin && post.status === 'pending' && (
              <button onClick={() => actions.setStatus(post.id, 'approved')} title="Approve"
                className="p-1.5 text-emerald-300 hover:bg-emerald-500/15 rounded-lg transition">
                <CheckCircle2 className="w-4 h-4" />
              </button>
            )}
            {isAdmin && (
              <>
                <button onClick={() => actions.togglePin(post)} title={post.isPinned ? 'Unpin' : 'Pin'}
                  className="p-1.5 text-slate-400 hover:text-yellow-300 hover:bg-white/10 rounded-lg transition">
                  {post.isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                </button>
                {post.status !== 'hidden' ? (
                  <button onClick={() => actions.setStatus(post.id, 'hidden')} title="Hide"
                    className="p-1.5 text-slate-400 hover:text-amber-300 hover:bg-white/10 rounded-lg transition">
                    <EyeOff className="w-4 h-4" />
                  </button>
                ) : (
                  <button onClick={() => actions.setStatus(post.id, 'approved')} title="Unhide"
                    className="p-1.5 text-slate-400 hover:text-emerald-300 hover:bg-white/10 rounded-lg transition">
                    <CheckCircle2 className="w-4 h-4" />
                  </button>
                )}
              </>
            )}
            {canDelete && (
              <button onClick={() => actions.removePost(post.id)} title="Delete"
                className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-white/10 rounded-lg transition">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        {post.body && (
          <p className="text-sm text-slate-200 leading-relaxed mt-3 whitespace-pre-wrap break-words">{post.body}</p>
        )}
        {post.imageUrl && (
          <>
            <button
              type="button"
              onClick={() => setViewPhoto(true)}
              className="block mt-3 -mx-4 w-[calc(100%+2rem)] bg-black/30 focus:outline-none"
              title="View photo"
            >
              <img src={post.imageUrl} alt={`Photo shared by ${post.authorName}`} loading="lazy" className="w-full max-h-[32rem] object-contain" />
            </button>
            {viewPhoto && (
              <PhotoLightbox src={post.imageUrl} name={`Photo shared by ${post.authorName}`} full onClose={() => setViewPhoto(false)} />
            )}
          </>
        )}

        {/* Reaction summary */}
        {summaryEntries.length > 0 && (
          <div className="flex items-center gap-1.5 mt-3 flex-wrap">
            {summaryEntries.map(([emoji, n]) => (
              <button
                key={emoji}
                onClick={() => actions.react(post.id, emoji)}
                className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full border transition ${
                  post.myReaction === emoji
                    ? 'bg-purple-500/25 border-purple-400/50 text-white'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                <ReactionGlyph value={emoji} className="w-3.5 h-3.5" />{n}
              </button>
            ))}
          </div>
        )}

        {/* Action bar */}
        <div className="flex items-center gap-1 mt-3 pt-3 border-t border-white/10 relative">
          <button
            onClick={() => setShowPicker((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:bg-white/10 transition"
          >
            <SmilePlus className="w-4 h-4" /> React
          </button>
          {showPicker && (
            <div className="absolute bottom-full left-0 mb-1 flex gap-1 glass-strong p-1.5 rounded-xl border border-white/15 z-10">
              {REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => pickReaction(emoji)}
                  className="w-9 h-9 rounded-lg hover:bg-white/10 hover:scale-110 transition flex items-center justify-center"
                  title={reactionIcon(emoji).label}
                  aria-label={reactionIcon(emoji).label}
                >
                  <ReactionGlyph value={emoji} className="w-5 h-5" />
                </button>
              ))}
            </div>
          )}
          <button
            onClick={() => setShowComments((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:bg-white/10 transition"
          >
            <MessageCircle className="w-4 h-4" /> Comment
            {post.comments.length > 0 && <span className="text-slate-500">({post.comments.length})</span>}
          </button>
        </div>

        {/* Comments */}
        {showComments && (
          <div className="mt-3 space-y-3">
            {post.comments.map((c) => {
              const canDeleteComment =
                isAdmin || (c.authorEmail || '').toLowerCase() === (viewer?.email || '').toLowerCase();
              return (
                <div key={c.id} className="flex gap-2.5">
                  <Avatar name={c.authorName} email={c.authorEmail} size="sm" />
                  <div className="flex-1 min-w-0 bg-white/5 rounded-xl px-3 py-2 border border-white/5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white truncate">{c.authorName}</span>
                      <span className="text-[10px] text-slate-500">{timeAgo(c.createdAt)}</span>
                      {canDeleteComment && (
                        <button onClick={() => actions.removeComment(c.id)}
                          className="ml-auto text-slate-500 hover:text-rose-400 transition" title="Delete comment">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5 whitespace-pre-wrap break-words">{c.body}</p>
                  </div>
                </div>
              );
            })}

            <form onSubmit={submitComment} className="flex gap-2.5">
              <Avatar name={viewer.name} email={viewer.email} size="sm" />
              <div className="flex-1 flex gap-2">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Write a comment…"
                  className="input-field flex-1 text-xs py-2"
                />
                <button type="submit" disabled={!commentText.trim()}
                  className="px-3 rounded-xl bg-purple-700 hover:bg-purple-600 text-white disabled:opacity-40 transition flex items-center">
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </article>
  );
};

export default PostCard;
