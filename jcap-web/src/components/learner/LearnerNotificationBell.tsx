import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  type NotificationItem,
  STYLE_TYPE_META,
  fetchActiveLearnerNotifications,
  markNotificationAsReadApi,
  markAllNotificationsAsReadApi,
  matchesPlacementPath,
} from '../../services/mockNotificationStore';
import { communityService } from '../../services/communityService';
import type { CommunityNotification } from '../../types/community';
import { useAuth } from '../../contexts/AuthContext';
import { AnnouncementPopupCard } from '../admin/AdminAnnouncementPopup';
import { Icon } from '../jcap';

/**
 * Hiển thị mốc thời gian thực tế rõ ràng:
 * - Dưới 1 phút: "Vừa xong"
 * - Dưới 60 phút: "X phút trước"
 * - Dưới 24 giờ: "X giờ trước"
 * - Từ 1 đến 7 ngày: "X ngày trước"
 * - Lớn hơn: "HH:mm - DD/MM/YYYY"
 */
function formatNotificationTime(isoString?: string): string {
  if (!isoString) return 'Vừa xong';
  try {
    const time = new Date(isoString).getTime();
    if (Number.isNaN(time)) return isoString;
    const diffMs = Date.now() - time;
    if (diffMs < 0) {
      // Thông báo hẹn giờ trong tương lai
      return (
        'Bắt đầu: ' +
        new Date(isoString).toLocaleString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          day: '2-digit',
          month: '2-digit',
        })
      );
    }
    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 60) return 'Vừa xong';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} phút trước`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours} giờ trước`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays <= 7) return `${diffDays} ngày trước`;

    return new Date(isoString).toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

/**
 * Hiển thị ngày giờ đầy đủ rõ ràng (Giờ:Phút - Ngày/Tháng/Năm)
 */
function formatFullDateTime(isoString?: string): string {
  if (!isoString || !isoString.trim()) return 'Ngay lập tức (Không giới hạn)';
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return date.toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return isoString;
  }
}

type UnifiedNotification =
  | { kind: 'SYSTEM'; sortTime: number; item: NotificationItem; isRead: boolean }
  | { kind: 'FORUM'; sortTime: number; item: CommunityNotification; isRead: boolean };

const FORUM_NOTIF_META: Record<
  CommunityNotification['type'],
  { icon: string; color: string; label: string }
> = {
  POST_COMMENT: { icon: 'chat_bubble', color: '#2D88FF', label: 'Diễn đàn' },
  COMMENT_REPLY: { icon: 'reply', color: '#10B981', label: 'Trả lời' },
  POST_UPVOTE: { icon: 'thumb_up', color: '#F59E0B', label: 'Lượt thích' },
  COMMENT_UPVOTE: { icon: 'thumb_up', color: '#F59E0B', label: 'Lượt thích' },
};

/**
 * Nút Chuông Thông báo dạng Facebook cho Học viên:
 * - Xuất hiện ở góc trên cùng bên phải trên Trang chủ / Hành trình và Diễn đàn
 * - Tự động ẩn khi tương tác mở chi tiết tỉnh trên bản đồ (?tinh=...)
 * - Gộp thông báo hệ thống + thông báo tương tác Diễn đàn (bình luận, trả lời, lượt thích)
 * - Bấm vào thông báo Diễn đàn sẽ đánh dấu đã đọc và nhảy thẳng tới bài viết / bình luận đó
 */
