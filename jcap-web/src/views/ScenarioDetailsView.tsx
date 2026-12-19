import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams, useParams, Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { scenarioService } from '../services/scenarioService';
import { roleplayService } from '../services/roleplayService';
import { roleplayResultService } from '../services/roleplayResultService';
import { scenarioVoiceService } from '../services/scenarioVoiceService';
import { creditService } from '../services/creditService';
import { MIN_CREDITS_REQUIRED } from '../utils/roleplayTurnGuards';
import type { UserQuota } from '../types/credit';
import { ukiyoSound } from '../utils/ukiyoSoundEngine';
import { cleanPedagogicMeaning } from '../utils/japaneseSanitizer';
import { resolveMediaUrl } from '../utils/apiBase';
import { useAuth } from '../contexts/AuthContext';
import { usePhoneViewport } from '../hooks/usePhoneViewport';
import { LivingAvatar } from '../components/roleplay/LivingAvatar';
import { AlertCircleIcon, RefreshIcon, CompassIcon, VolumeIcon } from '../components/common/Icons';
import type { ScenarioDetails, ScenarioLevelConfiguration } from '../types/scenarioDetails';
import type { ActiveRoleplaySessionDto } from '../types/roleplay';

interface LevelStyleMeta {
  bg: string;
  text: string;
  border: string;
  ring: string;
  accent: string;
  badgeLabel: string;
  descLabel: string;
}

const levelMeta: Record<ScenarioLevelConfiguration['jlptLevel'], LevelStyleMeta> = {
  N5: {
    bg: 'bg-[var(--n5-soft)]',
    text: 'text-[var(--n5)]',
    border: 'border-[var(--n5)]/25',
    ring: 'ring-emerald-500',
    accent: 'var(--n5)',
    badgeLabel: 'JLPT N5',
    descLabel: 'Cơ bản',
  },
  N4: {
    bg: 'bg-[var(--n4-soft)]',
    text: 'text-[var(--n4)]',
    border: 'border-[var(--n4)]/25',
    ring: 'ring-sky-500',
    accent: 'var(--n4)',
    badgeLabel: 'JLPT N4',
    descLabel: 'Sơ trung',
  },
  N3: {
    bg: 'bg-[var(--n3-soft)]',
    text: 'text-[var(--n3)]',
    border: 'border-[var(--n3)]/25',
    ring: 'ring-purple-500',
    accent: 'var(--n3)',
    badgeLabel: 'JLPT N3',
    descLabel: 'Trung cấp',
  },
};

// Thứ tự cấp độ JLPT từ thấp đến cao (cơ bản -> nâng cao)
const jlptRank: Record<string, number> = {
  N5: 1,
  N4: 2,
  N3: 3,
  N2: 4,
  N1: 5,
};

const sortLevelsByRank = (levels: ScenarioLevelConfiguration[]): ScenarioLevelConfiguration[] => {
  return [...levels].sort((a, b) => {
    const rankA = jlptRank[a.jlptLevel] ?? 99;
    const rankB = jlptRank[b.jlptLevel] ?? 99;
    return rankA - rankB;
  });
};

const checkHasActiveSession = (session?: ActiveRoleplaySessionDto | null): boolean => {
  if (!session) return false;
  return session.hasActiveSession === true;
};

