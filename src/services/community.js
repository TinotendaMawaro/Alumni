// =====================================================================
// Alumni Circle — community data service
// ---------------------------------------------------------------------
// Membership is gated: only an email that has a 'paid' payment may join.
// Verification and all reads/writes use the Supabase anon client, to
// match the rest of this project. In demo mode (no Supabase) the feature
// degrades gracefully to an empty, read-only state.
// =====================================================================

import { getSupabase, isDemoMode } from './supabase';
import { generateId } from '../utils/dbMapper';

const padNumber = (n) => String(n).padStart(4, '0');

// ---------------------------------------------------------------------
// Member session (client-side, per device)
// ---------------------------------------------------------------------
const SESSION_KEY = 'sht_community_member_v1';

export const getMemberSession = () => {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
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
      member: { email: clean.toLowerCase(), name: clean.split('@')[0], membershipCode: 'SHT-DEMO' },
    };
  }

  const client = getSupabase();
  const { data, error } = await client
    .from('payments')
    .select('alumni_name, alumni_email, metadata, status')
    .ilike('alumni_email', clean)
    .eq('status', 'paid');

  if (error) return { ok: false, reason: 'Could not verify membership right now. Please try again.' };
  if (!data || data.length === 0) {
    return {
      ok: false,
      reason: 'No paid membership was found for this email. Please complete your membership payment to join the Circle.',
    };
  }

  let membershipNumber = 0;
  let name = '';
  for (const row of data) {
    const n = Number(row?.metadata?.membershipNumber);
    if (Number.isFinite(n) && n > 0 && n > membershipNumber) membershipNumber = n;
    if (!name && row.alumni_name) name = row.alumni_name;
  }

  return {
    ok: true,
    member: {
      email: data[0].alumni_email || clean.toLowerCase(),
      name: name || clean.split('@')[0],
      membershipCode: membershipNumber ? `SHT-${padNumber(membershipNumber)}` : null,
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
  authorMembership: r.author_membership,
  category: r.category,
  body: r.body,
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
    'Welcome to the Alumni Circle — connect, celebrate wins, share opportunities and keep the SHT family strong.',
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
// Posts
// ---------------------------------------------------------------------
export const fetchPosts = async () => {
  if (isDemoMode) return [];
  const client = getSupabase();
  const { data, error } = await client
    .from('community_posts')
    .select('*')
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message || 'Failed to load posts');
  return (data || []).map(postFromDb);
};

export const createPost = async ({ author, category, body, isAnnouncement = false, status = 'approved', isPinned = false }) => {
  if (isDemoMode) return null;
  const client = getSupabase();
  const payload = {
    id: generateId('post'),
    author_email: author.email,
    author_name: author.name,
    author_membership: author.membershipCode || null,
    category,
    body: body.trim(),
    is_announcement: isAnnouncement,
    is_pinned: isPinned,
    status,
  };
  const { data, error } = await client.from('community_posts').insert([payload]).select();
  if (error) throw new Error(error.message || 'Failed to publish post');
  return data?.[0] ? postFromDb(data[0]) : null;
};

export const updatePost = async (id, changes) => {
  if (isDemoMode) return { id, ...changes };
  const payload = { updated_at: new Date().toISOString() };
  if (changes.isPinned !== undefined) payload.is_pinned = changes.isPinned;
  if (changes.status !== undefined) payload.status = changes.status;
  if (changes.body !== undefined) payload.body = changes.body;
  const client = getSupabase();
  const { data, error } = await client.from('community_posts').update(payload).eq('id', id).select();
  if (error) throw new Error(error.message || 'Failed to update post');
  return data?.[0] ? postFromDb(data[0]) : { id, ...changes };
};

export const deletePost = async (id) => {
  if (isDemoMode) return { id };
  const client = getSupabase();
  const { error } = await client.from('community_posts').delete().eq('id', id);
  if (error) throw new Error(error.message || 'Failed to delete post');
  return { id };
};

// ---------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------
export const fetchComments = async () => {
  if (isDemoMode) return [];
  const client = getSupabase();
  const { data, error } = await client
    .from('community_comments')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message || 'Failed to load comments');
  return (data || []).map(commentFromDb);
};

export const createComment = async ({ postId, author, body }) => {
  if (isDemoMode) return null;
  const client = getSupabase();
  const payload = {
    id: generateId('cmt'),
    post_id: postId,
    author_email: author.email,
    author_name: author.name,
    body: body.trim(),
  };
  const { data, error } = await client.from('community_comments').insert([payload]).select();
  if (error) throw new Error(error.message || 'Failed to add comment');
  return data?.[0] ? commentFromDb(data[0]) : null;
};

export const deleteComment = async (id) => {
  if (isDemoMode) return { id };
  const client = getSupabase();
  const { error } = await client.from('community_comments').delete().eq('id', id);
  if (error) throw new Error(error.message || 'Failed to delete comment');
  return { id };
};

// ---------------------------------------------------------------------
// Reactions (one per member per post; toggling an emoji removes it)
// ---------------------------------------------------------------------
export const fetchReactions = async () => {
  if (isDemoMode) return [];
  const client = getSupabase();
  const { data, error } = await client.from('community_reactions').select('*');
  if (error) throw new Error(error.message || 'Failed to load reactions');
  return (data || []).map(reactionFromDb);
};

/**
 * Set / change / clear a member's reaction on a post.
 * Passing the emoji the member already has removes it (toggle off).
 */
export const setReaction = async ({ postId, memberEmail, emoji, currentEmoji }) => {
  if (isDemoMode) return null;
  const client = getSupabase();

  if (currentEmoji && currentEmoji === emoji) {
    const { error } = await client
      .from('community_reactions')
      .delete()
      .eq('post_id', postId)
      .eq('member_email', memberEmail);
    if (error) throw new Error(error.message || 'Failed to update reaction');
    return { removed: true };
  }

  const payload = {
    id: generateId('rx'),
    post_id: postId,
    member_email: memberEmail,
    emoji,
  };
  const { error } = await client
    .from('community_reactions')
    .upsert(payload, { onConflict: 'post_id,member_email' });
  if (error) throw new Error(error.message || 'Failed to update reaction');
  return { emoji };
};
