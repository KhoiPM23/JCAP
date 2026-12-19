import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, CreditBadge, EmptyState, Icon, JlptBadge, SegmentedControl } from '../components/jcap';
import { useAuth } from '../contexts/AuthContext';
import { placementTestService } from '../services/placementTestService';
import { profileService } from '../services/profileService';
import { roleplayResultService } from '../services/roleplayResultService';
import { shadowingService } from '../services/shadowingService';
import { formatDateFull, formatDateTime } from '../utils/dateUtils';
import type { PlacementTestCompleteResponseDto, PlacementTestStatusDto } from '../types/placementTest';
import { resolveMediaUrl } from '../utils/apiBase';
import type { JLPTLevel, LearnerProfile } from '../types/profile';
import { useExploreJourney } from './explore/exploreStore';
import { PracticeConfirmation } from '../components/jcap/PracticeConfirmation';
import { usePhoneViewport } from '../hooks/usePhoneViewport';

/**
 * Hồ sơ học viên (design-handoff mục 5): cột trái thẻ danh tính, cột phải mục tiêu JLPT + số liệu học, thông tin tài khoản,
 * bảo mật, Gói và Credit, Đăng xuất. Dữ liệu thật từ profileService; số liệu học đọc từ lịch sử có sẵn.
 */
export const LearnerProfileView: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout, refreshUser } = useAuth();
  const mobile = usePhoneViewport();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const isAuthAdmin = user?.role?.toUpperCase() === 'ADMIN';
  const journey = useExploreJourney();
  const [profile, setProfile] = useState<LearnerProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [savingLevel, setSavingLevel] = useState(false);
  const [levelError, setLevelError] = useState<string | null>(null);
  const [roleplayCount, setRoleplayCount] = useState<number | null>(null);
  const [shadowingCount, setShadowingCount] = useState<number | null>(null);
  const [placementStatus, setPlacementStatus] = useState<PlacementTestStatusDto | null>(null);
  const [sandboxOpen, setSandboxOpen] = useState<boolean>(false);
  const [sandboxBusy, setSandboxBusy] = useState<boolean>(false);
  const [sandboxNotice, setSandboxNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [confirmSandboxResetAll, setConfirmSandboxResetAll] = useState<boolean>(false);

  const fetchProfile = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await profileService.getProfile();
      if (res.success && res.data) {
        setProfile(res.data);
      } else {
        setError(res.message || 'Không thể tải thông tin hồ sơ.');
      }
    } catch (err: any) {
      setError(err.message || 'Đã xảy ra lỗi khi kết nối máy chủ.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
    if (!isAuthAdmin) {
      // Số liệu học: số phiên Hội thoại AI và buổi Shadowing đã lưu (chỉ đọc)
      roleplayResultService
        .getHistory(1, 1)
        .then((r) => r.success && r.data && setRoleplayCount(r.data.totalCount))
        .catch(() => {});
      shadowingService
        .getHistory()
        .then((r) => r.success && r.data && setShadowingCount(r.data.length))
        .catch(() => {});
      placementTestService
        .getStatus()
        .then((r) => r.success && r.data && setPlacementStatus(r.data))
        .catch(() => {});
    }

    const handleProfileUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<LearnerProfile>;
      if (customEvent.detail && 'jlptLevel' in customEvent.detail) setProfile(customEvent.detail);
    };
    window.addEventListener('jcap_profile_updated', handleProfileUpdated);
    return () => window.removeEventListener('jcap_profile_updated', handleProfileUpdated);
  }, [isAuthAdmin]);

  // Giữ tương thích ngược nếu người dùng mở liên kết cũ /profile#radar-map
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === '#radar' || hash === '#radar-map') {
      navigate('/profile/competency', { replace: true });
    }
  }, [navigate]);

  /** Đổi mục tiêu JLPT ngay tại trang (cùng API với trang Chỉnh sửa hồ sơ) */
  const changeLevel = async (level: string) => {
    if (!profile || level === profile.jlptLevel) return;
    setSavingLevel(true);
    setLevelError(null);
    const res = await profileService.updateProfile({
      fullName: profile.fullName,
      phoneNumber: profile.phoneNumber,
      profilePictureUrl: profile.profilePictureUrl,
      jlptLevel: level as JLPTLevel,
    });
    setSavingLevel(false);
    if (res.success && res.data) setProfile(res.data);
    else setLevelError(res.message || 'Chưa đổi được mục tiêu. Hãy thử lại.');
  };

  const runPlacementSandbox = async (
    fn: () => Promise<{ success: boolean; data?: PlacementTestStatusDto; message?: string }>,
    reloadProfile: boolean = false
  ) => {
    if (sandboxBusy) return;
    setSandboxBusy(true);
    setSandboxNotice(null);
    try {
      const res = await fn();
      if (res.success && res.data) {
        setPlacementStatus(res.data);
        setSandboxNotice({ tone: 'success', text: res.message || 'Đã cập nhật trạng thái Sandbox.' });
        if (reloadProfile) {
          await fetchProfile();
          void refreshUser();
        }
      } else {
        setSandboxNotice({ tone: 'error', text: res.message || 'Không thể thực hiện thao tác Sandbox.' });
      }
    } catch {
      setSandboxNotice({ tone: 'error', text: 'Lỗi kết nối khi gọi Sandbox.' });
    } finally {
      setSandboxBusy(false);
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-[1040px] py-16 text-center text-sm text-sumi-muted" role="status">
        <Icon name="progress_activity" spin size={28} className="mx-auto mb-3 text-ai" />
        Đang tải hồ sơ…
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-[1040px] py-12">
        <EmptyState icon="error" title="Không thể tải thông tin hồ sơ" action={<Button variant="primary" onClick={fetchProfile}>Thử lại</Button>}>
          {error || 'Dữ liệu hồ sơ không tìm thấy.'}
        </EmptyState>
      </div>
    );
  }

  const isAdmin = isAuthAdmin || profile.role?.toUpperCase() === 'ADMIN';
  const avatarInitial = profile.fullName ? profile.fullName.charAt(0).toUpperCase() : 'U';
  const stamps = journey.data?.chapters.reduce((sum, c) => sum + c.stampCount, 0);
  const credit = typeof profile.creditBalance === 'number' ? profile.creditBalance : 0;

  const rows: Array<{ icon: string; label: string; value: React.ReactNode; extra?: React.ReactNode }> = [
    { icon: 'mail', label: 'Email', value: profile.email, extra: <Badge tone="success" icon="verified">Đã xác minh</Badge> },
    {
      icon: 'call',
      label: 'Số điện thoại',
      value: profile.phoneNumber || <span className="text-sumi-muted">Chưa có</span>,
      extra: !profile.phoneNumber ? (
        <Button variant="ghost" size="sm" icon="add" onClick={() => navigate('/profile/edit')}>
          Thêm số điện thoại
        </Button>
      ) : undefined,
    },
    { icon: 'calendar_month', label: 'Ngày tham gia', value: formatDateFull(profile.createdAt) },
  ];

  return (
    <div className="jx-touch-page relative bg-transparent">
      {/* Nền sóng biển nan quạt Seigaiha thanh nhã */}
      <div className="pointer-events-none absolute inset-0 -z-10 rounded-3xl seigaiha-subtle opacity-35" />
      <div className="mx-auto flex max-w-[1040px] flex-col gap-6 pb-10">
        <h1 className="m-0 text-[28px] font-bold leading-[38px]">Hồ sơ</h1>

        <div className="flex flex-wrap items-start gap-6">
          {/* Thẻ danh tính */}
          <section
            aria-label="Thông tin chính"
            className="flex max-w-[320px] flex-[1_1_280px] flex-col items-center gap-3.5 rounded-jc-xl border border-line bg-paper-50 px-6 py-7 text-center"
          >
            <div className="relative">
              {profile.profilePictureUrl ? (
                <img src={resolveMediaUrl(profile.profilePictureUrl)} alt={profile.fullName} className="h-[104px] w-[104px] rounded-full object-cover" />
              ) : (
                <span className="inline-flex h-[104px] w-[104px] items-center justify-center rounded-full bg-sora text-[40px] font-bold text-on-sora">
                  {avatarInitial}
                </span>
              )}
              <button
                type="button"
                aria-label="Đổi ảnh đại diện"
                onClick={() => navigate('/profile/edit')}
                className="absolute -bottom-0.5 -right-0.5 inline-flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-paper-50 bg-ai text-on-ai hover:bg-ai-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
              >
                <Icon name="photo_camera" size={20} />
              </button>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <h2 className="m-0 text-[22px] font-bold leading-[30px]">{profile.fullName}</h2>
              <span className="text-sm text-sumi-muted">{profile.email}</span>
              <span className="flex gap-1.5">
                {!isAdmin && <JlptBadge level={profile.jlptLevel} />}
                <Badge tone="neutral">{isAdmin ? 'Quản trị viên' : profile.role === 'Learner' ? 'Học viên' : profile.role}</Badge>
              </span>
            </div>
            <p className="m-0 text-[13px] leading-5 text-sumi-muted">{`Tham gia từ ${formatDateFull(profile.createdAt)}`}</p>
            <Button variant="secondary" block icon="edit" onClick={() => navigate('/profile/edit')}>
              Chỉnh sửa hồ sơ
            </Button>
          </section>

          <div className="flex min-w-0 flex-[999_1_460px] flex-col gap-4">
            {/* Mục tiêu JLPT + số liệu (chỉ dành cho Học viên) */}
            {!isAdmin && (
            <section aria-labelledby="goal-h" className="flex flex-col gap-3.5 rounded-jc-lg border border-line bg-paper-50 px-6 py-[22px]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <h2 id="goal-h" className="m-0 text-[17px] font-semibold leading-6">
                    Mục tiêu JLPT
                  </h2>
                  <p className="m-0 text-sm leading-[22px] text-sumi-muted">Kịch bản, bài Shadowing và từ vựng gợi ý sẽ ưu tiên cấp này.</p>
                </div>
                <SegmentedControl ariaLabel="Cấp JLPT mục tiêu" options={['N5', 'N4', 'N3']} value={profile.jlptLevel} onChange={changeLevel} />
              </div>
              {(savingLevel || levelError) && (
                <p role="status" className={`m-0 text-[13px] ${levelError ? 'text-danger' : 'text-sumi-muted'}`}>
                  {levelError || 'Đang lưu mục tiêu…'}
                </p>
              )}
              <div className="grid grid-cols-3 gap-3">
                <Stat value={roleplayCount} label="phiên Hội thoại AI" />
                <Stat value={shadowingCount} label="buổi luyện Shadowing" />
                <Stat value={stamps ?? null} label="con dấu Khám phá" />
              </div>
              <div>
                <Button variant="ghost" size="sm" iconRight="arrow_forward" onClick={() => navigate('/stamps')}>
                  Xem sổ con dấu
                </Button>
              </div>
            </section>
            )}

            {/* Đánh giá đầu vào (Placement Test) & Lịch sử xếp lớp riêng (chỉ dành cho Học viên) */}
            {!isAdmin && (() => {
              const ptState = placementStatus?.placementTestStatus ?? profile.placementTestStatus ?? 'NotStarted';
              const activeSessionId = placementStatus?.activeSessionId ?? null;
              const estLevel = placementStatus?.initialEstimatedLevel ?? profile.initialEstimatedLevel;
              const confTier = placementStatus?.initialConfidenceTier ?? profile.initialConfidenceTier;
              const completedAt = placementStatus?.placementTestCompletedAtUtc ?? profile.placementTestCompletedAtUtc;
              const snapshotJson = placementStatus?.initialProficiencySnapshotJson ?? profile.initialProficiencySnapshotJson;
              const progress = placementStatus?.reassessmentProgress ?? null;
              const isReassessUnlocked = progress?.isReassessmentUnlocked ?? false;
              const dailyUsed = placementStatus?.dailyPracticeUsedToday ?? 0;
              const dailyLimit = placementStatus?.dailyPracticeLimit ?? 2;
              const dailyRemaining = placementStatus?.dailyPracticeRemaining ?? Math.max(0, dailyLimit - dailyUsed);
              const canPractice = placementStatus?.canStartPracticeRetake ?? (ptState === 'Completed' && dailyRemaining > 0);
              const sandboxEnabled = placementStatus?.placementSandboxEnabled ?? false;
              const latestReassessLevel = placementStatus?.latestReassessmentLevel ?? null;
              const latestReassessTier = placementStatus?.latestReassessmentConfidenceTier ?? null;
              const latestReassessScore = placementStatus?.latestReassessmentOverallScore ?? null;
              const latestReassessAt = placementStatus?.latestReassessmentCompletedAtUtc ?? null;

              let parsedSnapshot: (PlacementTestCompleteResponseDto & {
                OverallScore?: number | null;
                Disclaimer?: string | null;
              }) | null = null;
              if (snapshotJson) {
                try {
                  parsedSnapshot = JSON.parse(snapshotJson) as PlacementTestCompleteResponseDto & {
                    OverallScore?: number | null;
                    Disclaimer?: string | null;
                  };
                } catch {
                  parsedSnapshot = null;
                }
              }
              const snapshotOverallScore = parsedSnapshot?.overallScore ?? parsedSnapshot?.OverallScore ?? null;
              const snapshotDisclaimer = parsedSnapshot?.disclaimer ?? parsedSnapshot?.Disclaimer ?? null;

              const statusBadge =
                ptState === 'Completed'
                  ? { tone: 'success' as const, label: 'Đã hoàn thành' }
                  : activeSessionId
                  ? { tone: 'info' as const, label: 'Đang làm dở' }
                  : ptState === 'Skipped'
                  ? { tone: 'neutral' as const, label: 'Đã bỏ qua' }
                  : ptState === 'InsufficientEvidence'
                  ? { tone: 'warning' as const, label: 'Chưa đủ dữ liệu' }
                  : { tone: 'neutral' as const, label: 'Chưa thực hiện' };

              return (
                <section aria-labelledby="placement-h" className="flex flex-col gap-3.5 rounded-jc-lg border border-line bg-paper-50 px-6 py-[22px]">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 id="placement-h" className="m-0 text-[17px] font-semibold leading-6">
                          Đánh giá đầu vào (Placement Test)
                        </h2>
                        <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
                      </div>
                      <p className="m-0 text-sm leading-[22px] text-sumi-muted">
                        Phỏng vấn tình huống Khách sạn Sakura (0 Credit) giúp ước lượng năng lực giao tiếp từ N5 đến N3.
                      </p>
                    </div>
                  </div>

                  {estLevel && (
                    <div className="grid grid-cols-1 gap-3 rounded-jc-md border border-line bg-paper-100/70 p-3.5 sm:grid-cols-3">
                      <div>
                        <span className="block text-[11px] font-semibold uppercase tracking-wide text-sumi-muted">Mốc đầu vào bất biến</span>
                        <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                          <span className="text-xl font-black text-ai font-mono">{estLevel}</span>
                          {latestReassessLevel && (
                            <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              → Nâng trình: {latestReassessLevel}
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        <span className="block text-[11px] font-semibold uppercase tracking-wide text-sumi-muted">
                          {latestReassessLevel ? 'Đánh giá lại trình độ gần nhất' : 'Độ tin cậy / Điểm'}
                        </span>
                        <span className="mt-0.5 block text-sm font-bold text-sumi">
                          {latestReassessLevel
                            ? `${latestReassessTier || '—'}${latestReassessScore != null ? ` • ${latestReassessScore}/100` : ''}`
                            : `${confTier || '—'}${snapshotOverallScore != null ? ` • ${snapshotOverallScore}/100` : ''}`}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[11px] font-semibold uppercase tracking-wide text-sumi-muted">
                          {latestReassessAt ? 'Nâng trình gần nhất' : 'Ngày đánh giá đầu vào'}
                        </span>
                        <span className="mt-0.5 block text-xs font-medium text-sumi">
                          {latestReassessAt
                            ? formatDateTime(latestReassessAt)
                            : completedAt
                            ? formatDateTime(completedAt)
                            : '—'}
                        </span>
                      </div>
                    </div>
                  )}

                  {ptState === 'Completed' && progress && (
                    <div
                      className={`rounded-jc-md border p-3.5 ${
                        isReassessUnlocked
                          ? 'border-emerald-200 bg-emerald-50/70'
                          : 'border-line bg-paper-100/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className={`font-bold ${isReassessUnlocked ? 'text-emerald-800' : 'text-sumi'}`}>
                          {isReassessUnlocked
                            ? progress.unlockReason === 'Sessions'
                              ? 'Đã mở khóa Đánh giá lại trình độ (đủ số phiên hội thoại)'
                              : 'Đã mở khóa Đánh giá lại trình độ (đủ thời gian chờ)'
                            : 'Tiến độ mở khóa Đánh giá lại trình độ'}
                        </span>
                        <span className="font-mono font-bold text-sumi-muted">
                          {progress.standardSessionsSinceLastOfficial}/{progress.requiredStandardSessions} phiên hội thoại
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isReassessUnlocked ? 'bg-emerald-600' : 'bg-ai'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, progress.progressPercent))}%` }}
                        />
                      </div>
                      <p className="m-0 mt-1.5 text-[11px] text-sumi-muted">
                        {isReassessUnlocked
                          ? 'Bài Đánh giá lại trình độ lưu cột mốc tiến bộ chính thức mà không ghi đè mốc đầu vào hay hồ sơ thích ứng.'
                          : `Hoàn thành thêm ${Math.max(0, progress.requiredStandardSessions - progress.standardSessionsSinceLastOfficial)} phiên hội thoại thường hoặc tự mở khóa sau ${progress.daysRemaining} ngày nữa.`}
                      </p>
                    </div>
                  )}

                  {activeSessionId && (
                    <div className="rounded-jc-md border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
                      Bạn đang có một phiên đánh giá chưa hoàn thành (#{activeSessionId}). Bạn có thể <strong>tiếp tục ngay tại điểm đang dừng</strong> hoặc chọn chế độ làm lại bài mới.
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                    {activeSessionId && (
                      <Button variant="primary" size="sm" icon="play_arrow" onClick={() => navigate('/placement-test')}>
                        Tiếp tục bài đang dở
                      </Button>
                    )}

                    {ptState !== 'Completed' ? (
                      <Button
                        variant={activeSessionId ? 'secondary' : 'primary'}
                        size="sm"
                        icon={activeSessionId ? 'restart_alt' : 'play_arrow'}
                        onClick={() => navigate(activeSessionId ? '/placement-test?reset=1' : '/placement-test')}
                      >
                        {activeSessionId ? 'Làm lại bài mới (Huỷ bài cũ)' : 'Bắt đầu đánh giá đầu vào (0 Credit)'}
                      </Button>
                    ) : (
                      <>
                        <Button
                          variant={isReassessUnlocked ? 'primary' : 'secondary'}
                          size="sm"
                          icon="workspace_premium"
                          disabled={!isReassessUnlocked}
                          title={
                            isReassessUnlocked
                              ? 'Thực hiện bài Đánh giá lại trình độ chính thức'
                              : `Cần hoàn thành ${progress?.requiredStandardSessions ?? 3} phiên hội thoại thường hoặc đợi ${progress?.daysRemaining ?? 14} ngày`
                          }
                          onClick={() => navigate('/placement-test?reset=1&mode=LevelUpReassessment')}
                        >
                          Đánh giá lại trình độ
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon="restart_alt"
                          disabled={!canPractice}
                          title={
                            canPractice
                              ? `Luyện tập lại không tính nâng trình (còn ${dailyRemaining}/${dailyLimit} lượt hôm nay)`
                              : `Đã hết ${dailyLimit}/${dailyLimit} lượt luyện tập hôm nay`
                          }
                          onClick={() => navigate('/placement-test?reset=1&mode=PracticeRetake')}
                        >
                          {`Luyện lại (còn ${dailyRemaining}/${dailyLimit} hôm nay)`}
                        </Button>
                      </>
                    )}

                    <Button variant="ghost" size="sm" icon="history" onClick={() => navigate('/placement-test/history')}>
                      Xem lịch sử đánh giá
                    </Button>
                  </div>

                  {sandboxEnabled && (
                    <div className="mt-1 rounded-jc-md border border-dashed border-amber-300 bg-amber-50/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSandboxOpen((prev) => !prev)}
                          className="flex items-center gap-2 text-xs font-bold text-amber-900 cursor-pointer"
                        >
                          <Icon name="science" size={16} />
                          <span>SANDBOX / QA — Placement Test Controls</span>
                          <Icon name={sandboxOpen ? 'expand_less' : 'expand_more'} size={16} />
                        </button>
                        <Badge tone="warning">Sandbox</Badge>
                      </div>

                      {sandboxOpen && (
                        <div className="mt-3 flex flex-col gap-2.5 border-t border-amber-200/80 pt-3">
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={sandboxBusy}
                              onClick={() => void runPlacementSandbox(() => placementTestService.sandboxUnlockReassessment())}
                            >
                              Mở khóa nâng trình (-15 ngày)
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={sandboxBusy}
                              onClick={() => void runPlacementSandbox(() => placementTestService.sandboxLockReassessment())}
                            >
                              Đặt lại đang khóa (0/3)
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={sandboxBusy}
                              onClick={() => void runPlacementSandbox(() => placementTestService.sandboxResetDailyPractice())}
                            >
                              Reset lượt luyện hôm nay (0/2)
                            </Button>
                            {!confirmSandboxResetAll ? (
                              <Button
                                variant="danger"
                                size="sm"
                                disabled={sandboxBusy}
                                onClick={() => setConfirmSandboxResetAll(true)}
                              >
                                Reset về Chưa làm (NotStarted)
                              </Button>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <Button
                                  variant="danger"
                                  size="sm"
                                  disabled={sandboxBusy}
                                  onClick={() => {
                                    setConfirmSandboxResetAll(false);
                                    void runPlacementSandbox(() => placementTestService.sandboxResetToNotStarted(), true);
                                  }}
                                >
                                  Xác nhận Reset toàn bộ
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={sandboxBusy}
                                  onClick={() => setConfirmSandboxResetAll(false)}
                                >
                                  Huỷ
                                </Button>
                              </div>
                            )}
                          </div>
                          {sandboxNotice && (
                            <p
                              className={`m-0 text-xs font-medium ${
                                sandboxNotice.tone === 'error' ? 'text-danger' : 'text-emerald-800'
                              }`}
                            >
                              {sandboxNotice.text}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {snapshotDisclaimer && (
                    <p className="m-0 text-[11px] italic text-sumi-faint">{snapshotDisclaimer}</p>
                  )}
                </section>
              );
            })()}

            {/* Thông tin tài khoản */}
            <section aria-labelledby="info-h" className="flex flex-col rounded-jc-lg border border-line bg-paper-50 px-6 py-2">
              <h2 id="info-h" className="mb-1.5 mt-3.5 text-[17px] font-semibold leading-6">
                Thông tin tài khoản
              </h2>
              {rows.map((r) => (
                <div key={r.label} className="flex min-h-14 flex-wrap items-center gap-3 border-t border-line py-2">
                  <Icon name={r.icon} size={22} style={{ color: 'var(--sumi-muted)' }} />
                  <span className="flex-[0_0_140px] text-sm text-sumi-muted">{r.label}</span>
                  <span className="min-w-0 flex-[1_1_200px] text-[15px] font-medium leading-[22px]">{r.value}</span>
                  {r.extra}
                </div>
              ))}
            </section>

            <div className={`grid gap-4 ${isAdmin ? '' : 'md:grid-cols-2'}`}>
              {/* Bảo mật */}
              <section aria-labelledby="sec-h" className="flex flex-col gap-3 rounded-jc-lg border border-line bg-paper-50 px-6 py-[22px]">
                <h2 id="sec-h" className="m-0 text-[17px] font-semibold leading-6">
                  Bảo mật
                </h2>
                <div className="flex items-center justify-between gap-2.5">
                  <span className="flex flex-col">
                    <span className="text-[15px] font-medium leading-[22px]">Mật khẩu</span>
                    <span className="text-[13px] leading-5 text-sumi-muted">Đổi định kỳ để giữ tài khoản an toàn</span>
                  </span>
                  <Button variant="secondary" size="sm" icon="lock" onClick={() => navigate('/profile/change-password')}>
                    Đổi mật khẩu
                  </Button>
                </div>
              </section>

              {/* Gói và Credit (chỉ dành cho Học viên) */}
              {!isAdmin && (
              <section aria-labelledby="cr-h" className="flex flex-col gap-3 rounded-jc-lg bg-credit-soft px-6 py-[22px]">
                <h2 id="cr-h" className="m-0 text-[17px] font-semibold leading-6">
                  Gói và Credit
                </h2>
                <CreditBadge amount={credit} size="lg" />
                <p className="m-0 text-sm leading-[22px]">Credit dùng cho Hội thoại AI và mở thêm thẻ học khi hết hạn mức của gói.</p>
                <button type="button" onClick={() => navigate('/subscription')} className="self-start text-sm font-semibold text-ai hover:underline">
                  Xem Gói &amp; Credit
                </button>
              </section>
              )}
            </div>

          </div>
        </div>

        {/* Thẻ liên kết gọn sang trang Năng lực cá nhân chuyên biệt (chỉ dành cho Học viên) */}
        {!isAdmin && (
        <section
          aria-label="Năng lực cá nhân"
          className="flex flex-wrap items-center justify-between gap-4 rounded-jc-lg border border-line bg-paper-50 px-6 py-4 shadow-2xs"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-ai/25 bg-ai-soft font-serif text-lg font-black text-ai select-none"
              aria-hidden="true"
            >
              総
            </div>
            <div className="min-w-0">
              <h2 className="m-0 text-[16px] font-semibold leading-6 text-sumi">
                Năng lực cá nhân
              </h2>
              <p className="m-0 text-[13px] leading-5 text-sumi-muted">
                Xem chỉ số phản xạ, độ chuẩn trợ từ, kính ngữ và lộ trình hội thoại thích ứng.
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" icon="psychology" onClick={() => navigate('/profile/competency')}>
            Mở Năng lực cá nhân
          </Button>
        </section>
        )}

        {/* Chân trang tài khoản & Đăng xuất */}
        <div className="jx-mobile-wrap flex items-center justify-between border-t border-[var(--line)] pt-6 mt-4">
          <p className="text-xs text-[var(--sumi-muted)]">
            Phiên bản JCAP • Phản xạ đối thoại & Đánh giá năng lực tự động
          </p>
          <Button variant="danger" icon="logout" onClick={() => mobile ? setConfirmLogout(true) : void logout()}>
            Đăng xuất
          </Button>
        </div>
      </div>
      {mobile && confirmLogout && (
        <PracticeConfirmation
          title="Đăng xuất khỏi JCAP?"
          description="Bạn cần đăng nhập lại để tiếp tục học."
          cancelLabel="Ở lại"
          confirmLabel="Đăng xuất"
          onCancel={() => setConfirmLogout(false)}
          onConfirm={() => {
            setConfirmLogout(false);
            void logout();
          }}
        />
      )}
    </div>
  );
};

const Stat: React.FC<{ value: number | null; label: string }> = ({ value, label }) => (
  <div className="flex flex-col gap-0.5 rounded-jc-md bg-paper-100 px-3.5 py-3">
    <span className="text-[22px] font-bold leading-[30px] tabular-nums">{value === null ? '—' : value.toLocaleString('vi-VN')}</span>
    <span className="text-[13px] leading-[18px] text-sumi-muted">{label}</span>
  </div>
);