export const ScenarioDetailsView: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ scenarioId?: string }>();
  const { user } = useAuth();
  const isAdmin = user?.role?.toLowerCase() === 'admin';
  const mobile = usePhoneViewport() && !isAdmin;

  // Ưu tiên param trong URL > state > fallback 1
  const rawId = params.scenarioId || (location.state as { scenarioId?: number } | null)?.scenarioId;
  const scenarioId = Number(rawId) > 0 ? Number(rawId) : 1;

  const [searchParams] = useSearchParams();
  const rawReturnUrl = searchParams.get('return');
  const requestedLevelParam = searchParams.get('level')?.trim().toUpperCase() || null;
  const returnUrl = rawReturnUrl && rawReturnUrl.startsWith('/') && !rawReturnUrl.startsWith('//')
    ? rawReturnUrl
    : ((location.state as any)?.returnUrl ?? null);
  const scenarioListUrl = (location.state as { scenarioListUrl?: string } | null)?.scenarioListUrl;
  const backToList = returnUrl || scenarioListUrl || '/scenarios';
  const isRecommendationReturn = backToList.split('?')[0] === '/learning/recommendations';
  const isPlanReturn = backToList === '/learning/plan';
  const backLabel = isPlanReturn ? 'Kế hoạch học' : isRecommendationReturn ? 'Đề xuất luyện tập' : returnUrl ? 'Bản đồ Khám phá' : 'Thư viện tình huống';

  const [scenario, setScenario] = useState<ScenarioDetails | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveRoleplaySessionDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeLevel, setActiveLevel] = useState<ScenarioLevelConfiguration['jlptLevel']>('N5');
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    targetLevel: string;
    isSwitchingLevel: boolean;
  } | null>(null);

  // Tab switch giữa từ vựng và ngữ pháp trọng tâm
  const [cheatsheetTab, setCheatsheetTab] = useState<'vocab' | 'grammar'>('vocab');
  const isBlindRequested = searchParams.get('mode') === 'blind' || searchParams.get('blind') === 'true';

  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      setIsLoading(true);
      setError(null);

      const [scenarioRes, sessionRes] = await Promise.all([
        scenarioService.getDetails(scenarioId),
        roleplayService.getActiveSession(scenarioId),
      ]);

      if (!isMounted) return;

      if (scenarioRes.success && scenarioRes.data) {
        setScenario(scenarioRes.data);
        const sorted = sortLevelsByRank(scenarioRes.data.levelConfigurations);
        const matchedRequestedLevel = requestedLevelParam
          ? sorted.find((l) => l.jlptLevel.toUpperCase() === requestedLevelParam)?.jlptLevel
          : undefined;
        const defaultLevel = matchedRequestedLevel || sorted[0]?.jlptLevel;
        if (defaultLevel) setActiveLevel(defaultLevel);
      } else {
        setError(scenarioRes.message || 'Không thể tải dữ liệu kịch bản.');
      }

      if (sessionRes.success && sessionRes.data) {
        setActiveSession(sessionRes.data);
        const hasActive = checkHasActiveSession(sessionRes.data);
        const sessionLevel = sessionRes.data.level || sessionRes.data.jlptLevel;
        // Nếu đang có session dở dang và URL không chỉ định cấp độ riêng, tự động chọn tab level đang dở
        if (hasActive && sessionLevel && !requestedLevelParam) {
          const matchLevel = sessionLevel as ScenarioLevelConfiguration['jlptLevel'];
          if (['N5', 'N4', 'N3'].includes(matchLevel)) {
            setActiveLevel(matchLevel);
          }
        }
      }

      setIsLoading(false);
    };

    void loadData();

    return () => {
      isMounted = false;
    };
  }, [scenarioId, requestedLevelParam]);

  const hasActiveSession = checkHasActiveSession(activeSession);
  const activeSessionId = activeSession?.activeSessionId || activeSession?.sessionId;
  const activeSessionLevel = activeSession?.level || activeSession?.jlptLevel;

  // Danh sách cấp độ được sắp xếp tăng dần theo độ khó (N5 -> N4 -> N3)
  const sortedLevelConfigurations = useMemo(() => {
    if (!scenario?.levelConfigurations) return [];
    return sortLevelsByRank(scenario.levelConfigurations);
  }, [scenario?.levelConfigurations]);

  const selectedLevel = useMemo(
    () =>
      sortedLevelConfigurations.find((level) => level.jlptLevel === activeLevel) ??
      sortedLevelConfigurations[0],
    [activeLevel, sortedLevelConfigurations]
  );

  const isSelectedLevelActive = Boolean(
    hasActiveSession && selectedLevel && selectedLevel.jlptLevel === activeSessionLevel
  );

  const targetLevelConfig = useMemo(() => {
    if (!confirmModal?.targetLevel) return null;
    return scenario?.levelConfigurations.find(
      (level) => level.jlptLevel === confirmModal.targetLevel
    );
  }, [confirmModal?.targetLevel, scenario?.levelConfigurations]);

  const [preEntryWarning, setPreEntryWarning] = useState<{
    severity: 'blocked' | 'warning';
    title: string;
    message: string;
    targetLevel: string;
    forceRestart: boolean;
    isResume: boolean;
    quota: UserQuota;
  } | null>(null);

  const executeStartSession = async (levelToStart: string, forceRestart: boolean) => {
    setIsStarting(true);
    setStartError(null);
    setPreEntryWarning(null);

    const result = await roleplayService.startSession(scenarioId, levelToStart, forceRestart);

    if (result.success && result.data) {
      setConfirmModal(null);
      const targetSessionId = result.data.sessionId || result.data.id;
      const blindSuffix = isBlindRequested ? "?mode=blind" : "";
      const returnParam = returnUrl ? `${blindSuffix ? "&" : "?"}return=${encodeURIComponent(returnUrl)}` : "";
      navigate(`/scenarios/practice/${targetSessionId}${blindSuffix}${returnParam}`);
    } else {
      setConfirmModal(null);
      setStartError(result.message || 'Không thể bắt đầu phiên luyện tập. Vui lòng thử lại.');
      setIsStarting(false);
    }
  };

  const evaluatePreEntryWarning = (
    quota: UserQuota,
    targetLevel: string,
    forceRestart: boolean,
    isResume: boolean = false,
  ): {
    severity: 'blocked' | 'warning';
    title: string;
    message: string;
    targetLevel: string;
    forceRestart: boolean;
    isResume: boolean;
    quota: UserQuota;
  } | null => {
    const hasSub = Boolean(quota.hasActiveSubscription);
    const extra = typeof quota.extraCreditBalance === 'number' ? quota.extraCreditBalance : 0;
    const autoUse = Boolean(quota.allowAutoUseExtraCredits);

    if (hasSub) {
      const remSub = Math.min(quota.fiveHourRemainingCredits ?? 0, quota.weeklyRemainingCredits ?? 0);
      if (remSub <= 0) {
        if (!autoUse) {
          return {
            severity: 'blocked',
            title: 'Đã hết hạn mức token Gói tháng',
            message: isResume
              ? `Bạn đã dùng hết hạn mức token của ${quota.planName} trong chu kỳ này và công tắc tự dùng Credit dự phòng đang TẮT. Bạn vẫn có thể tiếp tục vào xem phiên học dở hoặc qua nạp Credit.`
              : `Bạn đã dùng hết hạn mức token của ${quota.planName} trong chu kỳ này và công tắc tự dùng Credit dự phòng đang TẮT. Bạn cần bật công tắc (yêu cầu ≥ ${MIN_CREDITS_REQUIRED} credit) hoặc chờ hạn mức hồi phục mới có thể bắt đầu phiên mới.`,
            targetLevel,
            forceRestart,
            isResume,
            quota,
          };
        }
        if (extra < MIN_CREDITS_REQUIRED) {
          return {
            severity: 'blocked',
            title: 'Hết token Gói tháng & không đủ Credit dự phòng',
            message: isResume
              ? `Token gói tháng đã hết và ví Credit dự phòng đang ở dưới mức yêu cầu (${extra}/${MIN_CREDITS_REQUIRED} xu). Bạn có thể hủy, tiếp tục vào phiên học dở (nói tới khi về 0 xu) hoặc qua nạp Credit.`
              : `Token gói tháng đã hết và ví Credit dự phòng chỉ còn ${extra} xu (cần tối thiểu ${MIN_CREDITS_REQUIRED} xu để bắt đầu phiên mới). Hãy nạp thêm Credit hoặc chờ hạn mức hồi phục.`,
            targetLevel,
            forceRestart,
            isResume,
            quota,
          };
        }
        return null;
      }

      if (remSub <= 5) {
        return {
          severity: 'warning',
          title: 'Gói tháng sắp hết hạn mức token',
          message: `Hạn mức gói tháng của bạn chỉ còn ${remSub} token trong chu kỳ này (mỗi lượt thoại tốn 1–4 token). Cuộc trò chuyện có thể bị tạm dừng khi chạm trần nếu bạn chưa bật tự dùng Credit dự phòng.`,
          targetLevel,
          forceRestart,
          isResume,
          quota,
        };
      }
      return null;
    }

    // Không có gói tháng (Free / hết hạn) -> cần tối thiểu 5 credits để vào phiên mới
    if (extra < MIN_CREDITS_REQUIRED) {
      return {
        severity: 'blocked',
        title: isResume ? 'Bạn đang dưới mức Credit yêu cầu' : 'Chưa đủ Credit để bắt đầu phiên mới',
        message: isResume
          ? `Số dư ví hiện tại của bạn là ${extra} xu (dưới mức yêu cầu ${MIN_CREDITS_REQUIRED} xu). Vì bạn đang học dở phiên này, bạn vẫn có thể tiếp tục vào${extra > 0 ? ' (nói tiếp cho tới khi về 0 xu)' : ''} hoặc qua nạp thêm Credit.`
          : `Số dư ví hiện tại của bạn là ${extra} xu (cần tối thiểu ${MIN_CREDITS_REQUIRED} xu khi không có gói tháng). Hãy nạp thêm Credit hoặc đăng ký Gói hội viên trước khi bắt đầu phiên mới.`,
        targetLevel,
        forceRestart,
        isResume,
        quota,
      };
    }

    if (extra === MIN_CREDITS_REQUIRED) {
      return {
        severity: 'warning',
        title: 'Số dư Credit sắp chạm mức tối thiểu',
        message: `Bạn hiện chỉ còn đúng ${extra} xu (mỗi lượt thoại AI tốn 1–4 xu; bạn vẫn có thể nói trong phiên cho đến khi về 0 xu). Bạn nên nạp thêm Credit hoặc đăng ký Gói tháng để tránh gián đoạn.`,
        targetLevel,
        forceRestart,
        isResume,
        quota,
      };
    }

    return null;
  };

  const handleResumePractice = async () => {
    if (!activeSessionId || !selectedLevel) return;
    const returnParam = returnUrl ? `?return=${encodeURIComponent(returnUrl)}` : '';

    if (!isAdmin) {
      try {
        const quotaRes = await creditService.getQuota();
        if (quotaRes.success && quotaRes.data) {
          const warn = evaluatePreEntryWarning(quotaRes.data, selectedLevel.jlptLevel, false, true);
          if (warn) {
            setPreEntryWarning(warn);
            return;
          }
        }
      } catch {
        // Không chặn nếu lỗi mạng kiểm tra trước
      }
    }

    navigate(`/scenarios/practice/${activeSessionId}${returnParam}`);
  };

  const handleStartPractice = async (forceRestart: boolean = false, targetLevel?: string) => {
    const levelToStart = targetLevel || selectedLevel?.jlptLevel;
    if (!levelToStart) return;

    // Kiểm tra hạn mức & Credit trước khi vào phòng (chỉ áp dụng cho học viên, Admin miễn phí)
    if (!isAdmin) {
      try {
        const quotaRes = await creditService.getQuota();
        if (quotaRes.success && quotaRes.data) {
          const warn = evaluatePreEntryWarning(quotaRes.data, levelToStart, forceRestart, false);
          if (warn) {
            setPreEntryWarning(warn);
            return;
          }
        }
      } catch {
        // Không chặn nếu lỗi mạng kiểm tra trước; backend vẫn kiểm tra khi gửi lượt thoại
      }
    }

    if (forceRestart) {
      setConfirmModal({
        targetLevel: levelToStart,
        isSwitchingLevel: Boolean(activeSessionLevel && activeSessionLevel !== levelToStart),
      });
      return;
    }

    await executeStartSession(levelToStart, false);
  };

  if (isLoading) {
    return (
      <div className="min-h-[60vh] bg-transparent px-4 py-20 flex flex-col items-center justify-center text-center">
        <div className="relative flex items-center justify-center">
          <div className="h-14 w-14 rounded-full border-4 border-[var(--line)] border-t-[var(--ai)] animate-spin" />
          <span className="absolute text-xs font-sans font-bold text-[var(--ai)]">AI</span>
        </div>
        <p className="mt-5 text-sm font-sans font-bold tracking-wide text-[var(--sumi)]">
          Đang nạp dữ liệu kịch bản hội thoại...
        </p>
        <p className="mt-1 text-xs text-[var(--sumi-faint)]">
          Chuẩn bị bối cảnh, nhiệm vụ thực chiến và nhân vật đàm thoại
        </p>
      </div>
    );
  }

  if (error || !scenario || !selectedLevel) {
    return (
      <div className="min-h-[60vh] bg-transparent px-4 py-16">
        <div className="mx-auto w-full max-w-xl rounded-3xl border border-[var(--danger)]/30 bg-[var(--paper-50)] p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--danger-soft)] text-2xl text-[var(--danger)]">
            <AlertCircleIcon className="w-8 h-8 text-[var(--danger)]" />
          </div>
          <h2 className="mt-4 text-lg font-bold font-sans text-[var(--sumi)]">
            Không thể tải thông tin kịch bản
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[var(--sumi-muted)]">
            {error || 'Kịch bản yêu cầu không tồn tại hoặc đã được chuyển vào kho lưu trữ.'}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button type="button" onClick={() => navigate(backToList)} className="shadow-xs">
              ← Quay lại {isPlanReturn || isRecommendationReturn || returnUrl ? backLabel : 'Thư viện kịch bản'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const currentMeta = levelMeta[selectedLevel.jlptLevel] || levelMeta.N5;
  const missionsCount = Math.max(1, selectedLevel.missions?.length ?? 3);
  const basePerMission =
    selectedLevel.jlptLevel === 'N3' ? 2.6 : selectedLevel.jlptLevel === 'N4' ? 2.0 : 1.5;
  const knowledgeCount =
    (selectedLevel.targetVocabularies?.length ?? 0) + (selectedLevel.targetGrammars?.length ?? 0);
  const complexityBonus = Math.min(3, Math.floor(knowledgeCount / 8));
  const minMinutes = Math.max(3, Math.round(missionsCount * basePerMission));
  const maxMinutes = Math.max(minMinutes + 2, Math.round(minMinutes * 1.45) + complexityBonus);
  const isActiveSessionMissionsDone = Boolean(
    isSelectedLevelActive &&
      activeSession &&
      (activeSession.totalMissionsCount ?? 0) > 0 &&
      (activeSession.completedMissionsCount ?? 0) >= (activeSession.totalMissionsCount ?? 0)
  );

  const handleFinalizeCompletedActiveSession = async () => {
    if (!activeSessionId || isStarting) return;
    setIsStarting(true);
    setStartError(null);
    try {
      const res = await roleplayResultService.completeSession(activeSessionId);
      if (res.success && res.data) {
        const rawData = res.data as any;
        const resolvedResultId =
          rawData?.resultId ??
          rawData?.id ??
          rawData?.data?.resultId ??
          rawData?.data?.id ??
          activeSessionId;
        const targetPath = returnUrl
          ? `/roleplay/results/${resolvedResultId}?justCompleted=true&return=${encodeURIComponent(returnUrl)}`
          : `/roleplay/results/${resolvedResultId}?justCompleted=true`;
        navigate(targetPath);
      } else {
        setStartError(res.message || 'Không thể tổng kết phiên hội thoại.');
      }
    } catch {
      setStartError('Không thể kết nối máy chủ để tổng kết phiên.');
    } finally {
      setIsStarting(false);
    }
  };

  const practiceActions = (
    <>
      {startError && (
        <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger)] space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <AlertCircleIcon className="w-4 h-4 text-[var(--danger)] shrink-0" />
            <span>Không thể khởi tạo phòng:</span>
          </p>
          <p className="leading-relaxed">{startError}</p>
          {startError.includes('credit') && !isAdmin && (
            <Link
              to="/credits"
              className="inline-block pt-0.5 font-bold text-[var(--ai)] hover:underline"
            >
              Nạp thêm Credits tại đây →
            </Link>
          )}
        </div>
      )}

      {/* Primary CTA — dùng màu chàm chuẩn JCAP var(--ai) thay xanh chói rời rạc */}
      <div className="space-y-1.5 pt-0.5">
        <button
          type="button"
          className={`${mobile ? 'min-h-12 ' : ''}w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ai)] hover:bg-[var(--ai-hover)] px-4 py-2.5 text-sm font-bold text-[var(--on-ai)] shadow-sm transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer`}
          disabled={isStarting}
          onClick={() => {
            ukiyoSound.playTaikoThud();
            if (isActiveSessionMissionsDone) {
              void handleFinalizeCompletedActiveSession();
            } else if (isSelectedLevelActive) {
              void handleResumePractice();
            } else if (hasActiveSession) {
              handleStartPractice(true, selectedLevel.jlptLevel);
            } else {
              handleStartPractice(false, selectedLevel.jlptLevel);
            }
          }}
        >
          {isStarting ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              <span>Đang thiết lập phòng thoại...</span>
            </>
          ) : isActiveSessionMissionsDone ? (
            <span>Chốt & Xem kết quả (JLPT {selectedLevel.jlptLevel}) →</span>
          ) : isSelectedLevelActive ? (
            <span>Tiếp tục phiên này (JLPT {selectedLevel.jlptLevel}) →</span>
          ) : hasActiveSession ? (
            <span>Bắt đầu phiên mới (JLPT {selectedLevel.jlptLevel}) →</span>
          ) : (
            <span>Bắt đầu hội thoại (JLPT {selectedLevel.jlptLevel}) →</span>
          )}
        </button>

        {isSelectedLevelActive && (
          <button
            type="button"
            disabled={isStarting}
            onClick={() => handleStartPractice(true, selectedLevel.jlptLevel)}
            className={`${mobile ? 'min-h-11 ' : ''}w-full text-center text-xs font-semibold text-[var(--sumi-faint)] hover:text-red-600 py-1 transition active:scale-95 cursor-pointer`}
          >
            {isActiveSessionMissionsDone
              ? `Bắt đầu phiên mới (JLPT ${selectedLevel.jlptLevel})`
              : `Làm lại từ đầu (JLPT ${selectedLevel.jlptLevel})`}
          </button>
        )}

        <p className="text-center text-[11px] text-[var(--sumi-faint)] pt-0.5">
          {isAdmin
            ? 'Chế độ Quản trị · Không trừ credit'
            : isSelectedLevelActive
              ? 'Tiếp tục phiên không trừ thêm phí mở phòng'
              : 'Tính credit tự động theo lượt thoại thực tế'}
        </p>
      </div>
    </>
  );

  return (
    <div className="relative mx-auto flex w-full max-w-[1160px] flex-col gap-4 bg-transparent pb-10 select-none text-[var(--sumi)]">
      {/* Top Breadcrumb Bar — tinh gọn, không vạch ngăn thừa */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => navigate(backToList)}
            className="group inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--paper-50)] px-3 py-1.5 text-xs font-semibold text-[var(--sumi-muted)] transition-all hover:border-[var(--ai)] hover:text-[var(--ai)] shadow-2xs active:scale-95 cursor-pointer"
          >
            <span className="transition-transform group-hover:-translate-x-0.5" aria-hidden="true">←</span>
            <span>{backLabel}</span>
          </button>
          <span className="text-xs text-[var(--sumi-faint)]">/</span>
          <span className="text-xs font-semibold text-[var(--sumi-muted)] truncate max-w-[220px] sm:max-w-sm">
            {scenario.title}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-[var(--line)] bg-[var(--paper-50)] px-2.5 py-1 font-mono text-[11px] font-bold text-[var(--ai)]">
            {scenario.scenarioCode || `SCN_${scenario.id}`}
          </span>

          {isAdmin && (
            <Link
              to={`/admin/scenarios/edit/${scenario.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--warning)]/35 bg-[var(--warning-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--warning)] transition hover:opacity-90 active:scale-95"
              title="Mở trong hệ thống CMS Quản trị"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
              <span>Chỉnh sửa CMS</span>
            </Link>
          )}
        </div>
      </div>

      {/* Main 2-Column Responsive Layout — giữ 2 cột từ lg (1024px+) cho laptop & desktop */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] items-start">

        {/* Left Column: 2 khối liền mạch (Overview+Setup + Missions), bỏ box-in-box thừa */}
        <div className="min-w-0 space-y-4">

          {/* Khối 1: Hero & Thiết lập cấp độ Hợp nhất (Zero trùng lặp, liền mạch 1 bề mặt) */}
          <section className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--paper-50)] shadow-xs">
            {/* Phần 1A: Scenario Identity Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-5 p-4 sm:p-5">
              <div className="relative group overflow-hidden rounded-xl border border-[var(--line)]/80 bg-[var(--paper-100)] w-full sm:w-32 md:w-36 aspect-[16/9] sm:aspect-square shrink-0">
                <img
                  src={resolveMediaUrl(scenario.thumbnail) || '/images/scenario-placeholder.svg'}
                  alt={scenario.title}
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/images/scenario-placeholder.svg';
                  }}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </div>

              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ai)]">
                  Hội thoại AI phản xạ · Thực chiến
                </span>

                <h1 className="mt-1 text-xl sm:text-2xl font-extrabold font-sans text-[var(--sumi)] leading-snug tracking-tight">
                  {scenario.title}
                </h1>

                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--sumi-muted)] line-clamp-3">
                  {scenario.description}
                </p>
              </div>
            </div>

            {/* Phần 1B: Bộ chọn cấp độ tích hợp (1 vị trí duy nhất, không lặp lại) */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)]/70 bg-[var(--paper-100)]/60 px-4 sm:px-5 py-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[var(--sumi)]">Cấp độ luyện tập:</span>
                <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${currentMeta.bg} ${currentMeta.text} ${currentMeta.border}`}>
                  {currentMeta.descLabel}
                </span>
              </div>

              <div
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--paper-100)] p-1 border border-[var(--line)]/80"
                role="tablist"
                aria-label="Chọn cấp độ JLPT"
              >
                {sortedLevelConfigurations.map((level) => {
                  const isSelected = activeLevel === level.jlptLevel;
                  const isLevelInProgress = hasActiveSession && activeSessionLevel === level.jlptLevel;
                  const meta = levelMeta[level.jlptLevel] || levelMeta.N5;
                  return (
                    <button
                      key={level.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => {
                        setActiveLevel(level.jlptLevel);
                        setStartError(null);
                      }}
                      className={`relative inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                        isSelected
                          ? `bg-[var(--paper-50)] ${meta.text} shadow-2xs ring-1 ring-[var(--line)]`
                          : 'text-[var(--sumi-muted)] hover:text-[var(--sumi)]'
                      }`}
                    >
                      <span>JLPT {level.jlptLevel}</span>
                      {isLevelInProgress && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-amber-500"
                          title="Đang có phiên dở dang ở cấp độ này"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {mobile && <div className="space-y-2 border-t border-[var(--line)]/70 p-4">{practiceActions}</div>}

            {/* Phần 1C: Nhân vật & Bối cảnh chia ngăn mảnh trên cùng bề mặt (bỏ box lồng box) */}
            <div className="grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--line)]/70 border-t border-[var(--line)]/70">
              {/* Người đối thoại AI */}
              <div className="p-4 sm:px-5 sm:py-4 flex items-start gap-3">
                <LivingAvatar
                  size="sm"
                  avatarState="idle"
                  personaName={selectedLevel.aiPersona}
                  scenarioTitle={scenario.title}
                  hideLabel
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--sumi-faint)]">
                    Người đối thoại
                  </p>
                  <h3 className="text-[13px] font-bold font-sans text-[var(--sumi)] leading-snug mt-0.5">
                    {selectedLevel.aiPersona}
                  </h3>
                </div>
              </div>

              {/* Bối cảnh giao tiếp */}
              <div className="p-4 sm:px-5 sm:py-4 flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--warning-soft)] text-[var(--warning)] border border-[var(--warning)]/30 mt-0.5">
                  <CompassIcon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--sumi-faint)]">
                    Bối cảnh tình huống
                  </p>
                  <h3 className="text-[13px] font-bold font-sans text-[var(--sumi)] leading-snug mt-0.5 break-words" title={selectedLevel.title}>
                    {selectedLevel.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--sumi-muted)] break-words">
                    {selectedLevel.description}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Khối 2: Nhiệm vụ cần hoàn thành — Checklist liền mạch dễ quét */}
          <section className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--paper-50)] shadow-xs">
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-[var(--line)]/70">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold font-sans text-[var(--sumi)]">
                  Nhiệm vụ cần hoàn thành
                </h2>
                <span className="hidden sm:inline text-xs text-[var(--sumi-faint)]">
                  · Hoàn thành lần lượt trong hội thoại
                </span>
              </div>
              <span className="rounded-lg bg-[var(--ai-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--ai)] shrink-0">
                {selectedLevel.missions.length} mục tiêu
              </span>
            </div>

            <div className="divide-y divide-[var(--line)]/60">
              {selectedLevel.missions.map((mission, idx) => (
                <div
                  key={mission.id}
                  className="group flex items-center gap-3 px-4 sm:px-5 py-3 transition-colors hover:bg-[var(--paper-100)]/70"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--paper-100)] font-mono text-[11px] font-bold text-[var(--sumi-muted)] border border-[var(--line)] group-hover:border-[var(--ai)]/50 group-hover:text-[var(--ai)] group-hover:bg-[var(--ai-soft)] transition-colors">
                    {String(mission.order || idx + 1).padStart(2, '0')}
                  </span>

                  <p className="min-w-0 flex-1 text-[13px] sm:text-sm font-medium text-[var(--sumi)] leading-snug">
                    {mission.content}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Launchpad & Preparation Reference — cân nhịp với cột trái */}
        <aside className="space-y-4 lg:sticky lg:top-5 self-start">

          {/* Main Action Launchpad */}
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--paper-50)] p-4 sm:p-5 shadow-xs space-y-3.5">
            {/* Resume Notice nhỏ gọn nếu có phiên dở ở cấp khác */}
            {hasActiveSession && activeSessionId && !isSelectedLevelActive && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning-soft)] px-3 py-2 text-[11px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--warning)] shrink-0" />
                  <span className="font-semibold text-[var(--warning)] truncate">
                    Đang dở phiên JLPT {activeSessionLevel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (activeSessionLevel === 'N5' || activeSessionLevel === 'N4' || activeSessionLevel === 'N3') {
                      setActiveLevel(activeSessionLevel);
                    }
                  }}
                  className="font-bold text-[var(--warning)] hover:opacity-80 underline shrink-0 cursor-pointer"
                >
                  Mở →
                </button>
              </div>
            )}

            {/* Header Launchpad */}
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--sumi-faint)]">
                  Thiết lập phiên thoại
                </p>
                <div className="flex items-center gap-2 mt-0.5">
                  <h3 className="text-lg font-extrabold font-sans text-[var(--sumi)]">
                    JLPT {selectedLevel.jlptLevel}
                  </h3>
                  <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                    isActiveSessionMissionsDone
                      ? 'bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/30'
                      : isSelectedLevelActive
                      ? 'bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning)]/30'
                      : `${currentMeta.bg} ${currentMeta.text} ${currentMeta.border}`
                  }`}>
                    {isActiveSessionMissionsDone
                      ? 'Đã hoàn thành mục tiêu'
                      : isSelectedLevelActive
                      ? 'Đang dở dang'
                      : currentMeta.descLabel.split(' (')[0]}
                  </span>
                </div>
              </div>

              <span className="text-[11px] font-semibold text-[var(--sumi-muted)] bg-[var(--paper-100)] border border-[var(--line)] rounded-lg px-2 py-1">
                {minMinutes}–{maxMinutes} phút
              </span>
            </div>

            {/* Progress Breakdown khi có phiên đang dở ở cấp độ này */}
            {isSelectedLevelActive && activeSession && (
              <div className="rounded-xl bg-[var(--paper-100)] p-3 space-y-1.5 border border-[var(--line)]/80 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-[var(--sumi-muted)] font-medium">Tiến độ phiên hiện tại</span>
                  <span className="font-bold text-[var(--success)]">
                    {activeSession.completedMissionsCount ?? 0}/{activeSession.totalMissionsCount ?? 0} nhiệm vụ · {activeSession.messageCount ?? 0} lượt
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--paper-200)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--success)] rounded-full transition-all duration-500"
                    style={{
                      width: `${activeSession.totalMissionsCount
                        ? Math.min(100, Math.round(((activeSession.completedMissionsCount ?? 0) / activeSession.totalMissionsCount) * 100))
                        : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Quick Session Specs — gọn 2 dòng nhẹ nhàng thay vì bảng rườm rà */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center rounded-md bg-[var(--paper-100)] px-2 py-1 font-medium text-[var(--sumi-muted)]">
                Đối thoại rảnh tay
              </span>
              <span className="inline-flex items-center rounded-md bg-[var(--success-soft)] px-2 py-1 font-medium text-[var(--success)]">
                Chấm điểm tự động sau phiên
              </span>
            </div>

            {!mobile && practiceActions}
          </section>

          {/* Kiến thức trọng tâm — Gọn theo danh sách mảnh (list-divided), bỏ card lồng card */}
          <section className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--paper-50)] shadow-xs">
            <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-[var(--line)]/70 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold font-sans text-[var(--sumi)]">
                  Kiến thức trọng tâm
                </h3>
                <span className="text-[11px] font-semibold text-[var(--sumi-faint)]">
                  Chuẩn bị nhanh
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--paper-100)] p-1 border border-[var(--line)]/80 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setCheatsheetTab('vocab')}
                  className={`py-1.5 px-2 rounded-lg transition-all cursor-pointer ${
                    cheatsheetTab === 'vocab'
                      ? 'bg-[var(--paper-50)] text-[var(--ai)] shadow-2xs'
                      : 'text-[var(--sumi-muted)] hover:text-[var(--sumi)]'
                  }`}
                >
                  Từ vựng ({selectedLevel.targetVocabularies.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCheatsheetTab('grammar')}
                  className={`py-1.5 px-2 rounded-lg transition-all cursor-pointer ${
                    cheatsheetTab === 'grammar'
                      ? 'bg-[var(--paper-50)] text-[var(--ai)] shadow-2xs'
                      : 'text-[var(--sumi-muted)] hover:text-[var(--sumi)]'
                  }`}
                >
                  Ngữ pháp ({selectedLevel.targetGrammars.length})
                </button>
              </div>
            </div>

            {/* Tab Content: Vocabularies */}
            {cheatsheetTab === 'vocab' && (
              <div className="divide-y divide-[var(--line)]/60 max-h-[340px] overflow-y-auto px-4 sm:px-5">
                {selectedLevel.targetVocabularies.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--sumi-faint)]">
                    Chưa có từ vựng chỉ định cho cấp độ này.
                  </p>
                ) : (
                  selectedLevel.targetVocabularies.map((vocab) => {
                    const posMatch = vocab.meaning.match(/\[(.*?)\]/);
                    const parts = vocab.meaning.split('•').map((p) => p.trim());
                    const mainMeaning = cleanPedagogicMeaning(vocab.meaning);
                    const example = parts.length > 2 ? parts.slice(2).join(' • ') : null;

                    return (
                      <div key={vocab.id} className="py-3 first:pt-3.5 last:pb-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2 flex-wrap">
                              <ruby className="text-[15px] font-bold text-[var(--sumi)] font-jp">
                                {vocab.word}
                                {vocab.reading && <rt className="text-[10px] text-[var(--ai)] font-normal">{vocab.reading}</rt>}
                              </ruby>
                              {posMatch && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--paper-100)] text-[var(--sumi-muted)]">
                                  {posMatch[1]}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs text-[var(--sumi)] font-medium leading-snug">
                              {mainMeaning}
                            </p>
                            {example && (
                              <p className="mt-1 text-[11px] text-[var(--sumi-muted)] font-jp leading-snug">
                                {example}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => void scenarioVoiceService.playAiSpeech(vocab.word, 2)}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--paper-100)] text-[var(--ai)] transition hover:bg-[var(--ai)] hover:text-[var(--on-ai)] active:scale-90 cursor-pointer mt-0.5"
                            title="Nghe phát âm chuẩn Tokyo"
                            aria-label={`Nghe phát âm ${vocab.word}`}
                          >
                            <VolumeIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Tab Content: Grammars */}
            {cheatsheetTab === 'grammar' && (
              <div className="divide-y divide-[var(--line)]/60 max-h-[340px] overflow-y-auto px-4 sm:px-5">
                {selectedLevel.targetGrammars.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--sumi-faint)]">
                    Chưa có cấu trúc ngữ pháp chỉ định cho cấp độ này.
                  </p>
                ) : (
                  selectedLevel.targetGrammars.map((grammar) => {
                    const formulaMatch = grammar.meaning.match(/\[(.*?)\]/);
                    const cleanMeaning = cleanPedagogicMeaning(grammar.meaning);

                    return (
                      <div key={grammar.id} className="py-3 first:pt-3.5 last:pb-3.5 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap justify-between">
                          <p className="font-bold font-mono text-xs text-[var(--ai)]">
                            {grammar.pattern}
                          </p>
                          <div className="flex items-center gap-1.5">
                            {formulaMatch && (
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--ai-soft)] text-[var(--ai)] font-medium">
                                {formulaMatch[1]}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => void scenarioVoiceService.playAiSpeech(
                                grammar.exampleSentence || grammar.pattern, 2
                              )}
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--paper-100)] text-[var(--ai)] transition hover:bg-[var(--ai)] hover:text-[var(--on-ai)] active:scale-90 cursor-pointer"
                              title={`Nghe câu mẫu: ${grammar.exampleSentence || grammar.pattern}`}
                              aria-label={`Nghe phát âm mẫu ${grammar.pattern}`}
                            >
                              <VolumeIcon className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-[var(--sumi-muted)] font-medium leading-snug">
                          {cleanMeaning}
                        </p>
                        {grammar.exampleSentence && (
                          <p className="text-[11px] text-[var(--sumi)] font-jp leading-snug bg-[var(--paper-100)] rounded-lg px-2.5 py-1.5 border border-[var(--line)]/60">
                            {grammar.exampleSentence}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </section>
        </aside>
      </div>

        {/* Confirmation Modal for Resetting / Switching Level */}
        {confirmModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fade-in"
            onClick={() => !isStarting && setConfirmModal(null)}
          >
            <div
              className="w-full max-w-md rounded-3xl bg-[var(--paper-50)] p-6 shadow-2xl border border-[var(--line)] space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xl ${confirmModal.isSwitchingLevel
                      ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                      : 'bg-[var(--ai-soft)] text-[var(--ai)]'
                    }`}
                >
                  {confirmModal.isSwitchingLevel ? (
                    <svg className="w-5 h-5 text-[var(--warning)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m16 3 4 4-4 4" />
                      <path d="M20 7H4" />
                      <path d="m8 21-4-4 4-4" />
                      <path d="M4 17h16" />
                    </svg>
                  ) : (
                    <RefreshIcon className="w-5 h-5 text-[var(--ai)]" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold font-sans text-[var(--sumi)]">
                    {confirmModal.isSwitchingLevel
                      ? 'Chuyển sang cấp độ mới?'
                      : isAdmin
                        ? 'Làm lại phiên kiểm thử?'
                        : 'Làm lại từ đầu phiên luyện tập?'}
                  </h3>
                  <p className="text-xs text-[var(--sumi-faint)] truncate max-w-xs">
                    Kịch bản: {scenario.title}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-[var(--paper-100)] p-4 text-xs space-y-2 border border-[var(--line)]">
                {confirmModal.isSwitchingLevel ? (
                  <>
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--sumi-faint)]">Phiên đang dở dang:</span>
                      <span className="font-semibold text-[var(--warning)]">
                        JLPT {activeSessionLevel} ({activeSession?.completedMissionsCount ?? 0}/{activeSession?.totalMissionsCount ?? 0} nhiệm vụ)
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--sumi-faint)]">Cấp độ mới sẽ bắt đầu:</span>
                      <span className="font-bold text-[var(--ai)]">JLPT {confirmModal.targetLevel}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--sumi-faint)]">Chi phí lượt thoại:</span>
                      <span className="font-medium text-[var(--sumi)]">
                        {isAdmin
                          ? 'Miễn phí (Admin)'
                          : `Trừ theo lượt thoại thực tế`}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--sumi-faint)]">Cấp độ:</span>
                      <span className="font-bold text-[var(--ai)]">JLPT {confirmModal.targetLevel}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--sumi-faint)]">Tiến độ sẽ đặt lại:</span>
                      <span className="font-bold text-[var(--warning)]">
                        {activeSession?.completedMissionsCount ?? 0} / {activeSession?.totalMissionsCount ?? 0} nhiệm vụ đã xong
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-[var(--sumi-faint)]">Số lượt thoại:</span>
                      <span className="font-medium text-[var(--sumi)]">
                        {activeSession?.messageCount ?? 0} lượt
                      </span>
                    </div>
                  </>
                )}
              </div>

              <p className="text-xs text-[var(--sumi-muted)] leading-relaxed">
                {confirmModal.isSwitchingLevel ? (
                  <>
                    Bạn đang có phiên {isAdmin ? 'kiểm thử' : 'luyện tập'} dở dang ở cấp độ <strong>JLPT {activeSessionLevel}</strong>. Nếu bắt đầu ở <strong>JLPT {confirmModal.targetLevel}</strong>, phiên cũ sẽ kết thúc{!isAdmin && ' và bắt đầu tính credit theo lượt phiên mới'}.
                  </>
                ) : (
                  <>
                    Làm lại từ đầu sẽ <strong>đặt lại tiến trình nhiệm vụ</strong> của phiên hiện tại. Bạn có chắc chắn muốn bắt đầu lại không?
                  </>
                )}
              </p>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  disabled={isStarting}
                  className="rounded-xl border border-[var(--line)] bg-[var(--paper-50)] px-4 py-2 text-xs font-semibold text-[var(--sumi-muted)] hover:bg-[var(--paper-100)] transition disabled:opacity-50 active:scale-95"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={() => executeStartSession(confirmModal.targetLevel, true)}
                  disabled={isStarting}
                  className={`rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition disabled:opacity-50 active:scale-95 ${confirmModal.isSwitchingLevel
                      ? 'bg-[var(--ai)] hover:bg-[var(--ai-hover)] text-[var(--on-ai)]'
                      : 'bg-[var(--warning)] hover:opacity-90 text-white'
                    }`}
                >
                  {isStarting ? (
                    <span className="flex items-center gap-1.5">
                      <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                      Đang khởi tạo...
                    </span>
                  ) : confirmModal.isSwitchingLevel ? (
                    `Bắt đầu JLPT ${confirmModal.targetLevel}`
                  ) : (
                    'Xác nhận làm lại'
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Cảnh báo Credit / Hạn mức Gói tháng trước khi vào phòng luyện tập */}
        {preEntryWarning && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 font-sans">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="pre-entry-warning-title"
              className="w-full max-w-md rounded-2xl bg-[var(--paper-50)] border border-[var(--line)] p-6 shadow-xl space-y-4"
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                    preEntryWarning.severity === 'blocked'
                      ? 'bg-[var(--danger-soft)] border-[var(--danger)]/30 text-[var(--danger)]'
                      : 'bg-[var(--warning-soft)] border-[var(--warning)]/30 text-[var(--warning)]'
                  }`}
                >
                  <AlertCircleIcon className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h3 id="pre-entry-warning-title" className="text-base font-bold text-[var(--sumi)]">
                    {preEntryWarning.title}
                  </h3>
                  <p className="text-xs text-[var(--sumi-muted)] mt-0.5">
                    Cảnh báo trước khi vào phòng hội thoại (JLPT {preEntryWarning.targetLevel})
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-100)] p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-[var(--sumi-faint)]">Gói hội viên:</span>
                  <span className="font-bold text-[var(--sumi)]">
                    {preEntryWarning.quota.hasActiveSubscription
                      ? preEntryWarning.quota.planName
                      : 'Chưa kích hoạt gói tháng'}
                  </span>
                </div>
                {preEntryWarning.quota.hasActiveSubscription && (
                  <div className="flex justify-between items-center">
                    <span className="text-[var(--sumi-faint)]">Token gói còn lại (5h / tuần):</span>
                    <span className="font-bold text-[var(--warning)]">
                      {preEntryWarning.quota.fiveHourRemainingCredits} / {preEntryWarning.quota.weeklyRemainingCredits} token
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-[var(--sumi-faint)]">Số dư Credit ví:</span>
                  <span className="font-bold text-[var(--sumi)]">
                    {preEntryWarning.quota.extraCreditBalance} xu (tối thiểu {MIN_CREDITS_REQUIRED} xu)
                  </span>
                </div>
                {preEntryWarning.quota.hasActiveSubscription && (
                  <div className="flex justify-between items-center">
                    <span className="text-[var(--sumi-faint)]">Tự dùng Credit dự phòng:</span>
                    <span
                      className={`font-bold ${
                        preEntryWarning.quota.allowAutoUseExtraCredits ? 'text-[var(--success)]' : 'text-[var(--danger)]'
                      }`}
                    >
                      {preEntryWarning.quota.allowAutoUseExtraCredits ? 'Đang BẬT' : 'Đang TẮT'}
                    </span>
                  </div>
                )}
              </div>

              <p className="text-xs text-[var(--sumi-muted)] leading-relaxed">
                {preEntryWarning.message}
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPreEntryWarning(null)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--paper-50)] px-3.5 py-2 text-xs font-semibold text-[var(--sumi-muted)] hover:bg-[var(--paper-100)] transition cursor-pointer"
                >
                  Hủy
                </button>
                {(preEntryWarning.isResume || preEntryWarning.severity === 'warning') && (
                  <button
                    type="button"
                    onClick={() => {
                      const { targetLevel, forceRestart, isResume } = preEntryWarning;
                      setPreEntryWarning(null);
                      if (isResume && activeSessionId) {
                        const returnParam = returnUrl ? `?return=${encodeURIComponent(returnUrl)}` : '';
                        navigate(`/scenarios/practice/${activeSessionId}${returnParam}`);
                      } else if (forceRestart) {
                        setConfirmModal({
                          targetLevel,
                          isSwitchingLevel: Boolean(activeSessionLevel && activeSessionLevel !== targetLevel),
                        });
                      } else {
                        void executeStartSession(targetLevel, false);
                      }
                    }}
                    disabled={isStarting}
                    className="rounded-xl border border-[var(--line)] bg-[var(--paper-100)] px-3.5 py-2 text-xs font-semibold text-[var(--sumi)] hover:bg-[var(--paper-200)] transition cursor-pointer disabled:opacity-50"
                  >
                    Tiếp tục vào
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate('/credits')}
                  className="rounded-xl bg-[var(--ai)] hover:bg-[var(--ai-hover)] px-3.5 py-2 text-xs font-bold text-[var(--on-ai)] shadow-xs transition cursor-pointer"
                >
                  Qua nạp credit
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };
