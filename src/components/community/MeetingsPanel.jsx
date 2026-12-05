import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus, CalendarDays, Clock, MapPin, Video, Plus, Loader2, X, Ban, Trash2, ExternalLink, Users, Hash,
} from 'lucide-react';
import Avatar from './Avatar';
import ConfirmDialog from '../ConfirmDialog';
import {
  fetchMeetings, fetchRsvps, createMeeting, cancelMeeting, deleteMeeting, setRsvp, fetchChannels, downloadMeetingIcs,
} from '../../services/social';
import { safeHttpUrl } from '../../services/media';

const lower = (s) => String(s || '').toLowerCase();
const DURATIONS = [30, 45, 60, 90, 120, 180];
const RESPONSES = [
  { id: 'going', label: 'Going', active: 'bg-emerald-500 text-white border-emerald-500' },
  { id: 'maybe', label: 'Maybe', active: 'bg-amber-400 text-purple-950 border-amber-400' },
  { id: 'no', label: "Can't go", active: 'bg-rose-500 text-white border-rose-500' },
];

const pad = (n) => String(n).padStart(2, '0');
const toDateInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const MeetingsPanel = ({ viewer, onToast }) => {
  const [meetings, setMeetings] = useState([]);
  const [rsvps, setRsvps] = useState([]);
  const [channels, setChannels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('upcoming');
  const [confirm, setConfirm] = useState(null); // { type: 'cancel'|'delete', meeting }

  const me = lower(viewer.email);

  const load = useCallback(async () => {
    try {
      const [m, r, c] = await Promise.all([fetchMeetings(), fetchRsvps(), fetchChannels().catch(() => [])]);
      setMeetings(m);
      setRsvps(r);
      setChannels(c);
    } catch (err) {
      onToast?.(err.message || 'Could not load meetings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const now = Date.now();
  const endOf = (m) => new Date(m.startsAt).getTime() + m.durationMinutes * 60000;
  const upcoming = useMemo(() => meetings.filter((m) => endOf(m) >= now), [meetings, now]);
  const past = useMemo(() => meetings.filter((m) => endOf(m) < now).reverse(), [meetings, now]);
  const shown = tab === 'upcoming' ? upcoming : past;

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

  const respond = (meeting, response) =>
    run(async () => {
      const r = await setRsvp(meeting.id, viewer, response);
      setRsvps((prev) => [...prev.filter((x) => !(x.meetingId === meeting.id && lower(x.memberEmail) === me)), r]);
    }, 'Could not save your RSVP.');

  const doConfirm = () => {
    const { type, meeting } = confirm;
    if (type === 'cancel') {
      run(async () => {
        await cancelMeeting(meeting.id);
        setMeetings((prev) => prev.map((m) => (m.id === meeting.id ? { ...m, status: 'cancelled' } : m)));
        onToast?.('Meeting cancelled.', 'info');
      }, 'Could not cancel the meeting.');
    } else {
      run(async () => {
        await deleteMeeting(meeting.id);
        setMeetings((prev) => prev.filter((m) => m.id !== meeting.id));
        setRsvps((prev) => prev.filter((r) => r.meetingId !== meeting.id));
        onToast?.('Meeting deleted.', 'info');
      }, 'Could not delete the meeting.');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading meetings…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-white flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4 text-yellow-300" /> Meetings
          </h3>
          <p className="text-[11px] text-slate-400">Reunions, networking calls and meet-ups.</p>
        </div>
        {!creating && (
          <button type="button" onClick={() => setCreating(true)} className="btn btn-secondary text-xs">
            <Plus className="w-4 h-4" /> New meeting
          </button>
        )}
      </div>

      {creating && (
        <CreateMeetingForm
          channels={channels}
          busy={busy}
          onCancel={() => setCreating(false)}
          onCreate={(data) =>
            run(async () => {
              const { meeting, rsvp } = await createMeeting({ host: viewer, ...data });
              setMeetings((prev) => [...prev, meeting].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)));
              setRsvps((prev) => [...prev, rsvp]);
              setCreating(false);
              setTab('upcoming');
              onToast?.('Meeting scheduled! 📅', 'success');
            }, 'Could not create the meeting.')
          }
        />
      )}

      <div className="flex gap-1.5">
        {[
          ['upcoming', `Upcoming (${upcoming.length})`],
          ['past', `Past (${past.length})`],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`text-xs font-bold px-3 py-1.5 rounded-full border ${
              tab === id ? 'bg-yellow-400 text-purple-950 border-yellow-400' : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="glass p-10 rounded-2xl border border-white/10 text-center">
          <CalendarDays className="w-8 h-8 mx-auto mb-3 text-yellow-300/70" />
          <p className="text-sm font-bold text-white">{tab === 'upcoming' ? 'No upcoming meetings' : 'No past meetings'}</p>
          {tab === 'upcoming' && <p className="text-xs text-slate-400 mt-1">Schedule a reunion, a career chat or a coffee meet-up.</p>}
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((m) => (
            <MeetingCard
              key={m.id}
              meeting={m}
              rsvps={rsvps.filter((r) => r.meetingId === m.id)}
              channel={channels.find((c) => c.id === m.channelId)}
              viewer={viewer}
              busy={busy}
              isPast={endOf(m) < now}
              onRespond={(resp) => respond(m, resp)}
              onCancel={() => setConfirm({ type: 'cancel', meeting: m })}
              onDelete={() => setConfirm({ type: 'delete', meeting: m })}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={doConfirm}
        title={confirm?.type === 'cancel' ? 'Cancel this meeting?' : 'Delete this meeting?'}
        message={
          confirm?.type === 'cancel'
            ? `"${confirm?.meeting.title}" will be marked as cancelled for everyone.`
            : `"${confirm?.meeting.title}" and its RSVPs will be permanently removed.`
        }
        confirmText={confirm?.type === 'cancel' ? 'Cancel meeting' : 'Delete'}
        cancelText="Keep it"
      />
    </div>
  );
};

const MeetingCard = ({ meeting: m, rsvps, channel, viewer, busy, isPast, onRespond, onCancel, onDelete }) => {
  const me = lower(viewer.email);
  const mine = rsvps.find((r) => lower(r.memberEmail) === me)?.response;
  const going = rsvps.filter((r) => r.response === 'going');
  const maybe = rsvps.filter((r) => r.response === 'maybe');
  const isHost = lower(m.hostEmail) === me;
  const canManage = isHost || viewer.isAdmin;
  const cancelled = m.status === 'cancelled';
  const start = new Date(m.startsAt);
  const end = new Date(start.getTime() + m.durationMinutes * 60000);
  const link = m.mode === 'online' ? safeHttpUrl(m.location) : null;
  const time = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <article className={`glass rounded-2xl border p-4 ${cancelled ? 'border-rose-400/30 opacity-75' : 'border-white/10'}`}>
      <div className="flex gap-4">
        {/* Date block */}
        <div className="w-14 flex-shrink-0 text-center rounded-xl bg-purple-500/15 border border-purple-400/25 py-2 h-fit">
          <p className="text-[10px] font-bold uppercase text-yellow-300">{start.toLocaleDateString([], { month: 'short' })}</p>
          <p className="text-2xl font-black text-white leading-none">{start.getDate()}</p>
          <p className="text-[10px] text-slate-400">{start.toLocaleDateString([], { weekday: 'short' })}</p>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <h4 className={`text-sm font-black text-white flex-1 ${cancelled ? 'line-through' : ''}`}>{m.title}</h4>
            {cancelled && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/30">Cancelled</span>}
            {canManage && (
              <div className="flex gap-1 flex-shrink-0">
                {!cancelled && !isPast && (
                  <button type="button" onClick={onCancel} title="Cancel meeting" className="p-1.5 text-slate-400 hover:text-amber-300 hover:bg-white/10 rounded-lg">
                    <Ban className="w-4 h-4" />
                  </button>
                )}
                <button type="button" onClick={onDelete} title="Delete meeting" className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-white/10 rounded-lg">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1 text-[11px] text-slate-300">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-slate-400" /> {time(start)} – {time(end)}
            </span>
            <span className="flex items-center gap-1">
              {m.mode === 'online' ? <Video className="w-3.5 h-3.5 text-sky-300" /> : <MapPin className="w-3.5 h-3.5 text-rose-300" />}
              {m.mode === 'online' ? 'Online' : m.location || 'Venue to be confirmed'}
            </span>
            {channel && (
              <span className="flex items-center gap-1 text-purple-200">
                <Hash className="w-3.5 h-3.5" /> {channel.emoji} {channel.name}
              </span>
            )}
          </div>

          {m.description && <p className="text-xs text-slate-300 mt-2 whitespace-pre-wrap break-words">{m.description}</p>}

          <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-400">
            <Avatar name={m.hostName} email={m.hostEmail} size="sm" />
            <span>Hosted by <span className="font-bold text-slate-200">{isHost ? 'you' : m.hostName}</span></span>
          </div>

          {/* Attendees */}
          <div className="flex items-center gap-2 mt-3">
            <Users className="w-3.5 h-3.5 text-emerald-300" />
            <div className="flex -space-x-2">
              {going.slice(0, 6).map((r) => (
                <span key={r.id} className="ring-2 ring-slate-900 rounded-full">
                  <Avatar name={r.memberName} email={r.memberEmail} size="sm" />
                </span>
              ))}
            </div>
            <span className="text-[11px] text-slate-400">
              {going.length} going{maybe.length ? ` · ${maybe.length} maybe` : ''}
            </span>
          </div>

          {/* Actions */}
          {!cancelled && !isPast && (
            <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-3 border-t border-white/10">
              {RESPONSES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  disabled={busy}
                  onClick={() => onRespond(r.id)}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition ${
                    mine === r.id ? r.active : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {r.label}
                </button>
              ))}
              <span className="flex-1" />
              {link && (
                <a href={link} target="_blank" rel="noopener noreferrer" className="text-xs font-bold px-3 py-1.5 rounded-lg bg-sky-500/20 text-sky-200 border border-sky-400/30 hover:bg-sky-500/30 flex items-center gap-1">
                  <ExternalLink className="w-3.5 h-3.5" /> Join meeting
                </a>
              )}
              <button
                type="button"
                onClick={() => downloadMeetingIcs(m)}
                className="text-xs font-bold px-3 py-1.5 rounded-lg bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10 flex items-center gap-1"
              >
                <CalendarPlus className="w-3.5 h-3.5" /> Add to calendar
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};

const CreateMeetingForm = ({ channels, busy, onCancel, onCreate }) => {
  const tomorrow = new Date(Date.now() + 86400000);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(toDateInput(tomorrow));
  const [time, setTime] = useState('18:00');
  const [duration, setDuration] = useState(60);
  const [mode, setMode] = useState('online');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [channelId, setChannelId] = useState('');
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    setError('');
    const startsAt = new Date(`${date}T${time}`);
    if (!title.trim()) return setError('Please give the meeting a title.');
    if (Number.isNaN(startsAt.getTime())) return setError('Please choose a valid date and time.');
    if (startsAt.getTime() < Date.now() - 60000) return setError('The meeting must start in the future.');
    if (mode === 'online' && location.trim() && !safeHttpUrl(location)) {
      return setError('The meeting link must start with https:// (e.g. a Zoom, Google Meet or Teams link).');
    }
    onCreate({
      title,
      description,
      startsAt: startsAt.toISOString(),
      durationMinutes: Number(duration),
      mode,
      location,
      channelId: channelId || null,
    });
  };

  return (
    <form onSubmit={submit} className="glass-strong rounded-2xl border border-yellow-400/30 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-black text-white">Schedule a meeting</h4>
        <button type="button" onClick={onCancel} className="text-slate-400 hover:text-white" aria-label="Cancel">
          <X className="w-4 h-4" />
        </button>
      </div>

      <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 100))} placeholder="Title, e.g. Class of 2018 reunion" required className="input-field" />

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <label className="text-[10px] font-bold uppercase text-slate-400">
          Date
          <input type="date" value={date} min={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} required className="input-field mt-1" />
        </label>
        <label className="text-[10px] font-bold uppercase text-slate-400">
          Start time
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required className="input-field mt-1" />
        </label>
        <label className="text-[10px] font-bold uppercase text-slate-400 col-span-2 sm:col-span-1">
          Duration
          <select value={duration} onChange={(e) => setDuration(e.target.value)} className="input-field mt-1">
            {DURATIONS.map((d) => (
              <option key={d} value={d}>{d < 60 ? `${d} min` : `${d / 60} hr${d > 60 ? 's' : ''}`}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex gap-2">
        {[
          ['online', 'Online', Video],
          ['in_person', 'In person', MapPin],
        ].map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold border ${
              mode === id ? 'bg-yellow-400 text-purple-950 border-yellow-400' : 'bg-white/5 text-slate-300 border-white/10'
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      <input
        value={location}
        onChange={(e) => setLocation(e.target.value)}
        placeholder={mode === 'online' ? 'Meeting link (Zoom, Google Meet, Teams…)' : 'Venue / address'}
        className="input-field"
      />

      <textarea value={description} onChange={(e) => setDescription(e.target.value.slice(0, 1000))} placeholder="Agenda or details (optional)" rows={3} className="input-field resize-none" />

      {channels.length > 0 && (
        <label className="block text-[10px] font-bold uppercase text-slate-400">
          Channel (optional)
          <select value={channelId} onChange={(e) => setChannelId(e.target.value)} className="input-field mt-1">
            <option value="">Whole Circle</option>
            {channels.map((c) => (
              <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>
            ))}
          </select>
        </label>
      )}

      {error && <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/30 rounded-xl p-2.5">{error}</p>}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn btn-ghost text-xs">Cancel</button>
        <button type="submit" disabled={busy} className="btn btn-secondary text-xs disabled:opacity-50">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarPlus className="w-4 h-4" />} Schedule
        </button>
      </div>
    </form>
  );
};

export default MeetingsPanel;