export const LearnerNotificationBell: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const isAdmin = user?.role?.toUpperCase() === 'ADMIN';
  const [isOpen, setIsOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<'ALL' | 'FORUM' | 'MAINTENANCE' | 'PROMOTION'>('ALL');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [forumNotifications, setForumNotifications] = useState<CommunityNotification[]>([]);
  const [readIds, setReadIds] = useState<string[]>([]);
  const [activeDetailItem, setActiveDetailItem] = useState<NotificationItem | null>(null);
  const [autoPopupItem, setAutoPopupItem] = useState<NotificationItem | null>(null);
  const dismissedSessionIdsRef = useRef<Set<string>>(new Set());

  const containerRef = useRef<HTMLDivElement>(null);

  // Hiển thị chuông ở Trang chủ / Hành trình và trang Diễn đàn
  const isMapHome = location.pathname === '/' || location.pathname.startsWith('/explore') || location.pathname.startsWith('/dashboard');
  const isForumPage = location.pathname.startsWith('/community') || location.pathname.startsWith('/forum');
  const isVisiblePage = isMapHome || isForumPage;
  // Khi học viên tương tác mở tỉnh (có query param ?tinh=...) thì ẩn chuông đi
  const isInteractingWithPrefecture = isMapHome && Boolean(searchParams.get('tinh'));

  const loadSystemData = useCallback(async () => {
    const res = await fetchActiveLearnerNotifications();
    setNotifications(res.items);
    setReadIds(res.readIds);
  }, []);

  const loadForumData = useCallback(async () => {
    const res = await communityService.getNotifications(30);
    setForumNotifications(res.items);
  }, []);

  useEffect(() => {
    void loadSystemData();
    const handleUpdated = () => {
      void loadSystemData();
    };
    const handleForumRefresh = () => {
      void loadForumData();
    };
    window.addEventListener('jcap_notifications_updated', handleUpdated);
    window.addEventListener('jcap_community_notifications_refresh', handleForumRefresh);
    return () => {
      window.removeEventListener('jcap_notifications_updated', handleUpdated);
      window.removeEventListener('jcap_community_notifications_refresh', handleForumRefresh);
    };
  }, [loadSystemData, loadForumData]);

  // Polling định kỳ 30s để nhận thông báo mới từ Admin trên máy/trình duyệt khác qua Internet
  useEffect(() => {
    void loadSystemData();
    if (isVisiblePage) {
      void loadForumData();
    }
    const timer = window.setInterval(() => {
      void loadSystemData();
      if (isVisiblePage) {
        void loadForumData();
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [isVisiblePage, location.pathname, loadSystemData, loadForumData]);

  // Tự động bật Popup thông báo cho Learner khi vào đúng khu vực (placement) có thông báo chưa đọc
  useEffect(() => {
    if (isAdmin || isInteractingWithPrefecture || activeDetailItem || autoPopupItem) return;
    const candidate = notifications.find(
      (item) =>
        !readIds.includes(item.id) &&
        !dismissedSessionIdsRef.current.has(item.id) &&
        matchesPlacementPath(item, location.pathname),
    );
    if (candidate) {
      setAutoPopupItem(candidate);
    }
  }, [notifications, readIds, location.pathname, isAdmin, isInteractingWithPrefecture, activeDetailItem, autoPopupItem]);

  // Khi mở dropdown thì làm mới cả thông báo hệ thống lẫn diễn đàn để luôn kịp thời
  useEffect(() => {
    if (isOpen) {
      void loadSystemData();
      void loadForumData();
    }
  }, [isOpen, loadSystemData, loadForumData]);

  // Đóng dropdown khi click ra ngoài hoặc bấm Esc
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // Đóng dropdown khi chuyển trang
  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  const unifiedList = useMemo<UnifiedNotification[]>(() => {
    const sys: UnifiedNotification[] = notifications.map((item) => ({
      kind: 'SYSTEM',
      sortTime: new Date(item.startAt || item.createdAt || 0).getTime() || 0,
      item,
      isRead: readIds.includes(item.id),
    }));
    const forum: UnifiedNotification[] = forumNotifications.map((item) => ({
      kind: 'FORUM',
      sortTime: new Date(item.createdAt || 0).getTime() || 0,
      item,
      isRead: item.isRead,
    }));
    return [...forum, ...sys].sort((a, b) => b.sortTime - a.sortTime);
  }, [notifications, forumNotifications, readIds]);

  const filteredList = useMemo(() => {
    if (filterTab === 'ALL') return unifiedList;
    if (filterTab === 'FORUM') return unifiedList.filter((u) => u.kind === 'FORUM');
    return unifiedList.filter((u) => u.kind === 'SYSTEM' && u.item.styleType === filterTab);
  }, [unifiedList, filterTab]);

  const forumUnreadCount = useMemo(
    () => forumNotifications.filter((n) => !n.isRead).length,
    [forumNotifications],
  );

  const unreadCount = useMemo(() => {
    const sysUnread = notifications.filter((n) => !readIds.includes(n.id)).length;
    return sysUnread + forumUnreadCount;
  }, [notifications, readIds, forumUnreadCount]);

  const showBell = isVisiblePage && !isInteractingWithPrefecture;

  const handleCloseAutoPopup = () => {
    if (!autoPopupItem) return;
    const id = autoPopupItem.id;
    dismissedSessionIdsRef.current.add(id);
    setReadIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setAutoPopupItem(null);
    void markNotificationAsReadApi(id);
  };

  if (!showBell && !autoPopupItem && !activeDetailItem) return null;

  const handleOpenSystemDetail = (item: NotificationItem) => {
    setReadIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
    setActiveDetailItem(item);
    void markNotificationAsReadApi(item.id);
  };

  const handleOpenForumNotification = (item: CommunityNotification) => {
    if (!item.isRead) {
      setForumNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
      );
      void communityService.markNotificationRead(item.id);
    }
    setIsOpen(false);
    const params = new URLSearchParams();
    params.set('post', item.postId);
    if (item.commentId) {
      params.set('comment', item.commentId);
    }
    navigate(`/community?${params.toString()}`);
  };

  const handleMarkAllRead = () => {
    setReadIds(notifications.map((n) => n.id));
    void markAllNotificationsAsReadApi();
    if (forumUnreadCount > 0) {
      setForumNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      void communityService.markAllNotificationsRead();
    }
  };

  const TABS: { id: typeof filterTab; label: string; badge?: number }[] = [
    { id: 'ALL', label: 'Tất cả' },
    { id: 'FORUM', label: 'Diễn đàn', badge: forumUnreadCount },
    { id: 'MAINTENANCE', label: 'Bảo trì' },
    { id: 'PROMOTION', label: 'Sự kiện' },
  ];

  const renderRow = (key: string, opts: { isRead: boolean; tag: string; tagColor: string; title: React.ReactNode; body?: string; time: string; onClick: () => void }) => (
    <button key={key} type="button" onClick={opts.onClick} className={`jx-ntf-row${opts.isRead ? '' : ' is-unread'}`}>
      <span className="jx-ntf-main">
        <span className="jx-ntf-meta">
          <span className="jx-ntf-tag" style={{ color: opts.tagColor, background: `color-mix(in srgb, ${opts.tagColor} 14%, transparent)` }}>
            {opts.tag}
          </span>
          <span className="jx-ntf-time">{opts.time}</span>
        </span>
        <span className="jx-ntf-title">{opts.title}</span>
        {opts.body && <span className="jx-ntf-body">{opts.body}</span>}
      </span>
      {!opts.isRead && <span className="jx-ntf-dot" aria-label="Chưa đọc" />}
    </button>
  );

  return (
    <>
      {showBell && (
      <div ref={containerRef} className="jx-notification-anchor jx-ntf" style={{ position: 'fixed', top: 16, right: 16, zIndex: 40 }}>
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={`jx-ntf-bell${isOpen ? ' is-open' : ''}`}
          aria-label="Thông báo"
          aria-expanded={isOpen}
          title="Thông báo"
        >
          <Icon name="notifications" size={22} fill={isOpen || unreadCount > 0} />
          {unreadCount > 0 && <span className="jx-ntf-count">{unreadCount > 9 ? '9+' : unreadCount}</span>}
        </button>

        {isOpen && (
          <div className="jx-notification-panel jx-ntf-panel" role="dialog" aria-label="Thông báo">
            <div className="jx-ntf-head">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Thông báo</h2>
                {unreadCount > 0 && (
                  <button type="button" onClick={handleMarkAllRead} className="jx-ntf-link">
                    Đánh dấu đã đọc
                  </button>
                )}
              </div>
              <div className="jx-ntf-tabs" role="tablist">
                {TABS.map((t) => (
                  <button key={t.id} type="button" role="tab" aria-selected={filterTab === t.id} className={`jx-ntf-tab${filterTab === t.id ? ' on' : ''}`} onClick={() => setFilterTab(t.id)}>
                    {t.label}
                    {!!t.badge && <span className="jx-ntf-tab-badge">{t.badge > 9 ? '9+' : t.badge}</span>}
                  </button>
                ))}
              </div>
            </div>

            <div className="jx-ntf-list">
              {filteredList.length === 0 ? (
                <div className="jx-ntf-empty">Không có thông báo nào trong mục này.</div>
              ) : (
                filteredList.map((entry) => {
                  if (entry.kind === 'FORUM') {
                    const item = entry.item;
                    const meta = FORUM_NOTIF_META[item.type] || FORUM_NOTIF_META.POST_COMMENT;
                    return renderRow(`forum-${item.id}`, {
                      isRead: entry.isRead,
                      tag: meta.label,
                      tagColor: meta.color,
                      title: (
                        <>
                          <strong>{item.actorName}</strong> {item.message}
                        </>
                      ),
                      body: item.excerpt ? `“${item.excerpt}”` : undefined,
                      time: formatNotificationTime(item.createdAt),
                      onClick: () => handleOpenForumNotification(item),
                    });
                  }
                  const item = entry.item;
                  const meta = STYLE_TYPE_META[item.styleType] || STYLE_TYPE_META.ANNOUNCEMENT;
                  return renderRow(`sys-${item.id}`, {
                    isRead: entry.isRead,
                    tag: meta.label,
                    tagColor: meta.accentColor,
                    title: item.title,
                    body: item.content,
                    time: formatNotificationTime(item.startAt || item.createdAt),
                    onClick: () => handleOpenSystemDetail(item),
                  });
                })
              )}
            </div>
          </div>
        )}
      </div>
      )}

      {autoPopupItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={handleCloseAutoPopup}
        >
          <div className="w-full max-w-[440px]" onClick={(e) => e.stopPropagation()}>
            <AnnouncementPopupCard
              title={autoPopupItem.title}
              content={autoPopupItem.content}
              styleType={autoPopupItem.styleType}
              startAt={autoPopupItem.startAt}
              endAt={autoPopupItem.endAt}
              onClose={handleCloseAutoPopup}
            />
          </div>
        </div>
      )}

      {activeDetailItem && (
        <div className="jx-ntf-overlay" onClick={() => setActiveDetailItem(null)}>
          <div className="jx-ntf-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            {(() => {
              const meta = STYLE_TYPE_META[activeDetailItem.styleType] || STYLE_TYPE_META.ANNOUNCEMENT;
              return (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className="jx-ntf-tag" style={{ color: meta.accentColor, background: `color-mix(in srgb, ${meta.accentColor} 14%, transparent)` }}>
                      {meta.label}
                    </span>
                    <button type="button" className="jx-ntf-x" onClick={() => setActiveDetailItem(null)} aria-label="Đóng">
                      <Icon name="close" size={20} />
                    </button>
                  </div>
                  <h3 style={{ fontSize: 18, lineHeight: '26px', fontWeight: 700, margin: '10px 0 12px' }}>{activeDetailItem.title}</h3>
                  <div className="jx-ntf-content">
                    {activeDetailItem.content.split(/(https?:\/\/[^\s]+)/g).map((part, idx) =>
                      /^https?:\/\/[^\s]+$/.test(part) ? (
                        <a
                          key={idx}
                          href={part}
                          onClick={(e) => {
                            if (typeof window !== 'undefined' && part.startsWith(window.location.origin)) {
                              e.preventDefault();
                              setActiveDetailItem(null);
                              setIsOpen(false);
                              navigate(part.slice(window.location.origin.length) || '/');
                            }
                          }}
                          target={typeof window !== 'undefined' && part.startsWith(window.location.origin) ? undefined : '_blank'}
                          rel="noopener noreferrer"
                          style={{ color: 'var(--shu)', fontWeight: 600, textDecoration: 'underline', wordBreak: 'break-all' }}
                        >
                          {part}
                        </a>
                      ) : (
                        <React.Fragment key={idx}>{part}</React.Fragment>
                      ),
                    )}
                  </div>
                  <div className="jx-ntf-times">
                    <div>
                      <span>Bắt đầu</span>
                      <strong>{formatFullDateTime(activeDetailItem.startAt || activeDetailItem.createdAt)}</strong>
                    </div>
                    {activeDetailItem.endAt && activeDetailItem.endAt.trim() !== '' && (
                      <div>
                        <span>Kết thúc</span>
                        <strong>{formatFullDateTime(activeDetailItem.endAt)}</strong>
                      </div>
                    )}
                  </div>
                  <button type="button" className="jx-ntf-close" onClick={() => setActiveDetailItem(null)}>
                    Đã hiểu
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </>
  );
};
