import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SegmentedControl } from '../../components/jcap';
import { Icon } from '../../components/jcap/Icon';
import { JpText } from '../../components/jcap/JpText';
import { deferRecommendation, getLearning, refreshRecommendations } from '../../services/learnerLearningService';
import { LevelBadge } from './LearningShared';
import { RECOMMENDATION_STUDY_URL, RECOMMENDATION_TEST_URL } from '../../components/flashcards/paths';
import './learningRecommendations.css';

interface ContentRecommendation {
  id: number;
  text: string;
  reading: string | null;
  meaning: string;
  jlptLevel: string;
  formation: string | null;
  reason: string;
  learnerSentence: string | null;
  suggestedSentence: string | null;
  conversationResultId: number | null;
}

interface LearningRecommendations {
  vocabularies: ContentRecommendation[];
  grammars: ContentRecommendation[];
  deferredKeys?: string[];
  resumeFlashcards?: boolean;
  topContentKey?: string;
  pendingItemCount?: number;
  recallItemCount?: number;
  scenarios?: PracticeSuggestions<ScenarioSuggestion>;
  shadowing?: PracticeSuggestions<ShadowingSuggestion>;
}

interface PracticeSuggestions<T> {
  baseLevel: string;
  consolidate: PracticeSuggestionList<T>;
  standard: PracticeSuggestionList<T>;
  challenge: PracticeSuggestionList<T>;
}

interface PracticeSuggestionList<T> {
  level: string;
  items: T[];
}

interface PracticeSuggestion {
  title: string;
  jlptLevel: string;
  reasonKind: 'review' | 'related' | 'level';
  reason: string;
}

type ScenarioSuggestion = PracticeSuggestion & { scenarioId: number; creditCost?: number };
type ShadowingSuggestion = PracticeSuggestion & { dialogueId: number };

type PracticeMode = 'consolidate' | 'standard' | 'challenge';
const practiceModes = [
  { value: 'consolidate', label: 'Củng cố' },
  { value: 'standard', label: 'Bình thường' },
  { value: 'challenge', label: 'Thử thách' },
] satisfies { value: PracticeMode; label: string }[];

const practiceReasons = {
  review: 'Cần ôn',
  related: 'Chủ đề liên quan',
  level: 'Theo trình độ',
};

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: LearningRecommendations; round: number };

type RefreshState = 'idle' | 'pending' | 'done' | 'failed';

