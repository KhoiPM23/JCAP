import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { formatDateTime } from '../../utils/dateUtils';
import { resolveApiUrl } from '../../utils/apiBase';

export type TimeRange = 'day' | 'week' | 'month' | 'year';

interface RevenueDataPoint {
  key: string;
  label: string;
  fullLabel: string;
  subscriptionRevenue: number;
  creditRevenue: number;
  subscriptionCount: number;
  creditCount: number;
}

interface TopPackageItem {
  id: string;
  name: string;
  type: 'subscription' | 'credit';
  price: number;
  orders: number;
  revenue: number;
  badge?: string;
  badgeColor: string;
}

interface AdminRevenueSummary {
  range: TimeRange;
  growthPercent: number | null;
  successRatePercent: number;
  timeSeries: RevenueDataPoint[];
  topPackages: TopPackageItem[];
}

export interface AdminRecentTransaction {
  id: string;
  userId: string;
  user: string;
  email: string;
  packageName: string;
  type: 'subscription' | 'credit';
  amount: number;
  credits: number;
  status: string;
  method: string;
  createdAt: string;
}

interface AdminRevenueReportSectionProps {
  onExportReport?: () => void;
}

const TIME_RANGES: { id: TimeRange; label: string }[] = [
  { id: 'day', label: '7 ngày' },
  { id: 'week', label: '4 tuần' },
  { id: 'month', label: '12 tháng' },
  { id: 'year', label: 'Theo năm' },
];

function formatVnd(val: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(val)) + ' ₫';
}

function formatAxisVnd(val: number): string {
  if (val === 0) return '0 ₫';
  if (val >= 1_000_000) {
    const m = val / 1_000_000;
    return `${m >= 10 ? Math.round(m) : m.toFixed(1).replace(/\.0$/, '')}M ₫`;
  }
  if (val >= 1_000) return `${Math.round(val / 1_000)}k ₫`;
  return `${val} ₫`;
}

