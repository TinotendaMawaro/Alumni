import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  fetchCommunitySettings,
  updateCommunitySettings,
  fetchPosts,
  createPost,
  updatePost,
  deletePost,
  fetchComments,
  createComment,
  deleteComment,
  fetchReactions,
  setReaction,
} from '../services/community';

/**
 * Loads and manages all Alumni Community data for a given viewer.
 * viewer: { email, name, membershipCode, isAdmin }
 * channelId: null for the main feed, or a channel's id for its feed.
 */
export const useCommunity = (viewer, { onToast, channelId = null } = {}) => {
  const [settings, setSettings] = useState(null);
  const [rawPosts, setRawPosts] = useState([]);
  const [comments, setComments] = useState([]);
  const [reactions, setReactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const isAdmin = !!viewer?.isAdmin;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, p, c, r] = await Promise.all([
        fetchCommunitySettings(),
        fetchPosts(),
        fetchComments(),
        fetchReactions(),
      ]);
      setSettings(s);
      setRawPosts(p);
      setComments(c);
      setReactions(r);
    } catch (err) {
      console.warn('Community load error:', err);
      onToast?.(err.message || 'Failed to load the community.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  // ---- Assemble posts with comments + reaction summaries ----
  const posts = useMemo(() => {
    const myEmail = (viewer?.email || '').toLowerCase();

    const commentsByPost = comments.reduce((acc, c) => {
      (acc[c.postId] = acc[c.postId] || []).push(c);
      return acc;
    }, {});

    const reactionsByPost = reactions.reduce((acc, rx) => {
      (acc[rx.postId] = acc[rx.postId] || []).push(rx);
      return acc;
    }, {});

    return rawPosts
      .filter((p) => (p.channelId || null) === channelId)
      .filter((p) => {
        if (isAdmin) return true;
        if (p.status === 'approved') return true;
        if (p.status === 'pending' && (p.authorEmail || '').toLowerCase() === myEmail) return true;
        return false; // hidden / others' pending
      })
      .map((p) => {
        const rx = reactionsByPost[p.id] || [];
        const summary = {};
        let myReaction = null;
        rx.forEach((item) => {
          summary[item.emoji] = (summary[item.emoji] || 0) + 1;
          if ((item.memberEmail || '').toLowerCase() === myEmail) myReaction = item.emoji;
        });
        return {
          ...p,
          comments: (commentsByPost[p.id] || []).sort(
            (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
          ),
          reactionSummary: summary,
          reactionTotal: rx.length,
          myReaction,
        };
      });
  }, [rawPosts, comments, reactions, viewer, isAdmin, channelId]);

  const pendingCount = useMemo(
    () => rawPosts.filter((p) => p.status === 'pending' && (p.channelId || null) === channelId).length,
    [rawPosts, channelId]
  );

  // ---- Actions ----
  const withBusy = async (fn, errMsg) => {
    setBusy(true);
    try {
      return await fn();
    } catch (err) {
      console.warn(err);
      onToast?.(err.message || errMsg, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const publish = (body, category, { asAnnouncement = false, imageUrl = null } = {}) =>
    withBusy(async () => {
      const requireApproval = settings?.requireApproval && !isAdmin;
      const created = await createPost({
        author: viewer,
        category: asAnnouncement ? 'announcement' : category,
        body,
        imageUrl,
        channelId,
        isAnnouncement: asAnnouncement,
        isPinned: asAnnouncement,
        status: requireApproval ? 'pending' : 'approved',
      });
      if (created) {
        setRawPosts((prev) => [created, ...prev]);
        onToast?.(
          requireApproval ? 'Posted! Awaiting admin approval.' : 'Posted to the Community!',
          'success'
        );
      }
      return created;
    }, 'Failed to publish your post.');

  const react = (postId, emoji) =>
    withBusy(async () => {
      const existing = reactions.find(
        (r) => r.postId === postId && (r.memberEmail || '').toLowerCase() === (viewer.email || '').toLowerCase()
      );
      const result = await setReaction({
        postId,
        memberEmail: viewer.email,
        emoji,
        currentEmoji: existing?.emoji,
      });
      // Optimistically reconcile local reaction state
      setReactions((prev) => {
        const others = prev.filter(
          (r) => !(r.postId === postId && (r.memberEmail || '').toLowerCase() === (viewer.email || '').toLowerCase())
        );
        if (result?.removed) return others;
        return [...others, { id: `local-${Date.now()}`, postId, memberEmail: viewer.email, emoji }];
      });
      return result;
    }, 'Failed to react.');

  const comment = (postId, body) =>
    withBusy(async () => {
      const created = await createComment({ postId, author: viewer, body });
      if (created) setComments((prev) => [...prev, created]);
      return created;
    }, 'Failed to add comment.');

  const removeComment = (id) =>
    withBusy(async () => {
      await deleteComment(id);
      setComments((prev) => prev.filter((c) => c.id !== id));
    }, 'Failed to delete comment.');

  const removePost = (id) =>
    withBusy(async () => {
      await deletePost(id);
      setRawPosts((prev) => prev.filter((p) => p.id !== id));
      onToast?.('Post removed.', 'info');
    }, 'Failed to delete post.');

  const togglePin = (post) =>
    withBusy(async () => {
      const updated = await updatePost(post.id, { isPinned: !post.isPinned });
      setRawPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, isPinned: !post.isPinned } : p)));
      return updated;
    }, 'Failed to pin post.');

  const setStatus = (id, status) =>
    withBusy(async () => {
      await updatePost(id, { status });
      setRawPosts((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
      onToast?.(status === 'approved' ? 'Post approved.' : status === 'hidden' ? 'Post hidden.' : 'Updated.', 'success');
    }, 'Failed to update post.');

  const saveSettings = (changes) =>
    withBusy(async () => {
      const next = await updateCommunitySettings(changes);
      setSettings(next);
      onToast?.('Community settings saved.', 'success');
      return next;
    }, 'Failed to save settings.');

  return {
    loading,
    busy,
    settings,
    posts,
    pendingCount,
    actions: { publish, react, comment, removeComment, removePost, togglePin, setStatus, saveSettings, refresh: load },
  };
};