export function LearningRecommendationsView() {
  const [search] = useSearchParams();
  const mode = practiceModes.find(option => option.value === search.get('mode'))?.value ?? 'standard';
  const [saving, setSaving] = useState(false);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [refreshState, setRefreshState] = useState<RefreshState>('idle');
  const activeRequest = useRef<AbortController | null>(null);
  const round = useRef(0);

  const load = useCallback(async (refreshMode?: PracticeMode) => {
    const advance = !!refreshMode;
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    const nextRound = round.current + (advance ? 1 : 0);
    setRefreshState(advance ? 'pending' : 'idle');
    try {
      const path = nextRound ? `recommendations?round=${nextRound}` : 'recommendations';
      const items = refreshMode
        ? await refreshRecommendations<LearningRecommendations>(refreshMode, nextRound, request.signal)
        : await getLearning<LearningRecommendations>(path, request.signal);
      if (request.signal.aborted) return;
      round.current = nextRound;
      setState({ status: 'ready', items, round: nextRound });
      if (advance) setRefreshState('done');
    } catch (error) {
      if (request.signal.aborted) return;
      if (advance) setRefreshState('failed');
      else setState({
        status: 'error',
        message: error instanceof Error ? error.message : 'Không tải được đề xuất luyện tập.',
      });
    }
  }, []);

  useEffect(() => {
    if (refreshState !== 'done') return;
    const timer = window.setTimeout(() => setRefreshState('idle'), 2200);
    return () => window.clearTimeout(timer);
  }, [refreshState]);

  useEffect(() => {
    const refresh = () => void load();
    refresh();
    let timer: number;
    function refreshAtMidnight() {
      const dayMs = 24 * 60 * 60 * 1000;
      const elapsed = (Date.now() + 7 * 60 * 60 * 1000) % dayMs;
      timer = window.setTimeout(() => {
        round.current = 0;
        refresh();
        refreshAtMidnight();
      }, dayMs - elapsed);
    }
    refreshAtMidnight();
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      activeRequest.current?.abort();
    };
  }, [load]);

  const suggestedQuestionCount = state.status === 'ready'
    ? Math.min(10, state.items.pendingItemCount ?? (state.items.vocabularies.length + state.items.grammars.length))
    : 0;

  const suggestedFlashcardCount = state.status === 'ready'
    ? Math.min(10, state.items.recallItemCount ?? suggestedQuestionCount)
    : 0;
  const level = state.status === 'ready' ? state.items.scenarios?.baseLevel ?? state.items.shadowing?.baseLevel : null;

  return (
    <div className="learning-recommendations lc-page" aria-busy={state.status === 'loading'}>
      <header className="lc-header">
        <h1>Đề xuất luyện tập <span lang="ja">おすすめの練習</span></h1>
        {state.status === 'ready' && <div className="lr-toolbar">
          {level && <PracticeModeSelector />}
          <button type="button" className="jc-btn jc-btn--secondary jc-btn--sm lr-refresh"
            disabled={saving || refreshState === 'pending'} onClick={() => void load(mode)}
            aria-label="Làm mới đề xuất" title="Làm mới đề xuất. Nếu đã để sau toàn bộ nhóm bài, nhóm đó sẽ hiện lại.">
            <Icon name={refreshState === 'done' ? 'check' : 'refresh'} spin={refreshState === 'pending'} size={18} />
            <span className="lr-refresh-label" aria-live="polite">{refreshState === 'pending' ? 'Đang tải' : refreshState === 'done' ? 'Đã cập nhật' : 'Làm mới'}</span>
          </button>
        </div>}
      </header>

      {state.status === 'loading' && <p role="status" className="text-sm text-sumi-muted">Đang tải đề xuất…</p>}
      {state.status === 'error' && (
        <div className="rounded-xl border border-line bg-paper-50 p-5">
          <p role="alert" className="m-0 mb-3 text-sm text-sumi">{state.message}</p>
          <button type="button" className="jc-btn jc-btn--ghost jc-btn--sm" onClick={() => {
            setState({ status: 'loading' });
            void load();
          }}>Thử lại</button>
        </div>
      )}
      {state.status === 'ready' && (
        <div className="lr-body">
          <RecommendedActivities key={state.round} items={state.items} level={level}
            refreshState={refreshState} saving={saving} setSaving={setSaving} onReload={load}>
            {(suggestedFlashcardCount > 0 || suggestedQuestionCount > 0) && (
              <nav className="lr-quick" aria-label="Ôn các mục đề xuất">
                {suggestedFlashcardCount > 0 && (
                  <Link to={RECOMMENDATION_STUDY_URL}>
                    <Icon name="style" size={21} />
                    <span>Flashcard<small>Tối đa {suggestedFlashcardCount} thẻ</small></span>
                    <Icon name="chevron_right" size={18} />
                  </Link>
                )}
                {suggestedQuestionCount > 0 && (
                  <Link to={RECOMMENDATION_TEST_URL}>
                    <Icon name="quiz" size={21} />
                    <span>Quiz<small>Tối đa {suggestedQuestionCount} câu</small></span>
                    <Icon name="chevron_right" size={18} />
                  </Link>
                )}
              </nav>
            )}
          </RecommendedActivities>
        </div>
      )}
    </div>
  );
}

