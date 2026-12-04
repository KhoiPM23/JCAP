import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Switch } from '../components/jcap';
import { useAuth } from '../contexts/AuthContext';
import { creditService } from '../services/creditService';
import { subscriptionPlanService, type UserSubscriptionState } from '../services/subscriptionPlanService';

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
  const { user, refreshUser } = useAuth();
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
  const [isSimulating, setIsSimulating] = useState(false);
  const [isSandboxMode, setIsSandboxMode] = useState(false);
  const [simNotice, setSimNotice] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modal lịch sử mua gói hội viên (tên gói, ngày mua, ngày hết hạn)
  const [showSubHistoryModal, setShowSubHistoryModal] = useState(false);
  const [isLoadingSubHistory, setIsLoadingSubHistory] = useState(false);
  const [subHistoryError, setSubHistoryError] = useState<string | null>(null);
  const [subHistoryItems, setSubHistoryItems] = useState<
    Array<{ id: number; planName: string; purchasedAt: string; expiresAt: string }>
  >([]);

  const loadQuotaFromBackend = async () => {
    setIsRefreshing(true);
    try {
      const res = await creditService.getQuota();
      if (res.success && res.data) {
        const d = res.data;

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
        setSimNotice(res.message || 'Không thể chạy giả lập.');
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
    <div className="bg-transparent">
      <div className="jx-um jx-touch-page" style={{ paddingTop: 8, paddingBottom: 32 }}>
        <div className="flex flex-col gap-3 pb-2">
          <div className="flex items-baseline gap-2.5">
            <h1 className="m-0 text-2xl font-bold leading-8">Mức dùng của bạn</h1>
            <span className="text-sm text-sumi-muted">{planName}</span>
          </div>

          {/* Công cụ giả lập kiểm thử gói tháng, hạn mức 5h/tuần và công tắc tự dùng Credit (chỉ hiện ở Development) */}
          {import.meta.env.DEV && (
            <>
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
                        className="px-3 py-1 rounded-xl text-xs font-bold bg-ai text-white hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                        title="Lưu lại số dư & gói thật hiện tại, tạm đưa tài khoản về 0 xu và không có gói để kiểm thử"
                      >
                        🧪 Bật Chế độ Test (Về 0 xu)
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isSimulating}
                          onClick={() => void runSimulation(() => creditService.toggleSandboxMode(true))}
                          className="px-2.5 py-1 rounded-xl text-xs font-bold bg-paper-200 hover:opacity-90 text-sumi border border-line transition cursor-pointer disabled:opacity-50"
                          title="Đưa lại trạng thái Sandbox về 0 xu & không có gói (giữ nguyên bản sao lưu thật)"
                        >
                          🔄 Reset 0 xu
                        </button>
                        <button
                          type="button"
                          disabled={isSimulating}
                          onClick={() => void runSimulation(() => creditService.toggleSandboxMode(false))}
                          className="px-3 py-1 rounded-xl text-xs font-bold bg-danger text-white hover:opacity-90 transition cursor-pointer disabled:opacity-50"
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
                    Khi bật, hệ thống tự động chụp lại số dư &amp; gói thật hiện tại rồi đưa về 0 xu để bạn test thoải mái. Tắt đi sẽ khôi phục nguyên trạng.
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
            </>
          )}
        </div>

        <section className="jx-um-sec" style={{ paddingTop: 16 }} aria-labelledby="um-1">
          <h2 id="um-1" className="jx-um-h" style={{ paddingBottom: 14, marginBottom: 6, borderBottom: '1px solid var(--line)' }}>
            {statusLine(fiveHourLimit, weeklyLimit, allowAutoUseExtraCredits, extraCredits, subscription.status)}
          </h2>
          <UsageRow
            label="Chu kỳ 5 giờ"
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
        </section>

        <section className="jx-um-sec" aria-labelledby="um-2">
          <div className="jx-um-line">
            <div>
              <h2 id="um-2" className="jx-um-h">
                {subscription.status === 'Active' ? (
                  <>
                    {planName} {planTier && <span className="font-medium text-sumi-muted">{planTier}</span>}
                  </>
                ) : (
                  <>
                    Chưa đăng ký gói hội viên <span className="font-medium text-sumi-muted">Free</span>
                  </>
                )}
              </h2>
              <p className="jx-um-muted">
                {subscription.status === 'Active'
                  ? `Hết hạn ${Number.isNaN(expires.getTime()) ? '—' : expires.toLocaleDateString('vi-VN')}. Mỗi 5 giờ có ${fiveHourLimit.totalCredits.toLocaleString('vi-VN')} credit, mỗi tuần ${weeklyLimit.totalCredits.toLocaleString('vi-VN')} credit.`
                  : 'Bạn đang ở gói miễn phí (Pay-As-You-Go). Đăng ký gói hội viên tháng để mở khóa hạn mức AI tự động hồi phục mỗi 5 giờ và mỗi tuần.'}
              </p>
            </div>
            <span className="jx-um-big">
              {subscription.status === 'Active'
                ? `Còn ${subscription.daysRemaining} ngày`
                : 'Chưa đăng ký'}
            </span>
          </div>
          {showFeatures && subscription.features.length > 0 && (
            <ul className="jx-um-feat">
              {subscription.features.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex items-center justify-between gap-3 flex-wrap">
            <button type="button" className="jx-um-link" onClick={() => setShowFeatures(!showFeatures)} aria-expanded={showFeatures}>
              {showFeatures ? 'Ẩn quyền lợi của gói' : 'Xem quyền lợi của gói'}
            </button>
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="secondary" size="sm" onClick={() => void handleOpenSubscriptionHistory()}>
                Lịch sử mua gói
              </Button>
              <Button variant="secondary" size="sm" onClick={() => navigate('/credits')}>
                {subscription.status === 'Active' ? 'Đổi gói' : 'Đăng ký gói tháng'}
              </Button>
            </div>
          </div>
        </section>

        <section className="jx-um-sec" aria-labelledby="um-3">
          <div className="jx-um-line">
            <div>
              <h2 id="um-3" className="jx-um-h">
                Credit nạp thêm
              </h2>
              <p className="jx-um-muted">Không hết hạn. Chỉ dùng khi bạn chạm giới hạn của gói.</p>
            </div>
            <span className="jx-um-big">{extraCredits.toLocaleString('vi-VN')}</span>
          </div>
          <div className="jx-um-line" style={{ alignItems: 'center', marginTop: 18 }}>
            <span className="text-sm leading-[22px] text-sumi-muted">Bật để tự dùng credit và học tiếp khi hết hạn mức (yêu cầu ≥ 5 credit).</span>
            <Switch
              checked={allowAutoUseExtraCredits}
              disabled={isUpdatingToggle}
              onChange={(checked) => void handleToggleAutoUseCredit(checked)}
            />
          </div>
          {toggleError && (
            <p role="alert" className="mt-2 text-[13px] font-medium text-red-600">
              {toggleError}
            </p>
          )}
          {notice && (
            <p role="status" className="mt-2 text-[13px] text-sumi-muted">
              {notice}
            </p>
          )}
          <div className="mt-4 flex justify-end">
            <Button variant="primary" size="sm" icon="add" onClick={() => navigate('/credits')}>
              Nạp thêm credit
            </Button>
          </div>
        </section>

        <div className="jx-mobile-wrap flex items-center gap-4 border-t border-line pt-5 text-[13px] text-sumi-muted">
          <span className="flex-auto">
            {`Mô hình AI: Gemini 3.1 Flash / Live AI · ${updatedAt ? `Cập nhật lúc ${updatedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}` : 'Chưa cập nhật'}`}
          </span>
          <button type="button" className="jx-um-link" onClick={() => void loadQuotaFromBackend()} disabled={isRefreshing}>
            {isRefreshing ? 'Đang làm mới…' : 'Làm mới'}
          </button>
          <Link to="/credits/history" className="jx-mobile-hit inline-flex items-center text-ai underline underline-offset-[3px]">
            Lịch sử giao dịch
          </Link>
        </div>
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
    </div>
  );
};

const UsageRow: React.FC<{ label: string; sub: string; w: Window; aria: string }> = ({ label, sub, w, aria }) => {
  const pct = usedPercent(w);
  return (
    <div className="jx-um-row">
      <span className="jx-um-lab">
        <b>{label}</b>
        <span>{sub}</span>
      </span>
      <span className={`jx-um-bar ${pct >= 100 ? 'is-empty' : pct >= 80 ? 'is-low' : ''}`} role="img" aria-label={`Đã dùng ${pct}% ${aria}`}>
        <i style={{ width: `${pct}%` }} />
      </span>
      <span className="jx-um-val">{`${pct}% đã dùng`}</span>
    </div>
  );
};

/** "Gói Tháng Pro (Cơ Bản)" -> ["Gói Tháng Pro", "Cơ Bản"]; không có ngoặc thì dùng planTier */
function splitPlanName(name: string, tier: string): [string, string] {
  const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(name || '');
  if (m) return [m[1], m[2]];
  return [name || 'Gói miễn phí', tier || ''];
}
