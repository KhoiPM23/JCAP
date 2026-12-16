import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SegmentedControl } from '../../components/jcap';
import { Icon } from '../../components/jcap/Icon';
import { JpText } from '../../components/jcap/JpText';
import { getLearning } from '../../services/learnerLearningService';
import { LevelBadge } from './LearningShared';
import { RECOMMENDATION_STUDY_URL, RECOMMENDATION_TEST_URL } from '../../components/flashcards/paths';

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
  pendingItemCount?: number;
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

type ScenarioSuggestion = PracticeSuggestion & { scenarioId: number };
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
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      request.abort();
    };
  }, [reloadKey]);

  const suggestedQuestionCount = state.status === 'ready'
    ? Math.min(10, state.items.pendingItemCount ?? (state.items.vocabularies.length + state.items.grammars.length))
    : 0;

  return (
    <div className="mx-auto w-full max-w-5xl pb-10" aria-busy={state.status === 'loading'}>
      <header className="mb-6 border-b border-line pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="m-0 text-2xl font-extrabold tracking-tight text-sumi sm:text-4xl">Đề xuất luyện tập</h1>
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
        <div className="space-y-7">
          {(state.items.scenarios || state.items.shadowing) &&
            <PracticeRecommendations scenarios={state.items.scenarios} shadowing={state.items.shadowing} />}
          <RecommendationSection kind="vocabularies" items={state.items.vocabularies} />
          <RecommendationSection kind="grammars" items={state.items.grammars} />
          {suggestedQuestionCount > 0 && (
            <section aria-labelledby="recommended-flashcards" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-paper-50 px-4 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <Icon name="style" size={21} className="text-ai" />
                <div>
                  <h2 className="m-0 text-lg font-bold text-sumi" id="recommended-flashcards">Flashcard</h2>
                  <p className="m-0 mt-0.5 text-sm text-sumi-muted">Tối đa {suggestedQuestionCount} thẻ từ các mục cần ôn</p>
                </div>
              </div>
              <Link className="jc-btn jc-btn--primary min-h-11 no-underline" to={RECOMMENDATION_STUDY_URL}>
                <Icon name="play_arrow" size={18} /> Ôn bằng flashcard
              </Link>
            </section>
          )}
          {suggestedQuestionCount > 0 && (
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

function PracticeRecommendations({ scenarios, shadowing }: Pick<LearningRecommendations, 'scenarios' | 'shadowing'>) {
  const [search, setSearch] = useSearchParams();
  const mode = practiceModes.find(option => option.value === search.get('mode'))?.value ?? 'standard';
  const returnPath = mode === 'standard' ? '/learning/recommendations' : `/learning/recommendations?mode=${mode}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl ariaLabel="Mức luyện tập" size="sm" options={practiceModes} value={mode}
          onChange={next => setSearch(params => {
            const updated = new URLSearchParams(params);
            if (next === 'standard') updated.delete('mode');
            else updated.set('mode', next);
            return updated;
          }, { replace: true })} />
        <p className="m-0 text-sm text-sumi-muted">Trình độ hiện tại {scenarios?.baseLevel ?? shadowing?.baseLevel}</p>
      </div>
      {scenarios && <PracticeSection kind="scenarios" list={scenarios[mode]} returnPath={returnPath} />}
      {shadowing && <PracticeSection kind="shadowing" list={shadowing[mode]} returnPath={returnPath} />}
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
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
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