function RecommendedActivities({ items, level, refreshState, saving, setSaving, onReload, children }: {
  items: LearningRecommendations;
  level: string | null;
  refreshState: RefreshState;
  saving: boolean;
  setSaving: (value: boolean) => void;
  onReload: () => Promise<void>;
  children: React.ReactNode;
}) {
  const [search] = useSearchParams();
  const mode = practiceModes.find(option => option.value === search.get('mode'))?.value ?? 'standard';
  const returnPath = mode === 'standard' ? '/learning/recommendations' : `/learning/recommendations?mode=${mode}`;
  const [chosen, setChosen] = useState('');
  const [notice, setNotice] = useState('');
  const deferred = new Set(items.deferredKeys);
  const words = items.vocabularies.filter(item => !deferred.has(`vocabulary-${item.id}`));
  const patterns = items.grammars.filter(item => !deferred.has(`grammar-${item.id}`));
  const candidates: { key: string; title: string; reason: string; to: string; action: string; cost?: number }[] = [];
  if (items.resumeFlashcards && !deferred.has('flashcard-resume'))
    candidates.push({ key: 'flashcard-resume', title: 'Phiên flashcard đang học', reason: 'Bạn còn thẻ trong phiên ôn trước.', to: RECOMMENDATION_STUDY_URL, action: 'Học tiếp flashcard' });
  const content = [
    ...words.map(item => ({ item, key: `vocabulary-${item.id}`, kind: 'vocabulary' })),
    ...patterns.map(item => ({ item, key: `grammar-${item.id}`, kind: 'grammar' })),
  ].sort((a,b) => Number(b.key === items.topContentKey) - Number(a.key === items.topContentKey));
  for (const { key, item, kind } of content)
    candidates.push({ key, title: item.text, reason: item.reason,
      to: `${RECOMMENDATION_TEST_URL}?focusKind=${kind}&focusId=${item.id}`, action: 'Làm quiz ôn mục này' });
  for (const item of items.scenarios?.[mode].items ?? []) {
    const key = `scenario-${item.scenarioId}`;
    if (!deferred.has(key)) candidates.push({ key, title: item.title, reason: item.reason, cost: item.creditCost,
      to: `/scenarios/${item.scenarioId}?level=${item.jlptLevel}`, action: 'Xem tình huống' });
  }
  for (const item of items.shadowing?.[mode].items ?? []) {
    const key = `shadowing-${item.dialogueId}`;
    if (!deferred.has(key)) candidates.push({ key, title: item.title, reason: item.reason,
      to: `/shadowing/dialogues/${item.dialogueId}?${new URLSearchParams({ return: returnPath })}`, action: 'Mở bài Shadowing' });
  }
  const index = Math.max(0, candidates.findIndex(item => item.key === chosen));
  const pick = candidates[index];

  async function defer() {
    if (!pick || saving) return;
    setSaving(true);
    try {
      await deferRecommendation(pick.key);
      setNotice(`Đã để «${pick.title}» sang ngày mai.`);
      await onReload();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Chưa thể để sau. Hãy thử lại.');
    } finally { setSaving(false); }
  }

  return <>
    <div className="lr-feature lc-paper">
      <section className="lr-next" aria-labelledby="next-learning">
        <div className="lr-next-header">
          <h2 id="next-learning">Nên học tiếp</h2>
          {level && <span className="lr-level"><span>Trình độ hiện tại</span> <LevelBadge level={level} /></span>}
        </div>
        {refreshState === 'failed' && <p role="alert">Chưa thể làm mới đề xuất. Bạn có thể thử lại.</p>}
        {pick ? <>
          <h3 aria-live="polite">{pick.key.startsWith('vocabulary-') || pick.key.startsWith('grammar-')
            ? <JpText text={pick.title} /> : pick.title}</h3>
          <p>{pick.reason}</p>
          {pick.cost != null && <p>Chi phí luyện: {pick.cost} credit</p>}
          <div className="lr-actions">
            <Link className="jc-btn jc-btn--primary" to={pick.to} state={pick.key.startsWith('scenario-') ? { scenarioListUrl: returnPath } : undefined}>
              <Icon name="play_arrow" size={19} fill />{pick.action}
            </Link>
            {candidates.length > 1 && <button className="jc-btn jc-btn--secondary" disabled={saving || refreshState === 'pending'} onClick={() => setChosen(candidates[(index + 1) % candidates.length].key)}>
              <Icon name="swap_horiz" size={18} />Đổi bài
            </button>}
            <button className="jc-btn jc-btn--ghost" disabled={saving || refreshState === 'pending'} onClick={() => void defer()}>
              <Icon name="schedule" size={18} />Để sau
            </button>
          </div>
        </> : <p>Hiện chưa có bài đề xuất khác ở mức này.</p>}
        {notice && <p role="status">{notice}</p>}
      </section>
      {children}
    </div>
    {(items.scenarios || items.shadowing) && <PracticeRecommendations scenarios={items.scenarios} shadowing={items.shadowing} deferred={deferred} />}
    <div className="lr-spread lc-paper lc-spread">
      <RecommendationSection kind="vocabularies" items={words} />
      <RecommendationSection kind="grammars" items={patterns} />
    </div>
  </>;
}

