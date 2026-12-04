import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { Badge, Button, EmptyState, Icon, IconButton, JlptBadge, Toast } from '../components/jcap';
import { LearnerNotificationBell } from '../components/learner/LearnerNotificationBell';
import type { Jlpt } from '../components/jcap';
import { ChannelRail } from '../components/community/ChannelRail';
import { CHANNELS } from '../components/community/channels';
import { matchPost, type ForumSort } from '../components/community/feed';
import { timeAgo } from '../components/community/format';
import { ForumAvatar } from '../components/community/ForumAvatar';
import { FilePreviewModal, isPreviewableFile } from '../components/community/FilePreviewModal';
import { ForumToolbar } from '../components/community/ForumToolbar';
import { NewPostsPill } from '../components/community/NewPostsPill';
import { PostCard } from '../components/community/PostCard';
import { PostComposerModal, type PostDraft } from '../components/community/PostComposerModal';
import { QuickComposer } from '../components/community/QuickComposer';
import { useForumFeed } from '../components/community/useForumFeed';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { communityService } from '../services/communityService';
import { feedbackService, formatFileSize } from '../services/feedbackService';
import type { ForumAttachment, ForumChannel, ForumComment, ForumPost } from '../types/community';
import '../components/community/community.css';

export const CommunityForumView: React.FC = () => {
  const { user, userLevel } = useAuth();
  const { isDark } = useTheme();
  const isAdmin = user?.role === 'Admin';
  const theme = isDark ? 'hoc-tap-dem' : 'kham-pha';
  const currentUserName = user?.fullName || user?.email?.split('@')[0] || 'Học viên JCAP';
  const currentLevel = isAdmin ? 'ADMIN' : userLevel || 'N5';

  const [activeChannel, setActiveChannel] = useState<'ALL' | ForumChannel>('ALL');
  const [sortBy, setSortBy] = useState<ForumSort>('HOT');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const feed = useForumFeed(sortBy, user?.id || user?.email);
  /** Thao tác lưu không thành công (thích, ghim, đánh dấu, xoá) */
  const [actionError, setActionError] = useState('');
  const [highlightedTarget, setHighlightedTarget] = useState<{
    postId?: string;
    commentId?: string;
  } | null>(null);

  // Bài đang mở khung bình luận
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);

  // Trả lời bình luận cụ thể (ô trả lời hiện ngay dưới luồng bình luận đó giống Facebook)
  const [replyingToComment, setReplyingToComment] = useState<{
    postId: string;
    commentId: string;
    rootCommentId: string;
    authorName: string;
    includeMention: boolean;
  } | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyAnon, setReplyAnon] = useState(false);
  const [replyAttachments, setReplyAttachments] = useState<ForumAttachment[]>([]);
  const [isUploadingReplyFile, setIsUploadingReplyFile] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState('');
  const replyFileInputRef = useRef<HTMLInputElement>(null);

  // Các luồng bình luận đang mở danh sách câu trả lời ("Xem N câu trả lời")
  const [expandedReplyIds, setExpandedReplyIds] = useState<Record<string, boolean>>({});

  // Chỉnh sửa bình luận inline & modal xem lịch sử chỉnh sửa
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [historyComment, setHistoryComment] = useState<ForumComment | null>(null);

  // Ô nhập bình luận
  const [commentText, setCommentText] = useState('');
  const [commentAnon, setCommentAnon] = useState(false);
  const [commentAttachments, setCommentAttachments] = useState<ForumAttachment[]>([]);
  const [isUploadingCommentFile, setIsUploadingCommentFile] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);
  const [commentError, setCommentError] = useState('');

  // Khung soạn bài và thông báo ngắn sau khi đăng
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [toast, setToast] = useState('');
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Xem ảnh lớn & xem trước tệp & lịch sử chỉnh sửa & xác nhận xoá bình luận
  const [lightboxImage, setLightboxImage] = useState<ForumAttachment | null>(null);
  const [previewFile, setPreviewFile] = useState<ForumAttachment | null>(null);
  const [confirmDeleteComment, setConfirmDeleteComment] = useState<{
    comment: ForumComment;
    replyCount: number;
  } | null>(null);
  const [deletingComment, setDeletingComment] = useState(false);
  const [confirmDiscardReply, setConfirmDiscardReply] = useState(false);
  useEffect(() => {
    if (!lightboxImage && !historyComment && !confirmDeleteComment && !confirmDiscardReply) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxImage(null);
        setHistoryComment(null);
        setConfirmDiscardReply(false);
        if (!deletingComment) setConfirmDeleteComment(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxImage, historyComment, confirmDeleteComment, deletingComment, confirmDiscardReply]);

  const commentFileInputRef = useRef<HTMLInputElement>(null);

  // Khi bấm từ Chuông thông báo (?post=...&comment=...), tự động mở bài, mở câu trả lời và cuộn tới đúng chỗ
  useEffect(() => {
    const targetPostId = searchParams.get('post');
    const targetCommentId = searchParams.get('comment');
    if (!targetPostId || feed.status === 'loading') return;

    const targetPost = feed.posts.find((p) => p.id === targetPostId);
    if (!targetPost) return;

    setActiveChannel('ALL');
    setSearchQuery('');
    setExpandedPostId(targetPostId);

    if (targetCommentId) {
      const targetCmt = targetPost.comments.find((c) => c.id === targetCommentId);
      if (targetCmt?.parentCommentId) {
        setExpandedReplyIds((prev) => ({ ...prev, [targetCmt.parentCommentId!]: true }));
      }
    }

    setHighlightedTarget({ postId: targetPostId, commentId: targetCommentId || undefined });
    setSearchParams({}, { replace: true });

    const scrollTimer = window.setTimeout(() => {
      const targetEl =
        (targetCommentId ? document.getElementById(`comment-${targetCommentId}`) : null) ||
        document.getElementById(`post-${targetPostId}`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 160);

    const clearTimer = window.setTimeout(() => {
      setHighlightedTarget(null);
    }, 3200);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [searchParams, feed.status, feed.posts, setSearchParams]);

  const filteredPosts = feed.posts.filter((p) => matchPost(p, activeChannel, searchQuery));
  const counts: Record<string, number> = { ALL: feed.posts.length };
  for (const p of feed.posts) counts[p.channel] = (counts[p.channel] ?? 0) + 1;

  const openCompose = () => setIsComposeOpen(true);

  const togglePost = (postId: string) => {
    if (expandedPostId !== postId) {
      setCommentText('');
      setCommentAttachments([]);
      setReplyingToComment(null);
      setReplyText('');
      setReplyAttachments([]);
      setReplyError('');
      setCommentError('');
    }
    setExpandedPostId(expandedPostId === postId ? null : postId);
  };

  // Tải ảnh/tệp đính kèm cho bình luận chính hoặc ô trả lời inline
  const handleUploadFiles = async (files: FileList | null, target: 'comment' | 'reply' = 'comment') => {
    if (!files || files.length === 0) return;
    if (target === 'reply') {
      setIsUploadingReplyFile(true);
      setReplyError('');
    } else {
      setIsUploadingCommentFile(true);
      setCommentError('');
    }

    try {
      const added: ForumAttachment[] = [];
      for (const file of Array.from(files)) {
        if (file.size > 5 * 1024 * 1024) {
          const msg = `Tệp "${file.name}" lớn hơn 5MB. Hãy chọn tệp nhỏ hơn.`;
          if (target === 'reply') setReplyError(msg);
          else setCommentError(msg);
          continue;
        }
        const res = await feedbackService.uploadAttachment(file);
        if (res.success && res.data) {
          added.push({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            fileName: res.data.fileName,
            fileSize: res.data.fileSize,
            fileType: res.data.fileType,
            url: res.data.cloudinaryUrl,
          });
        } else {
          const msg = res.message || `Chưa tải lên được "${file.name}". Hãy thử lại.`;
          if (target === 'reply') setReplyError(msg);
          else setCommentError(msg);
        }
      }
      if (target === 'reply') {
        setReplyAttachments((prev) => [...prev, ...added]);
      } else {
        setCommentAttachments((prev) => [...prev, ...added]);
      }
    } finally {
      if (target === 'reply') setIsUploadingReplyFile(false);
      else setIsUploadingCommentFile(false);
    }
  };

  /** Thích, ghim, đánh dấu giải đáp: đổi ngay trên màn hình, máy chủ không lưu được thì trả lại như cũ */
  const mutatePost = async (post: ForumPost, optimistic: ForumPost, send: (id: string) => Promise<ForumPost | null>, failText: string) => {
    setActionError('');
    feed.putPost(optimistic);
    const updated = await send(post.id);
    if (updated) {
      feed.putPost(updated);
    } else {
      feed.putPost(post);
      setActionError(failText);
    }
    return !!updated;
  };

  const handleToggleUpvotePost = (post: ForumPost) =>
    mutatePost(
      post,
      { ...post, upvotedByMe: !post.upvotedByMe, upvotes: Math.max(0, post.upvotes + (post.upvotedByMe ? -1 : 1)) },
      communityService.toggleUpvote,
      'Chưa lưu được lượt thích. Hãy thử lại.',
    );

  const handleTogglePin = async (post: ForumPost) => {
    const ok = await mutatePost(post, { ...post, isPinned: !post.isPinned }, communityService.togglePin, 'Chưa ghim được bài. Hãy thử lại.');
    if (ok) feed.reorder();
  };

  const handleToggleSolved = (post: ForumPost) =>
    mutatePost(post, { ...post, isSolved: !post.isSolved }, communityService.toggleSolved, 'Chưa đánh dấu được. Hãy thử lại.');

  const handleDeletePost = async (post: ForumPost) => {
    if (!window.confirm(`Xoá bài "${post.title}"? Bạn không khôi phục lại được.`)) return;
    setActionError('');
    if (await communityService.deletePost(post.id)) feed.removePost(post.id);
    else setActionError('Chưa xoá được bài. Hãy thử lại.');
  };

  // Đăng bài thảo luận mới; false = máy chủ chưa nhận, khung soạn giữ nguyên nội dung
  const handleCreatePost = async (draft: PostDraft) => {
    const created = await communityService.createPost({
      ...draft,
      authorId: user?.id,
      authorEmail: user?.email,
      authorName: currentUserName,
      authorLevel: currentLevel,
      authorRole: isAdmin ? 'ADMIN' : 'LEARNER',
      authorAvatar: user?.avatarUrl,
    });
    if (!created) return false;
    setIsComposeOpen(false);
    // Bài mới phải thấy được ngay dù đang lọc kênh khác hay đang tìm
    if (activeChannel !== 'ALL' && activeChannel !== created.channel) setActiveChannel('ALL');
    setSearchQuery('');
    feed.addOwnPost(created);
    setExpandedPostId(created.id);
    setToast('Đã đăng bài thảo luận');
    return true;
  };

  // Gửi bình luận gốc vào bài viết: luôn là bình luận cho bài tổng
  const handleAddComment = async (e: React.FormEvent, postId: string) => {
    e.preventDefault();
    if (sendingComment || (!commentText.trim() && commentAttachments.length === 0)) return;
    setSendingComment(true);
    setCommentError('');
    const finalContent = commentText.trim() || '(Đính kèm tệp/ảnh)';
    const updated = await communityService.addComment(postId, {
      parentCommentId: null,
      content: finalContent,
      isAnonymous: commentAnon,
      attachments: commentAttachments,
      authorId: user?.id,
      authorEmail: user?.email,
      authorName: currentUserName,
      authorLevel: currentLevel,
      authorRole: isAdmin ? 'ADMIN' : 'LEARNER',
      authorAvatar: user?.avatarUrl,
    });
    setSendingComment(false);
    if (!updated) {
      setCommentError('Chưa gửi được bình luận. Nội dung bạn viết vẫn còn ở đây.');
      return;
    }
    feed.putPost(updated);
    setCommentText('');
    setCommentAttachments([]);
  };

  // Gửi câu trả lời inline ngay dưới luồng bình luận đang trả lời (giống Facebook)
  const handleAddReply = async (e: React.FormEvent, postId: string) => {
    e.preventDefault();
    if (!replyingToComment || replyingToComment.postId !== postId) return;
    if (sendingReply || (!replyText.trim() && replyAttachments.length === 0)) return;
    setSendingReply(true);
    setReplyError('');

    let finalContent = replyText.trim() || '(Đính kèm tệp/ảnh)';
    if (replyingToComment.includeMention && finalContent !== '(Đính kèm tệp/ảnh)') {
      const mention = `@${replyingToComment.authorName}`;
      if (!finalContent.startsWith(mention)) {
        finalContent = `${mention} ${finalContent}`;
      }
    }

    const targetRootId = replyingToComment.rootCommentId;
    const updated = await communityService.addComment(postId, {
      parentCommentId: replyingToComment.commentId,
      content: finalContent,
      isAnonymous: replyAnon,
      attachments: replyAttachments,
      authorId: user?.id,
      authorEmail: user?.email,
      authorName: currentUserName,
      authorLevel: currentLevel,
      authorRole: isAdmin ? 'ADMIN' : 'LEARNER',
      authorAvatar: user?.avatarUrl,
    });
    setSendingReply(false);
    if (!updated) {
      setReplyError('Chưa gửi được câu trả lời. Nội dung bạn viết vẫn còn ở đây.');
      return;
    }
    feed.putPost(updated);
    setExpandedReplyIds((prev) => ({ ...prev, [targetRootId]: true }));
    setReplyText('');
    setReplyAttachments([]);
    setReplyingToComment(null);
  };

  // Thích / bỏ thích bình luận (lưu server, lỗi thì hoàn tác)
  const handleToggleUpvoteComment = async (post: ForumPost, comment: ForumComment) => {
    setCommentError('');
    const optimistic: ForumPost = {
      ...post,
      comments: post.comments.map((c) =>
        c.id === comment.id
          ? {
              ...c,
              upvotedByMe: !c.upvotedByMe,
              upvotes: Math.max(0, c.upvotes + (c.upvotedByMe ? -1 : 1)),
            }
          : c,
      ),
    };
    feed.putPost(optimistic);
    const updated = await communityService.toggleCommentUpvote(comment.id);
    if (updated) {
      feed.putPost(updated);
    } else {
      feed.putPost(post);
      setActionError('Chưa lưu được lượt thích bình luận. Hãy thử lại.');
    }
  };

  // Lưu chỉnh sửa bình luận (ghi lại lịch sử chỉnh sửa trên server)
  const handleSaveEditComment = async (commentId: string) => {
    const trimmed = editingContent.trim();
    if (!trimmed || savingEdit) return;
    setSavingEdit(true);
    setCommentError('');
    const updated = await communityService.updateComment(commentId, trimmed);
    setSavingEdit(false);
    if (!updated) {
      setCommentError('Chưa lưu được chỉnh sửa bình luận. Hãy thử lại.');
      return;
    }
    feed.putPost(updated);
    setEditingCommentId(null);
    setEditingContent('');
  };

  const closeReplyBox = () => {
    setReplyingToComment(null);
    setReplyText('');
    setReplyAttachments([]);
    setReplyError('');
    setConfirmDiscardReply(false);
  };

  const requestCancelReply = () => {
    if (replyText.trim().length > 0 || replyAttachments.length > 0) {
      setConfirmDiscardReply(true);
      return;
    }
    closeReplyBox();
  };

  // Xoá bình luận (chính chủ hoặc Admin)
  const handleConfirmDeleteComment = async () => {
    if (!confirmDeleteComment || deletingComment) return;
    const targetId = confirmDeleteComment.comment.id;
    setDeletingComment(true);
    setCommentError('');
    const updated = await communityService.deleteComment(targetId);
    setDeletingComment(false);
    if (!updated) {
      setActionError('Chưa xoá được bình luận. Hãy thử lại.');
      setConfirmDeleteComment(null);
      return;
    }
    feed.putPost(updated);
    if (editingCommentId === targetId) {
      setEditingCommentId(null);
      setEditingContent('');
    }
    if (replyingToComment?.commentId === targetId || replyingToComment?.rootCommentId === targetId) {
      setReplyingToComment(null);
    }
    setConfirmDeleteComment(null);
    setToast('Đã xoá bình luận.');
  };

  const renderCommentAttachments = (attachments?: ForumAttachment[]) => {
    if (!attachments || attachments.length === 0) return null;
    const images = attachments.filter((att) => att.fileType === 'IMAGE');
    const files = attachments.filter((att) => att.fileType !== 'IMAGE');
    return (
      <>
        {images.length > 0 && (
          <div className="fm-cmt-imgs">
            {images.map((att) => (
              <button
                key={att.id}
                type="button"
                className="fm-img"
                onClick={() => setLightboxImage(att)}
                aria-label={`Xem ảnh ${att.fileName}`}
              >
                <img src={att.url} alt={att.fileName} loading="lazy" />
                <span className="zoom" aria-hidden="true">
                  <Icon name="zoom_in" size={16} />
                </span>
              </button>
            ))}
          </div>
        )}
        {files.length > 0 && (
          <ul className="fm-files">
            {files.map((att) => (
              <li key={att.id} className="fm-file">
                <span className="ft" aria-hidden="true">
                  <Icon name="description" size={18} />
                </span>
                <span className="fx">
                  <span className="fn">{att.fileName}</span>
                  <span className="fs">{formatFileSize(att.fileSize)}</span>
                </span>
                {isPreviewableFile(att.fileName) && (
                  <button
                    type="button"
                    className="jc-iconbtn jc-iconbtn--ghost jc-iconbtn--sm"
                    onClick={() => setPreviewFile(att)}
                    aria-label={`Xem trước ${att.fileName}`}
                    title="Xem trước"
                  >
                    <Icon name="visibility" size={18} />
                  </button>
                )}
                <a
                  className="jc-iconbtn jc-iconbtn--ghost jc-iconbtn--sm"
                  href={att.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Tải ${att.fileName}`}
                  title="Tải về"
                >
                  <Icon name="download" size={18} />
                </a>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  };

  const renderCommentItem = (post: ForumPost, item: ForumComment, rootCommentId: string, isReply: boolean) => {
    const itemAdmin = item.authorRole === 'ADMIN';
    const isEditing = editingCommentId === item.id;
    const isHighlighted = highlightedTarget?.commentId === item.id;
    return (
      <div
        key={item.id}
        id={`comment-${item.id}`}
        className={`${isReply ? 'fm-rep-card' : 'fm-cmt-card'}${isHighlighted ? ' fm-jump-highlight' : ''}`}
      >
        <div className="fm-cmt-h">
          <div className="fm-cmt-who">
            <ForumAvatar
              name={item.authorName}
              src={item.authorAvatar}
              anonymous={item.isAnonymous}
              admin={itemAdmin}
              mine={!!item.isOwnComment}
              size="sm"
            />
            <span className="fm-cmt-nm">{item.authorName}</span>
            {itemAdmin ? (
              <Badge tone="ai" icon="shield_person">
                Admin
              </Badge>
            ) : (
              !item.isAnonymous && <JlptBadge level={item.authorLevel as Jlpt} size="sm" />
            )}
            {item.isAcceptedAnswer && (
              <Badge tone="success" icon="check_circle">
                Câu trả lời hữu ích
              </Badge>
            )}
          </div>
          <div className="fm-cmt-meta">
            {item.isEdited && (
              <button
                type="button"
                className="fm-cmt-edited"
                onClick={() => setHistoryComment(item)}
                title="Xem lịch sử chỉnh sửa"
              >
                Đã chỉnh sửa
              </button>
            )}
            <span className="fm-cmt-time">{timeAgo(item.createdAt)}</span>
          </div>
        </div>

        {isEditing ? (
          <div className="fm-cmt-editbox">
            <textarea
              rows={2}
              value={editingContent}
              onChange={(e) => setEditingContent(e.target.value)}
              className="fm-cmt-textarea"
              autoFocus
            />
            <div className="fm-cmt-edit-acts">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditingCommentId(null);
                  setEditingContent('');
                }}
              >
                Huỷ
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={savingEdit || !editingContent.trim()}
                onClick={() => handleSaveEditComment(item.id)}
              >
                {savingEdit ? 'Đang lưu...' : 'Lưu chỉnh sửa'}
              </Button>
            </div>
          </div>
        ) : (
          <p className="fm-cmt-body">
            {(() => {
              if (!item.content.startsWith('@')) return item.content;
              const knownNames = Array.from(
                new Set([
                  post.authorName,
                  ...post.comments.map((c) => c.authorName),
                ]),
              ).sort((a, b) => b.length - a.length);
              const matched = knownNames.find(
                (nm) =>
                  item.content.startsWith(`@${nm} `) ||
                  item.content === `@${nm}`,
              );
              if (matched) {
                const rest = item.content.slice(matched.length + 1);
                return (
                  <>
                    <span className="fm-mention">{matched}</span>
                    {rest}
                  </>
                );
              }
              return item.content;
            })()}
          </p>
        )}

        {renderCommentAttachments(item.attachments)}

        {!isEditing && (
          <div className="fm-cmt-acts">
            <button
              type="button"
              onClick={() => handleToggleUpvoteComment(post, item)}
              className={`fm-cmt-act ${item.upvotedByMe ? 'on' : ''}`}
              aria-pressed={!!item.upvotedByMe}
            >
              <Icon name="thumb_up" size={15} fill={item.upvotedByMe} />
              <span>{item.upvotes > 0 ? item.upvotes : 'Thích'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const isSameThread =
                  replyingToComment?.postId === post.id &&
                  replyingToComment.rootCommentId === rootCommentId;
                if (!isSameThread) {
                  setReplyText('');
                  setReplyAttachments([]);
                }
                setReplyError('');
                setReplyingToComment({
                  postId: post.id,
                  commentId: item.id,
                  rootCommentId,
                  authorName: item.authorName,
                  includeMention: true,
                });
              }}
              className="fm-cmt-act"
            >
              Trả lời
            </button>
            {item.isOwnComment && (
              <button
                type="button"
                onClick={() => {
                  setEditingCommentId(item.id);
                  setEditingContent(item.content);
                }}
                className="fm-cmt-act"
              >
                Sửa
              </button>
            )}
            {(item.isOwnComment || isAdmin) && (
              <button
                type="button"
                onClick={() => {
                  const replyCount = isReply
                    ? 0
                    : post.comments.filter((r) => r.parentCommentId === item.id).length;
                  setConfirmDeleteComment({ comment: item, replyCount });
                }}
                className="fm-cmt-act fm-cmt-act--danger"
              >
                Xoá
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  /** Phần bình luận (nền vàng kem nhạt hơn thẻ bài 1 tông, trả lời phẳng kiểu TikTok) */
  const renderComments = (post: ForumPost) => {
    const rootComments = post.comments.filter((c) => !c.parentCommentId);
    return (
      <div className="fm-cmt-box">
        {rootComments.length === 0 ? (
          <p className="fm-cmt-empty">
            Chưa có bình luận nào. Hãy là người đầu tiên chia sẻ ý kiến!
          </p>
        ) : (
          <div className="fm-cmt-list">
            {rootComments.map((cmt) => {
              const replies = post.comments.filter((r) => r.parentCommentId === cmt.id);
              const repliesOpen = !!expandedReplyIds[cmt.id];
              const isReplyingHere =
                replyingToComment?.postId === post.id &&
                replyingToComment.rootCommentId === cmt.id;
              return (
                <div key={cmt.id} className="fm-cmt-thread">
                  {renderCommentItem(post, cmt, cmt.id, false)}

                  {(replies.length > 0 || isReplyingHere) && (
                    <div className="fm-rep-section">
                      {replies.length > 0 && (!repliesOpen ? (
                        <button
                          type="button"
                          className="fm-rep-toggle"
                          onClick={() =>
                            setExpandedReplyIds((prev) => ({ ...prev, [cmt.id]: true }))
                          }
                        >
                          <Icon name="expand_more" size={18} />
                          <span>{`Xem ${replies.length} câu trả lời`}</span>
                        </button>
                      ) : (
                        <>
                          <div className="fm-rep-list">
                            {replies.map((rep) => renderCommentItem(post, rep, cmt.id, true))}
                          </div>
                          <button
                            type="button"
                            className="fm-rep-toggle"
                            onClick={() =>
                              setExpandedReplyIds((prev) => ({ ...prev, [cmt.id]: false }))
                            }
                          >
                            <Icon name="expand_less" size={18} />
                            <span>Ẩn câu trả lời</span>
                          </button>
                        </>
                      ))}

                      {isReplyingHere && replyingToComment && (
                        <form
                          onSubmit={(e) => handleAddReply(e, post.id)}
                          className="fm-cmt-form fm-reply-inline"
                        >
                          {replyError && (
                            <p role="alert" className="text-xs font-semibold text-red-600">
                              {replyError}
                            </p>
                          )}

                          <div className="fm-reply-input-wrap">
                            {replyingToComment.includeMention && (
                              <span className="fm-reply-mention-chip">
                                <span>{replyingToComment.authorName}</span>
                                <button
                                  type="button"
                                  aria-label={`Bỏ gắn thẻ ${replyingToComment.authorName}`}
                                  title="Bỏ gắn thẻ tên (vẫn trả lời bình luận này)"
                                  onClick={() =>
                                    setReplyingToComment((prev) =>
                                      prev ? { ...prev, includeMention: false } : null,
                                    )
                                  }
                                >
                                  ×
                                </button>
                              </span>
                            )}
                            <textarea
                              rows={2}
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              onKeyDown={(e) => {
                                if (
                                  e.key === 'Backspace' &&
                                  !replyText &&
                                  replyingToComment.includeMention
                                ) {
                                  e.preventDefault();
                                  setReplyingToComment((prev) =>
                                    prev ? { ...prev, includeMention: false } : null,
                                  );
                                } else if (e.key === 'Escape') {
                                  e.stopPropagation();
                                  requestCancelReply();
                                }
                              }}
                              placeholder={
                                replyingToComment.includeMention
                                  ? 'Viết câu trả lời...'
                                  : `Trả lời ${replyingToComment.authorName}...`
                              }
                              className="fm-cmt-textarea fm-reply-textarea"
                              autoFocus
                            />
                          </div>

                          {replyAttachments.length > 0 && (
                            <div className="fm-cmt-chips">
                              {replyAttachments.map((att) => (
                                <span key={att.id} className="fm-cmt-chip">
                                  <Icon name={att.fileType === 'IMAGE' ? 'image' : 'attach_file'} size={14} />
                                  {att.fileName}
                                  <button
                                    type="button"
                                    aria-label={`Bỏ ${att.fileName}`}
                                    onClick={() =>
                                      setReplyAttachments((prev) => prev.filter((x) => x.id !== att.id))
                                    }
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="fm-cmt-foot">
                            <div className="fm-cmt-tools">
                              <input
                                ref={replyFileInputRef}
                                type="file"
                                multiple
                                accept="image/*,.pdf,.txt,.doc,.docx"
                                className="hidden"
                                onChange={(e) => {
                                  handleUploadFiles(e.target.files, 'reply');
                                  e.target.value = '';
                                }}
                              />
                              <button
                                type="button"
                                disabled={isUploadingReplyFile}
                                onClick={() => replyFileInputRef.current?.click()}
                                className="fm-cmt-tool"
                              >
                                <Icon name="attach_file" size={16} />
                                {isUploadingReplyFile ? 'Đang tải...' : 'Đính kèm'}
                              </button>

                              {!isAdmin && (
                                <label className="fm-cmt-anon">
                                  <input
                                    type="checkbox"
                                    checked={replyAnon}
                                    onChange={(e) => setReplyAnon(e.target.checked)}
                                  />
                                  <span>Ẩn danh</span>
                                </label>
                              )}
                            </div>

                            <div className="fm-cmt-edit-acts">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={requestCancelReply}
                              >
                                Huỷ
                              </Button>
                              <Button
                                type="submit"
                                variant="primary"
                                size="sm"
                                disabled={
                                  sendingReply ||
                                  isUploadingReplyFile ||
                                  (!replyText.trim() && replyAttachments.length === 0)
                                }
                              >
                                {sendingReply ? 'Đang gửi...' : 'Trả lời'}
                              </Button>
                            </div>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <form onSubmit={(e) => handleAddComment(e, post.id)} className="fm-cmt-form">
          {commentError && (
            <p role="alert" className="text-xs font-semibold text-red-600">
              {commentError}
            </p>
          )}

          <textarea
            rows={2}
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Viết bình luận chia sẻ hoặc giải đáp..."
            className="fm-cmt-textarea"
          />

          {commentAttachments.length > 0 && (
            <div className="fm-cmt-chips">
              {commentAttachments.map((att) => (
                <span key={att.id} className="fm-cmt-chip">
                  <Icon name={att.fileType === 'IMAGE' ? 'image' : 'attach_file'} size={14} />
                  {att.fileName}
                  <button
                    type="button"
                    aria-label={`Bỏ ${att.fileName}`}
                    onClick={() =>
                      setCommentAttachments((prev) => prev.filter((x) => x.id !== att.id))
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="fm-cmt-foot">
            <div className="fm-cmt-tools">
              <input
                ref={commentFileInputRef}
                type="file"
                multiple
                accept="image/*,.pdf,.txt,.doc,.docx"
                className="hidden"
                onChange={(e) => {
                  handleUploadFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={isUploadingCommentFile}
                onClick={() => commentFileInputRef.current?.click()}
                className="fm-cmt-tool"
              >
                <Icon name="attach_file" size={16} />
                {isUploadingCommentFile ? 'Đang tải...' : 'Đính kèm ảnh/tệp'}
              </button>

              {!isAdmin && (
                <label className="fm-cmt-anon">
                  <input
                    type="checkbox"
                    checked={commentAnon}
                    onChange={(e) => setCommentAnon(e.target.checked)}
                  />
                  <span>Bình luận ẩn danh</span>
                </label>
              )}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={
                sendingComment ||
                isUploadingCommentFile ||
                (!commentText.trim() && commentAttachments.length === 0)
              }
            >
              {sendingComment ? 'Đang gửi...' : 'Gửi bình luận'}
            </Button>
          </div>
        </form>
      </div>
    );
  };

  const channelName = CHANNELS.find((c) => c.id === activeChannel)?.label;
  const q = searchQuery.trim();

  return (
    <div className="fm" data-theme={theme}>
      <div className="fm-wrap">
        <div className="fm-grid">
          {/* Cột trái đứng yên khi cuộn: tiêu đề và danh sách kênh */}
          <div className="fm-side">
            <header className="fm-head">
              <h1>
                Diễn đàn{' '}
                <span className="kj" lang="ja">
                  掲示板
                </span>
              </h1>
            </header>
            <ChannelRail active={activeChannel} counts={counts} onPick={setActiveChannel} showSupport={!isAdmin} />
          </div>

          <section className="fm-feed" aria-label="Bài thảo luận">
            <QuickComposer name={currentUserName} avatar={user?.avatarUrl} admin={isAdmin} onOpen={openCompose} />
            <ForumToolbar sort={sortBy} onSort={setSortBy} query={searchQuery} onQuery={setSearchQuery} />

            {q && feed.status === 'ok' && filteredPosts.length > 0 && (
              <p className="fm-count" aria-live="polite">
                {`${filteredPosts.length} bài khớp với “${q}”${channelName ? ` trong kênh ${channelName}` : ''}`}
              </p>
            )}
            {actionError && (
              <p className="fm-note" role="alert">
                {actionError}
                <button type="button" className="fm-x" aria-label="Đóng thông báo" onClick={() => setActionError('')}>
                  ×
                </button>
              </p>
            )}
            <NewPostsPill count={feed.pendingCount} onTake={feed.takePending} />

            {feed.status === 'loading' ? (
              <ol className="fm-list" aria-busy="true" aria-label="Đang tải bài thảo luận">
                {[0, 1, 2].map((i) => (
                  <li key={i} className="fm-post fm-skel" aria-hidden="true">
                    <span className="jc-skel jc-skel--text" style={{ width: '38%' }} />
                    <span className="jc-skel jc-skel--text" style={{ width: '72%', height: 18 }} />
                    <span className="jc-skel jc-skel--text" style={{ width: '96%' }} />
                    <span className="jc-skel jc-skel--text" style={{ width: '60%' }} />
                  </li>
                ))}
              </ol>
            ) : feed.status === 'error' ? (
              <EmptyState
                className="fm-empty"
                icon="cloud_off"
                title="Chưa tải được Diễn đàn"
                action={
                  <Button variant="primary" icon="refresh" onClick={feed.retry}>
                    Thử lại
                  </Button>
                }
              >
                Máy chủ chưa phản hồi. Kiểm tra kết nối mạng rồi thử lại.
              </EmptyState>
            ) : filteredPosts.length === 0 ? (
              q ? (
                <EmptyState
                  className="fm-empty"
                  icon="search_off"
                  title={`Không tìm thấy bài nào khớp với “${q}”`}
                  action={
                    activeChannel !== 'ALL' ? (
                      <Button variant="secondary" onClick={() => setActiveChannel('ALL')}>
                        Tìm ở tất cả kênh
                      </Button>
                    ) : undefined
                  }
                  secondaryAction={
                    <Button variant="ghost" onClick={() => setSearchQuery('')}>
                      Xoá từ khoá
                    </Button>
                  }
                >
                  {activeChannel !== 'ALL' ? 'Thử từ khoá khác, hoặc tìm ở tất cả kênh.' : 'Thử từ khoá ngắn hơn hoặc tên tác giả.'}
                </EmptyState>
              ) : (
                <EmptyState
                  className="fm-empty"
                  icon="forum"
                  title="Chưa có bài thảo luận nào ở mục này"
                  action={
                    <Button variant="primary" icon="edit_square" onClick={openCompose}>
                      Đăng bài thảo luận
                    </Button>
                  }
                >
                  Bạn có thể mở đầu bằng một câu hỏi hoặc một mẹo nhỏ.
                </EmptyState>
              )
            ) : (
              <ol className="fm-list">
                {filteredPosts.map((post) => (
                  <li
                    key={post.id}
                    id={`post-${post.id}`}
                    className={
                      highlightedTarget?.postId === post.id && !highlightedTarget?.commentId
                        ? 'fm-jump-highlight'
                        : undefined
                    }
                  >
                    <PostCard
                      post={post}
                      open={expandedPostId === post.id}
                      isAdmin={isAdmin}
                      onToggle={() => togglePost(post.id)}
                      onLike={() => handleToggleUpvotePost(post)}
                      onSolve={() => handleToggleSolved(post)}
                      onPin={() => handleTogglePin(post)}
                      onDelete={() => handleDeletePost(post)}
                      onImage={setLightboxImage}
                      onPreviewFile={setPreviewFile}
                    >
                      {expandedPostId === post.id ? renderComments(post) : null}
                    </PostCard>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      <PostComposerModal
        open={isComposeOpen}
        defaultChannel={activeChannel === 'ALL' ? 'QA_JAPANESE' : activeChannel}
        isAdmin={isAdmin}
        theme={theme}
        onClose={() => setIsComposeOpen(false)}
        onSubmit={handleCreatePost}
      />
      {toast &&
        createPortal(
          <div className="fm fm-toast" data-theme={theme}>
            <Toast title={toast} onClose={() => setToast('')} />
          </div>,
          document.body,
        )}

      {/* Lightbox xem ảnh (portal ra document.body để phủ đều toàn màn hình, không bị thanh bên che lệch) */}
      {lightboxImage &&
        createPortal(
          <div className="fm" data-theme={theme}>
            <div
              onClick={() => setLightboxImage(null)}
              className="jc-overlay fm-lightbox-overlay"
              role="dialog"
              aria-modal="true"
              aria-label={`Xem ảnh ${lightboxImage.fileName}`}
            >
              <div onClick={(e) => e.stopPropagation()} className="fm-lightbox">
                <div className="fm-lightbox-head">
                  <span>{lightboxImage.fileName}</span>
                  <IconButton icon="close" label="Đóng ảnh" onClick={() => setLightboxImage(null)} />
                </div>
                <div className="fm-lightbox-body">
                  <img src={lightboxImage.url} alt={lightboxImage.fileName} />
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
      <FilePreviewModal file={previewFile} theme={theme} onClose={() => setPreviewFile(null)} />

      {/* Modal xem lịch sử chỉnh sửa bình luận (công khai cho mọi người tránh bị nhét chữ) */}
      {historyComment &&
        createPortal(
          <div className="fm" data-theme={theme}>
            <div
              onClick={() => setHistoryComment(null)}
              className="jc-overlay fm-lightbox-overlay"
              role="dialog"
              aria-modal="true"
              aria-label="Lịch sử chỉnh sửa bình luận"
            >
              <div onClick={(e) => e.stopPropagation()} className="fm-lightbox fm-hist-modal">
                <div className="fm-lightbox-head">
                  <div className="fm-fprev-title">
                    <Icon name="history" size={18} />
                    <span>Lịch sử chỉnh sửa bình luận</span>
                  </div>
                  <IconButton
                    icon="close"
                    label="Đóng lịch sử chỉnh sửa"
                    onClick={() => setHistoryComment(null)}
                  />
                </div>
                <div className="fm-hist-body">
                  <div className="fm-hist-item current">
                    <div className="fm-hist-head">
                      <span className="fm-hist-tag">Bản hiện tại</span>
                      <span className="fm-cmt-time">
                        {historyComment.editedAt
                          ? timeAgo(historyComment.editedAt)
                          : timeAgo(historyComment.createdAt)}
                      </span>
                    </div>
                    <p className="fm-cmt-body">{historyComment.content}</p>
                  </div>

                  {(historyComment.editHistory || []).map((h, idx, arr) => (
                    <div key={h.id} className="fm-hist-item">
                      <div className="fm-hist-head">
                        <span className="fm-hist-tag">
                          {idx === arr.length - 1 ? 'Bản gốc ban đầu' : `Trước khi sửa #${arr.length - idx}`}
                        </span>
                        <span className="fm-cmt-time">{timeAgo(h.editedAt)}</span>
                      </div>
                      <p className="fm-cmt-body">{h.previousContent}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
      {/* Modal xác nhận xoá bình luận */}
      {confirmDeleteComment &&
        createPortal(
          <div className="fm" data-theme={theme}>
            <div
              onClick={() => {
                if (!deletingComment) setConfirmDeleteComment(null);
              }}
              className="jc-overlay fm-lightbox-overlay"
              role="dialog"
              aria-modal="true"
              aria-label="Xác nhận xoá bình luận"
            >
              <div onClick={(e) => e.stopPropagation()} className="fm-lightbox fm-del-modal">
                <div className="fm-lightbox-head">
                  <div className="fm-fprev-title">
                    <Icon name="delete" size={18} />
                    <span>Xoá bình luận?</span>
                  </div>
                  <IconButton
                    icon="close"
                    label="Đóng"
                    onClick={() => {
                      if (!deletingComment) setConfirmDeleteComment(null);
                    }}
                  />
                </div>
                <div className="fm-del-body">
                  <p>Bạn có chắc muốn xoá bình luận này không? Hành động này không thể hoàn tác.</p>
                  {confirmDeleteComment.replyCount > 0 && (
                    <p className="fm-del-note">
                      Lưu ý: {confirmDeleteComment.replyCount} câu trả lời bên dưới bình luận này cũng sẽ bị xoá theo.
                    </p>
                  )}
                  <div className="fm-del-acts">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={deletingComment}
                      onClick={() => setConfirmDeleteComment(null)}
                    >
                      Huỷ
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={deletingComment}
                      onClick={handleConfirmDeleteComment}
                    >
                      {deletingComment ? 'Đang xoá...' : 'Xoá bình luận'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Modal xác nhận huỷ câu trả lời đang nhập */}
      {confirmDiscardReply &&
        createPortal(
          <div className="fm" data-theme={theme}>
            <div
              onClick={() => setConfirmDiscardReply(false)}
              className="jc-overlay fm-lightbox-overlay"
              role="dialog"
              aria-modal="true"
              aria-label="Xác nhận huỷ câu trả lời"
            >
              <div onClick={(e) => e.stopPropagation()} className="fm-lightbox fm-del-modal">
                <div className="fm-lightbox-head">
                  <div className="fm-fprev-title">
                    <Icon name="warning" size={18} />
                    <span>Huỷ câu trả lời?</span>
                  </div>
                  <IconButton
                    icon="close"
                    label="Đóng"
                    onClick={() => setConfirmDiscardReply(false)}
                  />
                </div>
                <div className="fm-del-body">
                  <p>Bạn có chắc chắn muốn huỷ câu trả lời đang nhập không? Nội dung bạn đã viết sẽ không được lưu.</p>
                  <div className="fm-del-acts">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmDiscardReply(false)}
                    >
                      Tiếp tục viết
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={closeReplyBox}
                    >
                      Huỷ trả lời
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Chuông thông báo cho Admin (Học viên đã có sẵn trong LearnerShell) */}
      {isAdmin && <LearnerNotificationBell />}
    </div>
  );
};
