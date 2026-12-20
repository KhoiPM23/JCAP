import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Badge, Button, CreditBadge, Icon } from '../components/jcap';
import { ConfirmModal } from '../components/common/ConfirmModal';
import { creditService } from '../services/creditService';
import { profileService } from '../services/profileService';
import { parseDateTime } from '../utils/dateUtils';
import type { CreditPackage, UserQuota } from '../types/credit';
import { subscriptionPlanService, type SubscriptionPlanItem } from '../services/subscriptionPlanService';

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function isCreatedWithinOneWeek(createdAt?: string | null, fallbackPlanId?: string): boolean {
  let createdMs: number | null = null;
  if (createdAt) {
    const parsed = parseDateTime(createdAt);
    if (parsed) {
      createdMs = parsed.getTime();
    }
  }
  if (createdMs === null && fallbackPlanId) {
    const match = /^plan-(\d{13})$/.exec(fallbackPlanId.trim());
    if (match) {
      createdMs = Number(match[1]);
    }
  }
  if (createdMs === null || Number.isNaN(createdMs)) return false;
  const ageMs = Date.now() - createdMs;
  return ageMs >= -60_000 && ageMs <= ONE_WEEK_MS;
}

export const CreditPackagesView: React.FC = () => {
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
  const [searchParams] = useSearchParams();
  const cancelParam = searchParams.get('cancel');
  const statusParam = searchParams.get('status');
  const orderCodeParam = searchParams.get('orderCode');

  const [packages, setPackages] = useState<CreditPackage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [purchasingId, setPurchasingId] = useState<number | null>(null);
  const [subscribingPlanId, setSubscribingPlanId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isFadingOut, setIsFadingOut] = useState<boolean>(false);
  const [activeQuota, setActiveQuota] = useState<UserQuota | null>(null);
  const [subscriptionPopularity, setSubscriptionPopularity] = useState<Record<string, number>>({});
  const [pendingSwitchPlan, setPendingSwitchPlan] = useState<SubscriptionPlanItem | null>(null);
  const [downgradeBlockedPlan, setDowngradeBlockedPlan] = useState<SubscriptionPlanItem | null>(null);

  // Tự động mờ dần và tắt thông báo thành công sau 5 giây (lỗi giữ đến khi người dùng đóng)
  useEffect(() => {
    if (!successMessage) {
      setIsFadingOut(false);
      return;
    }

    setIsFadingOut(false);
    const fadeTimer = setTimeout(() => {
      setIsFadingOut(true);
    }, 4500);

    const clearTimer = setTimeout(() => {
      setSuccessMessage(null);
      setIsFadingOut(false);
    }, 5000);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(clearTimer);
    };
  }, [successMessage]);

  const [currentBalance, setCurrentBalance] = useState<number>(() => {
    if (typeof user?.creditBalance === 'number') {
      return user.creditBalance;
    }
    try {
      const saved = localStorage.getItem('jcap_user');
      if (saved) {
        const u = JSON.parse(saved);
        if (typeof u.creditBalance === 'number') return u.creditBalance;
      }
    } catch {
      // ignore
    }
    return 3320;
  });

  const loadPackages = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await creditService.getPackages();
      if (res.success && res.data) {
        setPackages(res.data);
      } else {
        setError(res.message || 'Không thể tải danh sách gói credit.');
      }
    } catch (err: any) {
      setError(err.message || 'Lỗi kết nối máy chủ.');
    } finally {
      setIsLoading(false);
    }
  };

  // Tự động đồng bộ khi user trong AuthContext thay đổi
  useEffect(() => {
    if (typeof user?.creditBalance === 'number') {
      setCurrentBalance(user.creditBalance);
    }
  }, [user?.creditBalance]);

  const loadActiveQuota = async () => {
    try {
      const res = await creditService.getQuota();
      if (res.success && res.data) {
        setActiveQuota(res.data);
        window.dispatchEvent(
          new CustomEvent('jcap_subscription_updated', {
            detail: {
              hasActiveSubscription: Boolean(res.data.hasActiveSubscription),
              planName: res.data.planName,
              planTier: res.data.planTier,
            },
          }),
        );
      }
    } catch {
      // ignore
    }
  };

  const loadSubscriptionPopularity = async () => {
    try {
      const res = await creditService.getSubscriptionPopularity();
      if (res.success && res.data) {
        const normalized: Record<string, number> = {};
        Object.entries(res.data).forEach(([k, v]) => {
          normalized[k.toLowerCase()] = Number(v) || 0;
        });
        setSubscriptionPopularity(normalized);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadPackages();
    void loadActiveQuota();
    void loadSubscriptionPopularity();

    if (cancelParam === 'true' || statusParam === 'CANCELLED') {
      setError('Yêu cầu thanh toán đã bị hủy. Bạn có thể chọn gói khác để thử lại.');
      if (orderCodeParam) {
        creditService.cancelOrder(orderCodeParam).catch(() => {});
      }
    }

    creditService.getHistory(1, 1).then((res) => {
      if (res.success && res.data && typeof res.data.currentCreditBalance === 'number') {
        setCurrentBalance(res.data.currentCreditBalance);
        creditService.updateLocalCreditBalance(res.data.currentCreditBalance);
      }
    }).catch(() => {});

    profileService.getProfile().then((res) => {
      if (res.success && res.data && typeof res.data.creditBalance === 'number') {
        setCurrentBalance(res.data.creditBalance);
        creditService.updateLocalCreditBalance(res.data.creditBalance);
      }
    }).catch(() => {});

    const handleProfileUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<any>;
      const newBal = customEvent.detail?.creditBalance;
      if (typeof newBal === 'number') {
        setCurrentBalance(newBal);
      }
    };

    window.addEventListener('jcap_profile_updated', handleProfileUpdated);
    return () => window.removeEventListener('jcap_profile_updated', handleProfileUpdated);
  }, [cancelParam, statusParam, orderCodeParam]);

  const displayBalance = useMemo(() => {
    if (typeof currentBalance === 'number') {
      return currentBalance;
    }
    if (typeof user?.creditBalance === 'number') {
      return user.creditBalance;
    }
    try {
      const saved = localStorage.getItem('jcap_user');
      if (saved) {
        const u = JSON.parse(saved);
        if (typeof u.creditBalance === 'number') return u.creditBalance;
      }
    } catch {}
    return 3320;
  }, [currentBalance, user?.creditBalance]);

  // Tính toán danh hiệu (Badge) tự động cho Gói Nạp Credit:
  // - Phổ biến nhất: nhiều lượt mua thành công nhất (> 0)
  // - Tiết kiệm nhất: đ/credit thấp nhất (nếu bằng nhau ưu tiên số credit cao hơn), chỉ tính khi có > 1 gói
  // - Mới nhất: được tạo trong vòng 1 tuần (7 ngày) gần nhất
  // Cho phép 1 gói hiển thị đồng thời 1, 2 hoặc cả 3 nhãn.
  const processedCreditPackages = useMemo(() => {
    if (packages.length === 0) return [];

    const maxPurchases = Math.max(0, ...packages.map((p) => p.purchaseCount || 0));

    let bestCost = Infinity;
    let bestCredits = -1;
    if (packages.length > 1) {
      packages.forEach((p) => {
        const credits = p.credits || 1;
        const cost = p.price / credits;
        if (cost < bestCost - 1e-6 || (Math.abs(cost - bestCost) <= 1e-6 && credits > bestCredits)) {
          bestCost = cost;
          bestCredits = credits;
        }
      });
    }

    return packages.map((pkg) => {
      const credits = pkg.credits || 1;
      const cost = pkg.price / credits;
      const unitPrice = Math.round(cost);
      const isMostPopular = maxPurchases > 0 && (pkg.purchaseCount || 0) === maxPurchases;
      const isBestValue =
        packages.length > 1 && Math.abs(cost - bestCost) <= 1e-6 && credits === bestCredits;
      const isNewest = isCreatedWithinOneWeek(pkg.createdAt);

      return {
        ...pkg,
        unitPrice,
        isMostPopular,
        isBestValue,
        isNewest,
      };
    });
  }, [packages]);

  // Danh sách Gói Tháng (Subscription Plans) - Đọc trực tiếp từ subscriptionPlanService và đồng bộ với cấu hình Admin
  const [monthlyPlans, setMonthlyPlans] = useState<SubscriptionPlanItem[]>(() =>
    subscriptionPlanService.getPlans().filter((p) => p.isActive)
  );

  useEffect(() => {
    const handlePlansUpdated = () => {
      setMonthlyPlans(subscriptionPlanService.getPlans().filter((p) => p.isActive));
    };

    // Lắng nghe sự kiện custom nội bộ trong cùng tab
    window.addEventListener('jcap_subscription_plans_updated', handlePlansUpdated);

    // Lắng nghe sự kiện storage khi Admin cập nhật gói ở tab/cửa sổ khác
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'jcap_admin_subscription_plans') {
        setMonthlyPlans(subscriptionPlanService.getPlans().filter((p) => p.isActive));
      }
    };
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.removeEventListener('jcap_subscription_plans_updated', handlePlansUpdated);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  // Tính toán danh hiệu (Badge) tự động cho Gói Hội Viên Tháng:
  // - Phổ biến nhất: nhiều lượt mua thành công nhất (> 0)
  // - Tiết kiệm nhất: đ/credit thấp nhất và credit/tuần cao nhất (chỉ tính khi có > 1 gói)
  // - Mới nhất: được tạo trong vòng 1 tuần (7 ngày) gần nhất
  // Cho phép 1 gói hiển thị đồng thời 1, 2 hoặc cả 3 nhãn.
  const processedMonthlyPlans = useMemo(() => {
    if (monthlyPlans.length === 0) return [];

    const maxPurchases = Math.max(
      0,
      ...monthlyPlans.map((p) => subscriptionPopularity[p.id.toLowerCase()] || 0),
    );

    let bestCost = Infinity;
    let bestWeeklyCredits = -1;
    if (monthlyPlans.length > 1) {
      monthlyPlans.forEach((p) => {
        const weeklyCredits = p.creditsAmount || 1;
        const cost = p.price / weeklyCredits;
        if (
          cost < bestCost - 1e-6 ||
          (Math.abs(cost - bestCost) <= 1e-6 && weeklyCredits > bestWeeklyCredits)
        ) {
          bestCost = cost;
          bestWeeklyCredits = weeklyCredits;
        }
      });
    }

    return monthlyPlans.map((plan) => {
      const weeklyCredits = plan.creditsAmount || 1;
      const cost = plan.price / weeklyCredits;
      const purchases = subscriptionPopularity[plan.id.toLowerCase()] || 0;
      const isMostPopular = maxPurchases > 0 && purchases === maxPurchases;
      const isBestValue =
        monthlyPlans.length > 1 &&
        Math.abs(cost - bestCost) <= 1e-6 &&
        weeklyCredits === bestWeeklyCredits;
      const isNewest = isCreatedWithinOneWeek(plan.createdAt, plan.id);

      return {
        ...plan,
        isMostPopular,
        isBestValue,
        isNewest,
      };
    });
  }, [monthlyPlans, subscriptionPopularity]);

  const handlePurchase = async (pkg: CreditPackage) => {
    setPurchasingId(pkg.id);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await creditService.purchasePackage(pkg.id);
      if (res.success && res.data) {
        if (res.data.checkoutUrl) {
          // Chuyển hướng người dùng sang cổng thanh toán VietQR PayOS thật
          window.location.href = res.data.checkoutUrl;
        } else if (res.data.isMock) {
          // Chế độ Mock Test (Nạp thẳng không qua chuyển khoản)
          setSuccessMessage(
            res.data.message || `Đã nạp thành công +${res.data.addedCredits ?? pkg.credits} Credits vào tài khoản (Chế độ Thử nghiệm)!`
          );
          if (typeof res.data.newCreditBalance === 'number') {
            setCurrentBalance(res.data.newCreditBalance);
            creditService.updateLocalCreditBalance(res.data.newCreditBalance);
          }
          void refreshUser();
          void loadPackages();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          setSuccessMessage(res.message || 'Nạp credit thành công!');
          void refreshUser();
        }
      } else {
        setError(res.message || 'Không thể khởi tạo giao dịch PayOS cho gói credit.');
      }
    } catch (err: any) {
      setError(err.message || 'Đã xảy ra lỗi khi kết nối đến cổng PayOS.');
    } finally {
      setPurchasingId(null);
    }
  };

  const handleSubscribeMonthlyPlan = async (plan: SubscriptionPlanItem) => {
    setSubscribingPlanId(plan.id);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await creditService.purchaseSubscriptionPlan(plan);
      if (res.success && res.data) {
        if (res.data.checkoutUrl) {
          // Chuyển hướng người dùng sang cổng thanh toán VietQR PayOS thật
          window.location.href = res.data.checkoutUrl;
        } else if (res.data.isMock) {
          // Chế độ Mock Test: kích hoạt gói tháng trực tiếp
          subscriptionPlanService.setUserSubscription(plan);
          setSuccessMessage(
            res.data.message || `Đã kích hoạt thành công ${plan.name} (Chế độ Thử nghiệm)!`
          );
          if (typeof res.data.newCreditBalance === 'number') {
            setCurrentBalance(res.data.newCreditBalance);
            creditService.updateLocalCreditBalance(res.data.newCreditBalance);
          }
          void loadActiveQuota();
          void loadSubscriptionPopularity();
          void refreshUser();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          setSuccessMessage(res.message || 'Đăng ký gói tháng thành công!');
          void loadActiveQuota();
          void refreshUser();
        }
      } else {
        setError(res.message || 'Không thể khởi tạo giao dịch PayOS cho gói tháng.');
      }
    } catch (err: any) {
      setError(err.message || 'Đã xảy ra lỗi khi kết nối đến cổng PayOS.');
    } finally {
      setSubscribingPlanId(null);
    }
  };
  const formatVnd = (amount: number) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
  };

  const formatExpiryDate = (iso?: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const hasActiveSubscription = Boolean(
    activeQuota?.hasActiveSubscription &&
      activeQuota.planId &&
      (!activeQuota.subscriptionExpiresAt || new Date(activeQuota.subscriptionExpiresAt).getTime() > Date.now())
  );
  const activePlanId = hasActiveSubscription ? activeQuota?.planId?.toLowerCase() ?? null : null;
  const activePlanName = hasActiveSubscription ? activeQuota?.planName || 'gói hiện tại' : '';
  const activePlanItem = useMemo(
    () => (activePlanId ? monthlyPlans.find((p) => p.id.toLowerCase() === activePlanId) ?? null : null),
    [activePlanId, monthlyPlans],
  );
  const activePlanPrice = activePlanItem?.price ?? null;

  const handleClickMonthlyPlan = (plan: SubscriptionPlanItem) => {
    if (hasActiveSubscription && activePlanId === plan.id.toLowerCase()) {
      return;
    }
    if (hasActiveSubscription && activePlanPrice !== null && plan.price < activePlanPrice) {
      setDowngradeBlockedPlan(plan);
      return;
    }
    if (hasActiveSubscription && activePlanId !== plan.id.toLowerCase()) {
      setPendingSwitchPlan(plan);
      return;
    }
    void handleSubscribeMonthlyPlan(plan);
  };

  const anyBusy = purchasingId !== null || subscribingPlanId !== null;

  return (
    <div className="bg-transparent">
      <div className="jx-um jx-touch-page jx-credit-page" style={{ paddingTop: 8, paddingBottom: 32 }}>
        {/* 1. Breadcrumb & quay lại */}
        <div className="jx-cp-top">
          <nav className="jx-cp-crumb" aria-label="Đường dẫn">
            <Link to="/">Trang chủ</Link>
            <span aria-hidden="true">/</span>
            <Link to="/subscription">Gói &amp; Hạn mức</Link>
            <span aria-hidden="true">/</span>
            <b>Nạp credit</b>
          </nav>
          <Button variant="ghost" size="sm" icon="arrow_back" onClick={() => navigate('/subscription')}>
            Quay lại
          </Button>
        </div>

        {/* 2. Tiêu đề + số dư */}
        <header className="jx-cp-head">
          <div>
            <h1 className="jx-cp-title">Nạp credit</h1>
            <p className="jx-um-muted" style={{ maxWidth: 460 }}>
              Credit dùng cho hội thoại AI, chấm phát âm và phản hồi chi tiết. Chọn gói hội viên tháng để có hạn mức tự hồi phục, hoặc nạp lẻ credit dùng vĩnh viễn.
            </p>
          </div>
          <div className="jx-cp-balance">
            <span>Số dư hiện tại</span>
            <CreditBadge amount={displayBalance} size="lg" />
            <button type="button" className="jx-um-link" onClick={() => navigate('/credits/history')}>
              Lịch sử giao dịch
            </button>
          </div>
        </header>

        {/* 3. Gói hội viên theo tháng */}
        <section className="jx-um-sec" aria-labelledby="cp-1">
          <div className="jx-um-line">
            <div>
              <h2 id="cp-1" className="jx-um-h">Gói hội viên theo tháng</h2>
              <p className="jx-um-muted">Hạn mức tự hồi phục sau mỗi 5 giờ và mỗi tuần, gia hạn hàng tháng.</p>
            </div>
          </div>

          {processedMonthlyPlans.length === 0 ? (
            <p className="jx-cp-state">Hiện chưa có gói hội viên nào khả dụng.</p>
          ) : (
            <div className="jx-cp-list">
              {processedMonthlyPlans.map((plan) => {
                const isOwnedPlan = hasActiveSubscription && activePlanId === plan.id.toLowerCase();
                const isLowerPlan = hasActiveSubscription && activePlanPrice !== null && plan.price < activePlanPrice;
                const isHigherPlan = hasActiveSubscription && activePlanPrice !== null && plan.price > activePlanPrice;
                const expiryText = formatExpiryDate(activeQuota?.subscriptionExpiresAt);
                const daysLeft = activeQuota?.subscriptionDaysRemaining;

                return (
                  <div key={plan.id} className="jx-cp-row">
                    <div>
                      <h3 className="jx-cp-name">
                        {plan.name}
                        {isOwnedPlan && (
                          <Badge tone="success" icon="check_circle">Đang sở hữu</Badge>
                        )}
                        {plan.isMostPopular && <Badge tone="ai">Phổ biến nhất</Badge>}
                        {plan.isBestValue && <Badge tone="success">Tiết kiệm nhất</Badge>}
                        {plan.isNewest && <Badge tone="info">Mới nhất</Badge>}
                      </h3>
                      <p className="jx-cp-meta">{plan.subtitle || 'Dành cho việc luyện tập đều đặn'}</p>
                      <p className="jx-cp-meta">
                        {plan.creditsAmount.toLocaleString('vi-VN')} credit / tuần · {(plan.fiveHourQuota || 0).toLocaleString('vi-VN')} credit / 5 giờ · {plan.billingCycle || '30 ngày'}
                      </p>
                      {isOwnedPlan && (
                        <p className="jx-cp-meta" style={{ color: 'var(--jx-green-ink, #15803d)', fontWeight: 600, marginTop: 4 }}>
                          Bạn đang sở hữu gói này
                          {expiryText ? ` · Hiệu lực đến ${expiryText}` : ''}
                          {typeof daysLeft === 'number' && daysLeft > 0 ? ` (còn ${daysLeft} ngày)` : ''}
                        </p>
                      )}
                      {isLowerPlan && (
                        <p className="jx-cp-meta" style={{ color: 'var(--warning, #b45309)', fontWeight: 600, marginTop: 4 }}>
                          Không thể hạ xuống gói thấp hơn khi gói hiện tại còn hiệu lực.
                        </p>
                      )}
                    </div>
                    <div className="jx-cp-buy">
                      <div className="jx-cp-price">
                        <b>{formatVnd(plan.price)}</b>
                        <span>
                          / tháng · {plan.unitPriceText || `~${Math.round(plan.price / (plan.creditsAmount || 1)).toLocaleString('vi-VN')} đ / credit`}
                        </span>
                      </div>
                      <Button
                        variant={isOwnedPlan || isLowerPlan ? 'secondary' : plan.isMostPopular || isHigherPlan ? 'primary' : 'secondary'}
                        size="md"
                        icon={isOwnedPlan ? 'check_circle' : isLowerPlan ? 'lock' : undefined}
                        loading={subscribingPlanId === plan.id}
                        disabled={anyBusy || isOwnedPlan}
                        onClick={() => handleClickMonthlyPlan(plan)}
                      >
                        {isOwnedPlan
                          ? 'Đang sở hữu'
                          : isLowerPlan
                          ? 'Không thể hạ gói'
                          : subscribingPlanId === plan.id
                          ? 'Đang kích hoạt…'
                          : isHigherPlan
                          ? 'Nâng cấp gói'
                          : hasActiveSubscription
                          ? 'Đổi sang gói này'
                          : 'Đăng ký'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Gói nạp credit vĩnh viễn */}
        <section className="jx-um-sec" aria-labelledby="cp-2">
          <div className="jx-um-line">
            <div>
              <h2 id="cp-2" className="jx-um-h">Gói nạp credit (dùng vĩnh viễn)</h2>
              <p className="jx-um-muted">Thanh toán chuyển khoản quét mã VietQR qua PayOS, cộng credit ngay sau khi thanh toán.</p>
            </div>
          </div>

          {isLoading ? (
            <p className="jx-cp-state" role="status">
              <Icon name="progress_activity" size={18} spin /> Đang tải danh sách gói nạp…
            </p>
          ) : processedCreditPackages.length === 0 ? (
            <p className="jx-cp-state">Hiện chưa có gói credit nào khả dụng. Vui lòng quay lại sau.</p>
          ) : (
            <div className="jx-cp-list">
              {processedCreditPackages.map((pkg) => (
                <div key={pkg.id} className="jx-cp-row">
                  <div>
                    <h3 className="jx-cp-name">
                      {pkg.name}
                      {pkg.isMostPopular && <Badge tone="ai">Phổ biến nhất</Badge>}
                      {pkg.isBestValue && <Badge tone="success">Tiết kiệm nhất</Badge>}
                      {pkg.isNewest && <Badge tone="info">Mới nhất</Badge>}
                    </h3>
                    <p className="jx-cp-meta">
                      {pkg.credits.toLocaleString('vi-VN')} credit · ~{pkg.unitPrice.toLocaleString('vi-VN')} đ / credit · Dùng vĩnh viễn
                    </p>
                  </div>
                  <div className="jx-cp-buy">
                    <div className="jx-cp-price">
                      <b>{formatVnd(pkg.price)}</b>
                    </div>
                    <Button
                      variant={pkg.isMostPopular ? 'primary' : 'secondary'}
                      size="md"
                      loading={purchasingId === pkg.id}
                      disabled={anyBusy}
                      onClick={() => handlePurchase(pkg)}
                    >
                      {purchasingId === pkg.id ? 'Đang khởi tạo…' : 'Nạp'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 5. Hỗ trợ */}
        <div className="jx-cp-foot">
          <span>Gặp sự cố khi thanh toán? Liên hệ quản trị viên JCAP để được hỗ trợ.</span>
          <Link to="/feedback" className="jx-um-link">
            Gửi yêu cầu hỗ trợ
          </Link>
        </div>
      </div>

      {/* Toast popup nổi góc phải trên (đồng bộ .jc-toast của hệ thống) */}
      {(successMessage || error) && (
        <div
          className={`fixed top-5 right-5 z-[110] max-w-[min(420px,calc(100vw-2rem))] transition-opacity duration-300${isFadingOut && !error ? ' opacity-0' : ' opacity-100'}`}
        >
          <div
            className={`jc-toast ${error ? 'jc-toast--danger' : 'jc-toast--success'}`}
            role={error ? 'alert' : 'status'}
            aria-live={error ? 'assertive' : 'polite'}
          >
            <Icon
              name={error ? 'error' : 'check_circle'}
              size={22}
              fill
              className="jc-toast__icon"
            />
            <div className="jc-toast__body">
              <p className="jc-toast__title">{error || successMessage}</p>
              {!error && (
                <p className="jc-toast__text">
                  Bạn có thể quay lại Gói &amp; Hạn mức hoặc mở Lịch sử giao dịch để kiểm tra chi tiết.
                </p>
              )}
            </div>
            <button
              type="button"
              className="jc-iconbtn jc-iconbtn--sm"
              aria-label="Đóng thông báo"
              onClick={() => {
                setError(null);
                setSuccessMessage(null);
                setIsFadingOut(false);
              }}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={pendingSwitchPlan !== null}
        variant="warning"
        title="Cảnh báo nâng cấp gói hội viên"
        message={
          pendingSwitchPlan
            ? `Bạn đang sở hữu ${activePlanName}${
                activeQuota?.subscriptionExpiresAt
                  ? ` (hiệu lực đến ${formatExpiryDate(activeQuota.subscriptionExpiresAt)})`
                  : ''
              }. Nếu nâng cấp lên ${pendingSwitchPlan.name}, toàn bộ quyền lợi và thời hạn còn lại của gói hiện tại sẽ bị mất ngay lập tức và KHÔNG được bồi hoàn hay hoàn tiền. Bạn có chắc chắn muốn tiếp tục không?`
            : ''
        }
        confirmLabel="Tiếp tục nâng cấp"
        cancelLabel="Giữ gói hiện tại"
        isProcessing={subscribingPlanId !== null}
        onConfirm={() => {
          const target = pendingSwitchPlan;
          setPendingSwitchPlan(null);
          if (target) {
            void handleSubscribeMonthlyPlan(target);
          }
        }}
        onCancel={() => setPendingSwitchPlan(null)}
      />

      <ConfirmModal
        isOpen={downgradeBlockedPlan !== null}
        variant="warning"
        title="Không thể hạ xuống gói thấp hơn"
        message={
          downgradeBlockedPlan
            ? `Bạn đang sở hữu ${activePlanName}${
                activeQuota?.subscriptionExpiresAt
                  ? ` (hiệu lực đến ${formatExpiryDate(activeQuota.subscriptionExpiresAt)})`
                  : ''
              }. Hệ thống không hỗ trợ chuyển xuống gói thấp hơn (${downgradeBlockedPlan.name}) trong khi gói hiện tại còn hiệu lực. Bạn chỉ có thể nâng cấp lên gói cao hơn hoặc chờ gói hiện tại hết hạn.`
            : ''
        }
        confirmLabel="Đã hiểu"
        cancelLabel="Đóng"
        onConfirm={() => setDowngradeBlockedPlan(null)}
        onCancel={() => setDowngradeBlockedPlan(null)}
      />
    </div>
  );
};

