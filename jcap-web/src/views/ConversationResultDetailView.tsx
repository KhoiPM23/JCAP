import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Badge, Button, EmptyState, Icon, IconButton, JlptBadge, JpText, ProgressBar, ScoreRing, SegmentedControl, Toast } from '../components/jcap';
import type { Jlpt } from '../components/jcap';
import { Collapse } from '../components/results/Collapse';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { flashcardService } from '../services/flashcardService';
import { roleplayResultService } from '../services/roleplayResultService';
import { roleplayService } from '../services/roleplayService';
import { scenarioService } from '../services/scenarioService';
import type { RoleplayResultDetail, WeakGrammar, WeakVocabulary } from '../types/roleplayResult';
import type { ScenarioListItem } from '../types/scenarioDetails';
import { PREFECTURES } from '../data/japanMap';
import { resolveApiUrl } from '../utils/apiBase';
import { parseGeneralFeedbackSections } from '../utils/feedbackParser';
import { sanitizeDisplayJapanese } from '../utils/japaneseSanitizer';
import { buildAdaptiveRecommendations, cleanAdjustmentCategory, cleanAdjustmentDescription, type AdaptiveContextSummary } from '../utils/roleplayResultHelpers';
import { notPassedReason, resolveRank } from '../utils/roleplayRank';
import { slideInClass, slideOut } from '../utils/pageSlide';
import { scenarioEmblem, skillLevel } from '../utils/resultsDisplay';
import { LEVEL_VIEW, buildUserTurns, deltaChip, fixTitle, hintText, isVoiceTurn, paceWord, pickIssues, type OmikujiStage, type TurnStatus } from './results/detail/detailLogic';
import { OmikujiBox } from './results/detail/OmikujiBox';
import { IssueCard, TurnEvaluation, jpWithFurigana, userRecording } from './results/detail/TurnParts';
import { usePlayback } from './results/detail/usePlayback';
import '../styles/ket-qua-theme.css';
import './results/results.css';
import './results/detail/detail.css';

/**
 * Trang chi tiết một buổi Hội thoại AI (/roleplay/results/:id), vòng 4 hướng B (HANDOFF mục 9m).
 * Đọc theo ba tầng: kết quả → điều nên sửa → luyện gì tiếp; phần tra cứu đóng sẵn.
 * Hai cách xem cùng một nội dung: luồng 4 bước (vào từ cuối buổi) và trang đầy đủ (mở từ lịch sử, bản đồ, admin).
 * Không đổi API, RoleplayResultDetail, công thức điểm, luật đạt/chưa, luật nhận quẻ.
 */

type Mode = 'page' | 'flow';
type Dir = 'f' | 'b' | 'm';
type TurnFilter = 'all' | 'good' | 'warning';

const isJlpt = (v?: string): v is Jlpt => v === 'N5' || v === 'N4' || v === 'N3';
const reducedMotion = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};
const vnTime = (iso: string) => {
  try {
    const p = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso));
    const g = (t: string) => p.find((x) => x.type === t)?.value ?? '';
    return `${g('day')}/${g('month')}/${g('year')}, ${g('hour')}:${g('minute')}`;
  } catch {
    return iso;
  }
};
const BURST = Array.from({ length: 14 }, (_, i) => {
  const a = (i * Math.PI * 2) / 14;
  const r = 74 + (i % 3) * 22;
  const cols = ['var(--shu)', 'var(--ai)', 'var(--credit-coin)', 'var(--nami)'];
  return { '--dx': `${Math.round(Math.cos(a) * r)}px`, '--dy': `${Math.round(Math.sin(a) * r)}px`, background: cols[i % 4] } as React.CSSProperties;
});

/** Bộ lọc vệt mực cho triện (CSS dùng url(#kq-inkfx)) */
const InkFilter: React.FC = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
    <defs>
      <filter id="kq-inkfx" x="-6%" y="-6%" width="112%" height="112%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={4} result="n1" />
        <feDisplacementMap in="SourceGraphic" in2="n1" scale={1.7} result="d" />
        <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves={3} seed={11} result="n2" />
        <feColorMatrix in="n2" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.6 2.75" result="m" />
        <feComposite in="d" in2="m" operator="in" />
      </filter>
    </defs>
  </svg>
);

/** Lưu thẻ cần ôn: API Bookmark + bản sao trong trình duyệt cho các màn Flashcard cũ */
async function toggleWeakBookmark(
  item: WeakVocabulary | WeakGrammar,
  kind: 'vocab' | 'grammar',
  save: boolean,
  level: string,
): Promise<boolean> {
  const res =
    kind === 'vocab'
      ? await flashcardService.toggleBookmark('Vocabulary', (item as WeakVocabulary).id, {
          word: (item as WeakVocabulary).word,
          reading: (item as WeakVocabulary).reading,
          meaning: (item as WeakVocabulary).meaning,
          jlptLevel: level,
        })
      : await flashcardService.toggleBookmark('Grammar', (item as WeakGrammar).id, {
          pattern: (item as WeakGrammar).pattern,
          meaning: (item as WeakGrammar).meaning,
          exampleSentence: (item as WeakGrammar).exampleSentence,
          jlptLevel: level,
        });

  if (!res.success) {
    throw new Error(res.message || 'Không thể cập nhật bookmark.');
  }

  const actualSaved = res.data?.isBookmarked ?? save;
  const jpText = (kind === 'vocab' ? (item as WeakVocabulary).word : (item as WeakGrammar).pattern).trim().toLowerCase();

  try {
    const existing = JSON.parse(localStorage.getItem('jcap_saved_flashcards') || '[]') as Array<Record<string, unknown>>;
    const match = (i: Record<string, unknown>) => {
      const iKind = i.type === 'grammar' || i.itemType === 'grammar' || Boolean(i.pattern) ? 'grammar' : 'vocab';
      if (iKind !== kind) return false;
      const iText = String(i.word ?? i.pattern ?? i.frontText ?? '').trim().toLowerCase();
      return i.id === item.id || (jpText !== '' && iText === jpText);
    };
    const next = actualSaved
      ? [...existing.filter((i) => !match(i)), { ...item, type: kind, jlptLevel: level, savedAt: new Date().toISOString() }]
      : existing.filter((i) => !match(i));
    localStorage.setItem('jcap_saved_flashcards', JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('jcap_bookmarks_updated'));
  } catch {
    /* chỉ là bản sao phụ */
  }
  return actualSaved;
}

const shortMeaning = (raw: string): string => {
  const beforeBullet = (raw || '').split('•')[0].trim();
  const withoutBrackets = beforeBullet.replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/\s*（[^）]*）\s*/g, ' ').trim();
  // Bỏ phần chú thích tiếng Việt dài trong ngoặc đơn ở cuối (vd: "(Tonkotsu ramen)", "(Mẫu gọi số lượng...)")
  const withoutTrailingParen = withoutBrackets.replace(/\s*\([^)]*\)\s*$/g, '').trim();
  return withoutTrailingParen || beforeBullet || raw;
};

const compactChipTag = (status: string, reason: string): string | null => {
  if (/hồ sơ ghi nhận/i.test(reason)) return 'Từng nhầm';
  if (status === 'NeedsPractice') return /gợi ý/i.test(reason) ? 'Dùng gợi ý' : 'Cần sửa';
  if (status === 'UsedEquivalent') return 'Tương đương';
  return null;
};