function PracticeModeSelector() {
  const [search, setSearch] = useSearchParams();
  const mode = practiceModes.find(option => option.value === search.get('mode'))?.value ?? 'standard';
  return (
    <SegmentedControl ariaLabel="Mức luyện tập" size="sm" options={practiceModes} value={mode}
      onChange={next => setSearch(params => {
        const updated = new URLSearchParams(params);
        if (next === 'standard') updated.delete('mode');
        else updated.set('mode', next);
        return updated;
      }, { replace: true })} />
  );
}

function PracticeRecommendations({ scenarios, shadowing, deferred }: Pick<LearningRecommendations, 'scenarios' | 'shadowing'> & { deferred: Set<string> }) {
  const [search] = useSearchParams();
  const mode = practiceModes.find(option => option.value === search.get('mode'))?.value ?? 'standard';
  const returnPath = mode === 'standard' ? '/learning/recommendations' : `/learning/recommendations?mode=${mode}`;

  return (
    <div className={`lr-spread lc-paper${scenarios && shadowing ? ' lc-spread' : ''}`}>
      {scenarios && <PracticeSection kind="scenarios" list={{ ...scenarios[mode], items: scenarios[mode].items.filter(item => !deferred.has(`scenario-${item.scenarioId}`)) }} returnPath={returnPath} />}
      {shadowing && <PracticeSection kind="shadowing" list={{ ...shadowing[mode], items: shadowing[mode].items.filter(item => !deferred.has(`shadowing-${item.dialogueId}`)) }} returnPath={returnPath} />}
    </div>
  );
}

