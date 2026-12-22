// =====================================================================
// Alumni Community — community data service
// ---------------------------------------------------------------------
// Membership is gated: only an email that has a 'paid' payment may join.
// Verification and all reads/writes use the Supabase anon client, to
// match the rest of this project. In demo mode (no Supabase) the feature
// degrades gracefully to an empty, read-only state.
// =====================================================================

import { getSupabase, isDemoMode } from './supabase';
import { selectRows, insertRow, upsertRow, updateRows, deleteRows } from './db';
import { generateId } from '../utils/dbMapper';
import { formatMembershipCode, normaliseMembershipCode, assignMembershipNumber } from './membership';


// ---------------------------------------------------------------------
// Member session (client-side, per device)
// ---------------------------------------------------------------------
const SESSION_KEY = 'sht_community_member_v1';

export const getMemberSession = () => {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    const member = raw ? JSON.parse(raw) : null;
    if (member) member.membershipCode = normaliseMembershipCode(member.membershipCode);
    return member;
  } catch {
    return null;
  }
};

export const setMemberSession = (member) => {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(member));
  } catch {
    /* ignore */
  }
};

export const clearMemberSession = () => {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
};

/**
 * Verify that an email belongs to a paid member and return their profile.
 * @returns { ok:true, member } | { ok:false, reason }
 */
export const verifyMember = async (email) => {
  const clean = (email || '').trim();
  if (!clean) return { ok: false, reason: 'Please enter the email you registered with.' };

  if (isDemoMode) {
    // Allow exploring the UI locally without a database.
    return {
      ok: true,
      member: {
        email: clean.toLowerCase(),
        name: clean.split('@')[0],
        membershipCode: formatMembershipCode(1),
        memberSince: new Date().toISOString(),
      },
    };
  }

  const client = getSupabase();
  const { data, error } = await client
    .from('payments')
    .select('id, alumni_name, alumni_email, metadata, status, created_at')
    .ilike('alumni_email', clean)
    .eq('status', 'paid')
    .order('created_at', { ascending: true });

  if (error) return { ok: false, reason: 'Could not verify membership right now. Please try again.' };
  if (!data || data.length === 0) {
    return {
      ok: false,
      reason: 'No paid membership was found for this email. Please complete your membership payment to join the Community.',
    };
  }

  // A member keeps the first (lowest) number they were issued.
  let membershipNumber = 0;
  let memberSince = null;
  let name = '';
  for (const row of data) {
    const n = Number(row?.metadata?.membershipNumber);
    if (Number.isFinite(n) && n > 0 && (!membershipNumber || n < membershipNumber)) {
      membershipNumber = n;
      memberSince = row.metadata.membershipIssuedAt || row.created_at;
    }
    if (!name && row.alumni_name) name = row.alumni_name;
  }

  // Paid but never numbered (e.g. marked paid by an admin): issue the next
  // number now, so every paid member has one, and email it to them.
  if (!membershipNumber) {
    const first = data[0];
    try {
      const issued = await assignMembershipNumber(
        { id: first.id, metadata: first.metadata || {} },
        { email: first.alumni_email || clean, fullName: name }
      );
      membershipNumber = issued.membershipNumber;
      memberSince = new Date().toISOString();
      import('./email.js').then(({ requestMembershipEmail }) => requestMembershipEmail(first.alumni_email || clean));
    } catch (err) {
      console.warn('Could not issue a membership number at sign-in:', err);
    }
  }

  return {
    ok: true,
    member: {
      email: data[0].alumni_email || clean.toLowerCase(),
      name: name || clean.split('@')[0],
      membershipCode: membershipNumber ? formatMembershipCode(membershipNumber) : null,
      memberSince: memberSince || data[0].created_at || null,
    },
  };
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
