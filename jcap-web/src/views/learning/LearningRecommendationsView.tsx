import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SegmentedControl } from '../../components/jcap';
import { Icon } from '../../components/jcap/Icon';
import { JpText } from '../../components/jcap/JpText';
import { getLearning } from '../../services/learnerLearningService';
import { LevelBadge } from './LearningShared';
import { RECOMMENDATION_STUDY_URL, RECOMMENDATION_TEST_URL } from '../../components/flashcards/paths';
import './learningRecommendations.css';

interface ContentRecommendation {
  id: number;
  text: string;
  reading: string | null;
  meaning: string;
  jlptLevel: string;
  reason: string;
  reasonKind: 'review' | 'related' | 'new' | 'revision';
  learnerSentence: string | null;
  suggestedSentence: string | null;
  conversationResultId: number | null;
}

interface LearningRecommendations {
  vocabularies: ContentRecommendation[];
  grammars: ContentRecommendation[];
  challengeVocabularies: ContentRecommendation[];
  challengeGrammars: ContentRecommendation[];
  day: string;
  completedKeys: string[];
  resumeFlashcards?: boolean;
  topContentKey?: string;
  pendingItemCount: number;
  recallItemCount: number;
  scenarios?: PracticeSuggestions<ScenarioSuggestion>;
  shadowing?: PracticeSuggestions<ShadowingSuggestion>;
}

interface PracticeSuggestions<T> {
  baseLevel: string;
  consolidate: PracticeSuggestionList<T>;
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

type PracticeMode = 'consolidate' | 'challenge';
const practiceModes = [
  { value: 'consolidate', label: 'Củng cố' },
  { value: 'challenge', label: 'Thử thách' },
] satisfies { value: PracticeMode; label: string }[];

function usePracticeMode(): PracticeMode {
  const [search] = useSearchParams();
  return search.get('mode') === 'challenge' ? 'challenge' : 'consolidate';
}

function contentUrl(kind: 'vocabularies' | 'grammars', id: number, mode: PracticeMode) {
  return `/learning/${kind}/${id}?from=recommendations${mode === 'challenge' ? '&mode=challenge' : ''}`;
}

const practiceReasons = {
  new: 'Kiến thức mới',
  revision: 'Ôn lại',
  review: 'Cần ôn',
  related: 'Chủ đề liên quan',
  level: 'Theo trình độ',
};

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: LearningRecommendations };


