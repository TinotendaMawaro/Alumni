// =====================================================================
// Alumni Community — community data service
// ---------------------------------------------------------------------
// Membership is gated: only an email that has a 'paid' payment may join.
// Our server (/api/member) signs members in and returns a session token.
// The database checks that token on every read and write. In demo mode (no Supabase) the feature
// degrades gracefully to an empty, read-only state.
// =====================================================================

import { getSupabase, isDemoMode, setMemberToken } from './supabase';
import { apiUrl } from './apiBase.js';
import { selectRows, insertRow, upsertRow, updateRows, deleteRows } from './db';
import { generateId } from '../utils/dbMapper';
import { formatMembershipCode, normaliseMembershipCode } from './membership';

// ---------------------------------------------------------------------
// Member session (client-side, per device)
// ---------------------------------------------------------------------
const SESSION_KEY = 'sht_community_member_v1';

export const getMemberSession = () => {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    const member = raw ? JSON.parse(raw) : null;
    // Sign-ins saved before session tokens existed must sign in again.
    if (!member || (!member.token && !isDemoMode)) return null;
    member.membershipCode = normaliseMembershipCode(member.membershipCode);
    setMemberToken(member.token);
    return member;
  } catch {
    return null;
  }
};

export const setMemberSession = (member) => {
  setMemberToken(member?.token);
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(member));
  } catch {
    /* ignore */
  }
};

export const clearMemberSession = () => {
  setMemberToken(null);
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
};

/** The server's member record in the shape the app uses. */
export const memberFromServer = (m) => ({
  email: m.email,
  name: m.name || m.email.split('@')[0],
  membershipCode: m.membershipNumber ? formatMembershipCode(m.membershipNumber) : null,
  memberSince: m.memberSince || null,
  ...(m.token ? { token: m.token } : {}),
});

/**
 * Sign a paid member in. When email codes are switched on, the first call
 * (without a code) sends one and the second call checks it.
 * @returns { ok:true, member } | { ok:false, codeSent:true } | { ok:false, reason }
 */
export const signInMember = async (email, code = '') => {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return { ok: false, reason: 'Please enter the email you registered with.' };

  if (isDemoMode) {
    // Allow exploring the UI locally without a database.
    return {
      ok: true,
      member: memberFromServer({ email: clean, membershipNumber: 1, memberSince: new Date().toISOString() }),
    };
  }

  const res = await fetch(apiUrl('/api/member'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: clean, code }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.status === 'code_sent') return { ok: false, codeSent: true };
  if (res.ok && data.member) return { ok: true, member: memberFromServer(data.member) };
  return { ok: false, reason: data.error || 'Could not verify membership right now. Please try again.' };
};

/** Latest details of the signed-in member, or null if the session has ended. */
export const refreshMember = async () => {
  const { data, error } = await getSupabase().rpc('member_me');
  if (error) throw new Error(error.message);
  return data ? memberFromServer(data) : null;
};

export const signOutMember = async () => {
  try {
    if (!isDemoMode) await getSupabase().rpc('member_logout');
  } catch {
    /* the local session is cleared either way */
  }
  clearMemberSession();
};

/** Every paid member: [{ email, name, membership }], newest number first. */
export const fetchMemberDirectory = async () => {
  if (isDemoMode) return [];
  const { data, error } = await getSupabase().rpc('member_directory');
  if (error) throw new Error(error.message);
  return (data || []).map((m) => ({
    email: m.email,
    name: m.name,
    membership: m.membership_number ? formatMembershipCode(m.membership_number) : null,
  }));
};

