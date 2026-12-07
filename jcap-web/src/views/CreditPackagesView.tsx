import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Alert, Badge, Button, CreditBadge, Icon } from '../components/jcap';
import { ConfirmModal } from '../components/common/ConfirmModal';
import { creditService } from '../services/creditService';
import { profileService } from '../services/profileService';
import type { CreditPackage, UserQuota } from '../types/credit';
import { subscriptionPlanService, type SubscriptionPlanItem } from '../services/subscriptionPlanService';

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
  const [pendingSwitchPlan, setPendingSwitchPlan] = useState<SubscriptionPlanItem | null>(null);

  // Tự động mờ dần và tắt thông báo sau 5 giây
  useEffect(() => {
    if (!error && !successMessage) {
      setIsFadingOut(false);
      return;
    }

    setIsFadingOut(false);
    const fadeTimer = setTimeout(() => {
      setIsFadingOut(true);
    }, 5000);

    const clearTimer = setTimeout(() => {
      setError(null);
      setSuccessMessage(null);
      setIsFadingOut(false);
    }, 5500);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(clearTimer);
    };
  }, [error, successMessage]);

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
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadPackages();
    void loadActiveQuota();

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

  const bestValuePkgId = useMemo(() => {
    if (packages.length <= 1) return null;
    let bestId = packages[0].id;
    let minCost = packages[0].price / (packages[0].credits || 1);
    packages.forEach((p) => {
      const cost = p.price / (p.credits || 1);
      if (cost < minCost) {
        minCost = cost;
        bestId = p.id;
      }
    });
    return bestId;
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

  // Tính toán danh hiệu (Badge) tự động: Phổ Biến Nhất, Tiết Kiệm Nhất
  const processedMonthlyPlans = useMemo(() => {
    if (monthlyPlans.length === 0) return [];

    let bestValueId: string | null = null;
    let minCost = Infinity;

    if (monthlyPlans.length > 1) {
      monthlyPlans.forEach((p) => {
        const cost = p.price / (p.creditsAmount || 1);
        if (cost < minCost) {
          minCost = cost;
          bestValueId = p.id;
        }
      });
    }

    return monthlyPlans.map((plan) => {
      const nameLower = plan.name.toLowerCase();
      const isPopular =
        plan.isPopular ||
        nameLower.includes('tiêu chuẩn') ||
        nameLower.includes('cơ bản') ||
        nameLower.includes('phổ biến');
      const isBestValue =
        !isPopular &&
        (plan.id === bestValueId ||
          nameLower.includes('chuyên sâu') ||
          nameLower.includes('tiết kiệm'));

      let badgeText: string | null = null;
      let badgeBg = '';

      if (isPopular) {
        badgeText = 'Phổ Biến Nhất';
        badgeBg = 'bg-[#0878EE]';
      } else if (isBestValue) {
        badgeText = 'Tiết Kiệm Nhất';
        badgeBg = 'bg-amber-500';
      } else if (plan.badgeText && plan.badgeText.trim() && plan.badgeText.trim() !== '-') {
        badgeText = plan.badgeText.trim();
        badgeBg = 'bg-blue-600';
      }

      return {
        ...plan,
        isPopular,
        isBestValue,
        badgeText,
        badgeBg,
      };
    });
  }, [monthlyPlans]);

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

  const handleClickMonthlyPlan = (plan: SubscriptionPlanItem) => {
    if (hasActiveSubscription && activePlanId === plan.id.toLowerCase()) {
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

        {/* Thông báo */}
        {(successMessage || error) && (
          <div className={`jx-cp-alerts${isFadingOut ? ' is-fading' : ''}`}>
            {successMessage && (
              <Alert
                tone="success"
                title={successMessage}
                action={
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button variant="secondary" size="sm" onClick={() => navigate('/subscription')}>
                      Xem gói &amp; hạn mức
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => navigate('/credits/history')}>
                      Lịch sử
                    </Button>
                  </div>
                }
              />
            )}
            {error && <Alert tone="danger" title={error} />}
          </div>
        )}

        {/* 3. Gói hội viên theo tháng */}
        <section className="jx-um-sec" aria-labelledby="cp-1">
          <div className="jx-um-line" style={{ alignItems: 'center' }}>
            <div>
              <h2 id="cp-1" className="jx-um-h">Gói hội viên theo tháng</h2>
              <p className="jx-um-muted">Hạn mức tự hồi phục sau mỗi 5 giờ và mỗi tuần, gia hạn hàng tháng.</p>
            </div>
            <Badge tone="info" icon="autorenew">Tự hồi phục</Badge>
          </div>

          {processedMonthlyPlans.length === 0 ? (
            <p className="jx-cp-state">Hiện chưa có gói hội viên nào khả dụng.</p>
          ) : (
            <div className="jx-cp-list">
              {processedMonthlyPlans.map((plan) => {
                const isOwnedPlan = hasActiveSubscription && activePlanId === plan.id.toLowerCase();
                const expiryText = formatExpiryDate(activeQuota?.subscriptionExpiresAt);
                const daysLeft = activeQuota?.subscriptionDaysRemaining;

                return (
                  <div key={plan.id} className="jx-cp-row">
                    <div>
                      <h3 className="jx-cp-name">
                        {plan.name}
                        {isOwnedPlan ? (
                          <Badge tone="success" icon="check_circle">Đang sở hữu</Badge>
                        ) : (
                          plan.badgeText && (
                            <Badge tone={plan.isPopular ? 'ai' : plan.isBestValue ? 'success' : 'neutral'}>
                              {plan.badgeText}
                            </Badge>
                          )
                        )}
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
                    </div>
                    <div className="jx-cp-buy">
                      <div className="jx-cp-price">
                        <b>{formatVnd(plan.price)}</b>
                        <span>
                          / tháng · {plan.unitPriceText || `~${Math.round(plan.price / (plan.creditsAmount || 1)).toLocaleString('vi-VN')} đ / credit`}
                        </span>
                      </div>
                      <Button
                        variant={isOwnedPlan ? 'secondary' : plan.isPopular ? 'primary' : 'secondary'}
                        size="md"
                        icon={isOwnedPlan ? 'check_circle' : undefined}
                        loading={subscribingPlanId === plan.id}
                        disabled={anyBusy || isOwnedPlan}
                        onClick={() => handleClickMonthlyPlan(plan)}
                      >
                        {isOwnedPlan
                          ? 'Đang sở hữu'
                          : subscribingPlanId === plan.id
                          ? 'Đang kích hoạt…'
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
          <div className="jx-um-line" style={{ alignItems: 'center' }}>
            <div>
              <h2 id="cp-2" className="jx-um-h">Gói nạp credit (dùng vĩnh viễn)</h2>
              <p className="jx-um-muted">Thanh toán chuyển khoản quét mã VietQR qua PayOS, cộng credit ngay sau khi thanh toán.</p>
            </div>
            <Badge tone="success" icon="lock">Bảo mật PayOS</Badge>
          </div>

          {isLoading ? (
            <p className="jx-cp-state" role="status">
              <Icon name="progress_activity" size={18} spin /> Đang tải danh sách gói nạp…
            </p>
          ) : packages.length === 0 ? (
            <p className="jx-cp-state">Hiện chưa có gói credit nào khả dụng. Vui lòng quay lại sau.</p>
          ) : (
            <div className="jx-cp-list">
              {packages.map((pkg) => {
                const nameLower = pkg.name.toLowerCase();
                const unitPrice = Math.round(pkg.price / (pkg.credits || 1));
                const isPopular = nameLower.includes('tiêu chuẩn') || nameLower.includes('phổ biến');
                const isBestValue =
                  !isPopular &&
                  (pkg.id === bestValuePkgId || nameLower.includes('chuyên sâu') || nameLower.includes('tiết kiệm'));

                return (
                  <div key={pkg.id} className="jx-cp-row">
                    <div>
                      <h3 className="jx-cp-name">
                        {pkg.name}
                        {isPopular && <Badge tone="ai">Phổ biến nhất</Badge>}
                        {isBestValue && <Badge tone="success">Tiết kiệm nhất</Badge>}
                      </h3>
                      <p className="jx-cp-meta">
                        {pkg.credits.toLocaleString('vi-VN')} credit · ~{unitPrice.toLocaleString('vi-VN')} đ / credit · Dùng vĩnh viễn
                      </p>
                    </div>
                    <div className="jx-cp-buy">
                      <div className="jx-cp-price">
                        <b>{formatVnd(pkg.price)}</b>
                      </div>
                      <Button
                        variant={isPopular ? 'primary' : 'secondary'}
                        size="md"
                        loading={purchasingId === pkg.id}
                        disabled={anyBusy}
                        onClick={() => handlePurchase(pkg)}
                      >
                        {purchasingId === pkg.id ? 'Đang khởi tạo…' : 'Nạp'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 5. Hỗ trợ */}
        <div className="jx-cp-foot">
          <span>Gặp sự cố khi thanh toán? Liên hệ quản trị viên JCAP để được hỗ trợ.</span>
          <Link to="/credits/history" className="jx-um-link">
            Tra cứu lịch sử nạp tiền
          </Link>
        </div>
      </div>

      <ConfirmModal
        isOpen={pendingSwitchPlan !== null}
        variant="warning"
        title="Xác nhận đổi gói hội viên"
        message={
          pendingSwitchPlan
            ? `Bạn đang sở hữu ${activePlanName}${
                activeQuota?.subscriptionExpiresAt
                  ? ` (hiệu lực đến ${formatExpiryDate(activeQuota.subscriptionExpiresAt)})`
                  : ''
              }. Nếu mua ${pendingSwitchPlan.name}, gói cũ sẽ bị mất ngay khi gói mới được kích hoạt và không được cộng dồn thời hạn. Bạn có chắc muốn tiếp tục không?`
            : ''
        }
        confirmLabel="Tiếp tục mua gói mới"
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
    </div>
  );
};

