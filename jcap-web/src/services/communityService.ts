import type { ApiResponse } from '../types/auth';
import { resolveApiUrl, resolveMediaUrl } from '../utils/apiBase';
import type {
  CommunityNotification,
  CommunityNotificationType,
  ForumAttachment,
  ForumChannel,
  ForumComment,
  ForumPost,
} from '../types/community';

export interface BackendCommunityAttachmentDto {
  id: string;
  name: string;
  size: number;
  type: 'IMAGE' | 'FILE';
  url: string;
}

export interface BackendCommunityCommentEditHistoryDto {
  id: string;
  previousContent: string;
  editedAt: string;
}

export interface BackendCommunityCommentDto {
  id: string;
  postId: string;
  parentCommentId?: string | null;
  authorId: string;
  authorName: string;
  authorAvatar?: string | null;
  authorLevel: string;
  authorRole: 'LEARNER' | 'ADMIN';
  isAnonymous: boolean;
  isOwnComment: boolean;
  content: string;
  createdAt: string;
  isEdited?: boolean;
  editedAt?: string | null;
  editHistory?: BackendCommunityCommentEditHistoryDto[];
  upvotes: number;
  upvotedByMe: boolean;
  isAcceptedAnswer: boolean;
  attachments: BackendCommunityAttachmentDto[];
}

export interface BackendCommunityPostDto {
  id: string;
  channel: ForumChannel;
  title: string;
  content: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string | null;
  authorLevel: string;
  authorRole: 'LEARNER' | 'ADMIN';
  isAnonymous: boolean;
  isOwnPost: boolean;
  createdAt: string;
  updatedAt: string;
  isPinned: boolean;
  isSolved: boolean;
  upvotes: number;
  upvotedByMe: boolean;
  views: number;
  attachments: BackendCommunityAttachmentDto[];
  comments: BackendCommunityCommentDto[];
}

export interface CreateCommunityPostPayload {
  channel: ForumChannel;
  title: string;
  content: string;
  isAnonymous: boolean;
  attachments: ForumAttachment[];
  authorId?: string;
  authorEmail?: string;
  authorName?: string;
  authorLevel?: string;
  authorRole?: string;
  authorAvatar?: string;
}

export interface CreateCommunityCommentPayload {
  parentCommentId?: string | null;
  content: string;
  isAnonymous: boolean;
  attachments: ForumAttachment[];
  authorId?: string;
  authorEmail?: string;
  authorName?: string;
  authorLevel?: string;
  authorRole?: string;
  authorAvatar?: string;
}

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('jcap_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function mapDtoToForumPost(dto: BackendCommunityPostDto): ForumPost {
  return {
    id: String(dto.id),
    channel: (dto.channel || 'QA_JAPANESE') as ForumChannel,
    title: dto.title,
    content: dto.content,
    authorId: dto.authorId,
    authorName: dto.authorName,
    authorAvatar: resolveMediaUrl(dto.authorAvatar) || undefined,
    authorLevel: dto.authorLevel || 'N5',
    authorRole: dto.authorRole === 'ADMIN' ? 'ADMIN' : 'LEARNER',
    isAnonymous: Boolean(dto.isAnonymous),
    isOwnPost: Boolean(dto.isOwnPost),
    isPinned: Boolean(dto.isPinned),
    isSolved: Boolean(dto.isSolved),
    upvotes: dto.upvotes ?? 0,
    upvotedByMe: Boolean(dto.upvotedByMe),
    views: dto.views ?? 1,
    createdAt: dto.createdAt,
    attachments: (dto.attachments || []).map((a) => ({
      id: String(a.id),
      fileName: a.name,
      fileSize: a.size,
      fileType: a.type === 'FILE' ? 'FILE' : 'IMAGE',
      url: resolveMediaUrl(a.url) || a.url,
    })),
    comments: Array.from(
      new Map(
        (dto.comments || []).map((c): [string, ForumComment] => [
          String(c.id),
          {
            id: String(c.id),
            postId: String(c.postId),
            parentCommentId: c.parentCommentId ? String(c.parentCommentId) : null,
            authorId: c.authorId,
            authorName: c.authorName,
            authorAvatar: resolveMediaUrl(c.authorAvatar) || undefined,
            authorLevel: c.authorLevel || 'N5',
            authorRole: c.authorRole === 'ADMIN' ? 'ADMIN' : 'LEARNER',
            isAnonymous: Boolean(c.isAnonymous),
            isOwnComment: Boolean(c.isOwnComment),
            content: c.content,
            createdAt: c.createdAt,
            isEdited: Boolean(c.isEdited),
            editedAt: c.editedAt || null,
            editHistory: (c.editHistory || []).map((h) => ({
              id: String(h.id),
              previousContent: h.previousContent,
              editedAt: h.editedAt,
            })),
            upvotes: c.upvotes ?? 0,
            upvotedByMe: Boolean(c.upvotedByMe),
            isAcceptedAnswer: Boolean(c.isAcceptedAnswer),
            attachments: (c.attachments || []).map((a) => ({
              id: String(a.id),
              fileName: a.name,
              fileSize: a.size,
              fileType: a.type === 'FILE' ? 'FILE' : 'IMAGE',
              url: resolveMediaUrl(a.url) || a.url,
            })),
          },
        ])
      ).values()
    ),
  };
}

