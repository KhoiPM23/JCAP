import React, { useState, useEffect, useMemo } from 'react';
import {
  type NotificationItem,
  type NotificationPlacementKey,
  type NotificationStyleType,
  type ComputedNotificationStatus,
  STYLE_TYPE_META,
  PLACEMENT_OPTIONS,
  PLACEMENT_MAP,
  fetchAdminNotifications,
  createNotificationApi,
  updateNotificationApi,
  deleteNotificationApi,
  computeNotificationStatus,
  resetAllReadStatusApi,
  toDatetimeLocalInput,
} from '../../services/mockNotificationStore';
import { AnnouncementPopupCard } from '../../components/admin/AdminAnnouncementPopup';
import { ConfirmModal } from '../../components/common/ConfirmModal';

const STATUS_BADGE_META: Record<
  ComputedNotificationStatus,
  { label: string; bg: string; text: string; border: string; dot: string }
> = {
  ACTIVE_NOW: {
    label: 'Đang hiển thị',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    dot: 'bg-emerald-500 animate-pulse',
  },
  SCHEDULED: {
    label: 'Chờ đến giờ',
    bg: 'bg-blue-50',
    text: 'text-blue-700',
    border: 'border-blue-200',
    dot: 'bg-blue-500',
  },
  EXPIRED: {
    label: 'Đã qua giờ tắt',
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-200',
    dot: 'bg-amber-500',
  },
  DISABLED: {
    label: 'Đang tắt',
    bg: 'bg-slate-100',
    text: 'text-slate-600',
    border: 'border-slate-200',
    dot: 'bg-slate-400',
  },
};

