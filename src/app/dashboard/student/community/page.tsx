'use client';

import { useState, useEffect } from 'react';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Pin, Trash2, Download, FileText, BarChart3, MessageSquare, BellOff, Settings, Search, Clock, X } from 'lucide-react';
import DashboardLayout from '@/components/dashboard/DashboardLayout';
import { discoverCommunities, getMyClasses, getMyDeadlines, getCommunityStats, getCommunityFeed, requestCommunityAccess, cancelCommunityRequest, getMyPendingRequests, togglePostReaction, leaveCommunity, getPostComments, addPostComment, deletePostComment, submitAssignment } from '@/services/studentCommunityService';
import { useCommunitySocket } from '@/hooks/useCommunitySocket';
import { useStudentRequestSocket } from '@/hooks/useStudentRequestSocket';
import { usePalette } from '@/hooks/usePalette';
import { toDownloadUrl } from '@/utils/cloudinaryDownload';

const ALL_TAGS = ['All', 'Physics', 'Maths', 'ICT', 'Technology', 'Design', 'Backend', 'Science'];

export default function StudentCommunityPage() {
  const palette = usePalette();
  const currentUserId = useCurrentUser()?.id;
  const [uploadDeadline, setUploadDeadline] = useState<any>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [openComments, setOpenComments] = useState<Record<number, any[]>>({});
  const [commentInputs, setCommentInputs] = useState<Record<number, string>>({});
  const [loadingComments, setLoadingComments] = useState<Record<number, boolean>>({});
  const [posts, setPosts] = useState<any[]>([]);
  const [communities, setCommunities] = useState<any[]>([]);
  const [activeCommunities, setActiveCommunities] = useState<any[]>([]);
  const [deadlines, setDeadlines] = useState<any[]>([]);
  const [communityStats, setCommunityStats] = useState({ activeStudents: 0, postsToday: 0, resourcesShared: 0 });

  // Discover state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('All');

  // Active Community state
  const [selectedActiveCommunity, setSelectedActiveCommunity] = useState<any>(null);
  const [isManageMenuOpen, setIsManageMenuOpen] = useState(false);
  const [mutedCommunities, setMutedCommunities] = useState<number[]>([]);

  // Request state — pendingRequests is the source of truth (backed by the
  // server, survives a refresh); pendingCommunities is just the id list
  // derived from it, kept for the Discover-grid button lookups.
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [pendingCommunities, setPendingCommunities] = useState<number[]>([]);
  const [requestingId, setRequestingId] = useState<number | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [requestError, setRequestError] = useState('');

  // Leave-community state
  const [leaveTarget, setLeaveTarget] = useState<any>(null);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState('');

  // Hidden posts state to survive refresh
  const [hiddenPostIds, setHiddenPostIds] = useState<number[]>([]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('hiddenPostIds');
      if (stored) {
        setHiddenPostIds(JSON.parse(stored));
      }
    } catch (e) {
      console.error('Failed to parse hiddenPostIds from localStorage', e);
    }
  }, []);

  const handleDeletePost = (id: number) => {
    const updatedHiddenIds = [...hiddenPostIds, id];
    setHiddenPostIds(updatedHiddenIds);
    localStorage.setItem('hiddenPostIds', JSON.stringify(updatedHiddenIds));
    setPosts(prev => prev.filter(p => p.id !== id));
  };

  const loadInitialData = async () => {
    // allSettled, not all — these are 4 independent endpoints; one failing
    // shouldn't blank the whole page (each widget updates on its own result).
    const [discRes, classesRes, deadRes, pendingRes, statsRes] = await Promise.allSettled([
      discoverCommunities(),
      getMyClasses(),
      getMyDeadlines(),
      getMyPendingRequests(),
      getCommunityStats()
    ]);

    if (discRes.status === 'fulfilled' && discRes.value) {
      setCommunities(discRes.value);
    } else if (discRes.status === 'rejected') {
      console.error("Failed to load discover communities", discRes.reason);
    }

    if (classesRes.status === 'fulfilled' && classesRes.value) {
      setActiveCommunities(classesRes.value);
    } else if (classesRes.status === 'rejected') {
      console.error("Failed to load my classes", classesRes.reason);
    }

    if (deadRes.status === 'fulfilled' && deadRes.value) {
      setDeadlines(deadRes.value);
    } else if (deadRes.status === 'rejected') {
      console.error("Failed to load deadlines", deadRes.reason);
    }

    if (pendingRes.status === 'fulfilled' && pendingRes.value) {
      setPendingRequests(pendingRes.value);
      setPendingCommunities(pendingRes.value.map((r: any) => r.community_id));
    } else if (pendingRes.status === 'rejected') {
      console.error("Failed to load pending requests", pendingRes.reason);
    }

    if (statsRes.status === 'fulfilled' && statsRes.value) {
      setCommunityStats(statsRes.value);
    } else if (statsRes.status === 'rejected') {
      console.error("Failed to load community stats", statsRes.reason);
    }
  };

  const loadCommunityFeed = async (communityId: string | number) => {
    try {
      const res = await getCommunityFeed(communityId);
      if (res) setPosts(res);
    } catch (err) {
      console.error("Failed to load community feed", err);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadInitialData();
  }, []);

  useEffect(() => {
    if (selectedActiveCommunity) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      loadCommunityFeed(selectedActiveCommunity.id);
    }
  }, [selectedActiveCommunity]);

  // Live updates: join the selected community's Socket.io room so a tutor's
  // new post shows up here immediately instead of only after a refresh.
  useCommunitySocket(
    selectedActiveCommunity?.id,
    (rawPost) => {
      setPosts(prev => {
        if (prev.some(p => p.id === rawPost.id)) return prev; // duplicate event
        return [{
          id: rawPost.id,
          type: rawPost.type,
          content: rawPost.content,
          media_url: rawPost.media_url,
          poll_options: rawPost.poll_options,
          is_pinned: rawPost.is_pinned,
          created_at: rawPost.created_at,
          author_id: rawPost.author_id,
          author_name: rawPost.author_name || selectedActiveCommunity?.tutor_name || 'Tutor',
          author_avatar: null,
          role: rawPost.author_role === 'tutor' ? 'Tutor' : 'Student',
          reaction_count: 0,
          has_reacted: false,
        }, ...prev];
      });
    }
  );

  // Live updates: the backend pushes `membership_request_updated` to this
  // student's personal Socket.io room the moment a tutor accepts or declines
  // one of their pending community requests, so "My Requests" and the
  // Discover/Active-Communities lists update without a refresh.
  useStudentRequestSocket((update) => {
    setPendingRequests(prev => prev.filter(r => r.membership_id !== update.membership_id));
    setPendingCommunities(prev => prev.filter(cid => cid !== update.community_id));

    if (update.status === 'approved') {
      // Now that the student has an approved membership, this community is
      // no longer a valid Discover target — drop it so its card doesn't
      // fall back to showing "Request Access" again.
      setCommunities(prev => prev.filter(c => c.id !== update.community_id));
      // Refetch so the newly-approved community shows up under Active
      // Communities with correct member_count/tutor info from the server.
      getMyClasses().then(res => { if (res) setActiveCommunities(res); }).catch(err => console.error('Failed to refresh my classes', err));
    } else if (update.status === 'declined') {
      // A declined request is eligible to be re-requested — bring the
      // community back into the Discover grid without a full page reload.
      discoverCommunities().then(res => { if (res) setCommunities(res); }).catch(err => console.error('Failed to refresh discover communities', err));
    }
  });

  const toggleLike = async (id: number) => {
    try {
      const res = await togglePostReaction(id);
      if (res) {
        setPosts(prev => prev.map(p => p.id === id ? { ...p, has_reacted: res.reacted, reaction_count: res.reactionCount } : p));
      }
    } catch (err) {
      console.error("Failed to toggle reaction", err);
    }
  };

  const handleRequestAccess = async (id: number) => {
    if (requestingId) return; // already submitting one — avoid double requests
    try {
      setRequestError('');
      setRequestingId(id);
      const res = await requestCommunityAccess(id);
      setPendingCommunities(prev => [...prev, id]);
      if (res?.membership) {
        const community = communities.find(c => c.id === id);
        setPendingRequests(prev => [{
          membership_id: res.membership.id,
          requested_at: res.membership.requested_at,
          community_id: id,
          name: community?.name,
          description: community?.description,
          tags: community?.tags,
          tutor_name: community?.tutor_name,
          tutor_avatar: community?.tutor_avatar,
        }, ...prev]);
      }
    } catch (err: any) {
      console.error("Failed to request access", err);
      setRequestError(err?.message || 'Failed to request access. Please try again.');
    } finally {
      setRequestingId(null);
    }
  };

  const handleCancelRequest = async (id: number) => {
    if (cancellingId) return;
    try {
      setRequestError('');
      setCancellingId(id);
      await cancelCommunityRequest(id);
      setPendingCommunities(prev => prev.filter(pid => pid !== id));
      setPendingRequests(prev => prev.filter(r => r.community_id !== id));
    } catch (err: any) {
      console.error("Failed to cancel request", err);
      setRequestError(err?.message || 'Failed to cancel request. Please try again.');
    } finally {
      setCancellingId(null);
    }
  };

  const handleLeaveCommunity = async () => {
    if (!leaveTarget || leaving) return;
    const id = leaveTarget.id;
    try {
      setLeaveError('');
      setLeaving(true);
      await leaveCommunity(id);

      // Drop it from Active Communities and close the detail view, then bring
      // it back into Discover so the student can request access again.
      setActiveCommunities(prev => prev.filter(c => c.id !== id));
      setSelectedActiveCommunity((prev: any) => prev?.id === id ? null : prev);
      setLeaveTarget(null);
      discoverCommunities()
        .then(res => { if (res) setCommunities(res); })
        .catch(err => console.error('Failed to refresh discover communities', err));
    } catch (err: any) {
      console.error('Failed to leave community', err);
      setLeaveError(err?.message || 'Failed to leave community. Please try again.');
    } finally {
      setLeaving(false);
    }
  };

  const filteredCommunities = communities.filter(c => {
    const matchesSearch = c.name?.toLowerCase().includes(searchQuery.toLowerCase()) || c.tutor_name?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesTag = selectedTag === 'All' || (c.tags && c.tags.includes(selectedTag));
    return matchesSearch && matchesTag;
  });

  const handleToggleComments = async (postId: number) => {
    if (openComments[postId]) {
      // Close comments
      setOpenComments(prev => { const copy = { ...prev }; delete copy[postId]; return copy; });
      return;
    }
    // Open and fetch comments
    setLoadingComments(prev => ({ ...prev, [postId]: true }));
    setOpenComments(prev => ({ ...prev, [postId]: [] }));
    try {
      const res = await getPostComments(postId);
      if (res) setOpenComments(prev => ({ ...prev, [postId]: res }));
    } catch (err) {
      console.error("Failed to load comments", err);
    }
    setLoadingComments(prev => ({ ...prev, [postId]: false }));
  };

  const handleAddComment = async (postId: number) => {
    const content = commentInputs[postId]?.trim();
    if (!content) return;
    try {
      const res = await addPostComment(postId, content);
      if (res) {
        setOpenComments(prev => ({ ...prev, [postId]: [...(prev[postId] || []), res] }));
        setCommentInputs(prev => ({ ...prev, [postId]: '' }));
        // Update comment count on the post
        setPosts(prev => prev.map(p => p.id === postId ? { ...p, comment_count: (parseInt(p.comment_count) || 0) + 1 } : p));
      }
    } catch (err) {
      console.error("Failed to add comment", err);
    }
  };

  const handleDeleteComment = async (postId: number, commentId: number) => {
    if (!confirm('Delete this reply?')) return;
    try {
      await deletePostComment(postId, commentId);
      setOpenComments(prev => ({ ...prev, [postId]: prev[postId].filter((c: any) => c.id !== commentId) }));
      setPosts(prev => prev.map(p => p.id === postId ? { ...p, comment_count: Math.max(0, (parseInt(p.comment_count) || 1) - 1) } : p));
    } catch (err) {
      console.error("Failed to delete comment", err);
    }
  };

  const filteredCommunities = communities.filter(c => {
    const matchesSearch = c.name?.toLowerCase().includes(searchQuery.toLowerCase()) || c.tutor_name?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesTag = selectedTag === 'All' || (c.tags && c.tags.includes(selectedTag));
    return matchesSearch && matchesTag;
  });

  const renderPosts = () => {
    const visiblePosts = posts.filter(post => !hiddenPostIds.includes(post.id));
    return (
      <>
        {visiblePosts.map(post => (
          <div key={post.id} className="post-card" style={{ background: palette.surface, borderRadius: 20, padding: 22, boxShadow: palette.shadow, border: `1px solid ${palette.border}`, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 44, height: 44, borderRadius: '50%', background: `#3B82F620`, color: '#3B82F6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 17, flexShrink: 0, overflow: 'hidden' }}>
                {post.author_avatar ? <img src={post.author_avatar} alt={post.author_name} style={{width:'100%', height:'100%', objectFit:'cover'}} /> : post.author_name?.charAt(0)}
              </div>
              <div>
                <p style={{ fontSize: 14, fontWeight: 700, color: palette.textPrimary, margin: '0 0 2px 0' }}>
                  {post.author_name}
                  {post.role === 'Tutor' && <span style={{ marginLeft: 6, color: '#4B5563', fontSize: 13, fontWeight: 600 }}>(Lead Tutor)</span>}
                </p>
                <p style={{ fontSize: 12, color: palette.textMuted, margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {post.is_pinned && (
                    <span style={{ color: '#0F766E', display: 'flex' }}>
                      <Pin size={12} color="#0F766E" strokeWidth={2} />
                    </span>
                  )}
                  {new Date(post.created_at).toLocaleString()}
                </p>
              </div>
            </div>
            {post.role === 'Tutor' && (
              <div style={{ display: 'flex', gap: 12, color: palette.textMuted }}>
                <button onClick={() => handleDeletePost(post.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: palette.textMuted, padding: 0 }}><Trash2 size={16} strokeWidth={2} /></button>
              </div>
            )}
          </div>

          <p style={{ fontSize: 14, color: palette.textSecondary, lineHeight: 1.7, marginBottom: 16 }}>{post.content}</p>

          {/* Media Content */}
          {post.type === 'image' && post.media_url && (
            <div style={{ marginBottom: 16, padding: 12, background: palette.surfaceAlt, border: `1px solid ${palette.border}`, borderRadius: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <img src={post.media_url} alt="Post media" style={{ maxWidth: '100%', borderRadius: 8, marginBottom: 12, display: 'block' }} />
                <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                  <a href={toDownloadUrl(post.media_url)} rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#3B82F6', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                    Download Image
                  </a>
                </div>
              </div>
            </div>
          )}

          {['document', 'pdf', 'doc'].includes(post.type) && post.media_url && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 16, background: palette.surfaceAlt, border: `1px solid ${palette.border}`, borderRadius: 12, marginBottom: 16 }}>
              <div style={{ width: 48, height: 48, background: '#E0F2FE', color: '#0EA5E9', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <FileText size={24} strokeWidth={2} />
              </div>
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: palette.textPrimary, margin: '0 0 2px 0' }}>Attached Document</p>
                <p style={{ fontSize: 12, color: palette.textSecondary, margin: 0, textTransform: 'uppercase' }}>{post.type}</p>
              </div>
              <a href={toDownloadUrl(post.media_url)} rel="noreferrer" title="Download" style={{ background: 'none', color: '#10B981', border: 'none', padding: '8px 8px', fontSize: 18, cursor: 'pointer', display: 'flex' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
              </a>
            </div>
          )}

          {post.type === 'video' && post.media_url && (
            <div style={{ position: 'relative', width: '100%', height: 240, background: '#111827', borderRadius: 12, marginBottom: 16, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <video src={post.media_url} controls style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
          )}

          {post.type === 'announcement' && post.media_url && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 16, background: palette.surfaceAlt, border: `1px solid ${palette.border}`, borderRadius: 12, marginBottom: 16 }}>
              <div style={{ width: 48, height: 48, background: '#E0F2FE', color: '#0EA5E9', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <FileText size={24} strokeWidth={2} />
              </div>
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: palette.textPrimary, margin: '0 0 2px 0' }}>Attached File</p>
                <p style={{ fontSize: 12, color: palette.textSecondary, margin: 0 }}>Attachment</p>
              </div>
              <a href={toDownloadUrl(post.media_url)} rel="noreferrer" title="Download" style={{ background: 'none', color: '#10B981', border: 'none', padding: '8px 8px', fontSize: 18, cursor: 'pointer', display: 'flex' }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
              </a>
            </div>
          )}

          {/* Poll — read-only display for now; there's no vote-casting endpoint
              anywhere yet (tutor side shows the same static 0%/0 votes shell). */}
          {post.type === 'poll' && (() => {
            const options = typeof post.poll_options === 'string'
              ? (() => { try { return JSON.parse(post.poll_options); } catch { return null; } })()
              : post.poll_options;
            if (!options || !Array.isArray(options) || options.length === 0) return null;
            return (
              <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 12, padding: 16, marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <BarChart3 size={16} color="#1E40AF" strokeWidth={2} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#1E40AF', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Poll</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {options.map((option: string, index: number) => (
                    <div key={index} style={{ background: '#DBEAFE', borderRadius: 8, padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: '#1E40AF' }}>{option}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#1E40AF' }}>0%</span>
                    </div>
                  ))}
                </div>
                <p style={{ fontSize: 11, color: palette.textMuted, marginTop: 12, marginBottom: 0 }}>0 votes • Voting isn&apos;t available yet</p>
              </div>
            );
          })()}


          <button type="button" className="like-btn" aria-expanded={Boolean(openComments[post.id])} onClick={() => handleToggleComments(post.id)}>
            <MessageSquare size={14} /> {post.comment_count || 0} replies
          </button>
          {/* Comments Section */}
          {openComments[post.id] && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed #E5E7EB' }}>
              {/* Existing comments */}
              {loadingComments[post.id] ? (
                <p style={{ fontSize: 12, color: '#9CA3AF', padding: '8px 0' }}>Loading replies...</p>
              ) : openComments[post.id].length === 0 ? (
                <p style={{ fontSize: 12, color: '#9CA3AF', fontStyle: 'italic', padding: '4px 0' }}>No replies yet. Be the first!</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 240, overflowY: 'auto', marginBottom: 12 }}>
                  {openComments[post.id].map((c: any) => (
                    <div key={c.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                      <div style={{ width: 28, height: 28, borderRadius: '50%', flexShrink: 0, background: c.author_avatar ? `url(${c.author_avatar}) center/cover` : (c.role === 'Tutor' ? 'linear-gradient(135deg,#6366F1,#8B5CF6)' : 'linear-gradient(135deg,#10B981,#059669)'), display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: 11, fontWeight: 700 }}>
                        {!c.author_avatar && (c.author_name?.charAt(0) || '?')}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: '#111827' }}>{c.author_name}</span>
                          <span style={{ fontSize: 10, color: c.role === 'Tutor' ? '#6366F1' : '#10B981', fontWeight: 600 }}>{c.role}</span>
                          <span style={{ fontSize: 10, color: '#9CA3AF' }}>· {new Date(c.created_at).toLocaleString()}</span>
                          {/* Delete button — only for comment's own author */}
                          {currentUserId && Number(c.author_id) === Number(currentUserId) && (
                            <button
                              onClick={() => handleDeleteComment(post.id, c.id)}
                              title="Delete reply"
                              style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: '#D1D5DB', padding: '2px 4px', borderRadius: 4, display: 'flex', alignItems: 'center', transition: 'color 0.15s' }}
                              onMouseEnter={e => (e.currentTarget.style.color = '#EF4444')}
                              onMouseLeave={e => (e.currentTarget.style.color = '#D1D5DB')}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                            </button>
                          )}
                        </div>
                        <p style={{ fontSize: 13, color: '#374151', lineHeight: 1.5, margin: 0 }}>{c.content}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {/* Comment input */}
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <input
                  value={commentInputs[post.id] || ''}
                  onChange={e => setCommentInputs(prev => ({ ...prev, [post.id]: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleAddComment(post.id); } }}
                  placeholder="Write a reply..."
                  style={{ flex: 1, border: '1.5px solid #E5E7EB', borderRadius: 10, padding: '9px 14px', fontSize: 13, fontFamily: "'DM Sans', sans-serif", outline: 'none', background: '#FAFAFA', transition: 'border-color 0.2s' }}
                  onFocus={e => e.currentTarget.style.borderColor = '#10B981'}
                  onBlur={e => e.currentTarget.style.borderColor = '#E5E7EB'}
                />
                <button
                  onClick={() => handleAddComment(post.id)}
                  disabled={!commentInputs[post.id]?.trim()}
                  style={{ background: '#10B981', border: 'none', borderRadius: 10, padding: '9px 16px', color: 'white', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans', sans-serif", opacity: commentInputs[post.id]?.trim() ? 1 : 0.4, transition: 'opacity 0.2s' }}
                >
                  Reply
                </button>
              </div>
            </div>
          )}
        </div>
        ))}
      </>
    );
  };

  return (
    <DashboardLayout title="Community" subtitle="Connect, discover, and learn with fellow students on Mentora.lk.">
      <style>{`
        .post-card { transition: all 0.22s; }
        .post-card:hover { box-shadow: 0 8px 32px rgba(0,0,0,0.1)!important; }
        .like-btn { background: none; border: none; cursor: pointer; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; padding: 7px 14px; border-radius: 9px; transition: all 0.2s; font-family: 'DM Sans', sans-serif; }
        .like-btn:hover { background: ${palette.surfaceAlt}; }
        .tab-btn { background: none; border: none; padding: 12px 24px; font-size: 15px; font-weight: 700; cursor: pointer; border-bottom: 2px solid transparent; color: ${palette.textSecondary}; font-family: 'DM Sans', sans-serif; transition: all 0.2s; }
        .tab-btn.active { color: #10B981; border-bottom-color: #10B981; }
        .tag-btn { background: ${palette.surface}; border: 1px solid ${palette.border}; border-radius: 20px; padding: 6px 16px; font-size: 13px; font-weight: 600; cursor: pointer; color: ${palette.textSecondary}; transition: all 0.2s; font-family: 'DM Sans', sans-serif; }
        .tag-btn:hover, .tag-btn.active { background: #10B981; color: white; border-color: #10B981; }
      `}</style>

      {/* Leave Community confirmation */}
      {leaveTarget && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100 }} onClick={() => { if (!leaving) setLeaveTarget(null); }}>
          <div style={{ background: palette.surface, padding: 32, borderRadius: 24, width: '100%', maxWidth: 400, boxShadow: '0 20px 40px rgba(0,0,0,0.35)', textAlign: 'center' }} onClick={e => e.stopPropagation()}>
            <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#FEE2E2', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
            </div>
            <h2 style={{ fontFamily: "'Playfair Display',serif", fontSize: 24, fontWeight: 700, color: palette.textPrimary, margin: '0 0 12px 0' }}>Leave {leaveTarget.name}?</h2>
            <p style={{ fontSize: 14, color: palette.textSecondary, marginBottom: 24 }}>You will lose access to this community&apos;s posts and materials. You can request access again later.</p>

            {leaveError && (
              <div style={{ background: '#FEE2E2', border: '1px solid #FECACA', color: '#DC2626', padding: '10px 14px', borderRadius: 10, fontSize: 12, marginBottom: 16, textAlign: 'left' }}>
                {leaveError}
              </div>
            )}

            <div style={{ display: 'flex', gap: 12 }}>
              <button onClick={() => setLeaveTarget(null)} disabled={leaving} style={{ flex: 1, background: palette.surfaceAlt, color: palette.textSecondary, border: 'none', padding: '12px', borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: leaving ? 'not-allowed' : 'pointer', fontFamily: "'DM Sans', sans-serif" }}>Cancel</button>
              <button onClick={handleLeaveCommunity} disabled={leaving} style={{ flex: 1, background: '#DC2626', color: 'white', border: 'none', padding: '12px', borderRadius: 12, fontSize: 14, fontWeight: 700, cursor: leaving ? 'not-allowed' : 'pointer', opacity: leaving ? 0.7 : 1, fontFamily: "'DM Sans', sans-serif" }}>{leaving ? 'Leaving…' : 'Yes, Leave'}</button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', paddingTop: 24 }}>
        {/* Main Content Area */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {selectedActiveCommunity ? (
            <>
              {/* Community Detail Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, padding: '0 8px', flexWrap: 'wrap', gap: 16 }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <h2 style={{ fontFamily: "'Playfair Display',serif", fontSize: 28, fontWeight: 700, color: palette.textPrimary, margin: '0 0 8px 0', display: 'flex', alignItems: 'center', gap: 10 }}>
                    {selectedActiveCommunity.name}
                  </h2>
                  <p style={{ fontSize: 14, color: palette.textSecondary, margin: 0 }}>{selectedActiveCommunity.member_count || 0} Students active • Tutor: {selectedActiveCommunity.tutor_name}</p>
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexShrink: 0 }}>
                  <button onClick={() => setSelectedActiveCommunity(null)} style={{ background: '#ECFDF5', color: '#0F766E', border: '1px solid #CCFBF1', padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans', sans-serif", display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>Discover Communities</button>
                  <div style={{ position: 'relative' }}>
                    <button onClick={() => setIsManageMenuOpen(!isManageMenuOpen)} style={{ background: palette.surface, color: palette.textSecondary, border: `1px solid ${palette.border}`, padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: "'DM Sans', sans-serif", display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}><Settings size={14} strokeWidth={2} /> Manage</button>
                    {isManageMenuOpen && (
                      <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: 8, background: palette.surface, border: `1px solid ${palette.border}`, borderRadius: 12, boxShadow: '0 10px 25px rgba(0,0,0,0.25)', width: 180, zIndex: 100, overflow: 'hidden' }}>
                        <button style={{ width: '100%', padding: '12px 16px', borderWidth: 0, background: 'none', textAlign: 'left', fontSize: 13, fontWeight: 600, color: '#EF4444', cursor: 'pointer' }} onMouseOver={e => e.currentTarget.style.background = '#FEF2F2'} onMouseOut={e => e.currentTarget.style.background = palette.surface} onClick={() => { setIsManageMenuOpen(false); setLeaveError(''); setLeaveTarget(selectedActiveCommunity); }}>
                          Leave Community
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {renderPosts()}
            </>
          ) : (
            <>
              {/* Discover Header & Search */}
              <div style={{ background: palette.surface, borderRadius: 20, padding: 22, boxShadow: palette.shadow, border: `1px solid ${palette.border}`, marginBottom: 20 }}>
                <h2 style={{ fontFamily: "'Playfair Display',serif", fontSize: 24, fontWeight: 700, color: palette.textPrimary, marginBottom: 16 }}>Find Your Community</h2>
                {requestError && (
                  <div style={{ background: '#FEE2E2', border: '1px solid #FECACA', color: '#DC2626', padding: '10px 14px', borderRadius: 10, fontSize: 12, marginBottom: 16 }}>
                    {requestError}
                  </div>
                )}
                <div style={{ position: 'relative', marginBottom: 20 }}>
                  <Search style={{ position: 'absolute', left: 14, top: 13, color: palette.textMuted }} size={20} strokeWidth={2} />
                  <input
                    type="text"
                    placeholder="Search by community name or tutor..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    style={{ width: '100%', padding: '12px 16px 12px 44px', border: `1px solid ${palette.border}`, borderRadius: 12, fontSize: 15, fontFamily: "'DM Sans', sans-serif", outline: 'none', transition: 'border-color 0.2s', background: palette.inputBg || 'transparent', color: palette.textPrimary }}
                    onFocus={e => e.target.style.borderColor = '#10B981'}
                    onBlur={e => e.target.style.borderColor = palette.border}
                  />
                </div>

              </div>

              {/* Discover Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 20 }}>
                {filteredCommunities.map(c => (
                  <div key={c.id} className="post-card" style={{ background: palette.surface, borderRadius: 20, padding: 20, boxShadow: palette.shadow, border: `1px solid ${palette.border}`, display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                      <div style={{ width: 48, height: 48, borderRadius: 12, background: `#8B5CF615`, color: '#8B5CF6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 20, flexShrink: 0, overflow: 'hidden' }}>
                        {c.tutor_avatar ? <img src={c.tutor_avatar} alt={c.tutor_name} style={{width:'100%', height:'100%', objectFit:'cover'}} /> : c.name.charAt(0)}
                      </div>
                      <div>
                        <h4 style={{ fontSize: 15, fontWeight: 700, color: palette.textPrimary, margin: '0 0 4px 0' }}>{c.name}</h4>
                        <p style={{ fontSize: 12, color: palette.textSecondary, margin: 0 }}>{c.tutor_name} • {c.member_count || 0} members</p>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
                      {c.tags?.map((tag: string) => (
                        <span key={tag} style={{ background: palette.surfaceAlt, color: palette.textSecondary, padding: '4px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600 }}>{tag}</span>
                      ))}
                    </div>
                    <div style={{ marginTop: 'auto' }}>
                      {pendingCommunities.includes(c.id) ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <button
                            disabled
                            style={{ width: '100%', background: palette.surfaceAlt, border: `1.5px solid ${palette.border}`, color: palette.textMuted, padding: '10px', borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: 'not-allowed', fontFamily: "'DM Sans', sans-serif", display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                          >
                            <Clock size={14} strokeWidth={2} />
                            Pending
                          </button>
                          <button
                            onClick={() => handleCancelRequest(c.id)}
                            disabled={cancellingId === c.id}
                            style={{ width: '100%', background: palette.surface, border: '1.5px solid #EF4444', color: '#EF4444', padding: '8px', borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: cancellingId === c.id ? 'not-allowed' : 'pointer', opacity: cancellingId === c.id ? 0.6 : 1, fontFamily: "'DM Sans', sans-serif", transition: 'all 0.2s' }}
                            onMouseOver={e => { e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)'; }}
                            onMouseOut={e => { e.currentTarget.style.background = palette.surface; }}
                          >
                            {cancellingId === c.id ? 'Cancelling…' : 'Cancel Request'}
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleRequestAccess(c.id)}
                          disabled={requestingId === c.id}
                          style={{ width: '100%', background: palette.surface, border: '1.5px solid #10B981', color: '#10B981', padding: '10px', borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: requestingId === c.id ? 'not-allowed' : 'pointer', opacity: requestingId === c.id ? 0.6 : 1, fontFamily: "'DM Sans', sans-serif", transition: 'all 0.2s' }}
                          onMouseOver={e => { if (requestingId !== c.id) { e.currentTarget.style.background = '#10B981'; e.currentTarget.style.color = 'white'; } }}
                          onMouseOut={e => { if (requestingId !== c.id) { e.currentTarget.style.background = palette.surface; e.currentTarget.style.color = '#10B981'; } }}
                        >
                          {requestingId === c.id ? 'Sending Request…' : 'Request Access'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

        </div>

        {/* Right panel */}
        <div style={{ width: 280, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Pending Requests Widget — only shows when there's something pending;
              this is what makes a "Request Access" click visible after a refresh,
              since Discover itself hides pending communities. */}
          {pendingRequests.length > 0 && (
            <div style={{ background: palette.surface, borderRadius: 20, padding: 22, boxShadow: palette.shadow, border: `1px solid ${palette.border}` }}>
              <p style={{ fontFamily: "'Playfair Display',serif", fontSize: 12, fontWeight: 700, color: palette.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                My Requests
                <span style={{ background: '#FEF3C7', color: '#B45309', borderRadius: 99, padding: '1px 8px', fontSize: 11, fontWeight: 700, letterSpacing: 0 }}>{pendingRequests.length}</span>
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {pendingRequests.map(r => (
                  <div key={r.membership_id} style={{ display: 'flex', alignItems: 'center', gap: 10, paddingBottom: 12, borderBottom: `1px solid ${palette.border}` }}>
                    <div style={{ width: 34, height: 34, borderRadius: 10, background: '#8B5CF615', color: '#8B5CF6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, flexShrink: 0, overflow: 'hidden' }}>
                      {r.tutor_avatar ? <img src={r.tutor_avatar} alt={r.tutor_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : r.name?.charAt(0)}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 13, fontWeight: 700, color: palette.textPrimary, margin: '0 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</p>
                      <p style={{ fontSize: 11, color: '#D97706', margin: 0, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={10} strokeWidth={2} />
                        Awaiting approval
                      </p>
                    </div>
                    <button
                      onClick={() => handleCancelRequest(r.community_id)}
                      disabled={cancellingId === r.community_id}
                      title="Cancel request"
                      style={{ background: 'none', border: 'none', color: palette.textMuted, cursor: cancellingId === r.community_id ? 'not-allowed' : 'pointer', padding: 4, flexShrink: 0, display: 'flex' }}
                      onMouseOver={e => e.currentTarget.style.color = '#EF4444'}
                      onMouseOut={e => e.currentTarget.style.color = '#9CA3AF'}
                    >
                      <X size={16} strokeWidth={2} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {deadlines.length > 0 && (
            <section style={{ background: palette.surface, borderRadius: 20, padding: 22, boxShadow: palette.shadow }}>
              <h2 style={{ color: palette.textPrimary, fontSize: 16 }}>Assignment deadlines</h2>
              {deadlines.map(d => {
                const isSubmitted = d.submitted;
                return (
                  <div
                    key={d.id}
                    style={{ display: 'flex', gap: 12, paddingBottom: 12, borderBottom: '1px solid #F3F4F6', cursor: isSubmitted ? 'default' : 'pointer', transition: 'background 0.2s', padding: '8px', opacity: isSubmitted ? 0.7 : 1 }}
                    onClick={() => { if (!isSubmitted) setUploadDeadline(d); }}
                    onMouseOver={e => { if (!isSubmitted) e.currentTarget.style.background = '#F9FAFB'; }}
                    onMouseOut={e => { if (!isSubmitted) e.currentTarget.style.background = 'transparent'; }}
                    title={isSubmitted ? "Assignment submitted" : "Click to upload assignment"}
                  >
                    <div style={{ width: 4, background: isSubmitted ? '#10B981' : '#EF4444', borderRadius: 2 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <p style={{ fontSize: 13, fontWeight: 700, color: palette.textPrimary, margin: '0 0 4px 0', lineHeight: 1.3, textDecoration: isSubmitted ? 'line-through' : 'none' }}>{d.title}</p>
                        {isSubmitted && <span style={{ fontSize: 10, fontWeight: 700, color: '#10B981', background: '#D1FAE5', padding: '2px 6px', borderRadius: 4, marginLeft: 8 }}>Done</span>}
                      </div>
                      <p style={{ fontSize: 12, color: palette.textSecondary, margin: 0 }}>{new Date(d.due_date).toLocaleString()}</p>
                      <p style={{ fontSize: 11, color: '#10B981', marginTop: 4, margin: 0 }}>{d.community_name}</p>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {/* Active Communities Widget */}
          <div style={{ background: palette.surface, borderRadius: 20, padding: 22, boxShadow: palette.shadow, border: `1px solid ${palette.border}` }}>
            <p style={{ fontFamily: "'Playfair Display',serif", fontSize: 12, fontWeight: 700, color: palette.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 16 }}>Active Communities</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {activeCommunities.map(ac => {
                const isActive = selectedActiveCommunity?.id === ac.id;
                return (
                  <button key={ac.id} onClick={() => setSelectedActiveCommunity(ac)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: isActive ? 'rgba(16, 185, 129, 0.1)' : 'transparent', border: 'none', borderRadius: 12, width: '100%', cursor: 'pointer', color: isActive ? '#10B981' : palette.textSecondary, transition: 'all 0.2s', textAlign: 'left', fontWeight: isActive ? 700 : 600, fontFamily: "'DM Sans', sans-serif" }} onMouseOver={e => { if (!isActive) e.currentTarget.style.background = palette.surfaceAlt }} onMouseOut={e => { if (!isActive) e.currentTarget.style.background = 'transparent' }}>
                    <div style={{ width: 18, height: 18, borderRadius: 4, background: '#10B981', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: 10, fontWeight: 'bold' }}>{ac.name.charAt(0)}</div>
                    {ac.name}
                  </button>
                );
              })}
            </div>
          </div>



          <div style={{ background: palette.surface, borderRadius: 20, padding: 22, boxShadow: palette.shadow, border: `1px solid ${palette.border}` }}>
            <p style={{ fontFamily: "'Playfair Display',serif", fontSize: 16, fontWeight: 700, color: palette.textPrimary, marginBottom: 12 }}>Community Stats</p>
            {[
              { l: 'Active Students', v: communityStats.activeStudents.toLocaleString() },
              { l: 'Posts Today', v: communityStats.postsToday.toLocaleString() },
              { l: 'Resources Shared', v: communityStats.resourcesShared.toLocaleString() },
            ].map((s, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: i < 2 ? `1px dashed ${palette.border}` : 'none' }}>
                <span style={{ fontSize: 13, color: palette.textSecondary }}>{s.l}</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: palette.textPrimary }}>{s.v}</span>
              </div>
            ))}
          </div>

        </div>
      </div>

      {/* Upload Assignment Modal */}
      {uploadDeadline && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: palette.surface, borderRadius: 20, width: '100%', maxWidth: 500, padding: 30, boxShadow: '0 10px 40px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
              <div>
                <h2 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: palette.textPrimary, margin: '0 0 8px 0' }}>Upload Assignment</h2>
                <p style={{ fontSize: 14, color: '#6B7280', margin: 0 }}>{uploadDeadline.title} • {uploadDeadline.community_name}</p>
              </div>
              <button onClick={() => { setUploadDeadline(null); setSelectedFile(null); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9CA3AF' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
              </button>
            </div>

            <label style={{ display: 'block', border: '2px dashed #E5E7EB', borderRadius: 12, padding: 40, textAlign: 'center', marginBottom: 20, cursor: 'pointer', background: '#F9FAFB' }}>
              <input type="file" style={{ display: 'none' }} accept=".pdf,.docx,.zip" onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  setSelectedFile(e.target.files[0]);
                }
              }} />
              {selectedFile ? (
                <>
                  <div style={{ width: 48, height: 48, background: '#D1FAE5', color: '#10B981', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px auto' }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
                  </div>
                  <p style={{ fontSize: 14, fontWeight: 700, color: '#0F766E', margin: '0 0 4px 0' }}>{selectedFile.name}</p>
                  <p style={{ fontSize: 12, color: '#9CA3AF', margin: 0 }}>Click to change file</p>
                </>
              ) : (
                <>
                  <div style={{ width: 48, height: 48, background: '#E0F2FE', color: '#0EA5E9', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px auto' }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>
                  </div>
                  <p style={{ fontSize: 14, fontWeight: 600, color: '#374151', margin: '0 0 4px 0' }}>Choose a file</p>
                  <p style={{ fontSize: 12, color: '#9CA3AF', margin: 0 }}>PDF, DOCX, or ZIP (Max 10MB)</p>
                </>
              )}
            </label>

            <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
              <button onClick={() => { setUploadDeadline(null); setSelectedFile(null); }} style={{ padding: '10px 16px', background: 'white', border: '1px solid #E5E7EB', borderRadius: 10, fontSize: 14, fontWeight: 600, color: '#374151', cursor: 'pointer' }} disabled={isSubmitting}>Cancel</button>
              <button onClick={async () => {
                if (!selectedFile) {
                  alert('Please select a file first.');
                  return;
                }
                try {
                  setIsSubmitting(true);
                  await submitAssignment(uploadDeadline.id, selectedFile);
                  setToastMessage(`Assignment "${selectedFile.name}" uploaded successfully!`);
                  setDeadlines(prev => prev.map(d => d.id === uploadDeadline.id ? { ...d, submitted: true } : d));
                  setUploadDeadline(null);
                  setSelectedFile(null);
                } catch (err) {
                  console.error(err);
                  alert('Failed to submit assignment. Please try again.');
                } finally {
                  setIsSubmitting(false);
                }
              }} style={{ padding: '10px 24px', background: '#0F766E', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 700, color: 'white', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: (selectedFile && !isSubmitting) ? 1 : 0.6 }} disabled={!selectedFile || isSubmitting}>
                {isSubmitting ? 'Submitting...' : 'Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

    </DashboardLayout>
  );
}
