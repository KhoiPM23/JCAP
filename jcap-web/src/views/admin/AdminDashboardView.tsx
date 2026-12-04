import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { adminExploreService } from '../../services/adminExploreService';
import { adminLearningService } from '../../services/adminLearningService';
import { adminShadowingService } from '../../services/adminShadowingService';
import { adminUserService, type AdminUserItem } from '../../services/adminUserService';
import { creditService } from '../../services/creditService';
import { feedbackService, STATUS_META, type FeedbackTicket } from '../../services/feedbackService';
import { scenarioService } from '../../services/scenarioService';
import type { ScenarioListItem } from '../../types/scenarioDetails';
import { resolveApiUrl } from '../../utils/apiBase';

interface RevenuePoint {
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
}

interface RevenueSummaryData {
  growthPercent: number | null;
  successRatePercent: number;
  timeSeries: RevenuePoint[];
  topPackages: TopPackageItem[];
}

interface RecentTransactionItem {
  id: string;
  user: string;
  email: string;
  packageName: string;
  type: 'subscription' | 'credit';
  amount: number;
  credits: number;
  status: string;
  createdAt: string;
}

interface DashboardState {
  // Users
  totalUsers: number;
  learnerCount: number;
  activeUsers: number;
  bannedUsers: number;
  recentUsers: AdminUserItem[];
  // Revenue & Transactions
  revenueSummary: RevenueSummaryData | null;
  recentTransactions: RecentTransactionItem[];
  // Feedback
  openTicketsCount: number;
  unreadTicketsCount: number;
  pendingTickets: FeedbackTicket[];
  // AI Status
  aiReady: boolean;
  aiModelName: string;
  aiMode: string;
  // Content Inventory
  scenarioTotal: number;
  scenarioActive: number;
  recentScenarios: ScenarioListItem[];
  shadowingCount: number;
  topicCount: number;
  vocabCount: number;
  grammarCount: number;
  exploreOpenPrefectures: number;
  exploreTotalPrefectures: number;
  exploreChapterCount: number;
  packageActiveCount: number;
  packageTotalCount: number;
}

const INITIAL_STATE: DashboardState = {
  totalUsers: 0,
  learnerCount: 0,
  activeUsers: 0,
  bannedUsers: 0,
  recentUsers: [],
  revenueSummary: null,
  recentTransactions: [],
  openTicketsCount: 0,
  unreadTicketsCount: 0,
  pendingTickets: [],
  aiReady: false,
  aiModelName: 'Đang kiểm tra...',
  aiMode: '',
  scenarioTotal: 0,
  scenarioActive: 0,
  recentScenarios: [],
  shadowingCount: 0,
  topicCount: 0,
  vocabCount: 0,
  grammarCount: 0,
  exploreOpenPrefectures: 0,
  exploreTotalPrefectures: 47,
  exploreChapterCount: 0,
  packageActiveCount: 0,
  packageTotalCount: 0,
};

function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(amount)) + ' ₫';
}

