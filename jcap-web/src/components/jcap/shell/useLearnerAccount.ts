import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { creditService } from '../../../services/creditService';
import type { User } from '../../../types/auth';

function formatPlanBadgeLabel(hasActive?: boolean, planName?: string, planTier?: string): string {
  if (!hasActive) return 'Free';
  const raw = (planName || '').trim();
  if (raw) {
    const cleaned = raw
      .replace(/\s*\([^)]*\)\s*$/g, '')
      .replace(/^Gói\s+/i, '')
      .trim();
    if (cleaned) return cleaned;
  }
  const tier = (planTier || '').trim();
  if (tier && tier.toLowerCase() !== 'free') return tier;
  return 'Free';
}

/**
 * Người dùng đang đăng nhập + số dư Credit + tên gói hội viên cho thanh bên:
 * hỏi máy chủ số dư và trạng thái gói khi mở app, và cập nhật theo sự kiện 'jcap_profile_updated' / 'jcap_subscription_updated'.
 */
export function useLearnerAccount(): { user: User | null; credit: number; planLabel: string } {
  const { user: authUser } = useAuth();
  const [user, setUser] = useState<User | null>(authUser);
  const [planLabel, setPlanLabel] = useState<string>('Free');

  const refreshQuotaBadge = useCallback(() => {
    if (!localStorage.getItem('jcap_token') || authUser?.role === 'Admin') return;
    creditService
      .getQuota()
      .then((res) => {
        if (res.success && res.data) {
          setPlanLabel(
            formatPlanBadgeLabel(
              res.data.hasActiveSubscription,
              res.data.planName,
              res.data.planTier,
            ),
          );
        }
      })
      .catch(() => {});
  }, [authUser?.role]);

  useEffect(() => {
    if (authUser) {
      setUser((prev) => ({
        ...authUser,
        creditBalance: typeof prev?.creditBalance === 'number' && prev.creditBalance > 0 ? prev.creditBalance : (authUser.creditBalance ?? prev?.creditBalance),
      }));
    }
  }, [authUser]);

  useEffect(() => {
    if (!localStorage.getItem('jcap_token') || authUser?.role === 'Admin') return;
    creditService
      .getHistory(1, 1)
      .then((res) => {
        if (res.success && res.data && typeof res.data.currentCreditBalance === 'number') {
          creditService.updateLocalCreditBalance(res.data.currentCreditBalance);
          setUser((prev) => ({ ...(prev || authUser || {}), creditBalance: res.data!.currentCreditBalance }) as User);
        }
      })
      .catch(() => {});
    refreshQuotaBadge();
  }, [authUser?.role, refreshQuotaBadge]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onUpdate = (event: Event) => {
      const d = (event as CustomEvent).detail;
      if (!d) return;
      setUser((prev) => ({
        ...(prev || authUser || {}),
        id: d.id || prev?.id || authUser?.id || '',
        email: d.email || prev?.email || authUser?.email || '',
        role: d.role || prev?.role || authUser?.role || 'Learner',
        fullName: d.fullName !== undefined ? d.fullName : prev?.fullName || authUser?.fullName,
        level: d.jlptLevel || d.level || prev?.level || authUser?.level,
        avatarUrl: d.profilePictureUrl || d.avatarUrl || prev?.avatarUrl || authUser?.avatarUrl,
        creditBalance: typeof d.creditBalance === 'number' ? d.creditBalance : (prev?.creditBalance ?? authUser?.creditBalance),
      }));
    };
    const onSubscriptionUpdated = (event: Event) => {
      const d = (event as CustomEvent).detail;
      if (d && typeof d.hasActiveSubscription === 'boolean') {
        setPlanLabel(formatPlanBadgeLabel(d.hasActiveSubscription, d.planName, d.planTier));
      } else {
        refreshQuotaBadge();
      }
    };
    window.addEventListener('jcap_profile_updated', onUpdate);
    window.addEventListener('jcap_subscription_updated', onSubscriptionUpdated);
    window.addEventListener('jcap_sidebar_plan_updated', onSubscriptionUpdated);
    return () => {
      window.removeEventListener('jcap_profile_updated', onUpdate);
      window.removeEventListener('jcap_subscription_updated', onSubscriptionUpdated);
      window.removeEventListener('jcap_sidebar_plan_updated', onSubscriptionUpdated);
    };
  }, [authUser, refreshQuotaBadge]);

  const credit = useMemo(() => {
    if (typeof user?.creditBalance === 'number') return user.creditBalance;
    if (typeof authUser?.creditBalance === 'number') return authUser.creditBalance;
    return 0;
  }, [user?.creditBalance, authUser?.creditBalance]);

  return { user: user || authUser, credit, planLabel };
}