function formatDateTimeDisplay(val?: string): string {
  if (!val || val.trim() === '') return 'Không giới hạn';
  const date = new Date(val);
  if (Number.isNaN(date.getTime())) return val;
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminNotificationView: React.FC = () => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [nowMs, setNowMs] = useState<number>(Date.now());

  const [statusFilter, setStatusFilter] = useState<'ALL' | ComputedNotificationStatus>('ALL');
  const [placementFilter, setPlacementFilter] = useState<'ALL' | NotificationPlacementKey>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState<string>('THÔNG BÁO');
  const [content, setContent] = useState<string>('');
  const [styleType, setStyleType] = useState<NotificationStyleType>('ANNOUNCEMENT');
  const [placements, setPlacements] = useState<NotificationPlacementKey[]>(['HOME_DASHBOARD']);
  const [startAt, setStartAt] = useState<string>('');
  const [endAt, setEndAt] = useState<string>('');
  const [isEnabled, setIsEnabled] = useState<boolean>(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [previewModalItem, setPreviewModalItem] = useState<{
    title: string;
    content: string;
    styleType: NotificationStyleType;
    placementLabel?: string;
    startAt?: string;
    endAt?: string;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<NotificationItem | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const loadData = async () => {
    try {
      const items = await fetchAdminNotifications();
      setNotifications(items);
      setNowMs(Date.now());
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể tải danh sách thông báo.');
    }
  };

  useEffect(() => {
    void loadData();
    const handleUpdated = () => {
      void loadData();
    };
    window.addEventListener('jcap_notifications_updated', handleUpdated);

    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => {
      window.removeEventListener('jcap_notifications_updated', handleUpdated);
      clearInterval(timer);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const resetFormToCreate = () => {
    setEditingId(null);
    setTitle('THÔNG BÁO');
    setContent('');
    setStyleType('ANNOUNCEMENT');
    setPlacements(['HOME_DASHBOARD']);
    setStartAt('');
    setEndAt('');
    setIsEnabled(true);
    setFormError(null);
  };

  const handleSelectEdit = (item: NotificationItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setContent(item.content);
    setStyleType(item.styleType);
    setPlacements([...item.placements]);
    setStartAt(toDatetimeLocalInput(item.startAt));
    setEndAt(toDatetimeLocalInput(item.endAt));
    setIsEnabled(item.isEnabled);
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const togglePlacement = (key: NotificationPlacementKey) => {
    setPlacements((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
    setFormError(null);
  };

  const handleSelectAllPlacements = () => {
    if (placements.length === PLACEMENT_OPTIONS.length) {
      setPlacements([]);
    } else {
      setPlacements(PLACEMENT_OPTIONS.map((p) => p.key));
    }
    setFormError(null);
  };

  const handleStyleTypeChange = (newType: NotificationStyleType) => {
    setStyleType(newType);
    const defaultTitles = Object.values(STYLE_TYPE_META).map((m) => m.defaultTitle);
    if (!title.trim() || defaultTitles.includes(title.trim().toUpperCase())) {
      setTitle(STYLE_TYPE_META[newType].defaultTitle);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError(null);

    if (!title.trim()) {
      setFormError('Vui lòng nhập tiêu đề thông báo.');
      return;
    }
    if (!content.trim()) {
      setFormError('Vui lòng nhập nội dung thông báo.');
      return;
    }
    if (placements.length === 0) {
      setFormError('Vui lòng chọn ít nhất 1 nơi xuất hiện thông báo bên giao diện Học viên.');
      return;
    }
    if (startAt && endAt) {
      const s = new Date(startAt).getTime();
      const end = new Date(endAt).getTime();
      if (!Number.isNaN(s) && !Number.isNaN(end) && end <= s) {
        setFormError('Thời gian tắt thông báo phải sau thời gian bắt đầu xuất hiện.');
        return;
      }
    }

    setIsSaving(true);
    try {
      if (editingId) {
        await updateNotificationApi(editingId, {
          title: title.trim(),
          content: content.trim(),
          styleType,
          placements,
          startAt: startAt.trim(),
          endAt: endAt.trim(),
          isEnabled,
        });
        showToast('Đã cập nhật thông báo lên máy chủ! Mọi Học viên sẽ thấy thay đổi ngay.');
        resetFormToCreate();
      } else {
        await createNotificationApi({
          title: title.trim(),
          content: content.trim(),
          styleType,
          placements,
          startAt: startAt.trim(),
          endAt: endAt.trim(),
          isEnabled,
        });
        showToast('Đã tạo thông báo mới! Học viên khi vào các mục đã chọn sẽ thấy thông báo.');
        resetFormToCreate();
      }
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lưu thông báo.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleEnable = async (item: NotificationItem) => {
    try {
      const nextEnabled = !item.isEnabled;
      await updateNotificationApi(item.id, { isEnabled: nextEnabled });
      await loadData();
      showToast(
        nextEnabled
          ? `Đã bật hiển thị thông báo "${item.title}" bên Learner`
          : `Đã tạm tắt thông báo "${item.title}"`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể đổi trạng thái thông báo.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteNotificationApi(deleteTarget.id);
      if (editingId === deleteTarget.id) resetFormToCreate();
      setDeleteTarget(null);
      await loadData();
      showToast('Đã xoá thông báo.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể xoá thông báo.');
    }
  };

  const handleResetSnooze = async () => {
    try {
      await resetAllReadStatusApi();
      showToast('Đã đặt lại trạng thái đã đọc trên máy chủ. Học viên sẽ thấy lại thông báo mới!');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể đặt lại trạng thái đã đọc.');
    }
  };

  const stats = useMemo(() => {
    let activeNow = 0;
    let scheduled = 0;
    let expiredOrDisabled = 0;

    notifications.forEach((n) => {
      const st = computeNotificationStatus(n, nowMs);
      if (st === 'ACTIVE_NOW') activeNow++;
      else if (st === 'SCHEDULED') scheduled++;
      else expiredOrDisabled++;
    });

    return {
      total: notifications.length,
      activeNow,
      scheduled,
      expiredOrDisabled,
    };
  }, [notifications, nowMs]);

  const filteredList = useMemo(() => {
    return notifications.filter((item) => {
      const st = computeNotificationStatus(item, nowMs);
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (placementFilter !== 'ALL' && !item.placements.includes(placementFilter)) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchContent = item.content.toLowerCase().includes(q);
        const matchId = item.id.toLowerCase().includes(q);
        if (!matchTitle && !matchContent && !matchId) return false;
      }
      return true;
    });
  }, [notifications, nowMs, statusFilter, placementFilter, searchQuery]);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-10">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl border border-slate-700 flex items-center gap-2.5 text-sm font-medium animate-in fade-in slide-in-from-bottom-4">
          <svg className="w-4 h-4 text-emerald-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Compact Executive Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
            <span>Hệ thống &amp; Người dùng</span>
            <span>&gt;</span>
            <span className="text-slate-800 font-semibold">Cài đặt Thông báo</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Quản lý Thông báo &amp; Bảo trì Học viên
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 max-w-2xl">
            Thiết lập thông báo hiển thị bên giao diện Học viên (Learner) theo từng khu vực chức năng và khung giờ tự động.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleResetSnooze}
            className="px-3.5 py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
            title="Đặt lại trạng thái đã đọc để test lại chấm đỏ thông báo bên phía Học viên"
          >
            <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
            Đặt lại chấm đỏ chưa đọc
          </button>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Tổng thông báo</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{stats.total}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-emerald-200/70 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">Đang hiện</p>
            <p className="text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">{stats.activeNow}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-blue-200/70 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-blue-700 uppercase tracking-wider">Chờ đến giờ</p>
            <p className="text-2xl font-extrabold text-blue-600 mt-1 tabular-nums">{stats.scheduled}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Đang tắt / Hết hạn</p>
            <p className="text-2xl font-extrabold text-slate-600 mt-1 tabular-nums">{stats.expiredOrDisabled}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        </div>
      </div>

      {/* Main Split: Form (Left 7) + Live Preview (Right 5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden"
        >
          <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                {editingId ? (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                  </svg>
                )}
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {editingId ? `Chỉnh sửa thông báo (${editingId})` : 'Cài đặt Thông báo mới'}
                </h2>
                <p className="text-xs text-slate-500">
                  Cấu hình nội dung, khung giờ và chọn vị trí hiển thị bên Học viên
                </p>
              </div>
            </div>

            {editingId && (
              <button
                type="button"
                onClick={resetFormToCreate}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Huỷ sửa
              </button>
            )}
          </div>

          <div className="p-6 space-y-5">
            {formError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <span>{formError}</span>
              </div>
            )}

            {/* 1. Kiểu thông báo */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                1. Kiểu thông báo &amp; Màu sắc
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(Object.keys(STYLE_TYPE_META) as NotificationStyleType[]).map((key) => {
                  const meta = STYLE_TYPE_META[key];
                  const active = styleType === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleStyleTypeChange(key)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                        active
                          ? 'border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-500/15'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.accentColor }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">{meta.label}</div>
                        <div className="text-[11px] text-slate-500 truncate">{meta.defaultTitle}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Tiêu đề & Nội dung */}
            <div className="space-y-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                    2. Tiêu đề thông báo <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    {['THÔNG BÁO', 'THÔNG BÁO BẢO TRÌ', 'CẬP NHẬT HỆ THỐNG'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTitle(preset)}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-slate-600 transition-colors cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: THÔNG BÁO, THÔNG BÁO BẢO TRÌ..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 outline-none text-sm font-semibold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  3. Nội dung thông báo <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={4}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Nhập nội dung thông báo bảo trì, hướng dẫn hoặc dán đường dẫn https://... (tự động nhận diện thành link bấm được)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 outline-none text-sm text-slate-800 leading-relaxed"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Hỗ trợ xuống dòng và tự động làm nổi bật đường dẫn (<code className="text-slate-600">https://...</code>).
                </p>
              </div>
            </div>

            {/* 4. Nơi xuất hiện */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  4. Nơi xuất hiện bên Học viên <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={handleSelectAllPlacements}
                  className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  {placements.length === PLACEMENT_OPTIONS.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PLACEMENT_OPTIONS.map((opt) => {
                  const checked = placements.includes(opt.key);
                  return (
                    <label
                      key={opt.key}
                      onClick={() => togglePlacement(opt.key)}
                      className={`p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 select-none ${
                        checked
                          ? 'border-indigo-600 bg-indigo-50/40 shadow-2xs'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {}}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">{opt.label}</div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug line-clamp-1">
                          {opt.description}
                        </p>
                        <span className="inline-block mt-1 text-[10px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                          {opt.learnerPathHint}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* 5. Thời gian xuất hiện */}
            <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                    5. Thời gian hiển thị <span className="text-slate-400 font-normal">(Tuỳ chọn)</span>
                  </label>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Bỏ trống cả hai ô nếu muốn hiển thị ngay lập tức không giới hạn giờ.
                  </p>
                </div>

                {(startAt || endAt) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartAt('');
                      setEndAt('');
                    }}
                    className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Xoá thời gian
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Bắt đầu từ
                  </label>
                  <input
                    type="datetime-local"
                    value={startAt}
                    onChange={(e) => setStartAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:border-indigo-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tự động tắt lúc
                  </label>
                  <input
                    type="datetime-local"
                    value={endAt}
                    onChange={(e) => setEndAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:border-indigo-500 outline-none"
                  />
                </div>
              </div>

              <div className="text-xs text-slate-600 bg-white px-3 py-2 rounded-lg border border-slate-200/70">
                Trạng thái lịch:{' '}
                {!startAt && !endAt ? (
                  <strong className="text-emerald-700">Hiển thị ngay lập tức (Không giới hạn)</strong>
                ) : (
                  <strong className="text-indigo-700">
                    {formatDateTimeDisplay(startAt)} → {formatDateTimeDisplay(endAt)}
                  </strong>
                )}
              </div>
            </div>

            {/* 6. Submit */}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-100">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-xs sm:text-sm font-semibold text-slate-800">
                  Bật hiển thị ngay sau khi lưu
                </span>
              </label>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewModalItem({
                      title,
                      content,
                      styleType,
                      startAt,
                      endAt,
                      placementLabel:
                        placements.length > 0
                          ? placements.map((k) => PLACEMENT_MAP[k]?.label).join(', ')
                          : 'Chưa chọn vị trí',
                    })
                  }
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Xem toàn màn hình
                </button>

                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  {editingId ? 'Lưu thay đổi' : 'Lưu & Áp dụng'}
                </button>
              </div>
            </div>
          </div>
        </form>

        {/* Live Preview Stage (Light realistic backdrop matching Learner modal) */}
        <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-[84px]">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">
                  Live Preview (Giao diện Học viên)
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  Xem trước thực tế bên Learner
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                {placements.length} vị trí
              </span>
            </div>

            <div className="p-5 bg-slate-900/15">
              <AnnouncementPopupCard
                title={title}
                content={content}
                styleType={styleType}
                startAt={startAt}
                endAt={endAt}
                placementLabel={
                  placements.length > 0
                    ? PLACEMENT_MAP[placements[0]]?.label +
                      (placements.length > 1 ? ` (+${placements.length - 1})` : '')
                    : 'Chưa chọn vị trí'
                }
                onClose={() => showToast('Nút [Đã hiểu]: Học viên đóng Popup trong phiên hiện tại.')}
                isInlinePreview
              />
            </div>

            <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
              Hiển thị đồng bộ với modal chi tiết thông báo trong chuông thông báo và popup tự động bên Học viên.
            </div>
          </div>
        </div>
      </div>

      {/* Installed Notifications List */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Danh sách Thông báo đã cài đặt ({filteredList.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tự động xuất hiện bên tài khoản Học viên theo vị trí và khung giờ đã cấu hình
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tiêu đề, nội dung..."
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-indigo-500 w-48"
            />

            <select
              value={placementFilter}
              onChange={(e) => setPlacementFilter(e.target.value as 'ALL' | NotificationPlacementKey)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white outline-none focus:border-indigo-500"
            >
              <option value="ALL">Tất cả vị trí</option>
              {PLACEMENT_OPTIONS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ComputedNotificationStatus)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white outline-none focus:border-indigo-500"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="ACTIVE_NOW">Đang hiển thị</option>
              <option value="SCHEDULED">Chờ đến giờ</option>
              <option value="EXPIRED">Đã qua giờ tắt</option>
              <option value="DISABLED">Đang tắt</option>
            </select>

            <button
              type="button"
              onClick={() => {
                void loadData();
                showToast('Đã làm mới danh sách thông báo từ máy chủ.');
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Làm mới
            </button>
          </div>
        </div>

        {filteredList.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-sm">
            Không tìm thấy thông báo nào khớp với bộ lọc hiện tại.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredList.map((item) => {
              const computedStatus = computeNotificationStatus(item, nowMs);
              const statusBadge = STATUS_BADGE_META[computedStatus];
              const styleMeta = STYLE_TYPE_META[item.styleType] || STYLE_TYPE_META.ANNOUNCEMENT;
              const isAutoTime = !item.startAt && !item.endAt;

              return (
                <div
                  key={item.id}
                  className="p-5 hover:bg-slate-50/70 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-slate-400 font-semibold">
                        #{item.id}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadge.bg} ${statusBadge.text} ${statusBadge.border}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />
                        {statusBadge.label}
                      </span>

                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${styleMeta.badgeBg} ${styleMeta.badgeText} ${styleMeta.badgeBorder}`}
                      >
                        {styleMeta.label}
                      </span>

                      <span className="inline-flex items-center gap-1 text-xs text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full">
                        {isAutoTime ? (
                          <span>Auto hiện (Không giới hạn)</span>
                        ) : (
                          <span>
                            {formatDateTimeDisplay(item.startAt)} → {formatDateTimeDisplay(item.endAt)}
                          </span>
                        )}
                      </span>
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-slate-900">{item.title}</h3>
                    <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line line-clamp-2">
                      {item.content}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-xs font-medium text-slate-400 mr-1">Vị trí:</span>
                      {item.placements.map((pKey) => {
                        const pMeta = PLACEMENT_MAP[pKey];
                        if (!pMeta) return null;
                        return (
                          <button
                            key={pKey}
                            type="button"
                            onClick={() =>
                              setPreviewModalItem({
                                title: item.title,
                                content: item.content,
                                styleType: item.styleType,
                                startAt: item.startAt,
                                endAt: item.endAt,
                                placementLabel: `${pMeta.label}`,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/70 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <span>{pMeta.label}</span>
                            <span className="text-[10px] text-indigo-500 font-mono">
                              ({pMeta.learnerPathHint.split(',')[0]})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleEnable(item)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        item.isEnabled
                          ? 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'
                          : 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {item.isEnabled ? 'Tạm tắt' : 'Bật hiển thị'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPreviewModalItem({
                          title: item.title,
                          content: item.content,
                          styleType: item.styleType,
                          startAt: item.startAt,
                          endAt: item.endAt,
                          placementLabel: item.placements
                            .map((k) => PLACEMENT_MAP[k]?.label)
                            .join(', '),
                        })
                      }
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Xem thử
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectEdit(item)}
                      className="px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer"
                    >
                      Sửa
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
                    >
                      Xoá
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Fullscreen Preview Modal */}
      {previewModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          onClick={() => setPreviewModalItem(null)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[440px]">
            <AnnouncementPopupCard
              title={previewModalItem.title}
              content={previewModalItem.content}
              styleType={previewModalItem.styleType}
              startAt={previewModalItem.startAt}
              endAt={previewModalItem.endAt}
              placementLabel={previewModalItem.placementLabel}
              onClose={() => setPreviewModalItem(null)}
            />
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={deleteTarget !== null}
        title="Xác nhận xóa thông báo"
        message={
          deleteTarget
            ? `Bạn có chắc chắn muốn xoá thông báo "${deleteTarget.title}" (${deleteTarget.id})?`
            : ''
        }
        confirmLabel="Xóa thông báo"
        cancelLabel="Hủy"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
