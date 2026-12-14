import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Badge, Button, CreditBadge, EmptyState, Icon, SegmentedControl } from '../components/jcap';
import { useAuth } from '../contexts/AuthContext';
import { creditService } from '../services/creditService';
import { formatDateTime, parseDateTime } from '../utils/dateUtils';
import type { CreditTransaction, CreditHistoryResponse } from '../types/credit';

const PENDING_TIMEOUT_MS = 10 * 60 * 1000; // Thời gian tự hủy đơn treo: 10 phút (đồng bộ PayOS)

export const CreditHistoryView: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<CreditHistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isFadingOut, setIsFadingOut] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoCancellingIdsRef = useRef<Set<number>>(new Set());
  const pageSize = 10;

  const showNotification = useCallback((text: string | null, type: 'success' | 'error' = 'success') => {
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    if (clearTimerRef.current) clearTimeout(clearTimerRef.current);

    if (!text) {
      setNotification(null);
      setIsFadingOut(false);
      return;
    }

    setIsFadingOut(false);
    setNotification({ type, text });

    fadeTimerRef.current = setTimeout(() => {
      setIsFadingOut(true);
    }, 5000);

    clearTimerRef.current = setTimeout(() => {
      setNotification(null);
      setIsFadingOut(false);
    }, 5500);
  }, []);

  useEffect(() => {
    return () => {
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    };
  }, []);

  const fetchHistory = useCallback(async (page: number, silent: boolean = false) => {
    if (!silent) {
      setIsLoading(true);
    }

    try {
      const res = await creditService.getHistory(page, pageSize);
      if (res.success && res.data) {
        setData(res.data);
        refreshUser();
      } else if (!silent) {
        showNotification(res.message || 'Không thể tải lịch sử giao dịch.', 'error');
      }
    } catch (err: any) {
      if (!silent) {
        showNotification(err.message || 'Lỗi kết nối máy chủ.', 'error');
      }
    } finally {
      if (!silent) {
        setIsLoading(false);
      }
    }
  }, [pageSize, refreshUser, showNotification]);

  useEffect(() => {
    void fetchHistory(currentPage, false);
  }, [currentPage, fetchHistory]);

  const hasPendingTransactions = Boolean(
    data?.transactions?.some((tx) => tx.status.toLowerCase() === 'pending')
  );

  useEffect(() => {
    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchHistory(currentPage, true);
      }
    };

    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let countdownTimer: ReturnType<typeof setInterval> | null = null;
    if (hasPendingTransactions) {
      setNowMs(Date.now());
      countdownTimer = setInterval(() => {
        setNowMs(Date.now());
      }, 1000);

      pollTimer = setInterval(() => {
        if (document.visibilityState === 'visible') {
          void fetchHistory(currentPage, true);
        }
      }, 3000);
    }

    return () => {
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      if (pollTimer) clearInterval(pollTimer);
      if (countdownTimer) clearInterval(countdownTimer);
    };
  }, [currentPage, hasPendingTransactions, fetchHistory]);

  const getRemainingSeconds = useCallback((createdAtStr: string, currentNowMs: number): number => {
    const createdDate = parseDateTime(createdAtStr);
    if (!createdDate) return 0;
    const expiresAtMs = createdDate.getTime() + PENDING_TIMEOUT_MS;
    return Math.max(0, Math.ceil((expiresAtMs - currentNowMs) / 1000));
  }, []);

  const formatCountdown = (totalSeconds: number): string => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  useEffect(() => {
    if (!data?.transactions) return;

    const expiredPendingTxs = data.transactions.filter(
      (tx) =>
        tx.status.toLowerCase() === 'pending' &&
        getRemainingSeconds(tx.createdAt, nowMs) <= 0 &&
        !autoCancellingIdsRef.current.has(tx.id)
    );

    if (expiredPendingTxs.length === 0) return;

    expiredPendingTxs.forEach((tx) => {
      autoCancellingIdsRef.current.add(tx.id);
    });

    void (async () => {
      await Promise.allSettled(
        expiredPendingTxs.map((tx) =>
          tx.payOsOrderCode ? creditService.cancelOrder(tx.payOsOrderCode) : Promise.resolve()
        )
      );
      await fetchHistory(currentPage, true);
    })();
  }, [nowMs, data?.transactions, currentPage, fetchHistory, getRemainingSeconds]);

  const formatDate = (dateStr: string) => formatDateTime(dateStr);

  const renderStatusBadge = (tx: CreditTransaction) => {
    switch (tx.status.toLowerCase()) {
      case 'paid':
        return (
          <Badge tone="success" icon="check_circle">
            Thành công
          </Badge>
        );
      case 'pending': {
        const remainingSec = getRemainingSeconds(tx.createdAt, nowMs);
        if (remainingSec <= 0) {
          return <Badge tone="neutral">Đã hủy</Badge>;
        }
        return (
          <Badge tone="warning" icon="schedule">
            Chờ thanh toán · {formatCountdown(remainingSec)}
          </Badge>
        );
      }
      case 'cancelled':
      case 'failed':
        return <Badge tone="neutral">Đã hủy</Badge>;
      default:
        return <Badge tone="info">{tx.status}</Badge>;
    }
  };

  const formatDescription = (desc?: string) => {
    if (!desc) return 'Không có mô tả';
    return desc.replace(/Nạp gói Gói/gi, 'Nạp Gói').replace(/Nạp gói gói/gi, 'Nạp gói');
  };

  const getTypeMeta = (type: string) => {
    switch (type.toLowerCase()) {
      case 'topup':
        return { label: 'Nạp Credit', icon: 'toll', bg: 'bg-amber-50 text-amber-600 border-amber-200' };
      case 'subscription':
        return { label: 'Đăng ký Gói Tháng', icon: 'workspace_premium', bg: 'bg-ai-soft text-ai border-ai/25' };
      case 'deduct':
        return { label: 'Sử dụng hội thoại', icon: 'forum', bg: 'bg-paper-100 text-sumi-muted border-line' };
      case 'voucher':
        return { label: 'Mã quà tặng', icon: 'redeem', bg: 'bg-emerald-50 text-emerald-600 border-emerald-200' };
      default:
        return { label: type, icon: 'receipt_long', bg: 'bg-paper-100 text-sumi-muted border-line' };
    }
  };

  const filteredTransactions = useMemo(() => {
    const list = data?.transactions || [];
    return list.filter((tx) => {
      const t = tx.type.toLowerCase();
      const s = tx.status.toLowerCase();
      const matchType = typeFilter === 'ALL' || t === typeFilter;
      let matchStatus = true;
      if (statusFilter === 'paid') matchStatus = s === 'paid';
      else if (statusFilter === 'pending') matchStatus = s === 'pending' && getRemainingSeconds(tx.createdAt, nowMs) > 0;
      else if (statusFilter === 'cancelled') {
        matchStatus = s === 'cancelled' || s === 'failed' || (s === 'pending' && getRemainingSeconds(tx.createdAt, nowMs) <= 0);
      }
      return matchType && matchStatus;
    });
  }, [data?.transactions, typeFilter, statusFilter, getRemainingSeconds, nowMs]);

  const pageStats = useMemo(() => {
    const list = data?.transactions || [];
    let paid = 0;
    let pending = 0;
    let cancelled = 0;
    list.forEach((tx) => {
      const s = tx.status.toLowerCase();
      if (s === 'paid') paid += 1;
      else if (s === 'pending' && getRemainingSeconds(tx.createdAt, nowMs) > 0) pending += 1;
      else cancelled += 1;
    });
    return { paid, pending, cancelled, totalOnPage: list.length };
  }, [data?.transactions, getRemainingSeconds, nowMs]);

  const displayBalance = data?.currentCreditBalance ?? user?.creditBalance ?? 0;

  return (
    <div className="relative mx-auto flex max-w-[1180px] flex-col gap-6 bg-transparent pb-12">
      <div className="pointer-events-none absolute inset-0 -z-10 rounded-3xl seigaiha-subtle opacity-35" />

      {/* 1. Breadcrumb & Nút Quay lại */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <nav className="jx-cp-crumb" aria-label="Đường dẫn">
          <Link to="/">Trang chủ</Link>
          <span aria-hidden="true">/</span>
          <Link to="/subscription">Gói &amp; Hạn mức</Link>
          <span aria-hidden="true">/</span>
          <b>Lịch sử giao dịch</b>
        </nav>
        <Button variant="ghost" size="sm" icon="arrow_back" onClick={() => navigate('/subscription')}>
          Quay lại Gói &amp; Hạn mức
        </Button>
      </div>

      {/* 2. Header thanh nhã kiểu Hội thoại AI */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[var(--ai)]/10 px-2.5 py-0.5 text-[11px] font-bold text-[var(--ai)] uppercase tracking-wider font-mono">
              Biến động ví &amp; thanh toán · 取引履歴
            </span>
            <span className="text-xs font-serif text-sumi-muted tracking-widest hidden sm:inline">
              決済・利用履歴
            </span>
          </div>
          <h1 className="m-0 text-[28px] font-bold leading-[38px] text-sumi font-serif">
            Lịch sử giao dịch Credit
          </h1>
          <p className="m-0 text-[14px] leading-6 text-sumi-muted">
            Tra cứu biến động số dư, đăng ký gói hội viên và theo dõi trạng thái thanh toán qua cổng VietQR PayOS.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap shrink-0">
          <CreditBadge amount={displayBalance} size="lg" />
          <Button variant="primary" size="md" icon="add" onClick={() => navigate('/credits')}>
            Nạp thêm
          </Button>
        </div>
      </div>

      {/* Thông báo */}
      {notification && (
        <div className={`jx-cp-alerts${isFadingOut ? ' is-fading' : ''}`} style={{ paddingTop: 0 }}>
          <Alert tone={notification.type === 'success' ? 'success' : 'danger'} title={notification.text} />
        </div>
      )}

      {/* 3. Thanh bộ lọc nổi giống phần Hội thoại AI */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-paper-50 px-4 py-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
            <span className="text-xs font-medium text-sumi-muted shrink-0">Loại:</span>
            <SegmentedControl
              ariaLabel="Lọc theo loại giao dịch"
              size="sm"
              value={typeFilter}
              onChange={setTypeFilter}
              options={[
                { value: 'ALL', label: 'Tất cả' },
                { value: 'topup', label: 'Nạp Credit' },
                { value: 'subscription', label: 'Gói Tháng' },
              ]}
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
            <span className="text-xs font-medium text-sumi-muted shrink-0">Trạng thái:</span>
            <SegmentedControl
              ariaLabel="Lọc theo trạng thái"
              size="sm"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'ALL', label: 'Tất cả' },
                { value: 'paid', label: 'Thành công' },
                { value: 'cancelled', label: 'Đã hủy' },
              ]}
            />
          </div>
        </div>
      </div>

      {/* 4. Bố cục 2 cột rộng rãi (Master-Detail giống Hội thoại AI) */}
      <div className="flex flex-wrap items-start gap-6">
        {/* Cột trái: Danh sách giao dịch */}
        <div className="flex min-w-0 flex-[999_1_580px] flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="m-0 flex items-center gap-2 text-base font-semibold leading-6 text-sumi">
              <span>Nhật ký giao dịch</span>
              <span className="text-[13px] font-medium text-sumi-muted">
                ({filteredTransactions.length} / {data?.totalCount ?? 0})
              </span>
            </h2>
            {hasPendingTransactions && (
              <Badge tone="warning" icon="autorenew">
                Đang đồng bộ PayOS
              </Badge>
            )}
          </div>

          {isLoading ? (
            <div className="rounded-jc-xl border border-line bg-paper-50 p-10 text-center">
              <p className="m-0 inline-flex items-center gap-2 text-sm text-sumi-muted" role="status">
                <Icon name="progress_activity" size={18} spin /> Đang tải lịch sử giao dịch…
              </p>
            </div>
          ) : !data || data.transactions.length === 0 ? (
            <div className="rounded-jc-xl border border-line bg-paper-50 p-8">
              <EmptyState
                compact
                icon="receipt_long"
                title="Chưa có giao dịch nào"
                action={
                  <Button variant="primary" size="sm" icon="add" onClick={() => navigate('/credits')}>
                    Nạp credit ngay
                  </Button>
                }
              >
                Bạn chưa thực hiện bất kỳ giao dịch nạp hoặc sử dụng credit nào.
              </EmptyState>
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="rounded-jc-xl border border-line bg-paper-50 p-8">
              <EmptyState
                compact
                icon="filter_list_off"
                title="Không có giao dịch khớp bộ lọc"
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setTypeFilter('ALL');
                      setStatusFilter('ALL');
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                }
              >
                Thử chọn loại hoặc trạng thái khác trên trang này.
              </EmptyState>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5" role="list" aria-label="Danh sách giao dịch Credit">
              {filteredTransactions.map((tx: CreditTransaction) => {
                const isPositive = tx.amount > 0;
                const isSubscription = tx.type.toLowerCase() === 'subscription';
                const meta = getTypeMeta(tx.type);

                return (
                  <div
                    key={tx.id}
                    role="listitem"
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-jc-xl border border-line bg-paper-50 p-4 transition-colors hover:border-[var(--ai)]/40 hover:bg-paper-100/60"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <span
                        className={`inline-flex h-11 w-11 flex-none items-center justify-center rounded-xl border ${meta.bg}`}
                      >
                        <Icon name={meta.icon} size={22} />
                      </span>
                      <div className="min-w-0 flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-sumi">{meta.label}</span>
                          {renderStatusBadge(tx)}
                        </div>
                        <p className="m-0 text-xs leading-5 text-sumi-muted break-words">
                          {formatDescription(tx.description)}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-sumi-faint">
                          <span>{formatDate(tx.createdAt)}</span>
                          {tx.payOsOrderCode && (
                            <>
                              <span>·</span>
                              <span>Mã đơn #{tx.payOsOrderCode}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1 shrink-0 pl-14 sm:pl-0">
                      {isSubscription ? (
                        <Badge tone="ai">
                          Hạn mức {tx.amount.toLocaleString('vi-VN')} credit / tuần
                        </Badge>
                      ) : (
                        <>
                          <span
                            className="text-base font-extrabold tabular-nums"
                            style={{
                              color: isPositive ? 'var(--jx-green-ink, #15803d)' : 'var(--danger, #dc2626)',
                            }}
                          >
                            {isPositive ? `+${tx.amount.toLocaleString('vi-VN')}` : tx.amount.toLocaleString('vi-VN')}
                          </span>
                          <span className="text-[11px] text-sumi-muted">Credit</span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Phân trang */}
          {data && data.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-jc-xl border border-line bg-paper-50 px-4 py-3 text-xs text-sumi-muted">
              <span>
                Trang <b className="text-sumi">{data.page}</b> / <b className="text-sumi">{data.totalPages}</b> ({data.totalCount.toLocaleString('vi-VN')} giao dịch)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  icon="chevron_left"
                  disabled={currentPage <= 1 || isLoading}
                  onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                >
                  Trước
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  iconRight="chevron_right"
                  disabled={currentPage >= data.totalPages || isLoading}
                  onClick={() => setCurrentPage((prev) => Math.min(data.totalPages, prev + 1))}
                >
                  Tiếp
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Cột phải: Thẻ tóm tắt ví & thống kê (Sticky giống Hội thoại AI) */}
        <aside className="flex w-full flex-[1_1_320px] flex-col gap-4 lg:sticky lg:top-6">
          <div className="rounded-jc-xl border border-line bg-paper-50 p-5 shadow-2xs flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
              <div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-sumi-muted">
                  Ví Credit của bạn
                </span>
                <div className="mt-1">
                  <CreditBadge amount={displayBalance} size="lg" />
                </div>
              </div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-ai-soft text-ai">
                <Icon name="account_balance_wallet" size={22} />
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl border border-line bg-paper-100/60 p-3">
                <span className="text-sumi-muted block">Tổng</span>
                <b className="text-lg font-bold text-sumi tabular-nums mt-0.5 block">
                  {(data?.totalCount ?? 0).toLocaleString('vi-VN')}
                </b>
              </div>
              <div className="rounded-xl border border-line bg-paper-100/60 p-3">
                <span className="text-sumi-muted block">Thành công</span>
                <b className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5 block">
                  {pageStats.paid}
                </b>
              </div>
              <div className="rounded-xl border border-line bg-paper-100/60 p-3">
                <span className="text-sumi-muted block">Đã hủy</span>
                <b className="text-lg font-bold text-sumi-muted tabular-nums mt-0.5 block">
                  {pageStats.cancelled}
                </b>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-line">
              <Button
                variant="primary"
                size="md"
                icon="add"
                block
                onClick={() => navigate('/credits')}
              >
                Nạp thêm Credit / Đổi gói
              </Button>
              <Button
                variant="secondary"
                size="md"
                icon="tune"
                block
                onClick={() => navigate('/subscription')}
              >
                Quản lý Gói &amp; Hạn mức
              </Button>
            </div>

            <p className="m-0 text-[11px] leading-5 text-sumi-muted">
              Đơn hàng chưa thanh toán sẽ tự động hủy sau 10 phút theo phiên giao dịch của cổng PayOS.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};