export const AdminRevenueReportSection: React.FC<AdminRevenueReportSectionProps> = ({
  onExportReport,
}) => {
  const [timeRange, setTimeRange] = useState<TimeRange>('day');
  const [hoveredPoint, setHoveredPoint] = useState<RevenueDataPoint | null>(null);

  const [revenueSummary, setRevenueSummary] = useState<AdminRevenueSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState<boolean>(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [recentTransactions, setRecentTransactions] = useState<AdminRecentTransaction[]>([]);
  const [isLoadingTx, setIsLoadingTx] = useState<boolean>(true);
  const [txError, setTxError] = useState<string | null>(null);

  const fetchRevenueSummary = useCallback(async (range: TimeRange, silent = false) => {
    if (!silent) setIsLoadingSummary(true);
    setSummaryError(null);
    try {
      const token = localStorage.getItem('jcap_token');
      const response = await fetch(
        resolveApiUrl(`/api/admin/credits/packages/revenue-summary?range=${range}`),
        {
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );

      if (response.ok) {
        const resData = await response.json();
        if (resData.success && resData.data) {
          setRevenueSummary(resData.data);
        }
      } else if (!silent) {
        setSummaryError('Không thể tải dữ liệu thống kê doanh thu');
      }
    } catch (err: any) {
      if (!silent) setSummaryError(err.message || 'Lỗi kết nối máy chủ');
    } finally {
      if (!silent) setIsLoadingSummary(false);
    }
  }, []);

  const fetchRecentTransactions = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingTx(true);
    setTxError(null);
    try {
      const token = localStorage.getItem('jcap_token');
      const response = await fetch(
        resolveApiUrl('/api/admin/credits/packages/recent-transactions?limit=20'),
        {
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );

      if (response.ok) {
        const resData = await response.json();
        if (resData.success && Array.isArray(resData.data)) {
          const paidOnly = resData.data.filter(
            (tx: AdminRecentTransaction) => tx.status?.toLowerCase() === 'paid'
          );
          setRecentTransactions(paidOnly);
        }
      } else if (!silent) {
        setTxError('Không thể tải dữ liệu giao dịch');
      }
    } catch (err: any) {
      if (!silent) setTxError(err.message || 'Lỗi kết nối máy chủ');
    } finally {
      if (!silent) setIsLoadingTx(false);
    }
  }, []);

  useEffect(() => {
    void fetchRevenueSummary(timeRange, false);
  }, [timeRange, fetchRevenueSummary]);

  useEffect(() => {
    void fetchRecentTransactions(false);

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchRecentTransactions(true);
        void fetchRevenueSummary(timeRange, true);
      }
    };

    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchRecentTransactions(true);
        void fetchRevenueSummary(timeRange, true);
      }
    }, 10000);

    return () => {
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      clearInterval(interval);
    };
  }, [fetchRecentTransactions, fetchRevenueSummary, timeRange]);

  const currentDataset = useMemo<RevenueDataPoint[]>(
    () => revenueSummary?.timeSeries ?? [],
    [revenueSummary]
  );

  const topPackages = useMemo<TopPackageItem[]>(
    () => revenueSummary?.topPackages ?? [],
    [revenueSummary]
  );

  const totals = useMemo(() => {
    let subRev = 0;
    let credRev = 0;
    let subCnt = 0;
    let credCnt = 0;

    currentDataset.forEach((dp) => {
      subRev += dp.subscriptionRevenue;
      credRev += dp.creditRevenue;
      subCnt += dp.subscriptionCount;
      credCnt += dp.creditCount;
    });

    const totalRev = subRev + credRev;
    const totalTransactions = subCnt + credCnt;
    const subPct = totalRev > 0 ? Math.round((subRev / totalRev) * 1000) / 10 : 0;
    const credPct = totalRev > 0 ? Math.round((100 - subPct) * 10) / 10 : 0;
    const aov = totalTransactions > 0 ? Math.round(totalRev / totalTransactions) : 0;

    return {
      subRev,
      credRev,
      totalRev,
      subCnt,
      credCnt,
      totalTransactions,
      subPct,
      credPct,
      aov,
    };
  }, [currentDataset]);

  const maxBarValue = useMemo(() => {
    let max = 0;
    currentDataset.forEach((dp) => {
      const m = Math.max(dp.subscriptionRevenue, dp.creditRevenue);
      if (m > max) max = m;
    });
    return max > 0 ? max : 1;
  }, [currentDataset]);

  // Donut Chart geometry: r = 74 => C = 2 * PI * 74 = 464.96
  const CIRCLE_CIRCUMFERENCE = 464.96;
  const subDash = (totals.subPct / 100) * CIRCLE_CIRCUMFERENCE;
  const credDash = (totals.credPct / 100) * CIRCLE_CIRCUMFERENCE;

  const handleExportCSV = useCallback(() => {
    if (onExportReport) {
      onExportReport();
      return;
    }
    const headers = [
      'Mốc Thời Gian',
      'Doanh Thu Gói Tháng (VND)',
      'Lượt Mua Gói Tháng',
      'Doanh Thu Credit Lẻ (VND)',
      'Lượt Nạp Credit',
      'Tổng Doanh Thu (VND)',
    ];
    const rows = currentDataset.map((d) => [
      `"${d.fullLabel}"`,
      d.subscriptionRevenue,
      d.subscriptionCount,
      d.creditRevenue,
      d.creditCount,
      d.subscriptionRevenue + d.creditRevenue,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Bao_Cao_Doanh_Thu_JCAP_${timeRange}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [currentDataset, onExportReport, timeRange]);

  useEffect(() => {
    const handleCustomExport = () => handleExportCSV();
    window.addEventListener('jcap_export_revenue_csv', handleCustomExport);
    return () => window.removeEventListener('jcap_export_revenue_csv', handleCustomExport);
  }, [handleExportCSV]);

  const totalTopRev = useMemo(
    () => topPackages.reduce((acc, p) => acc + p.revenue, 0),
    [topPackages]
  );

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Compact Filter Bar (No redundant title banner) */}
      <div className="bg-white px-5 py-3.5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Dữ liệu thực tế
          </span>
          <span className="text-xs text-slate-500 hidden sm:inline">
            Đồng bộ tự động từ giao dịch PayOS &amp; gói dịch vụ
          </span>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/80 text-xs font-semibold">
          {TIME_RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTimeRange(item.id)}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                timeRange === item.id
                  ? 'bg-white text-indigo-600 font-bold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Tổng Doanh Thu */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Tổng Doanh Thu
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tracking-tight tabular-nums">
            {formatVnd(totals.totalRev)}
          </div>
          <div className="flex items-center gap-1.5 mt-2.5 text-xs">
            {revenueSummary?.growthPercent !== null && revenueSummary?.growthPercent !== undefined ? (
              <>
                <span
                  className={`inline-flex items-center font-bold px-2 py-0.5 rounded-md ${
                    revenueSummary.growthPercent >= 0
                      ? 'text-emerald-700 bg-emerald-50'
                      : 'text-rose-700 bg-rose-50'
                  }`}
                >
                  {revenueSummary.growthPercent >= 0 ? '+' : ''}
                  {revenueSummary.growthPercent}%
                </span>
                <span className="text-slate-400">so với kỳ trước</span>
              </>
            ) : (
              <span className="text-slate-400">
                {isLoadingSummary ? 'Đang tính toán...' : 'Chưa có dữ liệu kỳ trước'}
              </span>
            )}
          </div>
        </div>

        {/* KPI 2: Gói Hội Viên Tháng */}
        <div className="bg-white p-5 rounded-2xl border border-blue-200/70 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-blue-600">
              Gói Hội Viên Tháng
            </span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"
                />
              </svg>
            </div>
          </div>
          <div className="text-2xl font-extrabold text-blue-600 tracking-tight tabular-nums">
            {formatVnd(totals.subRev)}
          </div>
          <div className="flex items-center justify-between mt-2.5 text-xs text-slate-500">
            <span>
              Chiếm <strong className="text-blue-700">{totals.subPct}%</strong>
            </span>
            <span className="font-medium">{totals.subCnt} lượt đăng ký</span>
          </div>
        </div>

        {/* KPI 3: Gói Nạp Credit */}
        <div className="bg-white p-5 rounded-2xl border border-amber-200/70 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-700">
              Gói Nạp Credit Lẻ
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
                />
              </svg>
            </div>
          </div>
          <div className="text-2xl font-extrabold text-amber-600 tracking-tight tabular-nums">
            {formatVnd(totals.credRev)}
          </div>
          <div className="flex items-center justify-between mt-2.5 text-xs text-slate-500">
            <span>
              Chiếm <strong className="text-amber-700">{totals.credPct}%</strong>
            </span>
            <span className="font-medium">{totals.credCnt} lượt nạp</span>
          </div>
        </div>

        {/* KPI 4: Giao Dịch & AOV */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Giao Dịch &amp; Giá Trị TB
            </span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                />
              </svg>
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tracking-tight tabular-nums">
            {totals.totalTransactions}{' '}
            <span className="text-xs font-semibold text-slate-400">giao dịch</span>
          </div>
          <div className="flex items-center justify-between mt-2.5 text-xs text-slate-500">
            <span>
              AOV: <strong className="text-slate-800">{formatVnd(totals.aov)}</strong>
            </span>
            <span className="text-emerald-600 font-semibold">
              {revenueSummary ? `${revenueSummary.successRatePercent}%` : '—'} Thành công
            </span>
          </div>
        </div>
      </div>

      {/* Charts Row (7 + 5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Bar Chart */}
        <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Doanh Thu Theo{' '}
                  {timeRange === 'day'
                    ? 'Từng Ngày'
                    : timeRange === 'week'
                    ? 'Từng Tuần'
                    : timeRange === 'month'
                    ? 'Từng Tháng'
                    : 'Từng Năm'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  So sánh trực tiếp doanh thu Gói Hội Viên và Gói Nạp Credit theo mốc thời gian
                </p>
              </div>

              <div className="flex items-center gap-4 text-xs font-semibold shrink-0 whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#0878EE] inline-block" />
                  Gói Tháng
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#F59E0B] inline-block" />
                  Nạp Credit
                </span>
              </div>
            </div>

            {/* Chart Area with dedicated Y-Axis column (prevents label overlap) */}
            <div className="flex items-stretch h-64">
              {/* Y-Axis Labels */}
              <div className="w-16 pr-2.5 flex flex-col justify-between text-right text-[11px] font-medium text-slate-400 pb-6 select-none shrink-0 tabular-nums">
                <span>{formatAxisVnd(maxBarValue)}</span>
                <span>{formatAxisVnd(Math.round(maxBarValue * 0.66))}</span>
                <span>{formatAxisVnd(Math.round(maxBarValue * 0.33))}</span>
                <span>0 ₫</span>
              </div>

              {/* Bars + Gridlines */}
              <div className="flex-1 flex flex-col">
                <div className="flex-1 relative flex items-end gap-2 border-b border-l border-slate-200 px-2">
                  {/* Horizontal Gridlines */}
                  <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                    <div className="border-t border-dashed border-slate-100 w-full" />
                    <div className="border-t border-dashed border-slate-100 w-full" />
                    <div className="border-t border-dashed border-slate-100 w-full" />
                    <div />
                  </div>

                  {currentDataset.map((dp) => {
                    const totalItem = dp.subscriptionRevenue + dp.creditRevenue;
                    const subHeightPercent =
                      dp.subscriptionRevenue > 0
                        ? Math.max(4, Math.round((dp.subscriptionRevenue / maxBarValue) * 100))
                        : 0;
                    const credHeightPercent =
                      dp.creditRevenue > 0
                        ? Math.max(4, Math.round((dp.creditRevenue / maxBarValue) * 100))
                        : 0;
                    const isHovered = hoveredPoint?.key === dp.key;

                    return (
                      <div
                        key={dp.key}
                        onMouseEnter={() => setHoveredPoint(dp)}
                        onMouseLeave={() => setHoveredPoint(null)}
                        className="flex-1 flex flex-col items-center h-full justify-end relative z-10 cursor-pointer"
                      >
                        {isHovered && (
                          <div className="absolute bottom-full mb-2 z-30 bg-slate-900 text-white p-3 rounded-xl shadow-xl text-xs whitespace-nowrap pointer-events-none -translate-x-1/2 left-1/2 min-w-[200px] border border-slate-700">
                            <div className="font-bold text-slate-100 border-b border-slate-700 pb-1.5 mb-1.5">
                              {dp.fullLabel}
                            </div>
                            <div className="space-y-1 text-[11px]">
                              <div className="flex items-center justify-between gap-4 text-blue-300">
                                <span>Gói Tháng:</span>
                                <span className="font-bold tabular-nums">
                                  {formatVnd(dp.subscriptionRevenue)} ({dp.subscriptionCount})
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4 text-amber-300">
                                <span>Nạp Credit:</span>
                                <span className="font-bold tabular-nums">
                                  {formatVnd(dp.creditRevenue)} ({dp.creditCount})
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4 text-emerald-400 font-bold pt-1 border-t border-slate-800">
                                <span>Tổng cộng:</span>
                                <span className="tabular-nums">{formatVnd(totalItem)}</span>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="w-full flex items-end justify-center gap-1 h-full">
                          <div
                            style={{ height: `${subHeightPercent}%` }}
                            className={`w-full max-w-[18px] rounded-t-md transition-all duration-200 ${
                              isHovered ? 'bg-blue-600 ring-2 ring-blue-300' : 'bg-[#0878EE]'
                            }`}
                          />
                          <div
                            style={{ height: `${credHeightPercent}%` }}
                            className={`w-full max-w-[18px] rounded-t-md transition-all duration-200 ${
                              isHovered ? 'bg-amber-600 ring-2 ring-amber-300' : 'bg-[#F59E0B]'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* X-Axis Labels */}
                <div className="h-6 flex items-center justify-between px-2 text-[11px] font-medium text-slate-500">
                  {currentDataset.map((dp) => (
                    <div
                      key={dp.key}
                      className="flex-1 text-center truncate px-0.5"
                      title={dp.fullLabel}
                    >
                      {dp.label}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Di chuột vào từng cột để xem chi tiết</span>
            <span className="font-bold text-slate-800 tabular-nums">
              Tổng kỳ: {formatVnd(totals.totalRev)}
            </span>
          </div>
        </div>

        {/* Donut Chart */}
        <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Cơ Cấu Tỷ Trọng Doanh Thu</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tỷ lệ đóng góp giữa Gói Hội Viên Tháng và Gói Nạp Credit
            </p>

            {/* SVG Donut Chart with spacious inner hole */}
            <div className="relative flex items-center justify-center my-5">
              <svg className="w-52 h-52 -rotate-90 transform" viewBox="0 0 200 200">
                <circle
                  cx="100"
                  cy="100"
                  r="74"
                  fill="transparent"
                  stroke="#F1F5F9"
                  strokeWidth="20"
                />
                <circle
                  cx="100"
                  cy="100"
                  r="74"
                  fill="transparent"
                  stroke="#0878EE"
                  strokeWidth="20"
                  strokeDasharray={`${subDash} ${CIRCLE_CIRCUMFERENCE}`}
                  strokeDashoffset="0"
                  className="transition-all duration-700 ease-out"
                />
                <circle
                  cx="100"
                  cy="100"
                  r="74"
                  fill="transparent"
                  stroke="#F59E0B"
                  strokeWidth="20"
                  strokeDasharray={`${credDash} ${CIRCLE_CIRCUMFERENCE}`}
                  strokeDashoffset={`-${subDash}`}
                  className="transition-all duration-700 ease-out"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-8 text-center">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Tổng doanh thu
                </span>
                <span className="text-base font-extrabold text-slate-900 mt-0.5 tabular-nums leading-tight">
                  {formatVnd(totals.totalRev)}
                </span>
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full mt-1">
                  100%
                </span>
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="p-3 rounded-xl bg-blue-50/50 border border-blue-100 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-3 h-3 rounded-full bg-[#0878EE] shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Gói Hội Viên Tháng</div>
                    <div className="text-[11px] text-slate-500">{totals.subCnt} lượt đăng ký</div>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-xs font-bold text-[#0878EE]">{formatVnd(totals.subRev)}</div>
                  <div className="text-[11px] font-semibold text-blue-600">{totals.subPct}%</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-100 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-3 h-3 rounded-full bg-[#F59E0B] shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Gói Nạp Credit (Một lần)</div>
                    <div className="text-[11px] text-slate-500">{totals.credCnt} lượt nạp</div>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-xs font-bold text-amber-600">{formatVnd(totals.credRev)}</div>
                  <div className="text-[11px] font-semibold text-amber-700">{totals.credPct}%</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Top Packages Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Xếp Hạng Gói Bán Chạy &amp; Đóng Góp Doanh Thu
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Hiệu suất tiêu thụ và tỷ trọng dòng tiền của từng gói dịch vụ
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-3 py-1 rounded-lg">
            {topPackages.length} gói có giao dịch
          </span>
        </div>

        <div className="overflow-x-auto">
          {summaryError ? (
            <div className="p-8 text-center text-xs text-red-500">{summaryError}</div>
          ) : topPackages.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              {isLoadingSummary
                ? 'Đang tổng hợp xếp hạng gói...'
                : 'Chưa có dữ liệu giao dịch thành công trong kỳ này.'}
            </div>
          ) : (
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50/80 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200 tracking-wider">
                <tr>
                  <th className="py-3 px-6">Tên Gói Dịch Vụ</th>
                  <th className="py-3 px-4">Phân Loại</th>
                  <th className="py-3 px-4">Đơn Giá TB</th>
                  <th className="py-3 px-4 text-center">Lượt Mua</th>
                  <th className="py-3 px-4 text-right">Tổng Doanh Thu</th>
                  <th className="py-3 px-6 w-48">Tỷ Trọng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {topPackages.map((pkg) => {
                  const percent =
                    totalTopRev > 0 ? Math.round((pkg.revenue / totalTopRev) * 100) : 0;

                  return (
                    <tr key={pkg.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{pkg.name}</span>
                          {pkg.badge && (
                            <span
                              className={`text-[10px] text-white px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${pkg.badgeColor}`}
                            >
                              {pkg.badge}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        {pkg.type === 'subscription' ? (
                          <span className="inline-flex items-center text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md font-semibold text-[11px]">
                            Gói Tháng
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md font-semibold text-[11px]">
                            Credit Lẻ
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-800 font-semibold tabular-nums">
                        {formatVnd(pkg.price)}
                      </td>
                      <td className="py-3.5 px-4 text-center font-bold text-slate-800 tabular-nums">
                        {pkg.orders}
                      </td>
                      <td className="py-3.5 px-4 text-right font-extrabold text-slate-900 tabular-nums">
                        {formatVnd(pkg.revenue)}
                      </td>
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-2.5">
                          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                            <div
                              style={{ width: `${percent}%` }}
                              className={`h-full rounded-full ${
                                pkg.type === 'subscription' ? 'bg-[#0878EE]' : 'bg-[#F59E0B]'
                              }`}
                            />
                          </div>
                          <span className="text-[11px] font-bold text-slate-700 shrink-0 min-w-[32px] text-right tabular-nums">
                            {percent}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Live Transactions Stream */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">Giao Dịch Thanh Toán Gần Nhất</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Các khoản thanh toán thành công qua VietQR PayOS
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchRecentTransactions(false)}
              disabled={isLoadingTx}
              className="inline-flex items-center gap-1.5 text-xs text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer disabled:opacity-60"
            >
              <svg
                className={`w-3.5 h-3.5 ${isLoadingTx ? 'animate-spin' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              <span>Làm mới</span>
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              PayOS Live
            </span>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {isLoadingTx ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Đang đồng bộ giao dịch từ database...
            </div>
          ) : txError ? (
            <div className="p-8 text-center text-xs text-red-500">
              {txError} —{' '}
              <button
                type="button"
                onClick={() => void fetchRecentTransactions(false)}
                className="underline font-bold ml-1 cursor-pointer"
              >
                Thử lại
              </button>
            </div>
          ) : recentTransactions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Chưa có giao dịch thanh toán thành công nào được ghi nhận.
            </div>
          ) : (
            recentTransactions.map((tx) => (
              <div
                key={tx.id}
                className="px-6 py-3.5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                      tx.type === 'subscription'
                        ? 'bg-blue-50 text-blue-600'
                        : 'bg-amber-50 text-amber-600'
                    }`}
                  >
                    {tx.type === 'subscription' ? 'SUB' : 'CR'}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">{tx.user}</span>
                      <span className="text-[11px] text-slate-400">({tx.email})</span>
                      <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                        {tx.id}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      <strong className="text-slate-700">{tx.packageName}</strong> • {tx.method}
                    </div>
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1 shrink-0">
                  <span className="font-extrabold text-slate-900 text-sm tabular-nums">
                    {formatVnd(tx.amount)}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">
                      {formatDateTime(tx.createdAt)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Thành công
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
