import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { scenarioService } from '../../services/scenarioService';
import type { ScenarioListItem } from '../../types/scenarioDetails';
import { ConfirmModal } from '../../components/common/ConfirmModal';
import { Button, EmptyState, Icon } from '../../components/jcap';
import { resolveMediaUrl } from '../../utils/apiBase';

export const AdminScenarioListView: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [scenarios, setScenarios] = useState<ScenarioListItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setErrorState] = useState<string | null>(null);
  const [isErrorFadingOut, setIsErrorFadingOut] = useState<boolean>(false);
  const errorFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [successMsg, setSuccessMsgState] = useState<string | null>(null);
  const [isSuccessFadingOut, setIsSuccessFadingOut] = useState<boolean>(false);
  const successFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const successClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [levelFilter, setLevelFilter] = useState<'ALL' | 'N5' | 'N4' | 'N3'>('ALL');

  const [deleteScenarioTarget, setDeleteScenarioTarget] = useState<{ id: number; title: string } | null>(null);
  const [isDeletingScenario, setIsDeletingScenario] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const setError = useCallback((msg: string | null) => {
    if (errorFadeTimerRef.current) clearTimeout(errorFadeTimerRef.current);
    if (errorClearTimerRef.current) clearTimeout(errorClearTimerRef.current);

    if (!msg) {
      setErrorState(null);
      setIsErrorFadingOut(false);
      return;
    }

    setSuccessMsgState(null);
    setErrorState(msg);
    setIsErrorFadingOut(false);

    errorFadeTimerRef.current = setTimeout(() => setIsErrorFadingOut(true), 5000);
    errorClearTimerRef.current = setTimeout(() => {
      setErrorState(null);
      setIsErrorFadingOut(false);
    }, 5500);
  }, []);

  const setSuccessMsg = useCallback((msg: string | null) => {
    if (successFadeTimerRef.current) clearTimeout(successFadeTimerRef.current);
    if (successClearTimerRef.current) clearTimeout(successClearTimerRef.current);

    if (!msg) {
      setSuccessMsgState(null);
      setIsSuccessFadingOut(false);
      return;
    }

    setErrorState(null);
    setSuccessMsgState(msg);
    setIsSuccessFadingOut(false);

    successFadeTimerRef.current = setTimeout(() => setIsSuccessFadingOut(true), 5000);
    successClearTimerRef.current = setTimeout(() => {
      setSuccessMsgState(null);
      setIsSuccessFadingOut(false);
    }, 5500);
  }, []);

  useEffect(() => {
    return () => {
      if (errorFadeTimerRef.current) clearTimeout(errorFadeTimerRef.current);
      if (errorClearTimerRef.current) clearTimeout(errorClearTimerRef.current);
      if (successFadeTimerRef.current) clearTimeout(successFadeTimerRef.current);
      if (successClearTimerRef.current) clearTimeout(successClearTimerRef.current);
    };
  }, []);

  const fetchScenarios = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await scenarioService.getAdminScenarios();
    if (res.success && res.data) {
      setScenarios(res.data);
    } else {
      setError(res.message || 'Không thể nạp danh sách kịch bản quản trị.');
    }
    setLoading(false);
  }, [setError]);

  useEffect(() => {
    void fetchScenarios();
    const state = location.state as { successMessage?: string } | null;
    if (state?.successMessage) {
      setSuccessMsg(state.successMessage);
      window.history.replaceState({}, document.title);
    }
  }, [fetchScenarios, location.state, setSuccessMsg]);

  const handleConfirmDeleteScenario = async () => {
    if (!deleteScenarioTarget) return;
    setIsDeletingScenario(true);
    const { id, title } = deleteScenarioTarget;
    const res = await scenarioService.deleteScenario(id);
    setIsDeletingScenario(false);
    setDeleteScenarioTarget(null);
    if (res.success) {
      setSuccessMsg(res.message || `Đã xóa vĩnh viễn kịch bản "${title}" thành công.`);
      void fetchScenarios();
    } else {
      setError(res.message || 'Lỗi khi xóa kịch bản.');
    }
  };

  const handleToggleActive = async (item: ScenarioListItem) => {
    setTogglingId(item.id);
    const nextActive = !item.isActive;
    const res = await scenarioService.updateScenario(item.id, {
      title: item.title,
      description: item.description,
      thumbnail: item.thumbnail ?? null,
      scenarioCode: item.scenarioCode ?? `SCN_${item.id}`,
      isActive: nextActive,
      levelConfigurations: null,
    });
    setTogglingId(null);

    if (res.success) {
      setScenarios((prev) =>
        prev.map((s) => (s.id === item.id ? { ...s, isActive: nextActive } : s))
      );
      setSuccessMsg(
        nextActive
          ? `Đã hiển thị kịch bản "${item.title}" cho học viên.`
          : `Đã ẩn kịch bản "${item.title}" khỏi danh sách học viên.`
      );
    } else {
      setError(res.message || 'Không thể cập nhật trạng thái hiển thị kịch bản.');
    }
  };

  const stats = useMemo(() => {
    const total = scenarios.length;
    const active = scenarios.filter((s) => s.isActive).length;
    const inactive = total - active;
    return { total, active, inactive };
  }, [scenarios]);

  const filteredScenarios = useMemo(() => {
    return scenarios.filter((item) => {
      if (statusFilter === 'active' && !item.isActive) return false;
      if (statusFilter === 'inactive' && item.isActive) return false;
      if (levelFilter !== 'ALL' && !item.supportedJLPTLevels?.includes(levelFilter)) return false;

      const term = searchTerm.trim();
      if (!term) return true;
      const q = term.toLowerCase();
      const standardCode = `scn_${item.id}`;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        standardCode.includes(q) ||
        `#${item.id}`.includes(q) ||
        (item.scenarioCode && item.scenarioCode.toLowerCase().includes(q))
      );
    });
  }, [scenarios, statusFilter, levelFilter, searchTerm]);

  const hasFilters =
    searchTerm.trim().length > 0 || statusFilter !== 'all' || levelFilter !== 'ALL';

  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setLevelFilter('ALL');
  };

  const getLevelBadgeClass = (lvl: string) => {
    switch (lvl.toUpperCase()) {
      case 'N5':
        return 'bg-n5-soft text-n5 border-n5/30';
      case 'N4':
        return 'bg-n4-soft text-n4 border-n4/30';
      case 'N3':
        return 'bg-n3-soft text-n3 border-n3/30';
      default:
        return 'bg-ai-soft text-ai border-ai/30';
    }
  };

  return (
    <div className="mx-auto flex max-w-[1230px] flex-col gap-5 text-sumi font-sans pb-10">
      {/* ==================== 1. HEADER ==================== */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-sumi-muted font-medium mb-1">
            <span>Quản lý Nội dung</span>
            <span>/</span>
            <span className="text-sumi font-semibold">Kịch bản Hội thoại</span>
          </div>
          <h1 className="text-[26px] leading-[34px] font-bold text-sumi m-0">
            Quản lý Kịch bản Đàm thoại
          </h1>
          <p className="text-sm text-sumi-muted mt-1 m-0">
            Quản trị danh mục kịch bản roleplay, cấu hình trình độ JLPT N5 – N3 và kho kiến thức trọng tâm.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Button variant="secondary" icon="visibility" onClick={() => navigate('/scenarios')}>
            Xem giao diện học viên
          </Button>
          <Button variant="primary" icon="add" onClick={() => navigate('/admin/scenarios/new')}>
            Thêm kịch bản mới
          </Button>
        </div>
      </div>

      {/* ==================== 2. ALERTS ==================== */}
      {successMsg && (
        <div
          className={`bg-success-soft border border-success/30 text-success px-4 py-3 rounded-2xl text-xs sm:text-sm flex items-center gap-2.5 shadow-xs transition-opacity duration-500 ease-in-out ${
            isSuccessFadingOut ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <Icon name="check_circle" size={18} />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div
          className={`bg-danger-soft border border-danger/30 text-danger px-4 py-3 rounded-2xl text-xs sm:text-sm flex items-center gap-2.5 shadow-xs transition-opacity duration-500 ease-in-out ${
            isErrorFadingOut ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <Icon name="error" size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* ==================== 3. STAT CARDS (QUICK FILTERS) ==================== */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`flex items-center justify-between gap-3 p-4 rounded-2xl border bg-paper-50 text-left cursor-pointer shadow-xs transition-all ${
            statusFilter === 'all'
              ? 'border-ai ring-3 ring-ai/15'
              : 'border-line hover:border-line-strong'
          }`}
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-sumi-muted">
              Tổng kịch bản
            </div>
            <div className="text-2xl font-extrabold text-sumi mt-1">{stats.total}</div>
          </div>
          <span className="w-11 h-11 rounded-2xl bg-ai-soft text-ai flex items-center justify-center border border-ai/20">
            <Icon name="forum" size={20} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('active')}
          className={`flex items-center justify-between gap-3 p-4 rounded-2xl border bg-paper-50 text-left cursor-pointer shadow-xs transition-all ${
            statusFilter === 'active'
              ? 'border-success ring-3 ring-success/15'
              : 'border-line hover:border-line-strong'
          }`}
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-sumi-muted">
              Đang hoạt động
            </div>
            <div className="text-2xl font-extrabold text-success mt-1">{stats.active}</div>
          </div>
          <span className="w-11 h-11 rounded-2xl bg-success-soft text-success flex items-center justify-center border border-success/20">
            <Icon name="check_circle" size={20} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('inactive')}
          className={`flex items-center justify-between gap-3 p-4 rounded-2xl border bg-paper-50 text-left cursor-pointer shadow-xs transition-all ${
            statusFilter === 'inactive'
              ? 'border-danger ring-3 ring-danger/15'
              : 'border-line hover:border-line-strong'
          }`}
        >
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-sumi-muted">
              Vô hiệu hóa
            </div>
            <div className="text-2xl font-extrabold text-sumi-muted mt-1">{stats.inactive}</div>
          </div>
          <span className="w-11 h-11 rounded-2xl bg-paper-200 text-sumi-muted flex items-center justify-center border border-line">
            <Icon name="visibility_off" size={20} />
          </span>
        </button>
      </div>

      {/* ==================== 4. SEARCH & FILTER TOOLBAR ==================== */}
      <div className="bg-paper-50 rounded-2xl border border-line p-3.5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sumi-faint pointer-events-none flex">
            <Icon name="search" size={16} />
          </span>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo mã SCN, tiêu đề hoặc mô tả kịch bản..."
            className="w-full pl-9 pr-8 py-2 bg-paper-100 border border-line rounded-xl text-sm text-sumi placeholder:text-sumi-faint outline-none focus:bg-paper-50 focus:border-ai focus:ring-2 focus:ring-ai/20 transition"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sumi-faint hover:text-sumi text-xs cursor-pointer"
              title="Xóa từ khóa"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-sumi-muted">
          <div className="flex items-center gap-1.5">
            <span>TRÌNH ĐỘ:</span>
            <div className="inline-flex rounded-xl border border-line p-0.5 bg-paper-100">
              {(['ALL', 'N5', 'N4', 'N3'] as const).map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setLevelFilter(lv)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    levelFilter === lv
                      ? 'bg-ai text-on-ai shadow-xs'
                      : 'text-sumi-muted hover:text-sumi'
                  }`}
                >
                  {lv === 'ALL' ? 'Tất cả' : lv}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span>TRẠNG THÁI:</span>
            <div className="inline-flex rounded-xl border border-line p-0.5 bg-paper-100">
              {([
                { id: 'all', label: 'Tất cả' },
                { id: 'active', label: 'Hoạt động' },
                { id: 'inactive', label: 'Vô hiệu hóa' },
              ] as const).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    statusFilter === st.id
                      ? 'bg-ai text-on-ai shadow-xs'
                      : 'text-sumi-muted hover:text-sumi'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ==================== 5. TABLE CONTAINER ==================== */}
      <div className="bg-paper-50 rounded-2xl border border-line shadow-xs overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-16 text-sumi-muted">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-ai" />
            <span className="text-sm font-medium">Đang tải danh sách kịch bản...</span>
          </div>
        ) : filteredScenarios.length === 0 ? (
          <div className="py-12 px-5">
            <EmptyState
              icon="search_off"
              title="Không tìm thấy kịch bản phù hợp"
              action={
                hasFilters ? (
                  <Button variant="secondary" size="sm" onClick={resetFilters}>
                    Xóa bộ lọc
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" onClick={() => navigate('/admin/scenarios/new')}>
                    Thêm kịch bản đầu tiên
                  </Button>
                )
              }
            >
              {hasFilters
                ? 'Thử đổi từ khóa tìm kiếm hoặc chọn lại bộ lọc phía trên.'
                : 'Chưa có kịch bản nào trong hệ thống.'}
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-paper-100 border-b border-line text-[11px] font-bold text-sumi-muted uppercase tracking-wider">
                  <th className="py-3.5 px-5">Mã kịch bản</th>
                  <th className="py-3.5 px-5">Kịch bản</th>
                  <th className="py-3.5 px-5">Trình độ JLPT</th>
                  <th className="py-3.5 px-5">Trạng thái</th>
                  <th className="py-3.5 px-5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filteredScenarios.map((item) => (
                  <tr key={item.id} className="hover:bg-paper-100/70 transition-colors">
                    <td className="py-3.5 px-5 font-mono text-xs whitespace-nowrap">
                      <span className="font-bold text-sumi">#{item.id}</span>
                      <span className="block text-sumi-faint mt-0.5">
                        {item.scenarioCode || `SCN_${item.id}`}
                      </span>
                    </td>

                    <td className="py-3.5 px-5 max-w-md">
                      <div className="flex items-center gap-3">
                        {item.thumbnail ? (
                          <img
                            src={resolveMediaUrl(item.thumbnail)}
                            alt={item.title}
                            className="w-11 h-11 rounded-xl object-cover border border-line shrink-0 bg-paper-100"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-ai-soft text-ai border border-ai/20 flex items-center justify-center shrink-0">
                            <Icon name="theater_comedy" size={20} />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-sumi truncate">{item.title}</div>
                          <div className="text-xs text-sumi-muted line-clamp-2 mt-0.5">
                            {item.description}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-5">
                      <div className="flex gap-1.5 flex-wrap">
                        {item.supportedJLPTLevels?.length ? (
                          item.supportedJLPTLevels.map((lvl) => (
                            <span
                              key={lvl}
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getLevelBadgeClass(
                                lvl
                              )}`}
                            >
                              {lvl}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-sumi-faint">Chưa bật cấp độ</span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-5 whitespace-nowrap">
                      {item.isActive ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success bg-success-soft px-2.5 py-1 rounded-full border border-success/30">
                          <span className="w-1.5 h-1.5 rounded-full bg-success" />
                          Hoạt động
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sumi-muted bg-paper-200 px-2.5 py-1 rounded-full border border-line">
                          <span className="w-1.5 h-1.5 rounded-full bg-sumi-faint" />
                          Vô hiệu hóa
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/scenarios/edit/${item.id}`)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-sumi bg-paper-100 hover:bg-paper-200 border border-line rounded-xl transition cursor-pointer"
                        >
                          <Icon name="edit" size={14} />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          disabled={togglingId === item.id}
                          onClick={() => handleToggleActive(item)}
                          title={item.isActive ? 'Ẩn kịch bản khỏi học viên' : 'Hiện kịch bản cho học viên'}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            item.isActive
                              ? 'text-warning bg-warning-soft hover:bg-warning/20 border-warning/30'
                              : 'text-success bg-success-soft hover:bg-success/20 border-success/30'
                          }`}
                        >
                          <Icon name={item.isActive ? 'visibility_off' : 'visibility'} size={14} />
                          <span>{item.isActive ? 'Ẩn' : 'Hiện'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteScenarioTarget({ id: item.id, title: item.title })}
                          title="Xóa vĩnh viễn kịch bản (chỉ cho phép khi chưa có lịch sử luyện tập)"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-danger bg-danger-soft hover:bg-danger/20 border border-danger/30 rounded-xl transition cursor-pointer"
                        >
                          <Icon name="delete" size={14} />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteScenarioTarget)}
        title="Xóa vĩnh viễn kịch bản"
        message={`Bạn có chắc chắn muốn xóa vĩnh viễn kịch bản "${deleteScenarioTarget?.title ?? ''}"?\nNếu kịch bản đã có lịch sử luyện tập của học viên hoặc đang gắn trong Khám phá Nhật Bản, hệ thống sẽ tự động chặn xóa để bảo toàn dữ liệu (hãy dùng nút Ẩn thay thế).`}
        confirmLabel="Xóa vĩnh viễn"
        variant="danger"
        isProcessing={isDeletingScenario}
        onConfirm={handleConfirmDeleteScenario}
        onCancel={() => {
          if (!isDeletingScenario) setDeleteScenarioTarget(null);
        }}
      />
    </div>
  );
};
