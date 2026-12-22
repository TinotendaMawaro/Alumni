// =====================================================================
// Alumni Community — statuses, meetings and channels
// =====================================================================

import { isDemoMode } from './supabase';
import { selectRows, insertRow, upsertRow, updateRows, deleteRows } from './db';
import { generateId } from '../utils/dbMapper';

const lower = (s) => String(s || '').trim().toLowerCase();

// ---------------------------------------------------------------------
// Statuses — short updates that disappear after 24 hours
// ---------------------------------------------------------------------
export const STATUS_HOURS = 24;

export const STATUS_BACKGROUNDS = {
  purple: 'from-purple-700 via-fuchsia-600 to-pink-500',
  sunset: 'from-orange-500 via-rose-500 to-purple-600',
  ocean: 'from-sky-600 via-cyan-500 to-emerald-400',
  gold: 'from-amber-500 via-yellow-400 to-orange-400',
  forest: 'from-emerald-700 via-teal-600 to-cyan-500',
  night: 'from-slate-900 via-indigo-900 to-purple-900',
};

const statusFromDb = (r) => ({
  id: r.id,
  authorEmail: r.author_email,
  authorName: r.author_name,
  body: r.body || '',
  imageUrl: r.image_url || null, // photo or video URL
  mediaType: r.media_type === 'video' ? 'video' : r.image_url ? 'image' : 'text',
  background: STATUS_BACKGROUNDS[r.background] ? r.background : 'purple',
  createdAt: r.created_at,
  expiresAt: r.expires_at,
});

export const fetchStatuses = async () =>
  (
    await selectRows('community_statuses', {
      gt: ['expires_at', new Date().toISOString()],
      order: [['created_at', true]],
    })
  ).map(statusFromDb);

export const createStatus = async ({ author, body, imageUrl, videoUrl, background }) => {
  const now = new Date();
  const row = {
    id: generateId('st'),
    author_email: lower(author.email),
    author_name: author.name,
    body: (body || '').trim(),
    image_url: imageUrl || null,
    background: background || 'purple',
    created_at: now.toISOString(),
    expires_at: new Date(now.getTime() + STATUS_HOURS * 3600 * 1000).toISOString(),
  };
  // media_type is only sent for videos, so photo/text statuses keep working
  // on databases that have not run the latest schema yet.
  if (videoUrl) {
    row.image_url = videoUrl;
    row.media_type = 'video';
  }
  return statusFromDb(await insertRow('community_statuses', row));
};

export const deleteStatus = (id) => deleteRows('community_statuses', { id });

// Which statuses this device has already seen (for the ring colour).
const SEEN_KEY = 'sht_statuses_seen';
export const getSeenStatuses = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'));
  } catch {
    return new Set();
  }
};
export const markStatusSeen = (id) => {
  const seen = getSeenStatuses();
  if (seen.has(id)) return;
  seen.add(id);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-500)));
  } catch {
    /* ignore */
  }
};

// ---------------------------------------------------------------------
// Channels — topic groups with their own feed
// ---------------------------------------------------------------------
const channelFromDb = (r) => ({
  id: r.id,
  name: r.name,
  description: r.description || '',
  emoji: r.emoji || 'chat', // icon key (older rows hold an emoji)
  createdByEmail: r.created_by_email,
  createdByName: r.created_by_name,
  createdAt: r.created_at,
});

const channelMemberFromDb = (r) => ({
  id: r.id,
  channelId: r.channel_id,
  memberEmail: r.member_email,
  memberName: r.member_name,
  role: r.role || 'member',
});

export const fetchChannels = async () =>
  (await selectRows('community_channels', { order: [['created_at', true]] })).map(channelFromDb);

export const fetchChannelMembers = async () =>
  (await selectRows('community_channel_members')).map(channelMemberFromDb);

export const createChannel = async ({ creator, name, description, emoji }) => {
  const clean = (name || '').trim().replace(/\s+/g, ' ');
  if (clean.length < 2) throw new Error('Please give the channel a name (at least 2 characters).');
  const existing = await fetchChannels();
  if (existing.some((c) => lower(c.name) === lower(clean))) {
    throw new Error('A channel with that name already exists.');
  }
  const channel = channelFromDb(
    await insertRow('community_channels', {
      id: generateId('ch'),
      name: clean.slice(0, 40),
      description: (description || '').trim().slice(0, 200),
      emoji: emoji || 'chat',
      created_by_email: lower(creator.email),
      created_by_name: creator.name,
    })
  );
  const owner = await joinChannel(channel.id, creator, 'owner');
  return { channel, owner };
};

