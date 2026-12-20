import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePhoneViewport } from '../hooks/usePhoneViewport';
import { placementTestService } from '../services/placementTestService';
import { formatDateTime } from '../utils/dateUtils';
import type {
  PlacementAssessmentMode,
  PlacementTestHistoryItemDto,
  PlacementTestHistoryDetailDto,
  PlacementTestStatusDto,
} from '../types/placementTest';

const getHistoryModeBadge = (mode?: PlacementAssessmentMode | string | null) => {
  if (mode === 'LevelUpReassessment') {
    return { label: 'Nâng trình', cls: 'bg-emerald-100 text-emerald-800 border border-emerald-200' };
  }
  if (mode === 'PracticeRetake') {
    return { label: 'Luyện lại', cls: 'bg-amber-100 text-amber-800 border border-amber-200' };
  }
  return { label: 'Đầu vào', cls: 'bg-blue-100 text-blue-800 border border-blue-200' };
};

export const PlacementTestHistoryView: React.FC = () => {
  const navigate = useNavigate();
  const mobile = usePhoneViewport();
  const detailRef = useRef<HTMLDivElement>(null);
  const [sessions, setSessions] = useState<PlacementTestHistoryItemDto[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [detail, setDetail] = useState<PlacementTestHistoryDetailDto | null>(null);
  const [ptStatus, setPtStatus] = useState<PlacementTestStatusDto | null>(null);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [retaking, setRetaking] = useState<boolean>(false);

  const stripRef = useRef<HTMLDivElement>(null);
  const [arrows, setArrows] = useState({ left: false, right: false });
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const measure = () => {
      const left = strip.scrollLeft > 1;
      const right = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1;
      setArrows(previous => previous.left === left && previous.right === right ? previous : { left, right });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    measure();
    strip.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      strip.removeEventListener('scroll', measure);
    };
  }, [sessions, loadingList]);

  function scrollSessions(direction: number) {
    const strip = stripRef.current;
    if (strip) strip.scrollBy({ left: direction * strip.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  // Load history sessions list + current Placement Test status
  useEffect(() => {
    let isMounted = true;
    const fetchHistory = async () => {
      setLoadingList(true);
      setError(null);
      const [res, statusRes] = await Promise.all([
        placementTestService.getHistoryList(),
        placementTestService.getStatus(),
      ]);
      if (!isMounted) return;
      if (res.success && res.data) {
        setSessions(res.data);
        if (res.data.length > 0) {
          setSelectedSessionId(res.data[0].sessionId);
        }
      } else {
        setError(res.message || 'Không thể tải lịch sử kiểm tra xếp lớp.');
      }
      if (statusRes.success && statusRes.data) {
        setPtStatus(statusRes.data);
      }
      setLoadingList(false);
    };
    fetchHistory();
    return () => {
      isMounted = false;
    };
  }, []);

  // Load session detail when selectedSessionId changes
  useEffect(() => {
    if (!selectedSessionId) {
      setDetail(null);
      return;
    }
    let isMounted = true;
    const fetchDetail = async () => {
      setLoadingDetail(true);
      const res = await placementTestService.getHistoryDetail(selectedSessionId);
      if (!isMounted) return;
      if (res.success && res.data) {
        setDetail(res.data);
      }
      setLoadingDetail(false);
    };
    fetchDetail();
    return () => {
      isMounted = false;
    };
  }, [selectedSessionId]);

  // Retake test (starts a fresh session and redirects)
  const handleRetake = async (mode?: PlacementAssessmentMode) => {
    if (retaking) return;
    setRetaking(true);
    try {
      const res = await placementTestService.startOrResume(true, mode);
      if (res.success) {
        navigate('/placement-test');
      } else {
        alert(res.message || 'Không thể khởi tạo bài kiểm tra mới.');
      }
    } catch {
      alert('Đã có lỗi xảy ra khi bắt đầu phiên mới.');
    } finally {
      setRetaking(false);
    }
  };

  const formatDate = (isoString?: string | null) => {
    return formatDateTime(isoString);
  };

  return (
    <div className="jx-touch-page jx-placement-history mx-auto flex max-w-[1360px] flex-col gap-6 bg-transparent px-4 pb-16 pt-4">
      {/* Top Breadcrumb & Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <button
            type="button"
            onClick={() => navigate('/profile')}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sumi-faint)] hover:text-[var(--ai)] transition cursor-pointer"
          >
            <span>←</span> Quay lại Hồ sơ
          </button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="m-0 text-2xl font-black tracking-tight text-[var(--sumi)] font-sans sm:text-3xl">
              Lịch sử Đánh giá Xếp lớp (Placement Test)
            </h1>
            <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-extrabold text-blue-800">
              {sessions.length} phiên đã lưu
            </span>
          </div>
          <p className="mt-1 text-sm text-[var(--sumi-muted)]">
            Xem lại chi tiết từng lượt hội thoại, bằng chứng Can-do và nhận xét đánh giá trình độ N5–N3.
          </p>
        </div>

        {/* Resume / Retake Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {ptStatus?.activeSessionId && (
            <button
              type="button"
              onClick={() => navigate('/placement-test')}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--ai)] bg-[var(--ai-soft)] px-4 py-2.5 text-sm font-bold text-[var(--ai)] shadow-xs hover:bg-[var(--ai)]/15 transition cursor-pointer"
              title="Tiếp tục phiên kiểm tra đang làm dở"
            >
              <span>▶</span>
              <span>Tiếp tục bài đang dở</span>
            </button>
          )}
          {ptStatus?.placementTestStatus !== 'Completed' ? (
            <button
              type="button"
              onClick={() => void handleRetake()}
              disabled={retaking}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--ai)] px-4 py-2.5 text-sm font-bold text-[var(--on-ai)] shadow-sm hover:bg-[var(--ai-hover)] transition cursor-pointer disabled:opacity-50"
            >
              <span>✨</span>
              <span>
                {retaking
                  ? 'Đang khởi tạo…'
                  : ptStatus?.activeSessionId
                  ? 'Làm lại bài mới (Huỷ bài cũ)'
                  : 'Bắt đầu bài đánh giá'}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleRetake('LevelUpReassessment')}
                disabled={retaking || !(ptStatus?.reassessmentProgress?.isReassessmentUnlocked ?? false)}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--ai)] px-4 py-2.5 text-sm font-bold text-[var(--on-ai)] shadow-sm hover:bg-[var(--ai-hover)] transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                title={
                  ptStatus?.reassessmentProgress?.isReassessmentUnlocked
                    ? 'Thực hiện Đánh giá lại trình độ chính thức'
                    : `Cần ${ptStatus?.reassessmentProgress?.requiredStandardSessions ?? 3} phiên hội thoại thường hoặc đợi ${ptStatus?.reassessmentProgress?.daysRemaining ?? 14} ngày`
                }
              >
                <span>✨</span>
                <span>{retaking ? 'Đang khởi tạo…' : 'Đánh giá lại trình độ'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleRetake('PracticeRetake')}
                disabled={retaking || !(ptStatus?.canStartPracticeRetake ?? false)}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-bold text-[var(--sumi)] shadow-xs hover:border-[var(--ai)] hover:text-[var(--ai)] transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>🔄</span>
                <span>
                  {`Luyện lại (còn ${ptStatus?.dailyPracticeRemaining ?? 0}/${ptStatus?.dailyPracticeLimit ?? 2} hôm nay)`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>


      {loadingList ? (
        <div className="py-24 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-[var(--ai)] border-t-transparent" />
          <p className="mt-3 text-sm text-[var(--sumi-muted)]">Đang tải lịch sử các phiên đánh giá…</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-red-700">
          <p className="font-semibold">{error}</p>
        </div>
      ) : sessions.length === 0 ? (
        <div className="rounded-3xl border border-[var(--line)] bg-[var(--paper-50)] p-12 text-center shadow-xs">
          <span className="text-4xl">🏨</span>
          <h3 className="mt-3 text-lg font-bold text-[var(--sumi)]">Chưa có phiên kiểm tra xếp lớp nào</h3>
          <p className="mt-1 text-sm text-[var(--sumi-muted)]">
            Bạn chưa hoàn thành bài Placement Test nào hoặc phiên kiểm tra chưa được lưu.
          </p>
          <button
            type="button"
            onClick={mobile ? () => navigate('/placement-test') : () => void handleRetake()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--ai)] px-5 py-2.5 text-sm font-bold text-[var(--on-ai)] hover:bg-[var(--ai-hover)] transition cursor-pointer"
          >
            Bắt đầu làm bài kiểm tra ngay
          </button>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-6">
          <section className="min-w-0" aria-labelledby="placement-history-heading">
            <div className="mb-2 flex min-h-11 items-center justify-between gap-2">
              <h2 id="placement-history-heading" className="text-sm font-bold uppercase tracking-wider text-[var(--sumi-faint)]">
                Danh sách các lần thực hiện ({sessions.length})
              </h2>
              {(arrows.left || arrows.right) && (
                <div className="flex shrink-0 gap-1">
                  {[-1, 1].map(direction => (
                    <button key={direction} type="button" aria-label={direction < 0 ? 'Cuộn sang trái' : 'Cuộn sang phải'}
                      aria-controls="placement-history-sessions" disabled={direction < 0 ? !arrows.left : !arrows.right}
                      className="grid size-11 cursor-pointer place-items-center rounded-full border border-[var(--line)] bg-[var(--paper-50)] text-xl text-[var(--ai)] disabled:invisible"
                      onClick={() => scrollSessions(direction)}>
                      {direction < 0 ? '←' : '→'}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div ref={stripRef} id="placement-history-sessions" className="flex snap-x snap-proximity gap-3 overflow-x-auto overscroll-x-contain p-1">
              {sessions.map((s) => {
                const isSelected = s.sessionId === selectedSessionId;
                const isN3 = s.initialEstimatedLevel === 'N3';
                const isN4 = s.initialEstimatedLevel === 'N4';
                return (
                  <button
                    key={s.sessionId}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedSessionId(s.sessionId);
                      if (mobile) {
                        detailRef.current?.focus({ preventScroll: true });
                        detailRef.current?.scrollIntoView({ block: 'start' });
                      }
                    }}
                    className={`flex w-full max-w-80 shrink-0 snap-start flex-col gap-2 rounded-2xl border p-4 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-[var(--ai)] bg-[var(--ai-soft)] shadow-md ring-2 ring-[var(--ai)]/30'
                        : 'border-[var(--line)] bg-[var(--paper-50)] hover:border-[var(--line-strong)] hover:shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-[var(--sumi-faint)]">
                          Phiên #{s.sessionId}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${getHistoryModeBadge(s.assessmentMode).cls}`}>
                          {getHistoryModeBadge(s.assessmentMode).label}
                        </span>
                      </div>
                      <span className="text-xs text-[var(--sumi-muted)]">
                        {formatDate(s.completedAt || s.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-lg px-2.5 py-1 text-sm font-black ${
                            isN3
                              ? 'bg-purple-100 text-purple-800 border border-purple-300'
                              : isN4
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-blue-100 text-blue-800 border border-blue-300'
                          }`}
                        >
                          {s.initialEstimatedLevel}
                        </span>
                        <span className="text-xs font-bold text-[var(--sumi-muted)]">
                          Độ tin cậy: {s.initialConfidenceTier}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-xl font-black text-[var(--sumi)] font-mono">
                          {s.overallScore}
                        </span>
                        <span className="text-xs text-[var(--sumi-muted)]">/100</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[var(--sumi-faint)] border-t border-[var(--line)]/50 pt-2 mt-1">
                      <span>{s.totalTurns} lượt đối thoại</span>
                      <span className="font-semibold text-emerald-700">
                        {s.fulfilledEventsCount}/5 sự kiện hoàn thành
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <div ref={detailRef} tabIndex={mobile ? -1 : undefined} role="region" aria-label="Chi tiết bài kiểm tra" className="jx-placement-detail flex min-w-0 flex-col gap-6">
            {loadingDetail ? (
              <div className="flex h-96 items-center justify-center rounded-3xl border border-[var(--line)] bg-[var(--paper-50)]">
                <div className="text-center">
                  <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-[var(--ai)] border-t-transparent" />
                  <p className="mt-3 text-sm text-[var(--sumi-muted)]">Đang tải bằng chứng chi tiết của phiên #{selectedSessionId}…</p>
                </div>
              </div>
            ) : !detail ? (
              <div className="rounded-3xl border border-[var(--line)] bg-[var(--paper-50)] p-12 text-center text-sm text-[var(--sumi-muted)]">
                Chọn một phiên ở hàng trên để xem chi tiết đánh giá.
              </div>
            ) : (
              <>
                {/* 1. Header Evaluation Card */}
                <div className="overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--paper-50)] p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-[var(--sumi-faint)]">
                          Kết luận xếp lớp phiên #{detail.sessionId}
                        </span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${getHistoryModeBadge(detail.assessmentMode).cls}`}>
                          {getHistoryModeBadge(detail.assessmentMode).label}
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-emerald-800">
                          {detail.status === 'Completed' ? 'Hoàn thành trọn vẹn' : detail.status}
                        </span>
                      </div>
                      <div className="mt-2 flex items-baseline gap-3">
                        <span className="text-4xl font-black text-[var(--sumi)] font-sans sm:text-5xl">
                          JLPT {detail.initialEstimatedLevel}
                        </span>
                        <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900 border border-amber-300">
                          Độ tin cậy: {detail.initialConfidenceTier}
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-[var(--sumi-muted)]">
                        Thời gian hoàn thành: {formatDate(detail.completedAt || detail.createdAt)}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper-200)]/40 p-4 text-center min-w-[140px]">
                      <span className="text-xs font-bold uppercase tracking-wider text-[var(--sumi-faint)]">
                        Điểm tổng thể
                      </span>
                      <div className="mt-1 flex items-baseline justify-center gap-1">
                        <span className="text-4xl font-black text-[var(--sumi)] font-mono">
                          {detail.overallScore}
                        </span>
                        <span className="text-sm font-semibold text-[var(--sumi-faint)]">/100</span>
                      </div>
                    </div>
                  </div>

                  {/* 4 Rubric Cards */}
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3">
                      <div className="text-xs font-semibold text-blue-900">Hoàn thành nhiệm vụ (35%)</div>
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="text-xl font-black text-blue-900 font-mono">{detail.taskFulfillmentScore}</span>
                        <span className="text-[11px] font-bold text-blue-700">/100</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-blue-200">
                        <div className="h-full bg-blue-600 rounded-full" style={{ width: `${Math.min(100, detail.taskFulfillmentScore)}%` }} />
                      </div>
                    </div>

                    <div className="rounded-xl border border-purple-100 bg-purple-50/60 p-3">
                      <div className="text-xs font-semibold text-purple-900">Độ chuẩn ngữ pháp (25%)</div>
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="text-xl font-black text-purple-900 font-mono">{detail.grammarAccuracyScore}</span>
                        <span className="text-[11px] font-bold text-purple-700">/100</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-purple-200">
                        <div className="h-full bg-purple-600 rounded-full" style={{ width: `${Math.min(100, detail.grammarAccuracyScore)}%` }} />
                      </div>
                    </div>

                    <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-3">
                      <div className="text-xs font-semibold text-amber-900">Độ rộng từ vựng (20%)</div>
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="text-xl font-black text-amber-900 font-mono">{detail.vocabularyRangeScore}</span>
                        <span className="text-[11px] font-bold text-amber-700">/100</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-amber-200">
                        <div className="h-full bg-amber-600 rounded-full" style={{ width: `${Math.min(100, detail.vocabularyRangeScore)}%` }} />
                      </div>
                    </div>

                    <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                      <div className="text-xs font-semibold text-emerald-900">Lịch thiệp xã hội (20%)</div>
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="text-xl font-black text-emerald-900 font-mono">{detail.pragmaticsScore}</span>
                        <span className="text-[11px] font-bold text-emerald-700">/100</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-200">
                        <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${Math.min(100, detail.pragmaticsScore)}%` }} />
                      </div>
                    </div>
                  </div>

                  {detail.summaryFeedback && (
                    <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--paper-100)] p-3.5 text-xs text-[var(--sumi)] leading-relaxed">
                      <span className="font-bold text-[var(--ai)]">💡 Nhận xét tổng kết: </span>
                      {detail.summaryFeedback}
                    </div>
                  )}
                </div>

                {/* 2. Dekiru Nihongo Can-do Roadmap (5 Events) */}
                <div className="rounded-3xl border border-[var(--line)] bg-[var(--paper-50)] p-6 shadow-sm">
                  <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
                    <h3 className="text-base font-bold text-[var(--sumi)] flex items-center gap-2">
                      <span>🎯</span> Lộ trình 5 Sự kiện Can-do (Dekiru Nihongo)
                    </h3>
                    <span className="text-xs text-[var(--sumi-muted)]">
                      {detail.eventSummaries.length}/5 sự kiện đã ghi nhận
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {detail.eventSummaries.map((evt) => (
                      <div
                        key={evt.eventCode}
                        className="flex flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--paper-100)] p-4 text-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-extrabold text-[var(--ai)]">{evt.eventCode}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 font-bold ${
                                evt.highestDemonstratedBand === 'N3'
                                  ? 'bg-purple-100 text-purple-800'
                                  : evt.highestDemonstratedBand === 'N4'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-blue-100 text-blue-800'
                              }`}
                            >
                              Đạt {evt.highestDemonstratedBand}
                            </span>
                          </div>
                          <p className="mt-1.5 font-bold text-[var(--sumi)] leading-snug">
                            {evt.communicativeGoal}
                          </p>
                          {evt.summaryExplanation && (
                            <p className="mt-1 text-[11px] text-[var(--sumi-muted)] leading-relaxed">
                              {evt.summaryExplanation}
                            </p>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-[var(--line)]/50 pt-2 text-[11px] text-[var(--sumi-faint)]">
                          <span>Trạng thái: <strong className="text-emerald-700">{evt.outcomeStatus}</strong></span>
                          <span>Hỗ trợ: {evt.scaffoldingStepsNeeded} bước</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 3. Turn-by-Turn Evidence Inspector (Thanh tra bằng chứng từng câu nói) */}
                <div className="rounded-3xl border border-[var(--line)] bg-[var(--paper-50)] p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-4">
                    <div>
                      <h3 className="text-base font-bold text-[var(--sumi)] flex items-center gap-2">
                        <span>🔍</span> Chi tiết Hội thoại &amp; Nhận xét Từng Lượt nói
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--sumi-muted)]">
                        Chi tiết từng phát ngôn, căn cứ xếp hạng N5/N4/N3 và nhận xét của AI.
                      </p>
                    </div>
                    <span className="rounded-full bg-[var(--paper-200)] px-3 py-1 text-xs font-bold text-[var(--sumi)]">
                      {detail.turnEvidences.length} lượt đánh giá
                    </span>
                  </div>

                  <div className="mt-5 flex flex-col gap-4">
                    {detail.messageHistory.map((msg, idx) => {
                      const isAi = msg.sender === 'Ai';
                      // Find corresponding evidence if it is user message
                      const userTurnIndex = Math.floor(idx / 2) + 1;
                      const evidence = !isAi
                        ? detail.turnEvidences.find((e) => e.turnIndex === userTurnIndex) ||
                          detail.turnEvidences[Math.floor(idx / 2)]
                        : null;

                      return (
                        <div
                          key={msg.id || idx}
                          className={`flex flex-col gap-2 rounded-2xl border p-4 ${
                            isAi
                              ? 'border-blue-100 bg-blue-50/40'
                              : 'border-[var(--line)] bg-[var(--paper-100)]'
                          }`}
                        >
                          {/* Message Header */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 text-xs font-bold">
                              <span>{isAi ? '🏨 Lễ tân (Yamada)' : '👤 Bạn'}</span>
                              {evidence && (
                                <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[11px] font-black text-blue-800">
                                  {evidence.eventCode}
                                </span>
                              )}
                            </span>
                            <span className="text-[11px] text-[var(--sumi-faint)]">
                              {formatDate(msg.createdAt)}
                            </span>
                          </div>

                          {/* Message Body */}
                          <div className="text-base font-medium text-[var(--sumi)] leading-relaxed">
                            <span>{msg.japaneseText}</span>
                          </div>

                          {msg.vietnameseMeaning && (
                            <div className="text-xs text-[var(--sumi-muted)] italic">
                              "{msg.vietnameseMeaning}"
                            </div>
                          )}

                          {/* EVIDENCE CARD (Only for Learner turns) */}
                          {evidence && (
                            <div className="mt-2 rounded-xl border border-[var(--ai)]/30 bg-white p-3.5 shadow-2xs">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)]/60 pb-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-[var(--sumi-faint)]">
                                    Đánh giá câu nói:
                                  </span>
                                  <span
                                    className={`rounded-md px-2.5 py-0.5 text-xs font-black ${
                                      evidence.demonstratedBand === 'N3'
                                        ? 'bg-purple-100 text-purple-900 border border-purple-200'
                                        : evidence.demonstratedBand === 'N4'
                                        ? 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                                        : 'bg-blue-100 text-blue-900 border border-blue-200'
                                    }`}
                                  >
                                    Đạt chuẩn {evidence.demonstratedBand}
                                  </span>
                                  <span className="rounded-md bg-[var(--paper-200)] px-2 py-0.5 text-[11px] font-bold text-[var(--sumi)]">
                                    Ý định: {evidence.detectedIntent}
                                  </span>
                                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] text-slate-700 font-mono">
                                    Mức hỏi AI: {evidence.promptDifficultyBand}
                                  </span>
                                  {evidence.scaffoldingStepUsed > 0 && (
                                    <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] text-amber-800 font-bold">
                                      Trợ giúp: Bước {evidence.scaffoldingStepUsed}
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-bold">
                                  <span
                                    className="rounded-md border border-[var(--ai)]/30 bg-[var(--ai-soft)] px-2 py-0.5 text-[var(--ai)] font-black"
                                    title="Điểm trung bình tổng hợp lượt nói (35% Task + 25% Gram + 20% Vocab + 20% Prag)"
                                  >
                                    TB lượt:{' '}
                                    {evidence.overallTurnScore ??
                                      Math.round(
                                        0.35 * evidence.taskFulfillmentScore +
                                          0.25 * evidence.grammarAccuracyScore +
                                          0.2 * evidence.vocabularyRangeScore +
                                          0.2 * evidence.pragmaticsScore
                                      )}
                                    /100
                                  </span>
                                  <span title="Hoàn thành">Task: {evidence.taskFulfillmentScore}</span>
                                  <span>•</span>
                                  <span title="Ngữ pháp">Gram: {evidence.grammarAccuracyScore}</span>
                                  <span>•</span>
                                  <span title="Từ vựng">Vocab: {evidence.vocabularyRangeScore}</span>
                                  <span>•</span>
                                  <span title="Lịch thiệp">Prag: {evidence.pragmaticsScore}</span>
                                </div>
                              </div>

                              {/* AI Evidence Note & Reasoning */}
                              {evidence.evidenceNote && (
                                <div className="mt-2.5 flex items-start gap-2 rounded-lg bg-[var(--ai-soft)]/50 p-2.5 text-xs text-[var(--sumi)]">
                                  <span className="text-base flex-none">📝</span>
                                  <div>
                                    <strong className="text-[var(--ai)]">Căn cứ đánh giá của AI: </strong>
                                    <span>{evidence.evidenceNote}</span>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Disclaimer */}
                {detail.disclaimer && (
                  <p className="text-center text-xs text-[var(--sumi-faint)] italic px-4">
                    {detail.disclaimer}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
