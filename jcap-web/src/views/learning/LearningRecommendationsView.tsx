import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SegmentedControl } from '../../components/jcap';
import { Icon } from '../../components/jcap/Icon';
import { JpText } from '../../components/jcap/JpText';
import { usePhoneViewport } from '../../hooks/usePhoneViewport';
import { deferRecommendation, getLearning } from '../../services/learnerLearningService';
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
  | { status: 'ready'; items: LearningRecommendations };

export function LearningRecommendationsView() {
  const mobile = usePhoneViewport();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let request: AbortController;
    function refresh() {
      request?.abort();
      request = new AbortController();
      const signal = request.signal;
      void getLearning<LearningRecommendations>('recommendations', signal)
        .then(items => {
          if (!signal.aborted) setState({ status: 'ready', items });
        })
        .catch((error: unknown) => {
          if (!signal.aborted) setState({
            status: 'error',
            message: error instanceof Error ? error.message : 'Không tải được đề xuất luyện tập.',
          });
        });
    }

    refresh();
    let timer: number;
    function refreshAtMidnight() {
      const dayMs = 24 * 60 * 60 * 1000;
      const elapsed = (Date.now() + 7 * 60 * 60 * 1000) % dayMs;
      timer = window.setTimeout(() => { refresh(); refreshAtMidnight(); }, dayMs - elapsed);
    }
    refreshAtMidnight();
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      request.abort();
    };
  }, [reloadKey]);

  const suggestedQuestionCount = state.status === 'ready'
    ? Math.min(10, state.items.pendingItemCount ?? (state.items.vocabularies.length + state.items.grammars.length))
    : 0;

  const suggestedFlashcardCount = state.status === 'ready'
    ? Math.min(10, state.items.recallItemCount ?? suggestedQuestionCount)
    : 0;
  const level = state.status === 'ready' ? state.items.scenarios?.baseLevel ?? state.items.shadowing?.baseLevel : null;

  return (
    <div className="learning-recommendations mx-auto w-full max-w-5xl pb-10" aria-busy={state.status === 'loading'}>
      <header className="mb-6 border-b border-line pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className={mobile ? 'sr-only' : 'm-0 text-2xl font-extrabold tracking-tight text-sumi sm:text-4xl'}>Đề xuất luyện tập</h1>
          {mobile && level && <span className="text-sm font-semibold text-sumi">Trình độ <LevelBadge level={level} /></span>}
          <Link to="/learning/plan" className="jc-btn jc-btn--secondary min-h-11 no-underline">
            <Icon name="calendar_month" size={18} /> Kế hoạch học
          </Link>
        </div>
      </header>

      {state.status === 'loading' && <p role="status" className="text-sm text-sumi-muted">Đang tải đề xuất…</p>}
      {state.status === 'error' && (
        <div className="rounded-xl border border-line bg-paper-50 p-5">
          <p role="alert" className="m-0 mb-3 text-sm text-sumi">{state.message}</p>
          <button type="button" className="jc-btn jc-btn--ghost jc-btn--sm" onClick={() => {
            setState({ status: 'loading' });
            setReloadKey(key => key + 1);
          }}>Thử lại</button>
        </div>
      )}
      {state.status === 'ready' && (
        <div className="lr-body space-y-7">
          {mobile && level && <PracticeModeSelector />}
          <RecommendedActivities items={state.items} onRefresh={() => setReloadKey(key => key + 1)}>
            {mobile && (suggestedFlashcardCount > 0 || suggestedQuestionCount > 0) && (
              <nav className="lr-quick" aria-label="Ôn các mục đề xuất">
                {suggestedFlashcardCount > 0 && (
                  <Link to={RECOMMENDATION_STUDY_URL}>
                    <Icon name="style" size={21} />
                    <span>Flashcard<small>Tối đa {suggestedFlashcardCount} thẻ</small></span>
                  </Link>
                )}
                {suggestedQuestionCount > 0 && (
                  <Link to={RECOMMENDATION_TEST_URL}>
                    <Icon name="quiz" size={21} />
                    <span>Quiz<small>Tối đa {suggestedQuestionCount} câu</small></span>
                  </Link>
                )}
              </nav>
            )}
          </RecommendedActivities>
          {!mobile && suggestedFlashcardCount > 0 && (
            <section aria-labelledby="recommended-flashcards" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-paper-50 px-4 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <Icon name="style" size={21} className="text-ai" />
                <div>
                  <h2 className="m-0 text-lg font-bold text-sumi" id="recommended-flashcards">Flashcard</h2>
                  <p className="m-0 mt-0.5 text-sm text-sumi-muted">Tối đa {suggestedFlashcardCount} thẻ từ các mục cần ôn</p>
                </div>
              </div>
              <Link className="jc-btn jc-btn--primary min-h-11 no-underline" to={RECOMMENDATION_STUDY_URL}>
                <Icon name="play_arrow" size={18} /> Ôn bằng flashcard
              </Link>
            </section>
          )}
          {!mobile && suggestedQuestionCount > 0 && (
            <section aria-labelledby="recommended-quiz" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-paper-50 px-4 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <Icon name="quiz" size={21} className="text-ai" />
                <div>
                  <h2 className="m-0 text-lg font-bold text-sumi" id="recommended-quiz">Quiz</h2>
                  <p className="m-0 mt-0.5 text-sm text-sumi-muted">Tối đa {suggestedQuestionCount} câu từ các mục cần ôn</p>
                </div>
              </div>
              <Link className="jc-btn jc-btn--primary min-h-11 no-underline" to={RECOMMENDATION_TEST_URL}>
                <Icon name="play_arrow" size={18} /> Bắt đầu quiz
              </Link>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function RecommendedActivities({ items, onRefresh, children }: {
  items: LearningRecommendations;
  onRefresh: () => void;
  children: React.ReactNode;
}) {
  const [search] = useSearchParams();
  const mode = practiceModes.find(option => option.value === search.get('mode'))?.value ?? 'standard';
  const returnPath = mode === 'standard' ? '/learning/recommendations' : `/learning/recommendations?mode=${mode}`;
  const [chosen, setChosen] = useState('');
  const [saving, setSaving] = useState(false);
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
      onRefresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Chưa thể để sau. Hãy thử lại.');
    } finally { setSaving(false); }
  }

  return <>
    <section className="lr-next rounded-2xl border border-line bg-paper-50 p-5 shadow-jc-sm" aria-labelledby="next-learning">
      <h2 id="next-learning" className="m-0 text-xl font-bold text-sumi">Nên học tiếp</h2>
      {pick ? <>
        <h3 className="mt-3 text-lg font-semibold"><JpText text={pick.title} /></h3>
        <p className="my-2 text-sm text-sumi-muted">{pick.reason}</p>
        {pick.cost != null && <p className="text-sm">Chi phí luyện: {pick.cost} credit</p>}
        <div className="lr-actions mt-4 flex flex-wrap gap-2">
          <Link className="jc-btn jc-btn--primary" to={pick.to} state={pick.key.startsWith('scenario-') ? { scenarioListUrl: returnPath } : undefined}>{pick.action}</Link>
          {candidates.length > 1 && <button className="jc-btn jc-btn--secondary" disabled={saving} onClick={() => setChosen(candidates[(index + 1) % candidates.length].key)}>Đổi bài</button>}
          <button className="jc-btn jc-btn--ghost" disabled={saving} onClick={() => void defer()}>Để sau</button>
        </div>
      </> : <p className="text-sm text-sumi-muted">Hiện chưa có bài đề xuất khác ở mức này.</p>}
      {notice && <p role="status" className="text-sm text-sumi-muted">{notice}</p>}
    </section>
    {children}
    {(items.scenarios || items.shadowing) && <PracticeRecommendations scenarios={items.scenarios} shadowing={items.shadowing} deferred={deferred} />}
    <RecommendationSection kind="vocabularies" items={words} />
    <RecommendationSection kind="grammars" items={patterns} />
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
  const mobile = usePhoneViewport();
  const [search] = useSearchParams();
  const mode = practiceModes.find(option => option.value === search.get('mode'))?.value ?? 'standard';
  const returnPath = mode === 'standard' ? '/learning/recommendations' : `/learning/recommendations?mode=${mode}`;

  return (
    <div className="space-y-5">
      {!mobile && <div className="flex flex-wrap items-center justify-between gap-2">
        <PracticeModeSelector />
        <p className="m-0 text-sm text-sumi-muted">Trình độ hiện tại {scenarios?.baseLevel ?? shadowing?.baseLevel}</p>
      </div>}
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
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ai-soft text-ai" aria-hidden="true">
            <Icon name={scenario ? 'forum' : 'record_voice_over'} size={19} />
          </div>
          <h2 id={`${id}-title`} className="m-0 text-lg font-bold text-sumi">{scenario ? 'Hội thoại AI' : 'Shadowing'}</h2>
        </div>
        <span className="text-sm text-sumi-muted" aria-live="polite">Mức bài gợi ý {list.level}</span>
      </div>
      {list.items.length === 0 ? (
        <p className="m-0 rounded-xl border border-line bg-paper-50 px-4 py-3 text-sm text-sumi-muted">
          {scenario ? 'Hiện chưa có kịch bản phù hợp ở mức này.' : 'Hiện chưa có bài Shadowing phù hợp ở mức này.'}{' '}
          <Link className="font-semibold text-ai" to={scenario ? '/scenarios' : '/shadowing'}>
            {scenario ? 'Mở thư viện tình huống' : 'Mở thư viện Shadowing'}
          </Link>
        </p>
      ) : (
        <ul className="m-0 list-none divide-y divide-line overflow-hidden rounded-xl border border-line bg-paper-50 p-0">
          {list.items.map(item => {
            const isScenario = 'scenarioId' in item;
            const key = isScenario ? item.scenarioId : item.dialogueId;
            const target = isScenario
              ? `/scenarios/${key}?level=${encodeURIComponent(item.jlptLevel)}`
              : `/shadowing/dialogues/${key}?${new URLSearchParams({ return: `${returnPath}#recommended-shadowing` })}`;
            return (
              <li key={key}>
                <Link to={target} state={isScenario ? { scenarioListUrl: returnPath } : undefined}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 text-sumi no-underline hover:bg-paper-100 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold">{item.title}</span>
                      <LevelBadge level={item.jlptLevel} />
                    </div>
                    <p className="m-0 mt-1 text-sm leading-5 text-sumi-muted">
                      <span className="font-medium text-ai">{practiceReasons[item.reasonKind]}</span>
                      {' · '}{item.reason}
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
      <div className="mb-3 flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ai-soft text-ai" aria-hidden="true">
          <Icon name={vocabulary ? 'translate' : 'auto_stories'} size={19} />
        </div>
        <h2 id={headingId} className="m-0 text-lg font-bold text-sumi">{title}</h2>
        {items.length > 0 && (
          <span className="ml-auto text-sm text-sumi-muted">{items.length} {vocabulary ? 'từ' : 'mẫu'}</span>
        )}
      </div>
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-paper-50 p-5">
          <p className="m-0 mb-3 text-sm text-sumi-muted">
            Hiện chưa có {vocabulary ? 'từ vựng' : 'mẫu ngữ pháp'} cần ôn từ các bài bạn đã luyện.
          </p>
          <Link className="jc-btn jc-btn--ghost jc-btn--sm no-underline" to={`/learning/topics?kind=${kind}`}>
            Mở kho {vocabulary ? 'từ vựng' : 'ngữ pháp'}
          </Link>
        </div>
      ) : (
        <ul className="m-0 list-none divide-y divide-line overflow-hidden rounded-2xl border border-line bg-paper-50 p-0 shadow-jc-sm">
          {items.map(item => <RecommendationItem key={item.id} item={item} kind={kind} />)}
        </ul>
      )}
    </section>
  );
}

function RecommendationItem({ item, kind }: { item: ContentRecommendation; kind: keyof LearningRecommendations }) {
  return (
    <li className="px-4 py-4 sm:px-6 sm:py-5">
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
          <dl className="mb-0 mt-2 grid gap-2 sm:grid-cols-2">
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
