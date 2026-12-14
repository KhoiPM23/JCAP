import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge, Button, CreditBadge, Icon, Switch } from '../components/jcap';
import { ConfirmModal } from '../components/common/ConfirmModal';
import { useAuth } from '../contexts/AuthContext';
import { useLeaveGuard } from '../hooks/useLeaveGuard';
import { creditService } from '../services/creditService';
import { subscriptionPlanService, type UserSubscriptionState } from '../services/subscriptionPlanService';
import { systemSettingsService } from '../services/systemSettingsService';

interface Window {
  usedCredits: number;
  totalCredits: number;
  resetsInText: string;
}

const usedPercent = (w: Window) => (w.totalCredits > 0 ? Math.min(100, Math.round((w.usedCredits / w.totalCredits) * 100)) : 0);

/** Câu trạng thái đậm ở đầu trang, tính từ chu kỳ đang dùng nhiều nhất */
function statusLine(five: Window, week: Window, autoUse: boolean, extra: number, status: UserSubscriptionState['status']): string {
  if (status !== 'Active') {
    return extra > 0
      ? 'Chưa kích hoạt gói tháng. Bạn đang sử dụng chế độ trả theo lượt bằng Credit nạp thêm.'
      : 'Chưa kích hoạt gói tháng. Đăng ký gói hội viên hoặc nạp thêm Credit để bắt đầu luyện tập.';
  }
  const worst = Math.max(usedPercent(five), usedPercent(week));
  if (worst >= 100) {
    return autoUse && extra >= 5
      ? 'Đã hết hạn mức. Bạn vẫn học tiếp được bằng Credit nạp thêm.'
      : 'Đã hết hạn mức. Chờ tới lần hồi phục tiếp theo hoặc bật công tắc tự dùng Credit (tối thiểu 5 credit).';
  }
  if (worst >= 80) return 'Sắp chạm giới hạn. Hạn mức sẽ hồi phục theo chu kỳ bên dưới.';
  return 'Ổn định. Bạn còn dư hạn mức tới lần hồi phục tiếp theo.';
}

/**
 * Gói & Credit (design-handoff mục 4): một cột ~760px, các phần ngăn bằng đường kẻ, không thẻ.
 * Số liệu thật từ creditService.getQuota() và subscriptionPlanService.
 */