// ---------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------
const postFromDb = (r) => ({
  id: r.id,
  authorEmail: r.author_email,
  authorName: r.author_name,
  authorMembership: normaliseMembershipCode(r.author_membership),
  category: r.category,
  body: r.body,
  imageUrl: r.image_url || null,
  channelId: r.channel_id || null,
  isPinned: r.is_pinned,
  isAnnouncement: r.is_announcement,
  status: r.status,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const commentFromDb = (r) => ({
  id: r.id,
  postId: r.post_id,
  authorEmail: r.author_email,
  authorName: r.author_name,
  body: r.body,
  createdAt: r.created_at,
});

const reactionFromDb = (r) => ({
  id: r.id,
  postId: r.post_id,
  memberEmail: r.member_email,
  emoji: r.emoji,
});

// ---------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------
const DEFAULT_SETTINGS = {
  id: 'main',
  isOpen: true,
  requireApproval: false,
  welcomeMessage:
    'Welcome to the Alumni Community. Connect, celebrate wins, share opportunities and keep the SHT family strong.',
};

export const fetchCommunitySettings = async () => {
  if (isDemoMode) return { ...DEFAULT_SETTINGS };
  const client = getSupabase();
  const { data, error } = await client.from('community_settings').select('*').eq('id', 'main').maybeSingle();
  if (error || !data) return { ...DEFAULT_SETTINGS };
  return {
    id: data.id,
    isOpen: data.is_open,
    requireApproval: data.require_approval,
    welcomeMessage: data.welcome_message || DEFAULT_SETTINGS.welcomeMessage,
  };
};

export const updateCommunitySettings = async (changes) => {
  if (isDemoMode) return { ...DEFAULT_SETTINGS, ...changes };
  const payload = { id: 'main', updated_at: new Date().toISOString() };
  if (changes.isOpen !== undefined) payload.is_open = changes.isOpen;
  if (changes.requireApproval !== undefined) payload.require_approval = changes.requireApproval;
  if (changes.welcomeMessage !== undefined) payload.welcome_message = changes.welcomeMessage;

  const client = getSupabase();
  const { error } = await client.from('community_settings').upsert(payload, { onConflict: 'id' });
  if (error) throw new Error(error.message || 'Failed to update community settings');
  return fetchCommunitySettings();
};

// ---------------------------------------------------------------------
// Posts (main feed when channel_id is null, otherwise a channel's feed)
// ---------------------------------------------------------------------
export const fetchPosts = async () =>
  (await selectRows('community_posts', { order: [['is_pinned', false], ['created_at', false]] })).map(postFromDb);

export const createPost = async ({
  author, category, body, imageUrl = null, channelId = null,
  isAnnouncement = false, status = 'approved', isPinned = false,
}) => {
  const payload = {
    id: generateId('post'),
    author_email: (author.email || '').toLowerCase(),
    author_name: author.name,
    author_membership: author.membershipCode || null,
    category,
    body: (body || '').trim(),
    is_announcement: isAnnouncement,
    is_pinned: isPinned,
    status,
  };
  // Only send the newer columns when used, so plain text posts keep working
  // on databases that have not run the latest schema yet.
  if (imageUrl) payload.image_url = imageUrl;
  if (channelId) payload.channel_id = channelId;
  return postFromDb(await insertRow('community_posts', payload));
};

export const updatePost = async (id, changes) => {
  const payload = { updated_at: new Date().toISOString() };
  if (changes.isPinned !== undefined) payload.is_pinned = changes.isPinned;
  if (changes.status !== undefined) payload.status = changes.status;
  if (changes.body !== undefined) payload.body = changes.body;
  const rows = await updateRows('community_posts', { id }, payload);
  return rows[0] ? postFromDb(rows[0]) : { id, ...changes };
};

export const deletePost = async (id) => {
  if (isDemoMode) {
    // The database cascades these; demo storage has to do it by hand.
    await deleteRows('community_comments', { post_id: id });
    await deleteRows('community_reactions', { post_id: id });
  }
  await deleteRows('community_posts', { id });
  return { id };
};

// ---------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------
export const fetchComments = async () =>
  (await selectRows('community_comments', { order: [['created_at', true]] })).map(commentFromDb);

export const createComment = async ({ postId, author, body }) =>
  commentFromDb(
    await insertRow('community_comments', {
      id: generateId('cmt'),
      post_id: postId,
      author_email: (author.email || '').toLowerCase(),
      author_name: author.name,
      body: body.trim(),
    })
  );

export const deleteComment = async (id) => {
  await deleteRows('community_comments', { id });
  return { id };
};

// ---------------------------------------------------------------------
// Reactions (one per member per post; picking the same emoji removes it)
// ---------------------------------------------------------------------
export const fetchReactions = async () => (await selectRows('community_reactions')).map(reactionFromDb);

export const setReaction = async ({ postId, memberEmail, emoji, currentEmoji }) => {
  if (currentEmoji && currentEmoji === emoji) {
    await deleteRows('community_reactions', { post_id: postId, member_email: memberEmail });
    return { removed: true };
  }
  await upsertRow(
    'community_reactions',
    { id: generateId('rx'), post_id: postId, member_email: memberEmail, emoji },
    ['post_id', 'member_email']
  );
  return { emoji };
};