export const ConversationResultDetailView: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { resultId } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { themeFor } = useTheme();
  const playback = usePlayback();

  const isAdmin = user?.role?.toLowerCase() === 'admin';
  const rawReturn = searchParams.get('return');
  const returnUrl = rawReturn && rawReturn.startsWith('/') && !rawReturn.startsWith('//') ? rawReturn : null;
  const justCompleted = searchParams.get('justCompleted') === 'true' || (location.state as { justCompleted?: boolean } | null)?.justCompleted === true;
  const back = isAdmin
    ? { to: '/admin/scenarios', label: 'Quay lại Quản lý kịch bản' }
    : returnUrl
      ? { to: returnUrl, label: 'Quay lại Bản đồ Khám phá' }
      : { to: '/roleplay/results', label: 'Quay lại lịch sử' };

  // Vào từ danh sách: trượt vào từ phải; về danh sách: trượt ra rồi danh sách trượt vào từ trái
  const [enter] = useState(() => slideInClass(location.state, 'kd'));
  const rootRef = useRef<HTMLDivElement | null>(null);
  const goBack = (to: string) => {
    if (to === '/roleplay/results') slideOut(rootRef.current, 'kd-out-r', () => navigate(to, { state: { slide: 'in-l' } }));
    else navigate(to);
  };

  const parsedId = Number(resultId);
  const [result, setResult] = useState<RoleplayResultDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [scenarios, setScenarios] = useState<ScenarioListItem[]>([]);
  const [adaptive, setAdaptive] = useState<AdaptiveContextSummary | null>(null);

  // cách xem: luồng mặc định khi vừa xong buổi, trang đầy đủ khi mở từ lịch sử/bản đồ/admin
  const [mode, setMode] = useState<Mode>(justCompleted && !isAdmin ? 'flow' : 'page');
  const [step, setStep] = useState(1);
  const [dir, setDir] = useState<Dir>('m');
  const [anim, setAnim] = useState(0);
  const [leaving, setLeaving] = useState<Dir | null>(null);
  const swapTimer = useRef<number | null>(null);

  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<{ title: string; action?: React.ReactNode } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const [openIssues, setOpenIssues] = useState<Record<number, boolean>>({});
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [altOpen, setAltOpen] = useState(false);
  const [acc, setAcc] = useState<{ score: boolean; fb: boolean; convo: boolean }>({ score: false, fb: false, convo: false });
  const [turnFilter, setTurnFilter] = useState<TurnFilter>('all');
  const [turnAnim, setTurnAnim] = useState(0);
  const [openTurns, setOpenTurns] = useState<Record<number, boolean>>({});
  const [trTurns, setTrTurns] = useState<Record<number, boolean>>({});
  const [hideFuri, setHideFuri] = useState<Record<number, boolean>>({});
  const [omikujiStage, setOmikujiStage] = useState<OmikujiStage>('unclaimed');
  const [startingBlind, setStartingBlind] = useState(false);

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (swapTimer.current) window.clearTimeout(swapTimer.current);
    },
    [],
  );

  const flash = useCallback((title: string, action?: React.ReactNode) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ title, action });
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  // ---- tải dữ liệu
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      setError('Mã kết quả không hợp lệ.');
      setLoading(false);
      return;
    }
    void roleplayResultService.getDetail(parsedId).then((res) => {
      if (!alive) return;
      if (!res.success || !res.data) {
        setError(res.message || 'Không tải được kết quả buổi luyện.');
        setLoading(false);
        return;
      }
      const data = res.data;
      setResult(data);
      setLoading(false);
      void scenarioService
        .getScenarios()
        .then((r) => {
          if (alive && r.success && r.data) setScenarios(r.data);
        })
        .catch(() => undefined);
      const qs = new URLSearchParams();
      if (data.scenarioId) qs.set('excludeScenarioId', String(data.scenarioId));
      qs.set('sessionPassed', String(data.passStatus));
      if (data.jlptLevel) qs.set('sessionLevel', data.jlptLevel);
      const token = localStorage.getItem('jcap_token');
      void fetch(resolveApiUrl(`/api/learner/adaptive-context?${qs}`), { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (alive && json?.success && json.data) setAdaptive(json.data);
        })
        .catch(() => undefined);
    });
    return () => {
      alive = false;
    };
  }, [parsedId, reloadKey]);

  // ---- dữ liệu dẫn xuất
  const turns = useMemo(() => buildUserTurns(result?.messages ?? []), [result?.messages]);
  const { issues, extra } = useMemo(() => pickIssues(turns), [turns]);
  const feedback = useMemo(() => parseGeneralFeedbackSections(result?.generalFeedbackText), [result?.generalFeedbackText]);
  const recs = useMemo(() => (result ? buildAdaptiveRecommendations(result, scenarios, adaptive) : { items: [], weaknessSummary: '' }), [result, scenarios, adaptive]);
  const targetItems = useMemo(() => {
    const vEvals = result?.targetVocabularyEvaluations ?? [];
    const gEvals = result?.targetGrammarEvaluations ?? [];
    if (vEvals.length > 0 || gEvals.length > 0) {
      return [
        ...vEvals.map((v) => ({
          key: `v${v.id}`,
          kind: 'vocab' as const,
          item: v as WeakVocabulary | WeakGrammar,
          jp: v.word,
          vi: v.meaning,
          status: v.status || 'NotAttempted',
          reason: v.reason || '',
          matchedExpression: v.matchedExpression || undefined,
        })),
        ...gEvals.map((g) => ({
          key: `g${g.id}`,
          kind: 'grammar' as const,
          item: g as WeakVocabulary | WeakGrammar,
          jp: g.pattern,
          vi: g.meaning,
          status: g.status || 'NotAttempted',
          reason: g.reason || '',
          matchedExpression: g.matchedExpression || undefined,
        })),
      ];
    }
    return [
      ...(result?.weakVocabularies ?? []).map((v) => ({
        key: `v${v.id}`,
        kind: 'vocab' as const,
        item: v as WeakVocabulary | WeakGrammar,
        jp: v.word,
        vi: v.meaning,
        status: v.status || 'NotAttempted',
        reason: v.reason || '',
        matchedExpression: undefined as string | undefined,
      })),
      ...(result?.weakGrammars ?? []).map((g) => ({
        key: `g${g.id}`,
        kind: 'grammar' as const,
        item: g as WeakVocabulary | WeakGrammar,
        jp: g.pattern,
        vi: g.meaning,
        status: g.status || 'NotAttempted',
        reason: g.reason || '',
        matchedExpression: undefined as string | undefined,
      })),
    ];
  }, [result?.targetVocabularyEvaluations, result?.targetGrammarEvaluations, result?.weakVocabularies, result?.weakGrammars]);

  const weak = useMemo(
    () => targetItems.filter((x) => x.status === 'NeedsPractice' || x.status === 'NotAttempted'),
    [targetItems],
  );
  const needsPracticeItems = useMemo(
    () => targetItems.filter((x) => x.status === 'NeedsPractice'),
    [targetItems],
  );
  const notAttemptedItems = useMemo(
    () => targetItems.filter((x) => x.status === 'NotAttempted'),
    [targetItems],
  );
  const usedWellItems = useMemo(
    () => targetItems.filter((x) => x.status === 'UsedWell'),
    [targetItems],
  );
  const usedEquivalentItems = useMemo(
    () => targetItems.filter((x) => x.status === 'UsedEquivalent'),
    [targetItems],
  );

  // Đồng bộ trạng thái đã lưu từ server khi mở lại trang kết quả (UC-54)
  useEffect(() => {
    if (targetItems.length === 0) return;
    let alive = true;
    void flashcardService.getBookmarks('All', 'All', '').then((res) => {
      if (!alive || !res.success || !res.data) return;
      const vocabIds = new Set<number>();
      const grammarIds = new Set<number>();
      const vocabTexts = new Set<string>();
      const grammarTexts = new Set<string>();
      for (const b of res.data.items) {
        const normText = b.frontText.trim().toLowerCase();
        if (b.itemType === 'Grammar') {
          grammarIds.add(b.itemId);
          if (normText) grammarTexts.add(normText);
        } else {
          vocabIds.add(b.itemId);
          if (normText) vocabTexts.add(normText);
        }
      }
      const hydrated: Record<string, boolean> = {};
      for (const w of targetItems) {
        const normJp = w.jp.trim().toLowerCase();
        const isSaved =
          w.kind === 'grammar'
            ? grammarIds.has(w.item.id) || grammarTexts.has(normJp)
            : vocabIds.has(w.item.id) || vocabTexts.has(normJp);
        if (isSaved) hydrated[w.key] = true;
      }
      setSaved(hydrated);
    });
    return () => {
      alive = false;
    };
  }, [targetItems]);

  // ---- đổi cách xem / đổi bước có chuyển động: nội dung cũ rời đi 0,17s rồi nội dung mới vào
  const swap = (out: Dir, apply: () => void) => {
    if (leaving) return;
    const calm = reducedMotion();
    window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
    if (calm) {
      apply();
      setDir(out);
      setAnim((a) => a + 1);
      return;
    }
    setLeaving(out);
    swapTimer.current = window.setTimeout(() => {
      apply();
      setDir(out);
      setLeaving(null);
      setAnim((a) => a + 1);
    }, 170);
  };
  const goStep = (n: number) => swap(n > step ? 'f' : 'b', () => setStep(n));
  const toPage = () => swap('m', () => setMode('page'));
  const toFlow = () =>
    swap('m', () => {
      setMode('flow');
      setStep(1);
    });

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash('Đã chép câu');
    } catch {
      flash('Không chép được, hãy chọn câu rồi sao chép');
    }
  };

  const startBlind = async () => {
    if (!result?.scenarioId) return;
    setStartingBlind(true);
    try {
      const res = await roleplayService.startSession(result.scenarioId, result.jlptLevel || 'N5', true);
      const sid = res.data?.sessionId || res.data?.id;
      navigate(res.success && sid ? `/scenarios/practice/${sid}?mode=blind` : `/scenarios/${result.scenarioId}?mode=blind`);
    } catch {
      navigate(`/scenarios/${result.scenarioId}?mode=blind`);
    } finally {
      setStartingBlind(false);
    }
  };

  // ---- khung trang
  const frame = (children: React.ReactNode) => (
    <div ref={rootRef} className={`kqd kq-theme${enter}`} data-theme={themeFor('learn')}>
      <InkFilter />
      <div className="kb-wrap">{children}</div>
      {toast && (
        <div className="kd-toast">
          <Toast tone="success" title={toast.title} action={toast.action} onClose={() => setToast(null)} />
        </div>
      )}
    </div>
  );
  const topBar = (tools: React.ReactNode) => (
    <header className="kd-top kb-top">
      <Button variant="ghost" icon="arrow_back" onClick={() => goBack(back.to)}>
        {back.label}
      </Button>
      {tools}
    </header>
  );

  if (loading) {
    return frame(
      <>
        {topBar(null)}
        <div className="kd-load" role="status" aria-label="Đang tải chi tiết kết quả hội thoại">
          <p className="kd-mut">Đang tải chi tiết kết quả hội thoại…</p>
          <div className="kd-card kd-hero kd-skh">
            <div className="hd">
              <span className="kd-skel" style={{ width: 160, height: 22 }} />
              <span className="kd-skel" style={{ width: '70%', height: 34 }} />
            </div>
            <div className="bd">
              <span className="kd-skel" style={{ width: '50%', height: 20 }} />
              <span className="kd-skel" style={{ width: '90%', height: 18 }} />
              <span className="kd-skel" style={{ width: '60%', height: 18 }} />
            </div>
            <div className="side">
              <span className="kd-skring kd-skel" />
            </div>
          </div>
          {[0, 1].map((i) => (
            <div key={i} className="kb-is">
              <span className="kd-skel" style={{ width: '45%', height: 22 }} />
              <span className="kd-skel" style={{ width: '100%', height: 72 }} />
            </div>
          ))}
        </div>
      </>,
    );
  }

  if (error || !result) {
    return frame(
      <>
        {topBar(null)}
        <div className="kd-err">
          <Alert tone="danger" title="Không thể mở kết quả">
            {error || 'Không tải được kết quả buổi luyện.'}
          </Alert>
          <div className="row">
            <Button icon="arrow_back" onClick={() => navigate(back.to)}>
              {back.label}
            </Button>
            <Button variant="primary" icon="refresh" onClick={() => setReloadKey((k) => k + 1)}>
              Thử lại
            </Button>
          </div>
        </div>
      </>,
    );
  }

  // ---- số liệu của buổi
  const pass = result.passStatus;
  const score = result.overallScore;
  const rank = resolveRank(result.kanjiRank, score);
  const missions = result.allMissions ?? [];
  const mDone = missions.length > 0 ? missions.filter((m) => m.isCompleted).length : result.completedMissions?.length ?? 0;
  const mTotal = missions.length > 0 ? missions.length : result.completedMissions?.length ?? 0;
  const missing = missions.filter((m) => !m.isCompleted);
  const verdict = pass
    ? `Đạt · hoàn thành ${mDone}/${mTotal} nhiệm vụ`
    : score >= 60 && mTotal > 0 && mDone < mTotal
      ? `Chưa đạt: điểm ${score}/100 đã đạt, nhưng còn thiếu ${mTotal - mDone}/${mTotal} nhiệm vụ`
      : notPassedReason(false, score, mDone, mTotal) ?? 'Chưa đạt';
  const attempt = result.attemptComparison;
  const isRecord = Boolean(attempt?.isPersonalBest && attempt?.previousOverallScore != null);
  const delta = deltaChip(attempt?.previousOverallScore, attempt?.scoreDelta ?? 0, isRecord);
  const cele = justCompleted && pass && (isRecord || score >= 80);
  const hasVoice = turns.some((t) => isVoiceTurn(t.message.linguisticFeedback?.speechDelivery));
  const voiceExempt = result.scoreBreakdown ? Boolean(result.scoreBreakdown.isVoiceExempt) : !hasVoice;
  const hasMessages = turns.length > 0;
  const issueTitleText = fixTitle(issues.length, pass);
  const badges = (result.competencyBadges ?? []).filter((b) => b !== 'Tiến bộ Từng bước');
  const sealType = (result.hankoStampType || (pass ? 'Pass' : 'Improve')).toLowerCase();
  const level = (result.jlptLevel || '').toUpperCase();
  const exploreUrl =
    returnUrl ||
    (result.explorePrefectureId
      ? `/explore?tinh=${PREFECTURES.find((p) => p.id === result.explorePrefectureId)?.slug || ''}&dd=${result.exploreSpotId ?? 1}&hoc=1`
      : '/explore');
  const hasExplore = Boolean(result.awardedEkiStampName || result.exploreSpotId || returnUrl);

  const scrollToWeak = () => document.getElementById('kb-wk')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  const retake = () => {
    if (result.scenarioId) navigate(`/scenarios/${result.scenarioId}`);
  };
  const cta1 = pass
    ? { label: startingBlind ? 'Đang mở phòng…' : 'Thử thách phản xạ 10s', icon: 'timer', run: () => void startBlind() }
    : { label: 'Luyện lại kịch bản này', icon: 'replay', run: retake };
  const cta2 = pass
    ? { label: 'Luyện lại kịch bản này', icon: 'replay', run: retake }
    : weak.length > 0
      ? { label: `Ôn ${weak.length} thẻ trước`, icon: 'style', run: scrollToWeak }
      : { label: 'Xem Năng lực cá nhân', icon: 'query_stats', run: () => navigate('/profile/competency') };

  const copySummary = async () => {
    const lines = [
      `Kết quả luyện Hội thoại AI: ${result.scenarioTitle} (JLPT ${result.jlptLevel})`,
      `${score}/100 · ${rank.code} ${rank.name} · ${pass ? 'Đạt' : 'Chưa đạt'}`,
      verdict,
      `Ngữ pháp ${result.grammarScore} · Từ vựng ${result.vocabularyScore} · Văn phong ${result.impressionScore}`,
      feedback.summary,
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      flash('Không sao chép được tóm tắt');
    }
  };

  const savedToast = (title: string) =>
    flash(
      title,
      <Link className="jc-btn jc-btn--ghost jc-btn--sm" to="/flashcards/bookmarks">
        Xem trực tiếp trong Flashcard
      </Link>,
    );
  const toggleSave = async (w: (typeof weak)[number]) => {
    const next = !saved[w.key];
    setSaved((s) => ({ ...s, [w.key]: next }));
    try {
      const actualSaved = await toggleWeakBookmark(w.item, w.kind, next, result.jlptLevel || 'N5');
      setSaved((s) => ({ ...s, [w.key]: actualSaved }));
      savedToast(actualSaved ? 'Đã lưu thẻ vào Flashcard' : 'Đã bỏ lưu thẻ khỏi Flashcard');
    } catch {
      setSaved((s) => ({ ...s, [w.key]: !next }));
      flash('Không thể cập nhật trạng thái lưu thẻ');
    }
  };
  const allNeedsPracticeSaved = needsPracticeItems.length > 0 && needsPracticeItems.every((w) => saved[w.key]);
  const allSuggestionsSaved = notAttemptedItems.length > 0 && notAttemptedItems.every((w) => saved[w.key]);
  const saveItems = async (items: (typeof targetItems)) => {
    const todo = items.filter((w) => !saved[w.key]);
    if (todo.length === 0) return;
    setSaved((s) => ({ ...s, ...Object.fromEntries(todo.map((w) => [w.key, true])) }));
    const results = await Promise.allSettled(
      todo.map(async (w) => ({
        key: w.key,
        saved: await toggleWeakBookmark(w.item, w.kind, true, result.jlptLevel || 'N5'),
      })),
    );
    const synced: Record<string, boolean> = {};
    let okCount = 0;
    results.forEach((r, idx) => {
      const w = todo[idx];
      if (r.status === 'fulfilled') {
        synced[w.key] = r.value.saved;
        if (r.value.saved) okCount++;
      } else {
        synced[w.key] = false;
      }
    });
    setSaved((s) => ({ ...s, ...synced }));
    if (okCount > 0) savedToast(`Đã lưu ${okCount} thẻ vào Flashcard`);
    else flash('Không thể lưu các thẻ vào Flashcard');
  };

  const openConvoWarnings = () => {
    setAcc((a) => ({ ...a, convo: true }));
    setTurnFilter('warning');
    window.setTimeout(() => document.getElementById('kb-convo')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }), 60);
  };

  const onOmikujiClaimed = (credits: number, balance: number, already: boolean) => {
    window.dispatchEvent(new CustomEvent('jcap_profile_updated', { detail: { creditBalance: balance } }));
    if (!already) flash(`Đã cộng ${credits} Credit vào số dư`);
  };

  // ---- tầng 1: khối kết quả
  const resultBlock = (inFlow: boolean) => (
    <section className="kd-card kd-hero kb-res kb-sec" id="kb-res" aria-labelledby="kb-h1">
      {cele && (
        <p className="cele">
          <Icon name="celebration" size={24} fill />
          {isRecord ? 'Kỷ lục cá nhân mới!' : 'Hoàn thành xuất sắc!'}
          {isRecord && <span>Cao hơn lần trước {attempt?.scoreDelta} điểm.</span>}
        </p>
      )}
      <div className="hd">
        <div className="chips">
          {isJlpt(level) && <JlptBadge level={level} />}
          <Badge tone={pass ? 'success' : 'warning'} icon={pass ? 'check_circle' : 'flag'}>
            {pass ? 'Đạt' : 'Chưa đạt'}
          </Badge>
          {badges.map((b) => (
            <Badge key={b} tone="ai" icon="bolt">
              {b}
            </Badge>
          ))}
        </div>
        <h1 id="kb-h1">{result.scenarioTitle}</h1>
      </div>
      <div className="bd">
        <p className={`verdict ${pass ? 'ok' : 'no'}`}>
          <Icon name={pass ? 'check_circle' : 'flag'} size={20} fill />
          <span>{verdict}</span>
        </p>
        {!pass && missing.length > 0 && (
          <ul className="kb-miss">
            {missing.map((m) => (
              <li key={m.missionId}>
                <Icon name="radio_button_unchecked" size={18} />
                <span>
                  Chưa xong: <b>{m.content}</b>
                </span>
              </li>
            ))}
          </ul>
        )}
        {feedback.summary && <p className="sum">{feedback.summary}</p>}
        <p className="meta">
          <span className={`kb-delta ${delta.cls}`}>
            <Icon name={delta.icon} size={16} />
            {delta.text}
          </span>
          {attempt?.attemptNumber ? <span>Lần #{attempt.attemptNumber}</span> : null}
          <span>
            Hoàn thành lúc <b className="tn">{vnTime(result.completedAt)}</b> (giờ Việt Nam)
          </span>
          <span className="tn">Mã buổi #{result.id}</span>
        </p>
        {result.awardedEkiStampName && (
          <p className="kb-stamp">
            <Icon name="train" size={20} />
            <span>
              Bạn nhận được con dấu ga <b lang="ja">{result.awardedEkiStampName}</b> trên Bản đồ Khám phá
            </span>
            <Button variant="ghost" size="sm" icon="map" onClick={() => navigate(exploreUrl)}>
              Mở Bản đồ
            </Button>
          </p>
        )}
      </div>
      <div className="side">
        <div className="kd-ringwrap">
          {cele && (
            <div className="kd-burst" aria-hidden="true">
              {BURST.map((s, i) => (
                <i key={i} style={s} />
              ))}
            </div>
          )}
          <ScoreRing value={score} size={136} />
          {sealType === 'master' ? (
            <span className={`kd-seal m${cele ? ' fx' : ''}`} role="img" aria-label="Triện: Rất giỏi" lang="ja">
              <b>{'大変\nよくできました'}</b>
            </span>
          ) : sealType === 'pass' ? (
            <span className={`kd-seal${cele ? ' fx' : ''}`} role="img" aria-label="Triện: Đạt" lang="ja">
              <b>合格</b>
            </span>
          ) : (
            <span className="kd-seal off" role="img" aria-label="Triện: Cố gắng thêm" lang="ja">
              <b>精進</b>
            </span>
          )}
        </div>
        <p className="kd-rank">
          <span className="k" lang="ja">
            {rank.code}
          </span>
          <span className="t">{rank.name}</span>
        </p>
      </div>
      {!inFlow && (
        <div className="ft">
          <Button variant="primary" icon={cta1.icon} onClick={cta1.run} disabled={startingBlind}>
            {cta1.label}
          </Button>
          <Button variant="secondary" icon={cta2.icon} onClick={cta2.run}>
            {cta2.label}
          </Button>
          {!pass && weak.length > 0 && (
            <Button variant="ghost" icon="query_stats" onClick={() => navigate('/profile/competency')}>
              Xem Năng lực cá nhân
            </Button>
          )}
        </div>
      )}
    </section>
  );

  // ---- tầng 2: điều nên sửa + từ cần ôn
  const fixBlock = (inFlow: boolean) => (
    <section className="kb-sec" id="kb-fix" aria-labelledby={inFlow ? 'kb-fh' : 'kb-fix-h'}>
      {!inFlow && (
        <div className="kb-sh">
          <h2 id="kb-fix-h">{issueTitleText}</h2>
        </div>
      )}
      {!hasMessages ? (
        <div className="kd-card kd-sec">
          <EmptyState icon="chat_bubble_outline" compact title="Buổi này không có lời thoại để xem lại">
            Buổi kết thúc trước khi bạn nói lượt nào, nên chưa có gì để sửa.
          </EmptyState>
        </div>
      ) : issues.length === 0 ? (
        <div className="kd-card kd-sec">
          <EmptyState icon="task_alt" compact title="Không phát hiện lỗi cần sửa">
            Các lượt nói của bạn đều đạt chuẩn. Thử một tình huống khó hơn ở Bước tiếp theo.
          </EmptyState>
        </div>
      ) : (
        <ol className="kb-issues">
          {issues.map((t, i) => (
            <IssueCard
              key={t.message.id}
              index={i + 1}
              turn={t}
              open={Boolean(openIssues[t.message.id])}
              onToggle={() => setOpenIssues((o) => ({ ...o, [t.message.id]: !o[t.message.id] }))}
              playback={playback}
              onCopy={(x) => void copyText(x)}
            />
          ))}
        </ol>
      )}
      {extra > 0 && (
        <p className="kb-more-n">
          Còn {extra} lượt cần lưu ý khác.{' '}
          {!inFlow && (
            <Button variant="ghost" size="sm" icon="forum" onClick={openConvoWarnings}>
              Xem trong toàn bộ hội thoại
            </Button>
          )}
        </p>
      )}
      {hasMessages && targetItems.length > 0 && (
        <div className="kb-wk" id="kb-wk">
          <div className="hd">
            <h3>
              Từ vựng &amp; ngữ pháp mục tiêu<span className="tn">{targetItems.length}</span>
            </h3>
            <div className="btns">
              {needsPracticeItems.length > 0 && (
                <Button variant="secondary" size="sm" icon={allNeedsPracticeSaved ? 'check_circle' : 'bookmark_add'} disabled={allNeedsPracticeSaved} onClick={() => void saveItems(needsPracticeItems)}>
                  {allNeedsPracticeSaved ? 'Đã lưu mục cần ôn' : `Lưu tất cả cần ôn (${needsPracticeItems.length})`}
                </Button>
              )}
              {notAttemptedItems.length > 0 && (
                <Button variant="ghost" size="sm" icon={allSuggestionsSaved ? 'check_circle' : 'bookmark_add'} disabled={allSuggestionsSaved} onClick={() => void saveItems(notAttemptedItems)}>
                  {allSuggestionsSaved ? 'Đã lưu gợi ý' : `Lưu cả gợi ý (${notAttemptedItems.length})`}
                </Button>
              )}
              <Button variant="ghost" size="sm" icon="style" onClick={() => navigate('/flashcards/bookmarks')}>
                Kho thẻ
              </Button>
            </div>
          </div>
          <p className="kd-mut">
            {adaptive?.flashcardAdviceVi || adaptive?.aiCoaching?.flashcardAdviceVi || 'Các mục gợi ý không bắt buộc dùng hết. Bấm từng thẻ để lưu vào Flashcard và ôn đúng lúc sắp quên.'}
          </p>
          {[
            { id: 'needs', title: 'Cần sửa / luyện thêm', sub: 'Đã dùng nhưng còn lỗi hoặc phụ thuộc gợi ý mức cao.', cls: 'st-needs', items: needsPracticeItems },
            { id: 'equiv', title: 'Dùng cách nói tương đương tự nhiên', sub: 'Bạn đã diễn đạt đúng ý bằng cách nói khác tự nhiên.', cls: 'st-equiv', items: usedEquivalentItems },
            { id: 'well', title: 'Đã dùng tốt', sub: 'Vận dụng đúng và tự chủ trong hội thoại.', cls: 'st-well', items: usedWellItems },
            { id: 'unseen', title: 'Gợi ý chưa dùng (không bắt buộc)', sub: 'Không tính lỗi — lưu thêm nếu bạn muốn ôn.', cls: 'st-unseen', items: notAttemptedItems },
          ]
            .filter((g) => g.items.length > 0)
            .map((group) => (
              <div key={group.id} className="kb-wk-grp">
                <div className="kb-wk-gh">
                  <p className={`kb-wk-gt ${group.cls}`}>
                    <span>{group.title}</span>
                    <span className="tn">{group.items.length}</span>
                  </p>
                  <span className="kb-wk-gs">{group.sub}</span>
                </div>
                <div className="kb-chips kb-chips-grid">
                  {group.items.map((w) => {
                    const tag = compactChipTag(w.status, w.reason);
                    const meaningShort = shortMeaning(w.vi);
                    const tooltip = [w.vi, w.matchedExpression && w.status === 'UsedEquivalent' ? `Bạn dùng: 「${w.matchedExpression}」` : '', w.reason].filter(Boolean).join('\n');
                    return (
                      <button
                        key={w.key}
                        type="button"
                        className={`kb-chip ${group.cls}${saved[w.key] ? ' on' : ''}`}
                        aria-pressed={Boolean(saved[w.key])}
                        aria-label={`${saved[w.key] ? 'Bỏ lưu' : 'Lưu'} thẻ ${w.jp}, ${meaningShort}`}
                        title={tooltip || undefined}
                        onClick={() => void toggleSave(w)}
                      >
                        <Icon name={saved[w.key] ? 'check_circle' : 'bookmark_add'} size={18} fill={Boolean(saved[w.key])} />
                        <span className="t">
                          <span className="row-top">
                            <span className="jp" lang="ja">{w.jp}</span>
                            {tag && <span className={`kb-st-badge ${group.cls}`}>{tag}</span>}
                          </span>
                          <span className="vi">{meaningShort}</span>
                          {w.matchedExpression && w.status === 'UsedEquivalent' && (
                            <span className="kb-chip-note" lang="ja">「{w.matchedExpression}」</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
        </div>
      )}
    </section>
  );

  // ---- bước tiếp theo
  const top = recs.items.find((i) => i.isTopPick) ?? recs.items[0];
  const others = recs.items.filter((i) => i !== top);
  const shadowings = result.recommendedShadowingDialogues ?? [];
  const topicCode = result.topicCode || scenarios.find((s) => s.id === result.scenarioId)?.topicCode;
  const topicName = result.topicName || scenarios.find((s) => s.id === result.scenarioId)?.topicName;
  const altCount = shadowings.length + others.length + (topicCode ? 1 : 0);
  const nextBlock = (inFlow: boolean) => (
    <section className="kb-sec" id="kb-next" aria-labelledby={inFlow ? 'kb-fh' : 'kb-next-h'}>
      {!inFlow && (
        <div className="kb-sh">
          <h2 id="kb-next-h">Bước tiếp theo</h2>
        </div>
      )}
      <Link className="jc-btn jc-btn--ghost jc-btn--sm mb-3 no-underline" to="/learning/plan">
        <Icon name="lightbulb" size={16} /> Xem lịch học
      </Link>
      {top && (
        <div className="kb-next">
          <span className="emb" aria-hidden="true" lang="ja">
            {scenarioEmblem(top.title)}
          </span>
          <div className="w">
            <p className="ey">
              {/* Như bản mẫu: "Nâng cao" màu info, các nhãn khác màu ai; icon theo đạt/chưa đạt */}
              <Badge tone={top.tag.startsWith('Nâng cao') ? 'info' : 'ai'} icon={pass ? 'trending_up' : 'build'}>
                {top.tag}
              </Badge>
              {isJlpt(top.level) && <JlptBadge level={top.level} size="sm" />}
            </p>
            <p className="ti">{top.title}</p>
            <p className="ds">
              {top.description}
              {top.actionReason && (
                <>
                  {' '}
                  Trọng tâm: <b>{top.actionReason}</b>
                </>
              )}
            </p>
          </div>
          <div className="b">
            <Button variant="primary" icon="play_arrow" onClick={() => navigate(`/scenarios/${top.id}`)}>
              Vào kịch bản này
            </Button>
            {pass && result.scenarioId && (
              <Button variant="secondary" icon="timer" onClick={() => void startBlind()} disabled={startingBlind}>
                Thử thách phản xạ 10s
              </Button>
            )}
          </div>
        </div>
      )}
      {altCount > 0 && (
        <div className="kb-alt">
          <Button variant="ghost" size="sm" icon="expand_more" aria-expanded={altOpen} aria-controls="kb-alt-list" onClick={() => setAltOpen((o) => !o)}>
            {altOpen ? 'Thu gọn lựa chọn khác' : `Xem thêm ${altCount} lựa chọn khác`}
          </Button>
          <Collapse open={altOpen} id="kb-alt-list">
            <ul>
              {shadowings.map((s) => (
                <li key={`sh${s.id}`}>
                  <div className="w">
                    <span className="k">
                      <Icon name="record_voice_over" size={16} />
                      Shadowing · {s.jlptLevel} · {s.sentencesCount} câu
                      {s.score > 0 ? ` · tương thích ${s.score}%` : ''}
                    </span>
                    <b>{s.title}</b>
                    {s.matchReason && <span>{s.matchReason}</span>}
                  </div>
                  <Button variant="secondary" size="sm" icon="play_arrow" onClick={() => navigate(`/shadowing/practice/${s.id}?return=${encodeURIComponent(location.pathname)}`)}>
                    Luyện Shadowing ngay
                  </Button>
                </li>
              ))}
              {others.map((o) => (
                <li key={`sc${o.id}`}>
                  <div className="w">
                    <span className="k">
                      <Icon name="forum" size={16} />
                      {o.tag}
                      {o.matchScore > 0 ? ` · phù hợp ${o.matchScore}%` : ''}
                    </span>
                    <b>{o.title}</b>
                    {o.actionReason && <span>{o.actionReason}</span>}
                  </div>
                  <Button variant="secondary" size="sm" icon="play_arrow" onClick={() => navigate(`/scenarios/${o.id}`)}>
                    Vào kịch bản này
                  </Button>
                </li>
              ))}
              {topicCode && (
                <li>
                  <div className="w">
                    <span className="k">
                      <Icon name="library_books" size={16} />
                      Kho học liệu
                    </span>
                    <b>Củng cố theo chủ đề{topicName ? `: ${topicName}` : ''}</b>
                    <span>Từ vựng và mẫu câu cùng chủ đề với tình huống này.</span>
                  </div>
                  <Button variant="secondary" size="sm" icon="open_in_new" onClick={() => navigate(`/learning/topics?topic=${topicCode}`)}>
                    Mở kho học liệu
                  </Button>
                </li>
              )}
            </ul>
          </Collapse>
        </div>
      )}
    </section>
  );

  // ---- tầng 3: chi tiết buổi luyện (đóng sẵn)
  const langScore = Math.round(result.grammarScore * 0.4 + result.vocabularyScore * 0.3 + result.impressionScore * 0.3);
  const autonomy = result.autonomyScore ?? 100;
  const cells = [
    { key: 'm', name: 'Nhiệm vụ', short: 'Nhiệm vụ', w: voiceExempt ? '50%' : '40%', val: mTotal > 0 ? Math.round((mDone / mTotal) * 100) : 0, on: true, sub: `${mDone}/${mTotal} nhiệm vụ đạt` },
    { key: 'l', name: 'Ngôn ngữ và văn phong', short: 'Ngôn ngữ', w: voiceExempt ? '37,5%' : '30%', val: langScore, on: true, sub: `Ngữ pháp ${result.grammarScore} · Từ vựng ${result.vocabularyScore} · Văn phong ${result.impressionScore}` },
    { key: 'f', name: 'Trôi chảy và phản xạ', short: 'Trôi chảy', w: voiceExempt ? 'Không tính' : '20%', val: result.fluencyScore ?? 0, on: !voiceExempt, sub: voiceExempt ? 'Buổi gõ phím không chấm phần này' : `Rõ âm ${result.pronunciationScore ?? 0}` },
    { key: 'a', name: 'Tự chủ', short: 'Tự chủ', w: voiceExempt ? '12,5%' : '10%', val: autonomy, on: true, sub: autonomy >= 95 ? 'Tự lực hoàn toàn' : autonomy >= 75 ? 'Có dùng gợi ý nhẹ' : 'Dựa nhiều vào gợi ý' },
  ];
  const adjustments = result.scoreBreakdown?.adjustments ?? [];
  const fbSum = [
    feedback.strengths.length > 0 && `${feedback.strengths.length} điểm làm tốt`,
    feedback.improvements.length > 0 && `${feedback.improvements.length} điểm cần cải thiện`,
    feedback.turnHighlights.length > 0 && `${feedback.turnHighlights.length} điểm nhấn theo lượt`,
  ]
    .filter(Boolean)
    .join(', ');
  const counts = { all: turns.length, good: turns.filter((t) => t.status === 'good').length, warning: turns.filter((t) => t.status !== 'good').length };
  const shownTurns = turns.filter((t) => turnFilter === 'all' || (turnFilter === 'good' ? t.status === 'good' : t.status !== 'good'));
  const accHead = (key: 'score' | 'fb' | 'convo', title: string, summary: React.ReactNode, ctrl: string) => (
    <button type="button" className="kb-ah" aria-expanded={acc[key]} aria-controls={ctrl} onClick={() => setAcc((a) => ({ ...a, [key]: !a[key] }))}>
      <span className="t">{title}</span>
      {summary}
      <span className="cv">
        {acc[key] ? 'Thu gọn' : 'Xem'}
        <Icon name="expand_more" size={20} />
      </span>
    </button>
  );

  const moreBlock = (
    <section className="kb-sec" id="kb-more" aria-labelledby="kb-more-h">
      <div className="kb-sh">
        <h2 id="kb-more-h">Chi tiết buổi luyện</h2>
      </div>
      <div className="kb-acc" id="kb-score">
        {accHead(
          'score',
          'Điểm của bạn đến từ đâu',
          <span className="kb-mini">
            {cells.map((c) => (
              <span key={c.key}>
                {c.short} <b>{c.on ? c.val : 'Không tính'}</b>
              </span>
            ))}
          </span>,
          'kb-score-b',
        )}
        <Collapse open={acc.score} id="kb-score-b">
          <div className="kb-ab">
            <p className="kd-mut">
              {voiceExempt ? 'Buổi gõ phím không chấm Trôi chảy, ba phần còn lại được tính lại theo tỉ lệ.' : 'Bốn phần cộng lại thành điểm tổng của buổi này.'}
            </p>
            <div className="kd-cells">
              {cells.map((c) => {
                const lv = skillLevel(c.val);
                return (
                  <div key={c.key} className={`kd-cell${c.on ? '' : ' off'}`}>
                    <p className="l">
                      <span>{c.name}</span>
                      <span className="w">{c.w}</span>
                    </p>
                    {c.on ? (
                      <>
                        <p className="v">
                          <span className="num">{c.val}</span>
                          <small>/100</small>
                        </p>
                        <ProgressBar value={c.val} size="sm" />
                        <span className={`kd-lv ${lv.tone}`}>{lv.label}</span>
                      </>
                    ) : (
                      <p className="v">
                        <span className="num">Không tính</span>
                      </p>
                    )}
                    <p className="s">{c.sub}</p>
                  </div>
                );
              })}
            </div>
            <div className="kd-2c">
              <div className="kd-mis">
                <h3 className="kd-h3">
                  Nhiệm vụ kịch bản{' '}
                  <span className="kd-mut tn">
                    {mDone}/{mTotal} đạt
                  </span>
                </h3>
                {mTotal > 0 && <ProgressBar value={mDone} max={mTotal} size="sm" tone={mDone === mTotal ? 'success' : 'warning'} />}
                <ol className="kd-ms">
                  {missions.map((m) => (
                    <li key={m.missionId} className={m.isCompleted ? 'ok' : 'no'}>
                      <Icon name={m.isCompleted ? 'check_circle' : 'radio_button_unchecked'} size={20} fill={m.isCompleted} />
                      <span>{m.content}</span>
                      <span className="st">{m.isCompleted ? 'Đã xong' : 'Chưa xong'}</span>
                    </li>
                  ))}
                </ol>
              </div>
              {adjustments.length > 0 && (
                <div className="kd-calc">
                  <h3 className="kd-h3">Cách tính điểm tổng</h3>
                  <p className="kd-mut">
                    {voiceExempt
                      ? 'Buổi gõ phím: 50% Nhiệm vụ + 37,5% Ngôn ngữ và văn phong + 12,5% Tự chủ.'
                      : '40% Nhiệm vụ + 30% Ngôn ngữ và văn phong + 20% Trôi chảy và phản xạ + 10% Tự chủ.'}
                  </p>
                  <table>
                    <thead>
                      <tr>
                        <th>Hạng mục</th>
                        <th style={{ textAlign: 'right' }}>Điểm</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adjustments.map((a, i) => (
                        <tr key={i}>
                          <td>
                            {cleanAdjustmentCategory(a.category)}
                            <small>{cleanAdjustmentDescription(a.description)}</small>
                          </td>
                          <td className="p">{a.deltaPoints > 0 ? `+${a.deltaPoints}` : a.deltaPoints}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>Điểm tổng</td>
                        <td className="p">{score}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          </div>
        </Collapse>
      </div>

      {(feedback.summary || fbSum) && (
        <div className="kb-acc" id="kb-fb">
          {accHead('fb', 'Nhận xét chi tiết', fbSum ? <span className="s">{fbSum}</span> : null, 'kb-fb-b')}
          <Collapse open={acc.fb} id="kb-fb-b">
            <div className="kb-ab kd-fbk">
              {feedback.summary && <p className="gen">{feedback.summary}</p>}
              {(feedback.strengths.length > 0 || feedback.improvements.length > 0) && (
                <div className="kd-2c kd-gi">
                  {feedback.strengths.length > 0 && (
                    <div>
                      <h3 className="kd-h3 g">
                        <Icon name="check_circle" size={20} fill />
                        Điểm làm tốt
                      </h3>
                      <ul>
                        {feedback.strengths.map((g, i) => (
                          <li key={i}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {feedback.improvements.length > 0 && (
                    <div>
                      <h3 className="kd-h3 w">
                        <Icon name="flag" size={20} fill />
                        Cần cải thiện
                      </h3>
                      <ul>
                        {feedback.improvements.map((g, i) => (
                          <li key={i}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
              {!voiceExempt && feedback.delivery && (
                <div className="kd-flu">
                  <h3 className="kd-h3">Độ trôi chảy và phát âm</h3>
                  <p className="kd-mut">{feedback.delivery}</p>
                </div>
              )}
              {feedback.turnHighlights.length > 0 && (
                <div className="kd-hl">
                  <h3 className="kd-h3">
                    Điểm nhấn theo lượt <span className="kd-mut tn">({feedback.turnHighlights.length})</span>
                  </h3>
                  <ul>
                    {feedback.turnHighlights.map((h, i) => (
                      <li key={i}>
                        {h.badge && <b>{h.badge}</b>}
                        <span>{h.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="kd-note">Nhận xét chỉ hỗ trợ việc học, không thay cho kết quả thi JLPT.</p>
            </div>
          </Collapse>
        </div>
      )}

      {hasMessages && (
        <div className="kb-acc" id="kb-convo">
          {accHead('convo', 'Toàn bộ hội thoại', <span className="s">{`${counts.all} lượt · ${counts.warning} lượt cần lưu ý`}</span>, 'kb-convo-b')}
          <Collapse open={acc.convo} id="kb-convo-b">
            <div className="kb-ab">
              <div className="kd-tb">
                <SegmentedControl
                  size="sm"
                  ariaLabel="Lọc lượt thoại"
                  value={turnFilter}
                  onChange={(v) => {
                    setTurnFilter(v as TurnFilter);
                    setTurnAnim((a) => a + 1);
                  }}
                  options={[
                    { value: 'all', label: 'Tất cả', count: counts.all },
                    { value: 'good', label: 'Đạt chuẩn', count: counts.good },
                    { value: 'warning', label: 'Cần lưu ý', count: counts.warning },
                  ]}
                />
                <span className="kd-tbb">
                  <Button variant="ghost" size="sm" icon="unfold_more" onClick={() => setOpenTurns(Object.fromEntries(turns.map((t) => [t.message.id, true])))}>
                    Mở tất cả đánh giá
                  </Button>
                  <Button variant="ghost" size="sm" icon="unfold_less" onClick={() => setOpenTurns({})}>
                    Thu gọn tất cả
                  </Button>
                </span>
              </div>
              <ol className={`kd-turns kb-t${turnAnim % 2}`} aria-label="Các lượt thoại">
                {shownTurns.map((t) => {
                  const id = t.message.id;
                  const lv = LEVEL_VIEW[t.status as TurnStatus];
                  const hint = hintText(t.message.linguisticFeedback?.speechDelivery);
                  const voice = isVoiceTurn(t.message.linguisticFeedback?.speechDelivery);
                  const rec = userRecording(t.message);
                  return (
                    <li key={id} className={t.status === 'error' ? 'bad' : t.status === 'warning' ? 'warn' : undefined}>
                      {t.prompt && (
                        <p className="kd-ctx">
                          <span className="who">Nhân vật hỏi</span>
                          <span lang="ja">{sanitizeDisplayJapanese(t.prompt.japaneseText)}</span>
                          {t.prompt.vietnameseMeaning && <span className="vi">{t.prompt.vietnameseMeaning}</span>}
                        </p>
                      )}
                      <article className="kd-me" aria-label={`Lượt ${t.n}, câu của bạn`}>
                        <div className="kd-mh">
                          <span className="nm">Lượt {t.n} · Bạn nói</span>
                          <span className={`kd-lvw ${lv.cls}`}>{lv.word}</span>
                          {hint && <span className="kd-hint tn">{hint}</span>}
                        </div>
                        <JpText text={jpWithFurigana(t.message)} furigana={!hideFuri[id]} size="md" />
                        {t.message.vietnameseMeaning && (
                          <Collapse open={Boolean(trTurns[id])} className="kb-col-me">
                            <p className="kd-vi">{t.message.vietnameseMeaning}</p>
                          </Collapse>
                        )}
                        <div className="kd-tools">
                          {voice && rec && (
                            <IconButton
                              icon={playback.playing === `me${id}` ? 'stop' : 'volume_up'}
                              label="Nghe bản thu của bạn"
                              variant="ghost"
                              size="sm"
                              onClick={() => playback.playUrl(`me${id}`, rec)}
                            />
                          )}
                          {t.message.vietnameseMeaning && (
                            <Button variant="ghost" size="sm" icon="translate" aria-expanded={Boolean(trTurns[id])} onClick={() => setTrTurns((s) => ({ ...s, [id]: !s[id] }))}>
                              {trTurns[id] ? 'Ẩn dịch' : 'Dịch'}
                            </Button>
                          )}
                          <Button variant="ghost" size="sm" icon="match_case" onClick={() => setHideFuri((s) => ({ ...s, [id]: !s[id] }))}>
                            {hideFuri[id] ? 'Furi' : 'Ẩn Furi'}
                          </Button>
                          <Button variant="ghost" size="sm" icon="content_copy" onClick={() => void copyText(t.message.japaneseText)}>
                            Chép
                          </Button>
                          <Button variant="ghost" size="sm" icon="expand_more" aria-expanded={Boolean(openTurns[id])} onClick={() => setOpenTurns((s) => ({ ...s, [id]: !s[id] }))}>
                            {openTurns[id] ? 'Thu gọn' : 'Xem đánh giá'}
                          </Button>
                        </div>
                        <Collapse open={Boolean(openTurns[id])} className="kb-col-me">
                          <TurnEvaluation turn={t} playback={playback} onCopy={(x) => void copyText(x)} withSummary />
                        </Collapse>
                      </article>
                    </li>
                  );
                })}
              </ol>
            </div>
          </Collapse>
        </div>
      )}
    </section>
  );

  // ---- phần thưởng
  const reflexNow = attempt?.currentLatencySeconds;
  const reflexPrev = attempt?.previousLatencySeconds;
  const paceNow = paceWord(attempt?.currentPace);
  const pacePrev = paceWord(attempt?.previousPace);
  const showDelivery = !voiceExempt && ((typeof reflexNow === 'number' && reflexNow > 0) || Boolean(paceNow));
  const rewardBlock = (inFlow: boolean) => (
    <section className="kb-sec" id="kb-rew" aria-labelledby={inFlow ? 'kb-fh' : 'kb-rew-h'}>
      {!inFlow && (
        <div className="kb-sh">
          <h2 id="kb-rew-h">Phần thưởng của buổi này</h2>
        </div>
      )}
      <div className="kb-rew">
        <section className="att" aria-labelledby="kb-att">
          <div className="kb-att-in">
            <div className="info">
              <h3 className="kd-h3" id="kb-att">
                Tiến độ kịch bản
              </h3>
              <p className="kd-attn">
                <span className="num">Lần #{attempt?.attemptNumber ?? 1}</span>
                {isRecord && (
                  <Badge tone="success" icon="emoji_events">
                    Kỷ lục mới
                  </Badge>
                )}
              </p>
              {attempt?.progressSummary && <p className="kd-mut">{attempt.progressSummary}</p>}
              {showDelivery && (
                <dl className="kd-dl">
                  {typeof reflexNow === 'number' && reflexNow > 0 && (
                    <div>
                      <dt>Phản xạ trung bình</dt>
                      <dd className="tn">
                        {reflexNow.toFixed(1).replace('.', ',')} giây
                        {typeof reflexPrev === 'number' && reflexPrev > 0 ? ` (lần trước ${reflexPrev.toFixed(1).replace('.', ',')} giây)` : ''}
                      </dd>
                    </div>
                  )}
                  {paceNow && (
                    <div>
                      <dt>Nhịp nói</dt>
                      <dd>
                        {paceNow}
                        {pacePrev ? ` (lần trước: ${pacePrev})` : ''}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
            <OmikujiBox
              resultId={result.id}
              rank={result.omikujiRank}
              credits={result.omikujiRewardCredits}
              claimedAt={result.omikujiClaimedAt}
              claimAction={result.omikujiClaimAction}
              onClaimed={onOmikujiClaimed}
              onStageChange={setOmikujiStage}
            />
          </div>
        </section>
        <section className="rel" aria-labelledby="kb-rel">
          <h3 className="kd-h3" id="kb-rel">
            Quan hệ với nhân vật
          </h3>
          <div className="kd-who">
            <span className="kd-emb" aria-hidden="true" lang="ja">
              {scenarioEmblem(result.scenarioTitle)}
            </span>
            <div>
              <p className="nm">{result.aiPersona || 'Nhân vật AI'}</p>
              {result.npcRelationshipTitle && (
                <Badge tone="info" icon="handshake">
                  {result.npcRelationshipTitle}
                </Badge>
              )}
            </div>
          </div>
          <ProgressBar value={Math.max(0, Math.min(100, result.npcAffinityScore ?? 0))} max={100} label="Mức thân thiết" showValue />
          <p className="kd-mut">Mỗi buổi đạt với nhân vật này tăng thêm 10 điểm thân thiết.</p>
        </section>
      </div>
    </section>
  );

  // ---- thanh trên: một nhóm nút
  const tools = (
    <>
      <div className="kb-tools d-only" role="group" aria-label="Thao tác với kết quả">
        {mode === 'page' && (
          <>
            <Button variant="ghost" size="sm" icon="view_carousel" onClick={toFlow}>
              Xem gọn từng bước
            </Button>
            <span className="sep" aria-hidden="true" />
          </>
        )}
        <Button variant="ghost" size="sm" icon={copied ? 'check' : 'content_copy'} onClick={() => void copySummary()}>
          {copied ? 'Đã sao chép' : 'Sao chép tóm tắt'}
        </Button>
        <Button variant="ghost" size="sm" icon="print" onClick={() => window.print()}>
          In hoặc lưu PDF
        </Button>
        <span className="sep" aria-hidden="true" />
        <Button variant="ghost" size="sm" icon="query_stats" onClick={() => navigate('/profile/competency')}>
          Năng lực cá nhân
        </Button>
      </div>
      <div className="kb-tools m-only" role="group" aria-label="Thao tác với kết quả">
        {mode === 'page' && (
          <>
            <IconButton icon="view_carousel" label="Xem gọn từng bước" variant="ghost" size="sm" onClick={toFlow} />
            <span className="sep" aria-hidden="true" />
          </>
        )}
        <IconButton icon={copied ? 'check' : 'content_copy'} label={copied ? 'Đã sao chép' : 'Sao chép tóm tắt'} variant="ghost" size="sm" onClick={() => void copySummary()} />
        <IconButton icon="print" label="In hoặc lưu PDF" variant="ghost" size="sm" onClick={() => window.print()} />
        <span className="sep" aria-hidden="true" />
        <IconButton icon="query_stats" label="Năng lực cá nhân" variant="ghost" size="sm" onClick={() => navigate('/profile/competency')} />
      </div>
    </>
  );

  const mainCls = `kb-main kb-a${anim % 2} kb-dir-${dir}${leaving ? ` kb-leave-${leaving}` : ''}`;

  // ---- luồng từng bước
  if (mode === 'flow') {
    const titles = ['Kết quả của bạn', issueTitleText, 'Phần thưởng của buổi này', 'Bước tiếp theo'];
    const hints = [`Tiếp theo: ${issueTitleText}`, 'Tiếp theo: nhận quẻ', 'Tiếp theo: bước tiếp theo', 'Bạn đã xem hết 4 bước'];
    return frame(
      <>
        {topBar(tools)}
        <div className="kb-flow">
          <div className={mainCls}>
            <div className="kb-fh">
              <div className="row">
                <span className="st">Bước {step}/4</span>
                <Button variant="ghost" size="sm" icon="article" onClick={toPage}>
                  Xem toàn bộ kết quả
                </Button>
              </div>
              <div className="kb-bars" aria-hidden="true">
                {[1, 2, 3, 4].map((n) => (
                  <i key={n} className={n <= step ? 'on' : ''} />
                ))}
              </div>
              <h2 id="kb-fh">{titles[step - 1]}</h2>
            </div>
            {step === 1 && resultBlock(true)}
            {step === 2 && fixBlock(true)}
            {step === 3 && rewardBlock(true)}
            {step === 4 && nextBlock(true)}
            <div className="kb-ff">
              <div className="l">{step > 1 && <IconButton icon="arrow_back" label="Quay lại bước trước" variant="secondary" onClick={() => goStep(step - 1)} />}</div>
              <div className="r">
                <p className="hint">{hints[step - 1]}</p>
                <Button variant="primary" icon={step === 4 ? 'article' : 'arrow_forward'} onClick={() => (step < 4 ? goStep(step + 1) : toPage())}>
                  {step === 4 ? 'Xem toàn bộ kết quả' : 'Tiếp'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </>,
    );
  }

  // ---- trang đầy đủ
  return frame(
    <>
      {topBar(tools)}
      <div className="kb-grid">
        <div className={mainCls}>
          {resultBlock(false)}
          {fixBlock(false)}
          {nextBlock(false)}
          {moreBlock}
          {rewardBlock(false)}
          <nav className="kb-links" aria-label="Đi tiếp">
            <Button variant="ghost" icon="style" onClick={() => navigate('/flashcards/bookmarks')}>
              Kho Flashcards
            </Button>
            <Button variant="ghost" icon="menu_book" onClick={() => navigate('/scenarios')}>
              Thư viện kịch bản
            </Button>
            {hasExplore && (
              <Button variant="ghost" icon="map" onClick={() => navigate(exploreUrl)}>
                Quay lại Bản đồ
              </Button>
            )}
            <Button variant="ghost" icon="history" onClick={() => goBack('/roleplay/results')}>
              Xem toàn bộ lịch sử
            </Button>
          </nav>
          <div className="kb-mbar">
            <Button variant="primary" icon={cta1.icon} onClick={cta1.run} disabled={startingBlind}>
              {cta1.label}
            </Button>
            <IconButton icon={cta2.icon} label={cta2.label} variant="secondary" onClick={cta2.run} />
          </div>
        </div>
        <aside className="kb-side" aria-label="Tóm tắt và mục lục">
          <div className="sc">
            <span className="num">{score}</span>
            <span className="r">
              <b>
                <span lang="ja" className="mincho">
                  {rank.code}
                </span>{' '}
                {rank.name}
              </b>
              <Badge tone={pass ? 'success' : 'warning'} icon={pass ? 'check_circle' : 'flag'}>
                {pass ? 'Đạt' : 'Chưa đạt'}
              </Badge>
            </span>
          </div>
          <nav className="kb-toc" aria-label="Trên trang này">
            <a href="#kb-res">Kết quả</a>
            <a href="#kb-fix">
              {issueTitleText}
              <span>{issues.length}</span>
            </a>
            <a href="#kb-next">Bước tiếp theo</a>
            <a href="#kb-more">Chi tiết buổi luyện</a>
            <a href="#kb-rew">
              Phần thưởng<span>{omikujiStage === 'claimed' ? 'Đã nhận' : 'Chưa rút'}</span>
            </a>
          </nav>
          <div className="cta">
            <Button variant="primary" icon={cta1.icon} onClick={cta1.run} disabled={startingBlind}>
              {cta1.label}
            </Button>
            <Button variant="secondary" icon={cta2.icon} onClick={cta2.run}>
              {cta2.label}
            </Button>
          </div>
        </aside>
      </div>
    </>,
  );
};
