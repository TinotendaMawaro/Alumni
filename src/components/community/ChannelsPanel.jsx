import { useCallback, useEffect, useMemo, useState } from 'react';
import { Hash, Plus, ArrowLeft, Users, Loader2, LogIn, LogOut, Trash2, X } from 'lucide-react';
import Avatar from './Avatar';
import CommunityFeed from './CommunityFeed';
import ConfirmDialog from '../ConfirmDialog';
import IconTile from '../ui/IconTile';
import { CHANNEL_ICONS, channelIcon } from '../../data/icons';
import {
  fetchChannels, fetchChannelMembers, createChannel, deleteChannel, joinChannel, leaveChannel,
} from '../../services/social';

const ICON_KEYS = Object.keys(CHANNEL_ICONS);
const ChannelBadge = ({ value, size }) => {
  const c = channelIcon(value);
  return <IconTile icon={c.icon} tone={c.tone} size={size} />;
};
const lower = (s) => String(s || '').toLowerCase();

const ChannelsPanel = ({ viewer, onToast }) => {
  const [channels, setChannels] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const me = lower(viewer.email);

  const load = useCallback(async () => {
    try {
      const [c, m] = await Promise.all([fetchChannels(), fetchChannelMembers()]);
      setChannels(c);
      setMembers(m);
    } catch (err) {
      onToast?.(err.message || 'Could not load channels.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const membersOf = useCallback((id) => members.filter((m) => m.channelId === id), [members]);
  const isMember = useCallback((id) => members.some((m) => m.channelId === id && lower(m.memberEmail) === me), [members, me]);

  const sorted = useMemo(
    () => [...channels].sort((a, b) => (isMember(b.id) - isMember(a.id)) || membersOf(b.id).length - membersOf(a.id).length),
    [channels, isMember, membersOf]
  );

  const run = async (fn, errMsg) => {
    setBusy(true);
    try {
      return await fn();
    } catch (err) {
      onToast?.(err.message || errMsg, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const join = (ch) =>
    run(async () => {
      const m = await joinChannel(ch.id, viewer);
      setMembers((prev) => [...prev.filter((x) => !(x.channelId === ch.id && lower(x.memberEmail) === me)), m]);
      onToast?.(`You joined ${ch.name}.`, 'success');
    }, 'Could not join the channel.');

  const leave = (ch) =>
    run(async () => {
      await leaveChannel(ch.id, viewer);
      setMembers((prev) => prev.filter((x) => !(x.channelId === ch.id && lower(x.memberEmail) === me)));
      onToast?.(`You left ${ch.name}.`, 'info');
    }, 'Could not leave the channel.');

  const remove = (ch) =>
    run(async () => {
      await deleteChannel(ch.id);
      setChannels((prev) => prev.filter((c) => c.id !== ch.id));
      setMembers((prev) => prev.filter((m) => m.channelId !== ch.id));
      setOpenId(null);
      onToast?.(`Channel ${ch.name} deleted.`, 'info');
    }, 'Could not delete the channel.');

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading channels…
      </div>
    );
  }

  const open = channels.find((c) => c.id === openId);

  // ---------------- Single channel ----------------
  if (open) {
    const joined = isMember(open.id);
    const list = membersOf(open.id);
    const canDelete = viewer.isAdmin || lower(open.createdByEmail) === me;
    return (
      <div className="space-y-4">
        <div className="glass-strong rounded-2xl border border-white/10 p-4">
          <button type="button" onClick={() => setOpenId(null)} className="text-xs font-bold text-slate-400 hover:text-white flex items-center gap-1 mb-3">
            <ArrowLeft className="w-3.5 h-3.5" /> All channels
          </button>
          <div className="flex items-start gap-3">
            <ChannelBadge value={open.emoji} size="lg" />
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-black text-white truncate">{open.name}</h3>
              {open.description && <p className="text-xs text-slate-400 mt-0.5">{open.description}</p>}
              <p className="text-[11px] text-slate-500 mt-1">Created by {open.createdByName}</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 flex-shrink-0">
              {joined ? (
                <button type="button" disabled={busy} onClick={() => leave(open)} className="btn btn-ghost text-xs">
                  <LogOut className="w-3.5 h-3.5" /> Leave
                </button>
              ) : (
                <button type="button" disabled={busy} onClick={() => join(open)} className="btn btn-secondary text-xs">
                  <LogIn className="w-3.5 h-3.5" /> Join
                </button>
              )}
              {canDelete && (
                <button type="button" disabled={busy} onClick={() => setConfirmDelete(open)} className="btn btn-ghost text-xs text-rose-300" title="Delete channel">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-white/10">
            <Users className="w-3.5 h-3.5 text-purple-300" />
            <div className="flex -space-x-2">
              {list.slice(0, 8).map((m) => (
                <span key={m.id} className="ring-2 ring-slate-900 rounded-full">
                  <Avatar name={m.memberName} email={m.memberEmail} size="sm" />
                </span>
              ))}
            </div>
            <span className="text-[11px] text-slate-400">
              {list.length} member{list.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <CommunityFeed
          key={open.id}
          viewer={viewer}
          onToast={onToast}
          channelId={open.id}
          placeholder={`Post in ${open.name}…`}
          lockedReason={joined || viewer.isAdmin ? null : `Join ${open.name} to post here. You can still read along.`}
        />

        <ConfirmDialog
          isOpen={!!confirmDelete}
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => remove(confirmDelete)}
          title="Delete this channel?"
          message={`${confirmDelete?.name} and all of its posts will be permanently removed.`}
          confirmText="Delete channel"
        />
      </div>
    );
  }

  // ---------------- Channel list ----------------
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-white flex items-center gap-1.5">
            <Hash className="w-4 h-4 text-yellow-300" /> Channels
          </h3>
          <p className="text-[11px] text-slate-400">Groups for shared interests, each with its own feed.</p>
        </div>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} className="btn btn-secondary text-xs">
            <Plus className="w-4 h-4" /> New channel
          </button>
        )}
      </div>

      {creating && (
        <CreateChannelForm
          busy={busy}
          onCancel={() => setCreating(false)}
          onCreate={(data) =>
            run(async () => {
              const { channel, owner } = await createChannel({ creator: viewer, ...data });
              setChannels((prev) => [...prev, channel]);
              setMembers((prev) => [...prev, owner]);
              setCreating(false);
              setOpenId(channel.id);
              onToast?.(`Channel ${channel.name} created.`, 'success');
            }, 'Could not create the channel.')
          }
        />
      )}

      {sorted.length === 0 && !creating ? (
        <div className="glass p-10 rounded-2xl border border-white/10 text-center">
          <Hash className="w-8 h-8 mx-auto mb-3 text-yellow-300/70" />
          <p className="text-sm font-bold text-white">No channels yet</p>
          <p className="text-xs text-slate-400 mt-1">Start one for your class year, your industry or a hobby.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {sorted.map((ch) => {
            const joined = isMember(ch.id);
            const count = membersOf(ch.id).length;
            return (
              <div key={ch.id} className="glass rounded-2xl border border-white/10 p-4 flex flex-col">
                <button type="button" onClick={() => setOpenId(ch.id)} className="flex items-start gap-3 text-left">
                  <ChannelBadge value={ch.emoji} size="md" />
                  <span className="min-w-0">
                    <span className="block text-sm font-black text-white truncate">{ch.name}</span>
                    <span className="block text-[11px] text-slate-400 line-clamp-2">{ch.description || 'No description'}</span>
                  </span>
                </button>
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-white/10">
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> {count} member{count === 1 ? '' : 's'}
                  </span>
                  {joined ? (
                    <button type="button" onClick={() => setOpenId(ch.id)} className="text-xs font-bold text-emerald-300">
                      Joined · Open
                    </button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => join(ch)} className="text-xs font-bold text-yellow-300 hover:text-yellow-200">
                      + Join
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const CreateChannelForm = ({ busy, onCancel, onCreate }) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [emoji, setEmoji] = useState(ICON_KEYS[0]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onCreate({ name, description, emoji });
      }}
      className="glass-strong rounded-2xl border border-yellow-400/30 p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-black text-white">Create a channel</h4>
        <button type="button" onClick={onCancel} className="text-slate-400 hover:text-white" aria-label="Cancel">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {ICON_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setEmoji(key)}
            title={CHANNEL_ICONS[key].label}
            aria-label={CHANNEL_ICONS[key].label}
            className={`p-0.5 rounded-xl transition ${emoji === key ? 'ring-2 ring-yellow-400 scale-105' : 'opacity-70 hover:opacity-100'}`}
          >
            <ChannelBadge value={key} size="sm" />
          </button>
        ))}
      </div>
      <input
        value={name}
        onChange={(e) => setName(e.target.value.slice(0, 40))}
        placeholder="Channel name, e.g. Class of 2019"
        required
        minLength={2}
        className="input-field"
      />
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value.slice(0, 200))}
        placeholder="What is this channel about? (optional)"
        rows={2}
        className="input-field resize-none"
      />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn btn-ghost text-xs">Cancel</button>
        <button type="submit" disabled={busy || name.trim().length < 2} className="btn btn-secondary text-xs disabled:opacity-50">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Create
        </button>
      </div>
    </form>
  );
};

export default ChannelsPanel;