function formatCompactVnd(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return String(amount);
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Vừa xong';
  if (mins < 60) return `${mins} phút trước`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ngày trước`;
  return new Date(iso).toLocaleDateString('vi-VN');
}

export const AdminDashboardView: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardState>(INITIAL_STATE);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [queueTab, setQueueTab] = useState<'tickets' | 'transactions'>('tickets');
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);

  const fetchDashboardData = useCallback(async (silent = false) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    const token = localStorage.getItem('jcap_token');
    const authHeaders: HeadersInit = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    try {
      const [
        usersRes,
        scenariosRes,
        shadowingRes,
        packagesRes,
        aiStatusRes,
        ticketsRes,
        exploreRes,
        topicsRes,
        vocabRes,
        grammarRes,
        revenueRes,
        txRes,
      ] = await Promise.all([
        adminUserService.searchAndFilterUsers({ page: 1, pageSize: 5 }).catch(() => null),
        scenarioService.getAdminScenarios().catch(() => null),
        adminShadowingService.getCatalog().catch(() => null),
        creditService.getPackages().catch(() => null),
        scenarioService.getAiStatus().catch(() => null),
        feedbackService.getAllTicketsForAdmin().catch(() => null),
        adminExploreService.getOverview().catch(() => null),
        adminLearningService.topics({ page: '1', pageSize: '1' }).catch(() => null),
        adminLearningService.contents('vocabularies', { page: '1', pageSize: '1' }).catch(() => null),
        adminLearningService.contents('grammars', { page: '1', pageSize: '1' }).catch(() => null),
        fetch(resolveApiUrl('/api/admin/credits/packages/revenue-summary?range=week'), {
          headers: authHeaders,
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch(resolveApiUrl('/api/admin/credits/packages/recent-transactions?limit=6'), {
          headers: authHeaders,
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      const next: DashboardState = { ...INITIAL_STATE };

      if (usersRes?.success && usersRes.data) {
        next.totalUsers = usersRes.data.totalCount;
        next.learnerCount = usersRes.data.learnerCount;
        next.activeUsers = usersRes.data.activeCount;
        next.bannedUsers = usersRes.data.bannedCount;
        next.recentUsers = usersRes.data.items || [];
      }

      if (scenariosRes?.success && scenariosRes.data) {
        next.scenarioTotal = scenariosRes.data.length;
        next.scenarioActive = scenariosRes.data.filter((s) => s.isActive).length;
        next.recentScenarios = scenariosRes.data.slice(0, 6);
      }

      if (shadowingRes?.success && Array.isArray(shadowingRes.data)) {
        next.shadowingCount = shadowingRes.data.length;
      }

      if (packagesRes?.success && Array.isArray(packagesRes.data)) {
        next.packageTotalCount = packagesRes.data.length;
        next.packageActiveCount = packagesRes.data.filter((p) => p.isActive).length;
      }

      if (aiStatusRes?.success && aiStatusRes.data) {
        next.aiReady = aiStatusRes.data.isReady;
        next.aiModelName = aiStatusRes.data.displayName || aiStatusRes.data.modelId || 'Gemini AI';
        next.aiMode = aiStatusRes.data.mode || '';
      } else {
        next.aiReady = false;
        next.aiModelName = 'Không kết nối được';
      }

      if (ticketsRes?.success && Array.isArray(ticketsRes.data)) {
        const openTickets = ticketsRes.data.filter((t) => t.status !== 'CLOSED');
        next.openTicketsCount = openTickets.length;
        next.unreadTicketsCount = openTickets.filter((t) => !t.adminSeenAt).length;
        next.pendingTickets = openTickets.slice(0, 5);
      }

      if (exploreRes?.success && exploreRes.data) {
        const prefs = exploreRes.data.prefectures || [];
        next.exploreTotalPrefectures = prefs.length || 47;
        next.exploreOpenPrefectures = prefs.filter((p) => p.isOpen).length;
        next.exploreChapterCount = (exploreRes.data.chapters || []).length;
      }

      if (topicsRes) next.topicCount = topicsRes.total;
      if (vocabRes) next.vocabCount = vocabRes.total;
      if (grammarRes) next.grammarCount = grammarRes.total;

      if (revenueRes?.success && revenueRes.data) {
        next.revenueSummary = revenueRes.data;
      }

      if (txRes?.success && Array.isArray(txRes.data)) {
        next.recentTransactions = txRes.data.slice(0, 5);
      }

      setData(next);
    } catch (err) {
      console.error('Lỗi khi tải dữ liệu dashboard:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchDashboardData(false);
  }, [fetchDashboardData]);

  const weeklyRevenueTotal = useMemo(() => {
    if (!data.revenueSummary?.timeSeries) return 0;
    return data.revenueSummary.timeSeries.reduce(
      (sum, pt) => sum + pt.subscriptionRevenue + pt.creditRevenue,
      0
    );
  }, [data.revenueSummary]);

  const weeklyOrdersTotal = useMemo(() => {
    if (!data.revenueSummary?.timeSeries) return 0;
    return data.revenueSummary.timeSeries.reduce(
      (sum, pt) => sum + pt.subscriptionCount + pt.creditCount,
      0
    );
  }, [data.revenueSummary]);

  const maxChartValue = useMemo(() => {
    if (!data.revenueSummary?.timeSeries?.length) return 1;
    const max = Math.max(
      ...data.revenueSummary.timeSeries.map((pt) => pt.subscriptionRevenue + pt.creditRevenue)
    );
    return max > 0 ? max : 1;
  }, [data.revenueSummary]);

  const topPackage = data.revenueSummary?.topPackages?.[0] || null;
  const explorePercent = data.exploreTotalPrefectures
    ? Math.round((data.exploreOpenPrefectures / data.exploreTotalPrefectures) * 100)
    : 0;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-10">
      {/* Compact Executive Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold border border-indigo-100">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
              JCAP Admin Portal
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Xin chào, {user?.fullName || 'Quản trị viên'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Tổng quan vận hành học viên, doanh thu PayOS, hỗ trợ người dùng và kho học liệu JCAP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchDashboardData(true)}
            disabled={isRefreshing}
            className="px-3.5 py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-60"
          >
            <svg
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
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
            Làm mới
          </button>

          <button
            type="button"
            onClick={() => navigate('/admin/scenarios/new')}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Tạo kịch bản mới
          </button>

          <button
            type="button"
            onClick={() => navigate('/admin/settings')}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
              />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Cài đặt hệ thống
          </button>
        </div>
      </div>

      {/* Primary KPI Cards (4 columns) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Học viên */}
        <Link
          to="/admin/users"
          className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-blue-400 hover:shadow-md transition-all group"
        >
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Tổng Học viên
              </span>
              <div className="text-2xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
                {isLoading ? '—' : data.learnerCount.toLocaleString('vi-VN')}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                />
              </svg>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Hoạt động: <strong className="text-emerald-600">{data.activeUsers}</strong>
              {data.bannedUsers > 0 && (
                <>
                  {' '}
                  • Khóa: <strong className="text-rose-600">{data.bannedUsers}</strong>
                </>
              )}
            </span>
            <span className="text-blue-600 font-semibold group-hover:underline">Chi tiết →</span>
          </div>
        </Link>

        {/* KPI 2: Doanh thu 7 ngày */}
        <Link
          to="/admin/credits/packages"
          className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-emerald-400 hover:shadow-md transition-all group"
        >
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Doanh thu 7 ngày
              </span>
              <div className="text-2xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
                {isLoading ? '—' : formatVnd(weeklyRevenueTotal)}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:scale-105 transition-transform">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5">
              {data.revenueSummary?.growthPercent !== null &&
              data.revenueSummary?.growthPercent !== undefined ? (
                <span
                  className={`px-1.5 py-0.5 rounded font-semibold ${
                    data.revenueSummary.growthPercent >= 0
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {data.revenueSummary.growthPercent >= 0 ? '+' : ''}
                  {data.revenueSummary.growthPercent.toFixed(1)}%
                </span>
              ) : (
                <span className="text-slate-500">{weeklyOrdersTotal} đơn</span>
              )}
              <span className="text-slate-400">
                • Thành công {data.revenueSummary?.successRatePercent ?? 0}%
              </span>
            </div>
            <span className="text-emerald-600 font-semibold group-hover:underline">Báo cáo →</span>
          </div>
        </Link>

        {/* KPI 3: Hỗ trợ & Góp ý */}
        <Link
          to="/admin/feedback"
          className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-amber-400 hover:shadow-md transition-all group"
        >
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Ticket Cần Xử Lý
              </span>
              <div className="flex items-baseline gap-2 mt-1.5">
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {isLoading ? '—' : data.openTicketsCount}
                </span>
                {data.unreadTicketsCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                    {data.unreadTicketsCount} chưa đọc
                  </span>
                )}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center group-hover:scale-105 transition-transform">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z"
                />
              </svg>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              {data.openTicketsCount === 0 ? 'Không có ticket tồn đọng' : 'Đang chờ phản hồi'}
            </span>
            <span className="text-amber-600 font-semibold group-hover:underline">Xử lý →</span>
          </div>
        </Link>

        {/* KPI 4: AI Roleplay Service */}
        <Link
          to="/admin/settings"
          className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-indigo-400 hover:shadow-md transition-all group"
        >
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Dịch vụ AI Roleplay
              </span>
              <div className="mt-1.5 flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    isLoading
                      ? 'bg-slate-300'
                      : data.aiReady
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-rose-500'
                  }`}
                />
                <span
                  className={`text-lg font-extrabold ${
                    isLoading ? 'text-slate-400' : data.aiReady ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {isLoading ? 'Đang kiểm tra' : data.aiReady ? 'Sẵn sàng' : 'Gián đoạn'}
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center group-hover:scale-105 transition-transform">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                />
              </svg>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 truncate max-w-[170px]" title={data.aiModelName}>
              {data.aiModelName}
            </span>
            <span className="text-indigo-600 font-semibold group-hover:underline">Cấu hình →</span>
          </div>
        </Link>
      </div>

      {/* Main Analytics & Action Queue (7 + 5 columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: 7-Day Revenue Chart */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Biểu đồ Doanh thu 7 ngày</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Phân bổ doanh thu gói Hội viên &amp; Gói nạp Credit qua PayOS
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 inline-block" />
                Hội viên
              </span>
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block" />
                Credit lẻ
              </span>
            </div>
          </div>

          {isLoading ? (
            <div className="h-52 flex items-center justify-center text-sm text-slate-400">
              Đang tải biểu đồ doanh thu...
            </div>
          ) : !data.revenueSummary?.timeSeries?.length ? (
            <div className="h-52 flex flex-col items-center justify-center text-sm text-slate-400 bg-slate-50/60 rounded-xl border border-dashed border-slate-200">
              <span>Chưa có dữ liệu doanh thu trong tuần này.</span>
              <Link to="/admin/credits/packages" className="text-xs text-indigo-600 font-semibold mt-1 hover:underline">
                Xem báo cáo chi tiết →
              </Link>
            </div>
          ) : (
            <div className="relative h-52 flex items-end gap-2 sm:gap-3 pt-6 pb-1 px-1">
              {data.revenueSummary.timeSeries.map((pt, idx) => {
                const total = pt.subscriptionRevenue + pt.creditRevenue;
                const heightPct = Math.max((total / maxChartValue) * 100, total > 0 ? 6 : 2);
                const subPct = total > 0 ? (pt.subscriptionRevenue / total) * 100 : 0;
                const creditPct = total > 0 ? (pt.creditRevenue / total) * 100 : 0;
                const isHovered = hoveredBarIdx === idx;

                return (
                  <div
                    key={pt.key}
                    onMouseEnter={() => setHoveredBarIdx(idx)}
                    onMouseLeave={() => setHoveredBarIdx(null)}
                    className="flex-1 flex flex-col items-center h-full justify-end group relative cursor-pointer"
                  >
                    {isHovered && (
                      <div className="absolute -top-2 -translate-y-full z-20 bg-slate-900 text-white text-[11px] rounded-lg px-2.5 py-1.5 shadow-lg whitespace-nowrap pointer-events-none">
                        <div className="font-semibold text-slate-200">{pt.fullLabel || pt.label}</div>
                        <div className="text-indigo-300">Hội viên: {formatVnd(pt.subscriptionRevenue)}</div>
                        <div className="text-amber-300">Credit: {formatVnd(pt.creditRevenue)}</div>
                      </div>
                    )}

                    <span className="text-[10px] font-semibold text-slate-400 mb-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {total > 0 ? formatCompactVnd(total) : '0'}
                    </span>

                    <div
                      className="w-full max-w-[38px] rounded-t-lg overflow-hidden flex flex-col justify-end bg-slate-100 transition-all duration-200 group-hover:brightness-95"
                      style={{ height: `${heightPct}%` }}
                    >
                      {pt.creditRevenue > 0 && (
                        <div
                          className="w-full bg-amber-400"
                          style={{ height: `${creditPct}%` }}
                        />
                      )}
                      {pt.subscriptionRevenue > 0 && (
                        <div
                          className="w-full bg-indigo-600"
                          style={{ height: `${subPct}%` }}
                        />
                      )}
                    </div>

                    <span className="text-[11px] font-medium text-slate-500 mt-2 truncate max-w-full">
                      {pt.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-slate-500">
              Gói bán chạy nhất:{' '}
              <strong className="text-slate-800">
                {topPackage ? `${topPackage.name} (${topPackage.orders} đơn)` : 'Chưa có'}
              </strong>
            </div>
            <Link
              to="/admin/credits/packages"
              className="text-indigo-600 font-semibold hover:underline"
            >
              Xem báo cáo đầy đủ →
            </Link>
          </div>
        </div>

        {/* Right: Tabbed Action Queue (Tickets / Transactions) */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="inline-flex bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setQueueTab('tickets')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  queueTab === 'tickets'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Ticket chờ xử lý ({data.openTicketsCount})
              </button>
              <button
                type="button"
                onClick={() => setQueueTab('transactions')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  queueTab === 'transactions'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Giao dịch mới
              </button>
            </div>
            <Link
              to={queueTab === 'tickets' ? '/admin/feedback' : '/admin/credits/packages'}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Tất cả →
            </Link>
          </div>

          {queueTab === 'tickets' ? (
            <div className="flex-1 flex flex-col gap-2.5">
              {isLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">Đang tải ticket...</div>
              ) : data.pendingTickets.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-slate-400">
                  <svg className="w-8 h-8 text-emerald-400 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-xs font-medium text-slate-600">Tất cả góp ý đã được xử lý!</p>
                </div>
              ) : (
                data.pendingTickets.map((ticket) => {
                  const meta = STATUS_META[ticket.status];
                  const isUnread = !ticket.adminSeenAt;
                  return (
                    <Link
                      key={ticket.id}
                      to="/admin/feedback"
                      className="p-3 rounded-xl border border-slate-100 hover:border-indigo-200 hover:bg-indigo-50/30 transition-all flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {isUnread && (
                            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" title="Chưa đọc" />
                          )}
                          <span className="text-xs font-bold text-slate-800 truncate">
                            {ticket.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
                          <span className="font-mono">{ticket.anonymousCode}</span>
                          <span>•</span>
                          <span>{formatRelativeTime(ticket.createdAt)}</span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${meta.badgeBg} ${meta.badgeText} ${meta.badgeBorder}`}
                      >
                        {meta.label}
                      </span>
                    </Link>
                  );
                })
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col gap-2.5">
              {isLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">Đang tải giao dịch...</div>
              ) : data.recentTransactions.length === 0 ? (
                <div className="flex-1 flex items-center justify-center py-10 text-xs text-slate-400">
                  Chưa có giao dịch nào gần đây.
                </div>
              ) : (
                data.recentTransactions.map((tx) => {
                  const isPaid = tx.status?.toLowerCase() === 'paid';
                  return (
                    <div
                      key={tx.id}
                      className="p-3 rounded-xl border border-slate-100 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 truncate">{tx.user}</div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {tx.packageName} • {formatRelativeTime(tx.createdAt)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold text-slate-900 tabular-nums">
                          {formatVnd(tx.amount)}
                        </div>
                        <span
                          className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            isPaid
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isPaid ? 'Đã thanh toán' : tx.status}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Content & Curriculum Inventory Strip */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
            Kho Nội Dung &amp; Giáo Trình Nền Tảng
          </h2>
          <span className="text-xs text-slate-400">Nhấn vào từng mục để quản lý</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {/* Kịch bản Kaiwa */}
          <Link
            to="/admin/scenarios"
            className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-blue-50/50 hover:border-blue-200 transition-all group"
          >
            <div className="text-xs font-semibold text-slate-500">Kịch bản Kaiwa</div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-xl font-extrabold text-slate-900 tabular-nums">
                {isLoading ? '—' : data.scenarioTotal}
              </span>
              <span className="text-xs text-emerald-600 font-medium">
                ({data.scenarioActive} hoạt động)
              </span>
            </div>
            <div className="text-[11px] text-blue-600 font-semibold mt-2 group-hover:underline">
              Quản lý kịch bản →
            </div>
          </Link>

          {/* Shadowing */}
          <Link
            to="/admin/shadowing"
            className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-purple-50/50 hover:border-purple-200 transition-all group"
          >
            <div className="text-xs font-semibold text-slate-500">Bài luyện Shadowing</div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-xl font-extrabold text-slate-900 tabular-nums">
                {isLoading ? '—' : data.shadowingCount}
              </span>
              <span className="text-xs text-slate-500">bài luyện</span>
            </div>
            <div className="text-[11px] text-purple-600 font-semibold mt-2 group-hover:underline">
              Quản lý giáo trình →
            </div>
          </Link>

          {/* Kho Học liệu JLPT */}
          <Link
            to="/admin/topics"
            className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-teal-50/50 hover:border-teal-200 transition-all group"
          >
            <div className="text-xs font-semibold text-slate-500">Kho Học liệu JLPT</div>
            <div className="mt-1.5 text-sm font-bold text-slate-900 tabular-nums">
              {isLoading ? '—' : `${data.vocabCount.toLocaleString('vi-VN')} từ • ${data.grammarCount} ngữ pháp`}
            </div>
            <div className="text-[11px] text-teal-600 font-semibold mt-2 group-hover:underline">
              {data.topicCount} chủ đề →
            </div>
          </Link>

          {/* Bản đồ Khám phá */}
          <Link
            to="/admin/explore"
            className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-rose-50/50 hover:border-rose-200 transition-all group"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Bản đồ Khám phá</span>
              <span className="text-[11px] font-bold text-rose-600 tabular-nums">
                {data.exploreOpenPrefectures}/{data.exploreTotalPrefectures} tỉnh
              </span>
            </div>
            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mt-2.5">
              <div
                className="h-full bg-rose-500 rounded-full transition-all"
                style={{ width: `${explorePercent}%` }}
              />
            </div>
            <div className="text-[11px] text-rose-600 font-semibold mt-2 group-hover:underline">
              {data.exploreChapterCount} chương hành trình →
            </div>
          </Link>

          {/* Gói Credit */}
          <Link
            to="/admin/credits/packages"
            className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 hover:bg-amber-50/50 hover:border-amber-200 transition-all group"
          >
            <div className="text-xs font-semibold text-slate-500">Gói nạp Credit</div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-xl font-extrabold text-slate-900 tabular-nums">
                {isLoading ? '—' : data.packageActiveCount}
              </span>
              <span className="text-xs text-slate-500">/ {data.packageTotalCount} đang mở</span>
            </div>
            <div className="text-[11px] text-amber-600 font-semibold mt-2 group-hover:underline">
              Bảng giá &amp; Gói nạp →
            </div>
          </Link>
        </div>
      </div>

      {/* Bottom Stacked: Recent Scenarios + Recent Learners */}
      <div className="space-y-5">
        {/* Recent Scenarios Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Kịch bản Hội thoại Gần Đây</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {data.scenarioActive}/{data.scenarioTotal} tình huống đang mở cho học viên
              </p>
            </div>
            <Link
              to="/admin/scenarios"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Xem toàn bộ →
            </Link>
          </div>

          {isLoading ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              Đang tải dữ liệu kịch bản...
            </div>
          ) : data.recentScenarios.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              Chưa có kịch bản nào được tạo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-5">Mã</th>
                    <th className="py-3 px-4">Tiêu đề</th>
                    <th className="py-3 px-4">JLPT</th>
                    <th className="py-3 px-4 text-center">Trạng thái</th>
                    <th className="py-3 px-5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentScenarios.map((sc) => (
                    <tr key={sc.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-5 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {sc.scenarioCode || `#${sc.id}`}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 text-xs sm:text-sm line-clamp-1">
                          {sc.title}
                        </div>
                        {sc.topicName && (
                          <div className="text-[11px] text-slate-400">{sc.topicName}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          {(sc.supportedJLPTLevels || []).slice(0, 3).map((lvl) => (
                            <span
                              key={lvl}
                              className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-bold"
                            >
                              {lvl}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
                            sc.isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          {sc.isActive ? 'Hoạt động' : 'Đang ẩn'}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/scenarios/edit/${sc.id}`)}
                          className="text-xs text-indigo-600 font-semibold hover:underline"
                        >
                          Chỉnh sửa →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Learners */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col">
          <div className="px-6 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Học viên Mới Gia Nhập</h2>
              <p className="text-xs text-slate-500">
                Danh sách tài khoản đăng ký gần nhất
              </p>
            </div>
            <Link
              to="/admin/users"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Quản lý →
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {isLoading ? (
              <div className="py-8 text-center text-xs text-slate-400">Đang tải học viên...</div>
            ) : data.recentUsers.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">Chưa có dữ liệu học viên.</div>
            ) : (
              data.recentUsers.map((u) => {
                const initial = (u.fullName || u.email || 'U').charAt(0).toUpperCase();
                return (
                  <Link
                    key={u.id}
                    to="/admin/users"
                    className="px-6 py-2.5 hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                        {initial}
                      </div>
                      <div className="min-w-0 flex flex-col sm:flex-row sm:items-center sm:gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {u.fullName || 'Chưa đặt tên'}
                        </span>
                        <span className="text-[11px] text-slate-400 truncate">{u.email}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-xs">
                      {u.jlptLevel && (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                          {u.jlptLevel}
                        </span>
                      )}
                      <span className="text-[11px] font-semibold text-amber-600 tabular-nums min-w-[54px] text-right">
                        {u.creditBalance} cr
                      </span>
                      <span className="text-[11px] text-slate-400 hidden sm:inline min-w-[76px] text-right">
                        {u.totalRoleplaySessions} phiên Kaiwa
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