export const SubscriptionQuotaView: React.FC = () => {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();

  // Thông tin gói hội viên động từ subscriptionPlanService
  const [subscription, setSubscription] = useState<UserSubscriptionState>(() => subscriptionPlanService.getUserSubscription());

  // Hai chu kỳ hạn mức (tính từ các phiên học thật trong DB)
  const [weeklyLimit, setWeeklyLimit] = useState<Window>(() => {
    const sub = subscriptionPlanService.getUserSubscription();
    const isActive = sub.status === 'Active' && sub.creditsAmount > 0;
    return {
      usedCredits: 0,
      totalCredits: isActive ? sub.creditsAmount : 0,
      resetsInText: isActive ? '7 ngày' : 'Chưa kích hoạt gói tháng',
    };
  });
  const [fiveHourLimit, setFiveHourLimit] = useState<Window>(() => {
    const sub = subscriptionPlanService.getUserSubscription();
    const isActive = sub.status === 'Active' && sub.fiveHourQuota > 0;
    return {
      usedCredits: 0,
      totalCredits: isActive ? sub.fiveHourQuota : 0,
      resetsInText: isActive ? '5 giờ' : 'Chưa kích hoạt gói tháng',
    };
  });

  // Số dư Credit nạp thêm
  const [extraCredits, setExtraCredits] = useState<number>(() => (typeof user?.creditBalance === 'number' ? user.creditBalance : 0));

  // Tuỳ chọn: tự dùng Credit nạp thêm khi hết hạn mức (đồng bộ trực tiếp từ Backend DB, mặc định tắt)
  const [allowAutoUseExtraCredits, setAllowAutoUseExtraCredits] = useState<boolean>(false);
  const [isUpdatingToggle, setIsUpdatingToggle] = useState<boolean>(false);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const [showFeatures, setShowFeatures] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const isRefreshingRef = useRef(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isSandboxMode, setIsSandboxMode] = useState(false);
  const [creditSandboxEnabled, setCreditSandboxEnabled] = useState(false);
  const [pendingLeaveDest, setPendingLeaveDest] = useState<string | null>(null);
  const [isExitingSandbox, setIsExitingSandbox] = useState(false);
  const [isAutoReloading, setIsAutoReloading] = useState(false);
  const [simNotice, setSimNotice] = useState<string | null>(null);
  const isSandboxModeRef = useRef(false);
  isSandboxModeRef.current = isSandboxMode;
  const lastKnownSandboxSettingRef = useRef<boolean | null>(null);
  const isReloadingForAdminChangeRef = useRef(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modal lịch sử mua gói hội viên (tên gói, ngày mua, ngày hết hạn)
  const [showSubHistoryModal, setShowSubHistoryModal] = useState(false);
  const [isLoadingSubHistory, setIsLoadingSubHistory] = useState(false);
  const [subHistoryError, setSubHistoryError] = useState<string | null>(null);
  const [subHistoryItems, setSubHistoryItems] = useState<
    Array<{ id: number; planName: string; purchasedAt: string; expiresAt: string }>
  >([]);

  const reloadDueToAdminSettingChange = async (nextEnabled: boolean) => {
    if (isReloadingForAdminChangeRef.current) return;
    isReloadingForAdminChangeRef.current = true;
    setIsAutoReloading(true);
    setPendingLeaveDest(null);
    try {
      if (!nextEnabled && isSandboxModeRef.current) {
        await creditService.toggleSandboxMode(false);
      }
    } catch {
      // vẫn reload để đồng bộ trạng thái mới nhất từ máy chủ
    } finally {
      setIsSandboxMode(false);
      setCreditSandboxEnabled(nextEnabled);
      window.setTimeout(() => {
        window.location.reload();
      }, 60);
    }
  };

  const syncAdminSandboxSetting = async (): Promise<boolean> => {
    if (isReloadingForAdminChangeRef.current) return true;
    try {
      const res = await systemSettingsService.getRuntimeSettings();
      if (res.success && res.data) {
        const nextEnabled = Boolean(res.data.creditSandboxEnabled);
        if (lastKnownSandboxSettingRef.current === null) {
          lastKnownSandboxSettingRef.current = nextEnabled;
          setCreditSandboxEnabled(nextEnabled);
          return false;
        }
        if (lastKnownSandboxSettingRef.current !== nextEnabled) {
          await reloadDueToAdminSettingChange(nextEnabled);
          return true;
        }
      }
    } catch {
      // bỏ qua lỗi mạng tạm thời
    }
    return false;
  };

  // Chế độ Test (Sandbox) chỉ hoạt động trong trang Gói & Hạn mức:
  // Nếu học viên đang bật Sandbox mà chuyển tab/chuyển trang hoặc đăng xuất -> kiểm tra xem Admin có vừa tắt không (nếu có thì tự tắt & F5), ngược lại bật cảnh báo.
  useLeaveGuard(
    isSandboxMode && !isAutoReloading,
    (dest) => {
      const cleanDest = dest.split('?')[0].replace(/\/+$/, '');
      if (cleanDest === '/subscription' || cleanDest === '/credits/subscription') return;
      void (async () => {
        const reloaded = await syncAdminSandboxSetting();
        if (!reloaded) {
          setPendingLeaveDest(dest);
        }
      })();
    },
    isSandboxMode && !isAutoReloading,
  );

  useEffect(() => {
    void syncAdminSandboxSetting();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      void syncAdminSandboxSetting();
    };

    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void syncAdminSandboxSetting();
    }, 8000);

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.clearInterval(pollId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigateWithSandboxGuard = (dest: string) => {
    if (isSandboxMode) {
      void (async () => {
        const reloaded = await syncAdminSandboxSetting();
        if (!reloaded) {
          setPendingLeaveDest(dest);
        }
      })();
      return;
    }
    navigate(dest);
  };

  const handleConfirmLeaveAndExitSandbox = async () => {
    if (!pendingLeaveDest || isExitingSandbox) return;
    const dest = pendingLeaveDest;
    setIsExitingSandbox(true);
    try {
      await creditService.toggleSandboxMode(false);
      setIsSandboxMode(false);
      window.dispatchEvent(new CustomEvent('jcap_sidebar_plan_updated'));
      await refreshUser();
    } catch {
      // ignore network error so user is not blocked from leaving
    } finally {
      setIsExitingSandbox(false);
      setPendingLeaveDest(null);
    }

    if (dest === '__logout__') {
      await logout();
      navigate('/login', { replace: true });
    } else {
      navigate(dest);
    }
  };

  const loadQuotaFromBackend = async () => {
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;
    setIsRefreshing(true);
    try {
      const res = await creditService.getQuota();
      if (res.success && res.data) {
        const d = res.data;
        window.dispatchEvent(
          new CustomEvent('jcap_sidebar_plan_updated', {
            detail: {
              hasActiveSubscription: Boolean(d.hasActiveSubscription),
              planName: d.planName,
              planTier: d.planTier,
            },
          }),
        );

        if (d.hasActiveSubscription && d.subscriptionExpiresAt) {
          const planWeeklyTotal = d.weeklyTotalCredits || 1000;
          const planFiveHourTotal = d.fiveHourTotalCredits || 50;
          const matchedPlan = d.planId ? subscriptionPlanService.findPlanById(d.planId) : undefined;

          setSubscription((prev) => ({
            ...prev,
            planId: d.planId || prev.planId,
            planName: d.planName || matchedPlan?.name || prev.planName,
            planTier: d.planTier || prev.planTier,
            status: 'Active',
            expiresAt: d.subscriptionExpiresAt!,
            daysRemaining: typeof d.subscriptionDaysRemaining === 'number' ? d.subscriptionDaysRemaining : 0,
            creditsAmount: planWeeklyTotal,
            fiveHourQuota: planFiveHourTotal,
            features: matchedPlan?.features || prev.features,
          }));

          setWeeklyLimit({
            usedCredits: d.weeklyUsedCredits,
            totalCredits: planWeeklyTotal,
            resetsInText: d.weeklyResetsInText,
          });
          setFiveHourLimit({
            usedCredits: d.fiveHourUsedCredits,
            totalCredits: planFiveHourTotal,
            resetsInText: d.fiveHourResetsInText,
          });
          setAllowAutoUseExtraCredits(Boolean(d.allowAutoUseExtraCredits));
        } else {
          subscriptionPlanService.clearUserSubscription();
          const isExpired = Boolean(d.subscriptionExpiresAt);

          setSubscription((prev) => ({
            ...prev,
            planId: d.planId || '',
            planName: d.planName || 'Chưa đăng ký gói hội viên',
            planTier: d.planTier || 'Free',
            status: isExpired ? 'Expired' : 'None',
            expiresAt: d.subscriptionExpiresAt || '',
            daysRemaining: 0,
            creditsAmount: 0,
            fiveHourQuota: 0,
          }));

          setWeeklyLimit({
            usedCredits: 0,
            totalCredits: 0,
            resetsInText: d.weeklyResetsInText || 'Chưa kích hoạt gói tháng',
          });
          setFiveHourLimit({
            usedCredits: 0,
            totalCredits: 0,
            resetsInText: d.fiveHourResetsInText || 'Chưa kích hoạt gói tháng',
          });
          setAllowAutoUseExtraCredits(false);
        }

        setExtraCredits(d.extraCreditBalance);
        setIsSandboxMode(Boolean(d.isSandboxMode));
        setUpdatedAt(new Date());
      }
    } catch (err) {
      console.error('Lỗi tải hạn ngạch Quota:', err);
    } finally {
      isRefreshingRef.current = false;
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    void loadQuotaFromBackend();
    const handleSubscriptionUpdate = () => {
      setSubscription(subscriptionPlanService.getUserSubscription());
      void loadQuotaFromBackend();
    };
    const handleProfileUpdate = () => void loadQuotaFromBackend();
    window.addEventListener('jcap_subscription_updated', handleSubscriptionUpdate);
    window.addEventListener('jcap_profile_updated', handleProfileUpdate);
    window.addEventListener('storage', handleSubscriptionUpdate);
    return () => {
      window.removeEventListener('jcap_subscription_updated', handleSubscriptionUpdate);
      window.removeEventListener('jcap_profile_updated', handleProfileUpdate);
      window.removeEventListener('storage', handleSubscriptionUpdate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (!showSubHistoryModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSubHistoryModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSubHistoryModal]);

  const formatSubPlanName = (description?: string): string => {
    const desc = (description || '').trim();
    if (/plan-promax|pro\s*max/i.test(desc)) return 'Gói Tháng Pro Max';
    if (/plan-pro|\bpro\b/i.test(desc)) return 'Gói Tháng Pro';
    const cleaned = desc
      .replace(/^Đăng ký\s+/i, '')
      .replace(/\s*\(plan-[^)]+\)/gi, '')
      .replace(/\s*\[Mock\]/gi, '')
      .trim();
    return cleaned || 'Gói hội viên tháng';
  };

  const handleOpenSubscriptionHistory = async () => {
    setShowSubHistoryModal(true);
    setIsLoadingSubHistory(true);
    setSubHistoryError(null);

    try {
      const res = await creditService.getHistory(1, 50);
      if (!res.success || !res.data) {
        setSubHistoryError(res.message || 'Không thể tải lịch sử mua gói.');
        setSubHistoryItems([]);
        return;
      }

      const paidSubs = res.data.transactions
        .filter((t) => t.type?.toLowerCase() === 'subscription' && t.status?.toLowerCase() === 'paid')
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      let runningExpiryMs = 0;
      const computed = paidSubs.map((tx, idx) => {
        const boughtMs = new Date(tx.createdAt).getTime();
        const baseMs = runningExpiryMs > boughtMs ? runningExpiryMs : boughtMs;
        let expiryMs = baseMs + 30 * 24 * 60 * 60 * 1000;
        runningExpiryMs = expiryMs;

        // Nếu đây là gói gần nhất và backend ghi nhận ngày hết hạn thực tế sớm hơn (vd: đã tua thời gian hết hạn),
        // ưu tiên hiển thị đúng ngày hết hạn thực tế để khớp với trạng thái gói.
        if (idx === paidSubs.length - 1 && subscription.expiresAt) {
          const actualExpMs = new Date(subscription.expiresAt).getTime();
          if (!Number.isNaN(actualExpMs) && actualExpMs < expiryMs) {
            expiryMs = actualExpMs;
          }
        }

        return {
          id: tx.id,
          planName: formatSubPlanName(tx.description),
          purchasedAt: Number.isNaN(boughtMs) ? '—' : new Date(boughtMs).toLocaleDateString('vi-VN'),
          expiresAt: Number.isNaN(expiryMs) ? '—' : new Date(expiryMs).toLocaleDateString('vi-VN'),
        };
      });

      setSubHistoryItems(computed.reverse());
    } catch {
      setSubHistoryError('Không thể kết nối đến máy chủ để tải lịch sử mua gói.');
      setSubHistoryItems([]);
    } finally {
      setIsLoadingSubHistory(false);
    }
  };

  const handleToggleAutoUseCredit = async (checked: boolean) => {
    if (isUpdatingToggle) return;
    setToggleError(null);
    setNotice(null);

    if (checked) {
      if (subscription.status !== 'Active') {
        setAllowAutoUseExtraCredits(false);
        setToggleError('Bạn cần đăng ký Gói hội viên tháng đang hoạt động để bật tính năng tự dùng Credit dự phòng.');
        return;
      }
      if (extraCredits < 5) {
        setAllowAutoUseExtraCredits(false);
        setToggleError(
          `Bạn không đủ credit (hiện có ${extraCredits} credit, cần ít nhất 5 credit). Hãy nạp thêm credit để được mở tính năng này.`
        );
        return;
      }
    }

    setIsUpdatingToggle(true);
    try {
      const res = await creditService.updateAutoUseExtraCredits(checked);
      if (res.success && res.data) {
        setAllowAutoUseExtraCredits(res.data.allowAutoUseExtraCredits);
        setExtraCredits(res.data.extraCreditBalance);
        setToggleError(null);
        setNotice(
          res.message ||
            (res.data.allowAutoUseExtraCredits
              ? 'Đã bật: tự dùng Credit nạp thêm khi hết hạn mức.'
              : 'Đã tắt: khi hết hạn mức, bài học tạm dừng chờ hồi phục.')
        );
      } else {
        setAllowAutoUseExtraCredits(false);
        setToggleError(
          res.message || 'Bạn không đủ credit (cần ít nhất 5 credit). Hãy nạp thêm credit để được mở tính năng này.'
        );
      }
    } catch {
      setToggleError('Không thể cập nhật cài đặt do lỗi kết nối máy chủ.');
    } finally {
      setIsUpdatingToggle(false);
    }
  };

  const runSimulation = async (action: () => Promise<{ success: boolean; data?: any; message?: string }>) => {
    if (isSimulating) return;
    setIsSimulating(true);
    setSimNotice(null);
    setToggleError(null);
    try {
      const res = await action();
      if (res.success && res.data) {
        if (typeof res.data.extraCreditBalance === 'number') {
          creditService.updateLocalCreditBalance(res.data.extraCreditBalance);
        }
        await loadQuotaFromBackend();
        void refreshUser();
        setSimNotice(res.message || 'Đã cập nhật trạng thái giả lập.');
      } else {
        const msg = res.message || 'Không thể chạy giả lập.';
        if (msg.includes('đang tắt trong Cài đặt hệ thống')) {
          await reloadDueToAdminSettingChange(false);
          return;
        }
        const reloaded = await syncAdminSandboxSetting();
        if (reloaded) return;
        setSimNotice(msg);
      }
    } catch {
      setSimNotice('Lỗi kết nối khi chạy giả lập.');
    } finally {
      setIsSimulating(false);
    }
  };

  const [planName, planTier] = splitPlanName(subscription.planName, subscription.planTier);
  const expires = new Date(subscription.expiresAt);

  return (
    <div className="relative mx-auto flex max-w-[1180px] flex-col gap-6 bg-transparent pb-12">
      <div className="pointer-events-none absolute inset-0 -z-10 rounded-3xl seigaiha-subtle opacity-35" />

      {/* Header thanh nhã kiểu Hội thoại AI */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pt-1">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[var(--ai)]/10 px-2.5 py-0.5 text-[11px] font-bold text-[var(--ai)] uppercase tracking-wider font-mono">
              Tài nguyên &amp; Gói hội viên · 利用状況
            </span>
            <span className="text-xs font-serif text-sumi-muted tracking-widest hidden sm:inline">
              会員プラン · クレジット
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="m-0 text-[28px] font-bold leading-[38px] text-sumi font-serif">
              Mức dùng &amp; Gói của bạn
            </h1>
            <Badge tone={subscription.status === 'Active' ? 'success' : 'neutral'}>
              {planName}
            </Badge>
          </div>
          <p className="m-0 text-[14px] leading-6 text-sumi-muted">
            {statusLine(fiveHourLimit, weeklyLimit, allowAutoUseExtraCredits, extraCredits, subscription.status)}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <Button
            variant="ghost"
            size="md"
            icon="refresh"
            loading={isRefreshing}
            onClick={() => void loadQuotaFromBackend()}
          >
            {isRefreshing ? 'Đang làm mới…' : 'Làm mới'}
          </Button>
          <Button
            variant="secondary"
            size="md"
            icon="receipt_long"
            onClick={() => navigateWithSandboxGuard('/credits/history')}
          >
            Lịch sử giao dịch
          </Button>
          <Button
            variant="primary"
            size="md"
            icon="add"
            onClick={() => navigateWithSandboxGuard('/credits')}
          >
            Nạp thêm credit
          </Button>
        </div>
      </div>

      {/* Công cụ giả lập kiểm thử gói tháng, hạn mức 5h/tuần và công tắc tự dùng Credit (điều khiển từ Cài đặt hệ thống của Admin) */}
      {(creditSandboxEnabled || isSandboxMode) && (
        <div className="flex flex-col gap-2">
              <div
                className={`flex flex-col gap-2 p-2.5 rounded-2xl border shadow-xs ${
                  isSandboxMode ? 'bg-ai-soft/40 border-ai/40' : 'bg-paper-50 border-line'
                }`}
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-bold text-sumi flex items-center gap-1.5 px-1">
                    <span>🧪</span>
                    <span>{isSandboxMode ? 'Chế độ Test (Sandbox) đang BẬT' : 'Chế độ Test (Sandbox)'}</span>
                  </span>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {!isSandboxMode ? (
                      <button
                        type="button"
                        disabled={isSimulating}
                        onClick={() => void runSimulation(() => creditService.toggleSandboxMode(true))}
                        className="px-3 py-1 rounded-xl text-xs font-bold bg-ai text-on-ai hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                        title="Lưu lại số dư & gói thật hiện tại, tạm đưa tài khoản về 0 xu và không có gói để kiểm thử"
                      >
                        🧪 Bật Chế độ Test (Về 0 xu)
                      </button>
                    ) : (
                      <>
                        {creditSandboxEnabled && (
                          <button
                            type="button"
                            disabled={isSimulating}
                            onClick={() => void runSimulation(() => creditService.toggleSandboxMode(true))}
                            className="px-2.5 py-1 rounded-xl text-xs font-bold bg-paper-200 hover:opacity-90 text-sumi border border-line transition cursor-pointer disabled:opacity-50"
                            title="Đưa lại trạng thái Sandbox về 0 xu & không có gói (giữ nguyên bản sao lưu thật)"
                          >
                            🔄 Reset 0 xu
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isSimulating}
                          onClick={() => void runSimulation(() => creditService.toggleSandboxMode(false))}
                          className="px-3 py-1 rounded-xl text-xs font-bold bg-danger text-on-ai hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                          title="Thoát chế độ Test và khôi phục nguyên trạng số dư thật + gói hội viên thật"
                        >
                          🔙 Tắt Chế độ Test (Khôi phục số dư thật)
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {!isSandboxMode ? (
                  <p className="m-0 px-1 text-[11px] text-sumi-muted">
                    Khi bật, hệ thống tự động chụp lại số dư &amp; gói thật hiện tại rồi đưa về 0 xu để bạn test thoải mái ngay trong trang này. Khi chuyển trang hoặc đăng xuất, hệ thống sẽ hỏi và tự động khôi phục nguyên trạng.
                  </p>
                ) : !creditSandboxEnabled ? (
                  <p className="m-0 px-1 text-[11px] text-sumi-muted">
                    Công tắc Test token và credit đã được quản trị viên tắt. Bấm nút trên để thoát Sandbox và khôi phục số dư thật.
                  </p>
                ) : (
                  <div className="flex items-center flex-wrap gap-1.5 pt-1 border-t border-line/60">
                    <button
                      type="button"
                      disabled={isSimulating}
                      onClick={() => void runSimulation(() => creditService.simulateGrantSubscription('plan-pro'))}
                      className="px-2.5 py-1 rounded-xl text-xs font-bold bg-success-soft hover:opacity-90 text-success border border-success/30 transition cursor-pointer disabled:opacity-50"
                      title="Gán nhanh Gói Tháng Pro (30 ngày, 50/5h, 1000/tuần) trong Sandbox"
                    >
                      ✨ + Gói Pro
                    </button>
                    <button
                      type="button"
                      disabled={isSimulating}
                      onClick={() => void runSimulation(() => creditService.simulateGrantSubscription('plan-promax'))}
                      className="px-2.5 py-1 rounded-xl text-xs font-bold bg-success-soft hover:opacity-90 text-success border border-success/30 transition cursor-pointer disabled:opacity-50"
                      title="Gán nhanh Gói Tháng Pro Max (30 ngày, 150/5h, 2500/tuần) trong Sandbox"
                    >
                      👑 + Gói Pro Max
                    </button>
                    <button
                      type="button"
                      disabled={isSimulating}
                      onClick={() => void runSimulation(() => creditService.simulateSetCredits(0))}
                      className="px-2.5 py-1 rounded-xl text-xs font-bold bg-paper-200 hover:opacity-90 text-sumi border border-line transition cursor-pointer disabled:opacity-50"
                      title="Đặt số dư ví thành 0 credit"
                    >
                      🪙 Set 0 xu
                    </button>
                    <button
                      type="button"
                      disabled={isSimulating}
                      onClick={() => void runSimulation(() => creditService.simulateSetCredits(4))}
                      className="px-2.5 py-1 rounded-xl text-xs font-bold bg-paper-200 hover:opacity-90 text-sumi border border-line transition cursor-pointer disabled:opacity-50"
                      title="Đặt số dư ví thành 4 credit (dưới ngưỡng 5) để test cảnh báo đỏ"
                    >
                      🪙 Set 4 xu
                    </button>
                    <button
                      type="button"
                      disabled={isSimulating}
                      onClick={() => void runSimulation(() => creditService.simulateSetCredits(10))}
                      className="px-2.5 py-1 rounded-xl text-xs font-bold bg-paper-200 hover:opacity-90 text-sumi border border-line transition cursor-pointer disabled:opacity-50"
                      title="Đặt số dư ví thành 10 credit (đủ ngưỡng >= 5) để test bật công tắc"
                    >
                      🪙 Set 10 xu
                    </button>
                    <button
                      type="button"
                      disabled={isSimulating || subscription.status !== 'Active'}
                      onClick={() => void runSimulation(() => creditService.simulateExhaustQuota('5h'))}
                      className="px-2.5 py-1 rounded-xl text-xs font-bold bg-paper-200 hover:opacity-90 text-sumi border border-line transition cursor-pointer disabled:opacity-40"
                      title="Giả lập dùng hết hạn mức 5 giờ của gói tháng ngay lập tức"
                    >
                      ⚡ Hết token 5h
                    </button>
                    <button
                      type="button"
                      disabled={isSimulating}
                      onClick={() => void runSimulation(() => creditService.simulateTimeAdvance(5, 0))}
                      className="px-2.5 py-1 rounded-xl text-xs font-bold bg-warning-soft hover:opacity-90 text-warning border border-warning/30 transition cursor-pointer disabled:opacity-50"
                      title="Lùi thời gian 5 giờ để kiểm tra hồi phục hạn mức 5 giờ"
                    >
                      ⏩ Tua +5 giờ
                    </button>
                    <button
                      type="button"
                      disabled={isSimulating}
                      onClick={() => void runSimulation(() => creditService.simulateTimeAdvance(0, 7))}
                      className="px-2.5 py-1 rounded-xl text-xs font-bold bg-ai-soft hover:opacity-90 text-ai border border-ai/30 transition cursor-pointer disabled:opacity-50"
                      title="Lùi thời gian 7 ngày để kiểm tra hồi phục hạn mức tuần"
                    >
                      ⏩ Tua +7 ngày
                    </button>
                    <button
                      type="button"
                      disabled={isSimulating}
                      onClick={() => void runSimulation(() => creditService.simulateTimeAdvance(0, 30))}
                      className="px-2.5 py-1 rounded-xl text-xs font-bold bg-danger-soft hover:opacity-90 text-danger border border-danger/30 transition cursor-pointer disabled:opacity-50"
                      title="Lùi thời gian 30 ngày để kiểm tra gói tháng hết hạn và tự động tắt công tắc"
                    >
                      ⏩ Tua +30 ngày (Hết gói)
                    </button>
                  </div>
                )}
              </div>
              {simNotice && (
                <p role="status" className="m-0 text-xs font-medium text-ai">
                  🧪 {simNotice}
                </p>
              )}
            </div>
          )}

      {/* Bố cục 2 cột rộng rãi giống phần Hội thoại AI */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Cột trái: Hạn mức sử dụng + Thông tin gói hội viên */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Card 1: Hạn mức sử dụng */}
          <section className="rounded-jc-xl border border-line bg-paper-50 p-6 shadow-2xs flex flex-col gap-4" aria-labelledby="um-1">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-ai-soft text-ai">
                  <Icon name="speed" size={20} />
                </span>
                <div>
                  <h2 id="um-1" className="m-0 text-base font-bold text-sumi">
                    Hạn mức sử dụng AI
                  </h2>
                  <p className="m-0 text-xs text-sumi-muted">
                    Tự động hồi phục theo chu kỳ 5 giờ và hàng tuần
                  </p>
                </div>
              </div>
              <Badge tone={subscription.status === 'Active' ? 'ai' : 'neutral'}>
                {subscription.status === 'Active' ? 'Đang hoạt động' : 'Chưa kích hoạt'}
              </Badge>
            </div>

            <div className="flex flex-col divide-y divide-line/60">
              <UsageRow
                label="5 giờ"
                sub={subscription.status === 'Active' ? `Hồi đầy sau ${fiveHourLimit.resetsInText}` : fiveHourLimit.resetsInText}
                w={fiveHourLimit}
                aria="hạn mức 5 giờ"
              />
              <UsageRow
                label="Tuần này"
                sub={subscription.status === 'Active' ? `Làm mới sau ${weeklyLimit.resetsInText}` : weeklyLimit.resetsInText}
                w={weeklyLimit}
                aria="hạn mức tuần"
              />
            </div>
          </section>

          {/* Card 2: Gói hội viên hiện tại */}
          <section className="rounded-jc-xl border border-line bg-paper-50 p-6 shadow-2xs flex flex-col gap-4" aria-labelledby="um-2">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-line">
              <div className="flex items-start gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 border border-amber-200 shrink-0">
                  <Icon name="workspace_premium" size={20} />
                </span>
                <div>
                  <h2 id="um-2" className="m-0 text-base font-bold text-sumi">
                    {subscription.status === 'Active' ? (
                      <>
                        {planName} {planTier && <span className="font-medium text-sumi-muted">({planTier})</span>}
                      </>
                    ) : (
                      <>
                        Chưa đăng ký gói hội viên <span className="font-medium text-sumi-muted">(Free)</span>
                      </>
                    )}
                  </h2>
                  <p className="m-0 mt-1 text-xs leading-5 text-sumi-muted">
                    {subscription.status === 'Active'
                      ? `Hết hạn ${Number.isNaN(expires.getTime()) ? '—' : expires.toLocaleDateString('vi-VN')}. Mỗi 5 giờ có ${fiveHourLimit.totalCredits.toLocaleString('vi-VN')} credit, mỗi tuần ${weeklyLimit.totalCredits.toLocaleString('vi-VN')} credit.`
                      : 'Bạn đang ở gói miễn phí (Pay-As-You-Go). Đăng ký gói hội viên tháng để mở khóa hạn mức AI tự động hồi phục mỗi 5 giờ và mỗi tuần.'}
                  </p>
                </div>
              </div>

              <Badge tone={subscription.status === 'Active' ? 'success' : 'neutral'} className="shrink-0">
                {subscription.status === 'Active' ? `Còn ${subscription.daysRemaining} ngày` : 'Chưa đăng ký'}
              </Badge>
            </div>

            {showFeatures && subscription.features.length > 0 && (
              <ul className="jx-um-feat m-0">
                {subscription.features.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            )}

            <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
              <button
                type="button"
                className="jx-um-link text-xs"
                onClick={() => setShowFeatures(!showFeatures)}
                aria-expanded={showFeatures}
              >
                {showFeatures ? 'Ẩn quyền lợi của gói' : 'Xem quyền lợi của gói'}
              </button>
              <div className="flex items-center gap-2 flex-wrap">
                <Button variant="secondary" size="sm" onClick={() => void handleOpenSubscriptionHistory()}>
                  Lịch sử mua gói
                </Button>
                <Button variant="secondary" size="sm" onClick={() => navigateWithSandboxGuard('/credits')}>
                  {subscription.status === 'Active' ? 'Đổi gói' : 'Đăng ký gói tháng'}
                </Button>
              </div>
            </div>
          </section>
        </div>

        {/* Cột phải (Sticky): Ví Credit nạp thêm & Cấu hình dự phòng */}
        <aside className="lg:col-span-5 flex flex-col gap-5 lg:sticky lg:top-6">
          <section className="rounded-jc-xl border border-line bg-paper-50 p-6 shadow-2xs flex flex-col gap-4" aria-labelledby="um-3">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-line">
              <div>
                <h2 id="um-3" className="m-0 text-base font-bold text-sumi">
                  Credit nạp thêm
                </h2>
                <p className="m-0 mt-0.5 text-xs text-sumi-muted">
                  Không hết hạn. Chỉ dùng khi bạn chạm giới hạn của gói.
                </p>
              </div>
              <CreditBadge amount={extraCredits} size="lg" />
            </div>

            <div className="rounded-xl border border-line bg-paper-100/60 p-4 flex items-center justify-between gap-3">
              <span className="text-xs leading-5 text-sumi-muted">
                Bật để tự dùng credit và học tiếp khi hết hạn mức (yêu cầu ≥ 5 credit).
              </span>
              <Switch
                checked={allowAutoUseExtraCredits}
                disabled={isUpdatingToggle}
                onChange={(checked) => void handleToggleAutoUseCredit(checked)}
              />
            </div>

            {toggleError && (
              <p role="alert" className="m-0 text-xs font-medium text-red-600">
                {toggleError}
              </p>
            )}
            {notice && (
              <p role="status" className="m-0 text-xs text-sumi-muted">
                {notice}
              </p>
            )}

            <Button
              variant="primary"
              size="md"
              icon="add"
              block
              onClick={() => navigateWithSandboxGuard('/credits')}
            >
              Nạp thêm credit
            </Button>
          </section>

          <div className="rounded-jc-xl border border-line bg-paper-50 px-5 py-4 flex flex-col gap-2 text-xs text-sumi-muted">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-sumi">Mô hình AI đang dùng</span>
              <span className="font-mono">Gemini 3.1 Flash / Live AI</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Trạng thái đồng bộ</span>
              <span>
                {updatedAt
                  ? `Cập nhật lúc ${updatedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
                  : 'Chưa cập nhật'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
              <button
                type="button"
                className="jx-um-link"
                onClick={() => void loadQuotaFromBackend()}
                disabled={isRefreshing}
              >
                {isRefreshing ? 'Đang làm mới…' : 'Làm mới số liệu'}
              </button>
              <Link to="/credits/history" className="jx-um-link">
                Xem lịch sử giao dịch
              </Link>
            </div>
          </div>
        </aside>
      </div>

      {showSubHistoryModal && (
        <div
          className="jx-sub-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sub-history-modal-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowSubHistoryModal(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-line bg-paper-50 p-5 shadow-xl">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-line">
              <h3 id="sub-history-modal-title" className="m-0 text-base font-bold text-sumi">
                Lịch sử mua gói
              </h3>
              <button
                type="button"
                onClick={() => setShowSubHistoryModal(false)}
                className="h-7 w-7 inline-flex items-center justify-center rounded-lg text-sm font-bold text-sumi-muted hover:bg-paper-200 hover:text-sumi transition cursor-pointer"
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>

            <div className="mt-3 max-h-[60vh] overflow-y-auto">
              {isLoadingSubHistory ? (
                <p className="py-6 text-center text-sm text-sumi-muted">Đang tải lịch sử mua gói...</p>
              ) : subHistoryError ? (
                <p className="py-4 text-center text-sm font-medium text-danger">{subHistoryError}</p>
              ) : subHistoryItems.length === 0 ? (
                <p className="py-6 text-center text-sm text-sumi-muted">Bạn chưa có lịch sử mua gói hội viên nào.</p>
              ) : (
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs font-semibold text-sumi-muted">
                      <th className="py-2 pr-3">Tên gói</th>
                      <th className="py-2 px-2 whitespace-nowrap">Ngày mua</th>
                      <th className="py-2 pl-2 text-right whitespace-nowrap">Ngày hết hạn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {subHistoryItems.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-3 font-medium text-sumi">{item.planName}</td>
                        <td className="py-2.5 px-2 text-sumi-muted tabular-nums whitespace-nowrap">{item.purchasedAt}</td>
                        <td className="py-2.5 pl-2 text-right text-sumi-muted tabular-nums whitespace-nowrap">{item.expiresAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={pendingLeaveDest !== null}
        variant="warning"
        title={pendingLeaveDest === '__logout__' ? 'Thoát Chế độ Test & Đăng xuất?' : 'Thoát Chế độ Test (Sandbox)?'}
        message={
          pendingLeaveDest === '__logout__'
            ? 'Bạn đang bật Chế độ Test (Sandbox). Nếu đăng xuất bây giờ, hệ thống sẽ tự động tắt Chế độ Test và khôi phục lại số dư + gói thật của bạn trước khi đăng xuất. Bạn có muốn thoát không?'
            : 'Chế độ Test (Sandbox) chỉ hoạt động trong trang Gói & Hạn mức. Nếu chuyển sang trang khác, hệ thống sẽ tự động tắt Chế độ Test và khôi phục lại số dư + gói thật của bạn. Bạn có muốn thoát không?'
        }
        confirmLabel={pendingLeaveDest === '__logout__' ? 'Tắt Test & Đăng xuất' : 'Đồng ý thoát'}
        cancelLabel="Ở lại"
        isProcessing={isExitingSandbox}
        onCancel={() => setPendingLeaveDest(null)}
        onConfirm={() => void handleConfirmLeaveAndExitSandbox()}
      />
    </div>
  );
};

const UsageRow: React.FC<{ label: string; sub: string; w: Window; aria: string }> = ({ label, sub, w, aria }) => {
  const remainingPct = w.totalCredits > 0 ? Math.max(0, Math.min(100, 100 - usedPercent(w))) : 0;
  return (
    <div className="jx-um-row">
      <span className="jx-um-lab">
        <b>{label}</b>
        <span>{sub}</span>
      </span>
      <span className={`jx-um-bar ${remainingPct <= 0 ? 'is-empty' : remainingPct <= 20 ? 'is-low' : ''}`} role="img" aria-label={`Còn lại ${remainingPct}% ${aria}`}>
        <i style={{ width: `${remainingPct}%` }} />
      </span>
      <span className="jx-um-val">{`${remainingPct}% còn lại`}</span>
    </div>
  );
};

/** "Gói Tháng Pro (Cơ Bản)" -> ["Gói Tháng Pro", "Cơ Bản"]; không có ngoặc thì dùng planTier */
function splitPlanName(name: string, tier: string): [string, string] {
  const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(name || '');
  if (m) return [m[1], m[2]];
  return [name || 'Gói miễn phí', tier || ''];
}