function PracticeSection({ kind, list, returnPath }: {
  kind: 'scenarios' | 'shadowing';
  list: PracticeSuggestionList<ScenarioSuggestion | ShadowingSuggestion>;
  returnPath: string;
}) {
  const scenario = kind === 'scenarios';
  const id = `recommended-${kind}`;
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <header className="lr-section-title">
        <Icon name={scenario ? 'forum' : 'record_voice_over'} size={20} />
        <h2 id={`${id}-title`}>{scenario ? 'Hội thoại AI' : 'Shadowing'}</h2>
        <span aria-live="polite"><span className="sr-only">Mức bài gợi ý </span><LevelBadge level={list.level} /></span>
      </header>
      {list.items.length === 0 ? (
        <p className="lr-empty">
          {scenario ? 'Hiện chưa có kịch bản phù hợp ở mức này.' : 'Hiện chưa có bài Shadowing phù hợp ở mức này.'}{' '}
          <Link className="jc-btn jc-btn--ghost jc-btn--sm no-underline" to={scenario ? '/scenarios' : '/shadowing'}>
            {scenario ? 'Mở thư viện tình huống' : 'Mở thư viện Shadowing'}
          </Link>
        </p>
      ) : (
        <ul className="lr-list">
          {list.items.map((item, index) => {
            const isScenario = 'scenarioId' in item;
            const key = isScenario ? item.scenarioId : item.dialogueId;
            const target = isScenario
              ? `/scenarios/${key}?level=${encodeURIComponent(item.jlptLevel)}`
              : `/shadowing/dialogues/${key}?${new URLSearchParams({ return: `${returnPath}#recommended-shadowing` })}`;
            return (
              <li key={key}>
                <Link to={target} state={isScenario ? { scenarioListUrl: returnPath } : undefined}
                  className="lr-practice">
                  <span className="lc-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold">{item.title}</span>
                      {item.jlptLevel !== list.level && <LevelBadge level={item.jlptLevel} />}
                    </div>
                    <p className="m-0 mt-1 text-sm leading-5 text-sumi-muted">
                      <span className="font-medium text-ai">{practiceReasons[item.reasonKind]}</span>
                      {item.reason && <> · {item.reason}</>}
                    </p>
                  </div>
                  <Icon name="chevron_right" size={20} className="shrink-0 text-sumi-muted" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function RecommendationSection({ kind, items }: {
  kind: 'vocabularies' | 'grammars';
  items: ContentRecommendation[];
}) {
  const vocabulary = kind === 'vocabularies';
  const title = vocabulary ? 'Từ vựng cần ôn' : 'Ngữ pháp cần ôn';
  const headingId = `recommendations-${kind}`;

  return (
    <section aria-labelledby={headingId}>
      <header className="lr-section-title">
        <Icon name={vocabulary ? 'translate' : 'auto_stories'} size={20} />
        <h2 id={headingId}>{title}</h2>
        <span>{items.length} {vocabulary ? 'từ' : 'mẫu'}</span>
      </header>
      {items.length === 0 ? (
        <div className="lr-empty">
          <p className="m-0 mb-3 text-sm text-sumi-muted">
            Hiện chưa có {vocabulary ? 'từ vựng' : 'mẫu ngữ pháp'} cần ôn từ các bài bạn đã luyện.
          </p>
          <Link className="jc-btn jc-btn--ghost jc-btn--sm no-underline" to={`/learning/topics?kind=${kind}`}>
            Mở kho {vocabulary ? 'từ vựng' : 'ngữ pháp'}
          </Link>
        </div>
      ) : (
        <ul className="lr-list">
          {items.map(item => <RecommendationItem key={item.id} item={item} kind={kind} />)}
        </ul>
      )}
    </section>
  );
}

function RecommendationItem({ item, kind }: { item: ContentRecommendation; kind: keyof LearningRecommendations }) {
  return (
    <li className="lr-word">
      <div className="lr-content flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <JpText text={item.text} className="break-words text-xl font-bold leading-relaxed text-sumi" />
            <LevelBadge level={item.jlptLevel} />
          </div>
          {item.reading && <p lang="ja" className="m-0 mt-0.5 font-jp text-xs text-sumi-muted">{item.reading}</p>}
          <p className="m-0 mt-1 break-words text-sm font-medium text-sumi">{item.meaning}</p>
          {item.formation && <p className="m-0 mt-1 text-sm text-sumi"><JpText text={item.formation} /></p>}
          <p className="m-0 mt-2 text-sm leading-relaxed text-sumi-muted">{item.reason}</p>
        </div>
        <Link
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-ai no-underline hover:bg-ai-soft"
          to={`/learning/${kind}/${item.id}`}
          aria-label={`Xem chi tiết ${kind === 'vocabularies' ? 'từ' : 'mẫu'} ${item.text}`}
        >
          Xem chi tiết <Icon name="chevron_right" size={18} />
        </Link>
      </div>
      {item.suggestedSentence && (
        <details className="mt-3 rounded-lg border border-line bg-paper-100 px-3 py-2 text-sm">
          <summary className="cursor-pointer font-semibold text-sumi">Xem câu đã nói và câu sửa</summary>
          <dl className="mb-0 mt-2 grid gap-2">
            <div>
              <dt className="text-xs font-medium text-sumi-muted">Câu đã nói</dt>
              <dd className="m-0 mt-1 break-words"><JpText text={item.learnerSentence ?? ''} /></dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-sumi-muted">Câu sửa</dt>
              <dd className="m-0 mt-1 break-words"><JpText text={item.suggestedSentence} /></dd>
            </div>
          </dl>
          {item.conversationResultId !== null && (
            <Link to={`/roleplay/results/${item.conversationResultId}`} className="mt-2 inline-flex min-h-10 items-center font-medium text-ai">
              Xem kết quả hội thoại
            </Link>
          )}
        </details>
      )}
    </li>
  );
}
