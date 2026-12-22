import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, X, Type, ImagePlus, Clapperboard, Loader2, Trash2, ChevronLeft, ChevronRight, Send, Volume2, VolumeX } from 'lucide-react';
import Avatar from './Avatar';
import { timeAgo } from '../../data/community';
import {
  fetchStatuses, createStatus, deleteStatus, getSeenStatuses, markStatusSeen,
  STATUS_BACKGROUNDS, STATUS_HOURS,
} from '../../services/social';
import {
  resizeImage, uploadImage, validateImageFile, validateVideoFile, uploadVideo, MAX_VIDEO_SECONDS,
} from '../../services/media';

const SLIDE_MS = 6000;
const lower = (s) => String(s || '').toLowerCase();

/** Row of member statuses (24-hour updates) shown above the feed. */
const StatusBar = ({ viewer, onToast }) => {
  const [statuses, setStatuses] = useState([]);
  const [seen, setSeen] = useState(() => getSeenStatuses());
  const [composing, setComposing] = useState(false);
  const [viewing, setViewing] = useState(null); // { list, start }: snapshot of groups while open

  const load = useCallback(async () => {
    try {
      setStatuses(await fetchStatuses());
    } catch (err) {
      console.warn('Statuses unavailable:', err.message);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000); // drop expired / pick up new ones
    return () => clearInterval(t);
  }, [load]);

  // One group per author; the viewer's own first, then unseen, then newest.
  const groups = useMemo(() => {
    const me = lower(viewer.email);
    const map = new Map();
    statuses.forEach((s) => {
      const key = lower(s.authorEmail);
      if (!map.has(key)) map.set(key, { email: s.authorEmail, name: s.authorName, items: [] });
      map.get(key).items.push(s);
    });
    return [...map.values()]
      .map((g) => ({
        ...g,
        mine: lower(g.email) === me,
        unseen: g.items.some((i) => !seen.has(i.id)),
        latest: g.items[g.items.length - 1].createdAt,
      }))
      .sort((a, b) => (b.mine - a.mine) || (b.unseen - a.unseen) || (new Date(b.latest) - new Date(a.latest)));
  }, [statuses, seen, viewer.email]);

  const mine = groups.find((g) => g.mine);

  const onSeen = (id) => {
    markStatusSeen(id);
    setSeen((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  };

  const onDelete = async (id) => {
    try {
      await deleteStatus(id);
      setStatuses((prev) => prev.filter((s) => s.id !== id));
      onToast?.('Story deleted.', 'info');
    } catch (err) {
      onToast?.(err.message || 'Could not delete the status.', 'error');
    }
  };

  return (
    <div className="glass rounded-2xl border border-white/10 p-3">
      <div className="flex gap-3 overflow-x-auto pb-1">
        {/* Add status */}
        <button type="button" onClick={() => setComposing(true)} className="flex flex-col items-center gap-1 w-16 flex-shrink-0">
          <span className="relative">
            <Avatar name={viewer.name} email={viewer.email} size="lg" viewable={false} />
            <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-yellow-400 text-purple-950 border-2 border-slate-900 flex items-center justify-center">
              <Plus className="w-3 h-3" strokeWidth={3} />
            </span>
          </span>
          <span className="text-[10px] font-semibold text-slate-300 truncate w-full text-center">
            {mine ? 'Add more' : 'Your story'}
          </span>
        </button>

        {groups.map((g, i) => (
          <button
            key={g.email}
            type="button"
            onClick={() => setViewing({ list: groups, start: i })}
            className="flex flex-col items-center gap-1 w-16 flex-shrink-0"
            title={`${g.name}'s status`}
          >
            <span
              className={`p-[2px] rounded-full ${
                g.unseen ? 'bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-500' : 'bg-slate-600'
              }`}
            >
              <span className="block p-[2px] rounded-full bg-slate-900">
                <Avatar name={g.name} email={g.email} size="lg" viewable={false} />
              </span>
            </span>
            <span className="text-[10px] font-semibold text-slate-300 truncate w-full text-center">
              {g.mine ? 'My story' : g.name?.split(' ')[0]}
            </span>
          </button>
        ))}

        {groups.length === 0 && (
          <p className="self-center text-[11px] text-slate-500 pl-1">
            No stories yet. Share a photo, a short video or an update. It disappears after {STATUS_HOURS} hours.
          </p>
        )}
      </div>

      {composing && (
        <StatusComposer
          viewer={viewer}
          onClose={() => setComposing(false)}
          onToast={onToast}
          onCreated={(s) => {
            setStatuses((prev) => [...prev, s]);
            onSeen(s.id);
            setComposing(false);
            onToast?.(`Story shared. It disappears in ${STATUS_HOURS} hours.`, 'success');
          }}
        />
      )}

      {viewing && (
        <StatusViewer
          groups={viewing.list}
          startGroup={viewing.start}
          viewer={viewer}
          seen={seen}
          onSeen={onSeen}
          onDelete={onDelete}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
};

// ---------------------------------------------------------------------
// Create a status
// ---------------------------------------------------------------------
const StatusComposer = ({ viewer, onClose, onCreated, onToast }) => {
  const [mode, setMode] = useState('text');
  const [body, setBody] = useState('');
  const [background, setBackground] = useState('purple');
  const [photo, setPhoto] = useState(null);
  const [video, setVideo] = useState(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);
  const videoRef = useRef(null);

  useEffect(() => () => photo && URL.revokeObjectURL(photo.preview), [photo]);
  useEffect(() => () => video && URL.revokeObjectURL(video.preview), [video]);

  const pickVideo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = await validateVideoFile(file);
    if (problem) return onToast?.(problem, 'error');
    setVideo({ file, preview: URL.createObjectURL(file) });
    setMode('video');
  };

  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) return onToast?.(problem, 'error');
    setPhoto({ file, preview: URL.createObjectURL(file) });
    setMode('photo');
  };

  const canShare = mode === 'text' ? body.trim().length > 0 : mode === 'video' ? !!video : !!photo;

  const share = async () => {
    if (!canShare || saving) return;
    setSaving(true);
    try {
      let imageUrl = null;
      let videoUrl = null;
      if (mode === 'photo') {
        const blob = await resizeImage(photo.file, { maxSide: 1080 });
        imageUrl = await uploadImage(blob, { bucket: 'community-media', prefix: `status-${viewer.email}` });
      } else if (mode === 'video') {
        videoUrl = await uploadVideo(video.file, { bucket: 'community-media', prefix: `story-${viewer.email}` });
      }
      onCreated(await createStatus({ author: viewer, body, imageUrl, videoUrl, background }));
    } catch (err) {
      onToast?.(err.message || 'Could not share your status.', 'error');
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[90] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-sm bg-slate-900 border border-white/10 rounded-3xl p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-black text-white">New story</h3>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2 mb-3">
          <ModeButton active={mode === 'text'} onClick={() => setMode('text')} icon={Type} label="Text" />
          <ModeButton active={mode === 'photo'} onClick={() => (photo ? setMode('photo') : fileRef.current?.click())} icon={ImagePlus} label="Photo" />
          <ModeButton active={mode === 'video'} onClick={() => (video ? setMode('video') : videoRef.current?.click())} icon={Clapperboard} label="Video" />
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pick} />
          <input ref={videoRef} type="file" accept="video/mp4,video/webm,video/quicktime,video/*" className="hidden" onChange={pickVideo} />
        </div>

        {/* Preview */}
        <div className="aspect-[9/14] max-h-[55vh] w-full rounded-2xl overflow-hidden relative">
          {mode === 'text' ? (
            <div className={`absolute inset-0 bg-gradient-to-br ${STATUS_BACKGROUNDS[background]} flex items-center justify-center p-6`}>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value.slice(0, 280))}
                placeholder="Type a status…"
                autoFocus
                className="w-full bg-transparent border-0 text-center text-xl font-black text-white placeholder-white/60 resize-none focus:outline-none focus:ring-0"
                rows={5}
              />
            </div>
          ) : mode === 'video' ? (
            <div className="absolute inset-0 bg-black flex flex-col">
              {video ? (
                <video src={video.preview} className="flex-1 min-h-0 w-full object-contain" controls playsInline loop />
              ) : (
                <button type="button" onClick={() => videoRef.current?.click()} className="flex-1 text-slate-400 text-xs">
                  Choose a video (up to {MAX_VIDEO_SECONDS}s)
                </button>
              )}
              <input
                value={body}
                onChange={(e) => setBody(e.target.value.slice(0, 280))}
                placeholder="Add a caption…"
                className="m-2 input-field"
              />
            </div>
          ) : (
            <div className="absolute inset-0 bg-black flex flex-col">
              {photo ? (
                <img src={photo.preview} alt="Status photo" className="flex-1 min-h-0 w-full object-contain" />
              ) : (
                <button type="button" onClick={() => fileRef.current?.click()} className="flex-1 text-slate-400 text-xs">
                  Choose a photo
                </button>
              )}
              <input
                value={body}
                onChange={(e) => setBody(e.target.value.slice(0, 280))}
                placeholder="Add a caption…"
                className="m-2 input-field"
              />
            </div>
          )}
        </div>

        {mode === 'text' && (
          <div className="flex gap-2 mt-3 justify-center">
            {Object.entries(STATUS_BACKGROUNDS).map(([key, cls]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBackground(key)}
                className={`w-7 h-7 rounded-full bg-gradient-to-br ${cls} ${background === key ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900' : ''}`}
                aria-label={`${key} background`}
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={share}
          disabled={!canShare || saving}
          className="w-full mt-4 py-2.5 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-purple-950 font-black text-sm flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {saving ? (mode === 'video' ? 'Uploading video…' : 'Sharing…') : 'Share story'}
        </button>
        <p className="text-[10px] text-slate-500 text-center mt-2">Visible to Community members for {STATUS_HOURS} hours.</p>
      </div>
    </div>,
    document.body
  );
};

const ModeButton = ({ active, onClick, icon: Icon, label }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold border ${
      active ? 'bg-yellow-400 text-purple-950 border-yellow-400' : 'bg-white/5 text-slate-300 border-white/10'
    }`}
  >
    <Icon className="w-4 h-4" /> {label}
  </button>
);

// ---------------------------------------------------------------------
// Full-screen status viewer
// ---------------------------------------------------------------------
const StatusViewer = ({ groups, startGroup, viewer, seen, onSeen, onDelete, onClose }) => {
  const [g, setG] = useState(startGroup);
  const group = groups[g];
  // Start at the author's first unseen status.
  const firstUnseen = (grp) => Math.max(0, grp ? grp.items.findIndex((i) => !seen.has(i.id)) : 0);
  const [i, setI] = useState(() => firstUnseen(groups[startGroup]));
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const playerRef = useRef(null);
  const item = group?.items[i];
  const isVideo = item?.mediaType === 'video';

  const next = useCallback(() => {
    if (!group) return onClose();
    if (i < group.items.length - 1) setI(i + 1);
    else if (g < groups.length - 1) {
      setG(g + 1);
      setI(firstUnseen(groups[g + 1]));
    } else onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, i, g, groups, onClose]);

  const prev = () => {
    if (i > 0) setI(i - 1);
    else if (g > 0) {
      setG(g - 1);
      setI(groups[g - 1].items.length - 1);
    }
  };

  useEffect(() => {
    if (item) onSeen(item.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  useEffect(() => {
    setVideoProgress(0);
  }, [item?.id]);

  // Videos advance when they end; everything else on a timer.
  useEffect(() => {
    const v = playerRef.current;
    if (!isVideo || !v) return;
    if (paused) v.pause();
    else v.play().catch(() => {
      // Autoplay with sound blocked: retry muted.
      v.muted = true;
      setMuted(true);
      v.play().catch(() => {});
    });
  }, [paused, isVideo, item?.id]);

  useEffect(() => {
    if (paused || !item || isVideo) return undefined;
    const t = setTimeout(next, SLIDE_MS);
    return () => clearTimeout(t);
  }, [item, paused, next]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!group || !item) return null;

  const canDelete = viewer.isAdmin || lower(item.authorEmail) === lower(viewer.email);

  return createPortal(
    <div className="fixed inset-0 z-[90] bg-black flex items-center justify-center">
      <div className="relative w-full h-full sm:h-[90vh] sm:max-w-md sm:rounded-3xl overflow-hidden bg-slate-950">
        {/* Content */}
        {isVideo ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black">
            <video
              key={item.id}
              ref={playerRef}
              src={item.imageUrl}
              autoPlay
              playsInline
              muted={muted}
              onEnded={next}
              onError={next}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (v.duration) setVideoProgress(Math.min(100, (v.currentTime / v.duration) * 100));
              }}
              className="max-w-full max-h-full object-contain"
            />
            {item.body && (
              <p className="absolute bottom-16 left-4 right-4 text-center text-sm font-semibold text-white bg-black/55 rounded-xl px-3 py-2 whitespace-pre-wrap break-words">
                {item.body}
              </p>
            )}
          </div>
        ) : item.imageUrl ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black">
            <img src={item.imageUrl} alt={`${item.authorName}'s status`} className="max-w-full max-h-full object-contain" />
            {item.body && (
              <p className="absolute bottom-16 left-4 right-4 text-center text-sm font-semibold text-white bg-black/55 rounded-xl px-3 py-2 whitespace-pre-wrap break-words">
                {item.body}
              </p>
            )}
          </div>
        ) : (
          <div className={`absolute inset-0 bg-gradient-to-br ${STATUS_BACKGROUNDS[item.background]} flex items-center justify-center p-8`}>
            <p className="text-2xl font-black text-white text-center whitespace-pre-wrap break-words">{item.body}</p>
          </div>
        )}

        {/* Tap zones */}
        <button type="button" className="absolute inset-y-0 left-0 w-1/3" onClick={prev} aria-label="Previous status" />
        <button type="button" className="absolute inset-y-0 right-0 w-2/3" onClick={next} aria-label="Next status"
          onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerLeave={() => setPaused(false)} />

        {/* Header */}
        <div className="absolute top-0 inset-x-0 p-3 bg-gradient-to-b from-black/70 to-transparent">
          <div className="flex gap-1 mb-3">
            {group.items.map((it, idx) => (
              <span key={it.id} className="flex-1 h-0.5 rounded-full bg-white/30 overflow-hidden">
                <span
                  key={`${it.id}-${idx === i}`}
                  className="block h-full bg-white"
                  style={
                    idx < i
                      ? { width: '100%' }
                      : idx === i && isVideo
                      ? { width: `${videoProgress}%`, transition: 'width 250ms linear' }
                      : idx === i
                      ? { width: '100%', animation: `status-progress ${SLIDE_MS}ms linear`, animationPlayState: paused ? 'paused' : 'running' }
                      : { width: 0 }
                  }
                />
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2.5">
            <Avatar name={group.name} email={group.email} size="md" viewable={false} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white truncate">{group.name}</p>
              <p className="text-[11px] text-white/70">{timeAgo(item.createdAt)}</p>
            </div>
            {isVideo && (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="relative z-10 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={async () => {
                  setPaused(true);
                  await onDelete(item.id);
                  onClose();
                }}
                className="relative z-10 w-9 h-9 rounded-full bg-white/10 hover:bg-rose-500/60 text-white flex items-center justify-center"
                aria-label="Delete status"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="relative z-10 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Desktop arrows */}
        <div className="hidden sm:flex absolute bottom-4 inset-x-0 justify-center gap-3 pointer-events-none">
          <span className="pointer-events-auto">
            <button type="button" onClick={prev} className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center" aria-label="Previous">
              <ChevronLeft className="w-5 h-5" />
            </button>
          </span>
          <span className="pointer-events-auto">
            <button type="button" onClick={next} className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center" aria-label="Next">
              <ChevronRight className="w-5 h-5" />
            </button>
          </span>
        </div>
      </div>
      <style>{'@keyframes status-progress { from { width: 0 } to { width: 100% } }'}</style>
    </div>,
    document.body
  );
};

export default StatusBar;