export const deleteChannel = async (id) => {
  if (isDemoMode) {
    // The database cascades these; demo storage has to do it by hand.
    await deleteRows('community_channel_members', { channel_id: id });
    const posts = await selectRows('community_posts', { eq: { channel_id: id } });
    for (const p of posts) {
      await deleteRows('community_comments', { post_id: p.id });
      await deleteRows('community_reactions', { post_id: p.id });
    }
    await deleteRows('community_posts', { channel_id: id });
    await updateRows('community_meetings', { channel_id: id }, { channel_id: null });
  }
  await deleteRows('community_channels', { id });
};

export const joinChannel = async (channelId, member, role = 'member') =>
  channelMemberFromDb(
    await upsertRow(
      'community_channel_members',
      {
        id: generateId('chm'),
        channel_id: channelId,
        member_email: lower(member.email),
        member_name: member.name,
        role,
      },
      ['channel_id', 'member_email']
    )
  );

export const leaveChannel = (channelId, member) =>
  deleteRows('community_channel_members', { channel_id: channelId, member_email: lower(member.email) });

// ---------------------------------------------------------------------
// Meetings — scheduled online or in-person get-togethers with RSVPs
// ---------------------------------------------------------------------
const meetingFromDb = (r) => ({
  id: r.id,
  title: r.title,
  description: r.description || '',
  startsAt: r.starts_at,
  durationMinutes: r.duration_minutes || 60,
  mode: r.mode === 'in_person' ? 'in_person' : 'online',
  location: r.location || '',
  channelId: r.channel_id || null,
  hostEmail: r.host_email,
  hostName: r.host_name,
  status: r.status || 'scheduled',
  createdAt: r.created_at,
});

const rsvpFromDb = (r) => ({
  id: r.id,
  meetingId: r.meeting_id,
  memberEmail: r.member_email,
  memberName: r.member_name,
  response: r.response,
});

export const fetchMeetings = async () =>
  (await selectRows('community_meetings', { order: [['starts_at', true]] })).map(meetingFromDb);

export const fetchRsvps = async () => (await selectRows('community_meeting_rsvps')).map(rsvpFromDb);

export const createMeeting = async ({ host, title, description, startsAt, durationMinutes, mode, location, channelId }) => {
  const meeting = meetingFromDb(
    await insertRow('community_meetings', {
      id: generateId('mtg'),
      title: title.trim().slice(0, 100),
      description: (description || '').trim().slice(0, 1000),
      starts_at: startsAt,
      duration_minutes: durationMinutes,
      mode,
      location: (location || '').trim().slice(0, 300),
      channel_id: channelId || null,
      host_email: lower(host.email),
      host_name: host.name,
      status: 'scheduled',
    })
  );
  // The host is going to their own meeting.
  const rsvp = await setRsvp(meeting.id, host, 'going');
  return { meeting, rsvp };
};

export const cancelMeeting = async (id) => {
  const rows = await updateRows('community_meetings', { id }, { status: 'cancelled', updated_at: new Date().toISOString() });
  return rows[0] ? meetingFromDb(rows[0]) : null;
};

export const deleteMeeting = async (id) => {
  if (isDemoMode) await deleteRows('community_meeting_rsvps', { meeting_id: id });
  await deleteRows('community_meetings', { id });
};

/** response: 'going' | 'maybe' | 'no' */
export const setRsvp = async (meetingId, member, response) =>
  rsvpFromDb(
    await upsertRow(
      'community_meeting_rsvps',
      {
        id: generateId('rsvp'),
        meeting_id: meetingId,
        member_email: lower(member.email),
        member_name: member.name,
        response,
      },
      ['meeting_id', 'member_email']
    )
  );

/** Build an .ics calendar file for a meeting and download it. */
export const downloadMeetingIcs = (meeting) => {
  const fmt = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s) => String(s || '').replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\r?\n/g, '\\n');
  const start = new Date(meeting.startsAt);
  const end = new Date(start.getTime() + meeting.durationMinutes * 60000);
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SHT Alumni Community//EN',
    'BEGIN:VEVENT',
    `UID:${meeting.id}@sht-alumni`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${esc(meeting.title)}`,
    `DESCRIPTION:${esc(meeting.description)}`,
    `LOCATION:${esc(meeting.location)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${meeting.title.replace(/[^a-z0-9]+/gi, '-').slice(0, 40) || 'meeting'}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