export const communityService = {
  /** null = không tải được (máy chủ chưa phản hồi hoặc trả lỗi) */
  async fetchPosts(): Promise<ForumPost[] | null> {
    try {
      const res = await fetch(resolveApiUrl('/api/community/posts'), {
        method: 'GET',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = (await res.json()) as ApiResponse<BackendCommunityPostDto[]>;
        if (json?.success && Array.isArray(json.data)) return json.data.map(mapDtoToForumPost);
      }
    } catch {
      // Không kết nối được
    }
    return null;
  },

  async waitForPostsUpdate(
    afterVersion: number,
    signal?: AbortSignal
  ): Promise<{ version: number; changed: boolean } | null> {
    try {
      const res = await fetch(resolveApiUrl(`/api/community/posts/updates?afterVersion=${afterVersion}`), {
        method: 'GET',
        headers: getAuthHeaders(),
        signal,
      });
      if (!res.ok) return null;
      const json = (await res.json().catch(() => null)) as ApiResponse<{ version: number; changed: boolean }> | null;
      if (json?.success && json.data && typeof json.data.version === 'number') {
        return { version: json.data.version, changed: Boolean(json.data.changed) };
      }
    } catch {
      // Abort hoặc mất mạng tạm thời
    }
    return null;
  },

  async createPost(
    payload: CreateCommunityPostPayload
  ): Promise<ForumPost | null> {
    try {
      const res = await fetch(resolveApiUrl('/api/community/posts'), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          channel: payload.channel,
          title: payload.title,
          content: payload.content,
          isAnonymous: payload.isAnonymous,
          attachments: payload.attachments.map((a) => ({
            id: a.id,
            name: a.fileName,
            size: a.fileSize,
            type: a.fileType,
            url: a.url,
          })),
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as ApiResponse<BackendCommunityPostDto>;
        if (json?.success && json.data) {
          return mapDtoToForumPost(json.data);
        }
      }
    } catch {
      // Nơi gọi báo lỗi và giữ nội dung
    }
    return null;
  },

  async addComment(
    postId: string,
    payload: CreateCommunityCommentPayload
  ): Promise<ForumPost | null> {
    try {
      const res = await fetch(resolveApiUrl(`/api/community/posts/${encodeURIComponent(postId)}/comments`), {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          parentCommentId: payload.parentCommentId || null,
          content: payload.content,
          isAnonymous: payload.isAnonymous,
          attachments: payload.attachments.map((a) => ({
            id: a.id,
            name: a.fileName,
            size: a.fileSize,
            type: a.fileType,
            url: a.url,
          })),
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as ApiResponse<BackendCommunityPostDto>;
        if (json?.success && json.data) {
          return mapDtoToForumPost(json.data);
        }
      }
    } catch {
      // Nơi gọi báo lỗi và giữ nội dung
    }
    return null;
  },

  async toggleUpvote(postId: string): Promise<ForumPost | null> {
    try {
      const res = await fetch(resolveApiUrl(`/api/community/posts/${encodeURIComponent(postId)}/upvote`), {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = (await res.json()) as ApiResponse<BackendCommunityPostDto>;
        if (json?.success && json.data) {
          return mapDtoToForumPost(json.data);
        }
      }
    } catch {
      // Ignore
    }
    return null;
  },

  async toggleCommentUpvote(commentId: string): Promise<ForumPost | null> {
    try {
      const res = await fetch(resolveApiUrl(`/api/community/comments/${encodeURIComponent(commentId)}/upvote`), {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = (await res.json()) as ApiResponse<BackendCommunityPostDto>;
        if (json?.success && json.data) {
          return mapDtoToForumPost(json.data);
        }
      }
    } catch {
      // Ignore
    }
    return null;
  },

  async updateComment(commentId: string, content: string): Promise<ForumPost | null> {
    try {
      const res = await fetch(resolveApiUrl(`/api/community/comments/${encodeURIComponent(commentId)}`), {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ content }),
      });
      if (res.ok) {
        const json = (await res.json()) as ApiResponse<BackendCommunityPostDto>;
        if (json?.success && json.data) {
          return mapDtoToForumPost(json.data);
        }
      }
    } catch {
      // Ignore
    }
    return null;
  },

  async toggleSolved(postId: string): Promise<ForumPost | null> {
    try {
      const res = await fetch(resolveApiUrl(`/api/community/posts/${encodeURIComponent(postId)}/toggle-solved`), {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = (await res.json()) as ApiResponse<BackendCommunityPostDto>;
        if (json?.success && json.data) {
          return mapDtoToForumPost(json.data);
        }
      }
    } catch {
      // Ignore
    }
    return null;
  },

  async togglePin(postId: string): Promise<ForumPost | null> {
    try {
      const res = await fetch(resolveApiUrl(`/api/community/posts/${encodeURIComponent(postId)}/toggle-pin`), {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = (await res.json()) as ApiResponse<BackendCommunityPostDto>;
        if (json?.success && json.data) {
          return mapDtoToForumPost(json.data);
        }
      }
    } catch {
      // Ignore
    }
    return null;
  },

  async deletePost(postId: string): Promise<boolean> {
    try {
      const res = await fetch(resolveApiUrl(`/api/community/posts/${encodeURIComponent(postId)}`), {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async deleteComment(commentId: string): Promise<ForumPost | null> {
    try {
      const res = await fetch(resolveApiUrl(`/api/community/comments/${encodeURIComponent(commentId)}`), {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = (await res.json()) as ApiResponse<BackendCommunityPostDto>;
        if (json?.success && json.data) {
          return mapDtoToForumPost(json.data);
        }
      }
    } catch {
      // Ignore
    }
    return null;
  },

  async getNotifications(limit = 30): Promise<{ items: CommunityNotification[]; unreadCount: number }> {
    try {
      const res = await fetch(resolveApiUrl(`/api/community/notifications?limit=${limit}`), {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = (await res.json()) as ApiResponse<{
          items?: Array<{
            id: string;
            type: string;
            actorName: string;
            message: string;
            excerpt: string;
            postId: string;
            commentId?: string | null;
            isRead: boolean;
            createdAt: string;
          }>;
          unreadCount?: number;
        }>;
        if (json?.success && json.data) {
          const items: CommunityNotification[] = (json.data.items || []).map((n) => ({
            id: String(n.id),
            type: (n.type || 'POST_COMMENT') as CommunityNotificationType,
            actorName: n.actorName || 'Thành viên JCAP',
            message: n.message || '',
            excerpt: n.excerpt || '',
            postId: String(n.postId),
            commentId: n.commentId ? String(n.commentId) : null,
            isRead: !!n.isRead,
            createdAt: n.createdAt,
          }));
          return {
            items,
            unreadCount: typeof json.data.unreadCount === 'number'
              ? json.data.unreadCount
              : items.filter((i) => !i.isRead).length,
          };
        }
      }
    } catch {
      // Ignore
    }
    return { items: [], unreadCount: 0 };
  },

  async markNotificationRead(notificationId: string): Promise<boolean> {
    try {
      const res = await fetch(
        resolveApiUrl(`/api/community/notifications/${encodeURIComponent(notificationId)}/read`),
        {
          method: 'POST',
          headers: getAuthHeaders(),
        },
      );
      return res.ok;
    } catch {
      return false;
    }
  },

  async markAllNotificationsRead(): Promise<boolean> {
    try {
      const res = await fetch(resolveApiUrl('/api/community/notifications/read-all'), {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  },
};