export function LearningRecommendationsView() {
  const mode = usePracticeMode();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const activeRequest = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    try {
      const items = await getLearning<LearningRecommendations>('recommendations', request.signal);
      if (!request.signal.aborted) setState({ status: 'ready', items });
    } catch (error) {
      if (!request.signal.aborted) setState({ status: 'error', message: error instanceof Error ? error.message : 'Không tải được đề xuất.' });
    }
  }, []);

  useEffect(() => {
    const refresh = () => void load();
    refresh();
    let timer: number;
    function refreshAtMidnight() {
      const dayMs = 24 * 60 * 60 * 1000;
      const elapsed = (Date.now() + 7 * 60 * 60 * 1000) % dayMs;
      timer = window.setTimeout(() => {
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

  const data = state.status === 'ready' ? state.items : null;
  const level = data?.scenarios?.baseLevel ?? data?.shadowing?.baseLevel;
  const available = data ? mode === 'challenge'
    ? data.challengeVocabularies.length + data.challengeGrammars.length
    : data.vocabularies.length + data.grammars.length : 0;
  const returnState = { from: mode === 'challenge' ? '/learning/recommendations?mode=challenge' : '/learning/recommendations' };

  return (
    <div className="learning-recommendations lc-page" aria-busy={state.status === 'loading'}>
      <header className="lc-header">
        <h1>Đề xuất nội dung <span lang="ja">おすすめの練習</span></h1>
        {state.status === 'ready' && <div className="lr-toolbar">
          {level && <>
            <span className="lr-level"><span>Trình độ<span className="lr-level-qualifier"> hiện tại</span></span><LevelBadge level={level} /></span>
            <PracticeModeSelector />
          </>}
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
          <DailyCards key={state.items.day + mode} items={state.items} mode={mode}>
          <nav className="lr-quick" aria-label="Luyện học liệu đề xuất hôm nay">
            {([
              { title: 'Học Flashcard', icon: 'style', url: RECOMMENDATION_STUDY_URL,
                enabled: available > 0 || state.items.resumeFlashcards },
              { title: 'Làm Quiz', icon: 'quiz', url: RECOMMENDATION_TEST_URL,
                enabled: available > 0 },
            ] as const).map(action => {
              const label = <><span className="lr-quick-icon"><Icon name={action.icon} size={22} /></span>
                <span><strong>{action.title}</strong>{!action.enabled && <small>Hôm nay chưa có học liệu</small>}</span>
                <Icon name="chevron_right" size={18} /></>;
              return action.enabled
                ? <Link key={action.url} className="lr-quick-action lc-paper" to={action.url + '?dailyMode=' + mode} state={returnState}>{label}</Link>
                : <button key={action.url} className="lr-quick-action lc-paper" disabled>{label}</button>;
            })}
          </nav>
          </DailyCards>
        </div>
      )}
    </div>
  );
}

function PracticeModeSelector() {
  const [, setSearch] = useSearchParams();
  const mode = usePracticeMode();
  return (
    <SegmentedControl ariaLabel="Mức luyện tập" size="sm" options={practiceModes} value={mode}
      onChange={next => setSearch(params => {
        const updated = new URLSearchParams(params);
        if (next === 'consolidate') updated.delete('mode');
        else updated.set('mode', next);
        return updated;
      }, { replace: true })} />
  );
}

function Carousel<T>({ title, id, items, storageKey, render, library, libraryLabel }: {
  title: string; id: string; items: T[]; storageKey: string;
  render: (item: T) => React.ReactNode; library: string; libraryLabel: string;
}) {
  const [index, setIndex] = useState(() => {
    const stored = sessionStorage.getItem('recommendation-slide-' + id)?.split('|');
    const value = Number(stored?.[1]);
    return stored?.[0] === storageKey && Number.isInteger(value) && value >= 0 && value < items.length ? value : 0;
  });
  function move(delta: number) {
    const next = (index + delta + items.length) % items.length;
    setIndex(next);
    sessionStorage.setItem('recommendation-slide-' + id, storageKey + '|' + next);
  }
  return <section className="lr-carousel lc-paper" aria-labelledby={id + '-title'} aria-roledescription="carousel" id={id}>
    <header><h2 id={id + '-title'}>{title}</h2>{items.length > 0 && <small>{index + 1} / {items.length}</small>}</header>
    {items.length ? <div className="lr-slides">
      <button type="button" className="lr-arrow" aria-label={title + ' trước'} disabled={items.length < 2}
        onClick={() => move(-1)}><Icon name="chevron_left" size={20} /></button>
      <div className="lr-slide" aria-live="polite">{render(items[index])}</div>
      <button type="button" className="lr-arrow" aria-label={title + ' tiếp theo'} disabled={items.length < 2}
        onClick={() => move(1)}><Icon name="chevron_right" size={20} /></button>
    </div> : <p className="text-sm text-sumi-muted">Hôm nay chưa có đề xuất ở mức này.</p>}
    <Link className="lr-library" to={library}>{libraryLabel}</Link>
  </section>;
}

function DailyCards({ items, mode, children }: { items: LearningRecommendations; mode: PracticeMode; children: React.ReactNode }) {
  const done = new Set(items.completedKeys);
  const status = (key: string) => done.has(key) && <span className="lr-done"><Icon name="check" size={16} />Đã học</span>;
  const returnPath = '/learning/recommendations' + (mode === 'challenge' ? '?mode=challenge' : '');
  const key = items.day + mode;
  return <div className="lr-carousel-grid">
    <Carousel title="Hội thoại AI" id="recommended-scenarios" items={items.scenarios?.[mode].items ?? []}
      storageKey={key} library="/scenarios" libraryLabel="Mở thư viện tình huống" render={item => <>
        <LevelBadge level={item.jlptLevel} /> {status(`scenario-${item.scenarioId}-${item.jlptLevel}`)}
        <h3>{item.title}</h3><p>{item.reason}</p>
        {item.creditCost != null && <small>{item.creditCost} credit</small>}
        <Link to={`/scenarios/${item.scenarioId}?level=${item.jlptLevel}`} state={{ scenarioListUrl: returnPath }}>Xem tình huống</Link>
      </>} />
    <Carousel title="Shadowing" id="recommended-shadowing" items={items.shadowing?.[mode].items ?? []}
      storageKey={key} library="/shadowing" libraryLabel="Mở thư viện Shadowing" render={item => <>
        <LevelBadge level={item.jlptLevel} /> {status('shadowing-' + item.dialogueId)}
        <h3>{item.title}</h3><p>{item.reason}</p>
        <Link to={`/shadowing/dialogues/${item.dialogueId}?${new URLSearchParams({ return: returnPath + '#recommended-shadowing' })}`}>Mở bài Shadowing</Link>
      </>} />
    {children}
    {(['vocabularies', 'grammars'] as const).map(kind => {
      const word = kind === 'vocabularies';
      const list = mode === 'consolidate' ? items[kind] : word ? items.challengeVocabularies : items.challengeGrammars;
      return <Carousel key={kind} id={'recommended-' + kind} title={word ? 'Từ vựng' : 'Ngữ pháp'} items={list}
        storageKey={key} library={'/learning/topics?kind=' + kind} libraryLabel={word ? 'Mở kho từ vựng' : 'Mở kho ngữ pháp'}
        render={item => <>{status((word ? 'vocabulary-' : 'grammar-') + item.id)}<RecommendationItem item={item} kind={kind} /></>} />;
    })}
  </div>;
}

function RecommendationItem({ item, kind }: { item: ContentRecommendation; kind: 'vocabularies' | 'grammars' }) {
  const mode = usePracticeMode();
  return (
    <div className="lr-word">
      <div className="lr-content flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <JpText text={item.text} className="lr-term break-words text-xl font-bold leading-relaxed text-sumi" />
            <LevelBadge level={item.jlptLevel} />
            {item.reasonKind === 'new' && <span className="text-xs font-medium text-ai">{practiceReasons.new}</span>}
          </div>
          {item.reading && <p lang="ja" className="m-0 mt-0.5 font-jp text-xs text-sumi-muted">{item.reading}</p>}
          <p className="lr-meaning m-0 mt-1 break-words text-sm font-medium text-sumi">{item.meaning}</p>
          {item.reasonKind !== 'new' && (
            <p className="m-0 mt-2 text-sm leading-relaxed text-sumi-muted">
              <span className="font-medium text-ai">{practiceReasons[item.reasonKind]}</span> · {item.reason}
            </p>
          )}
        </div>
        <Link
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-ai no-underline hover:bg-ai-soft"
          to={contentUrl(kind, item.id, mode)}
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
    </div>
  );
}
