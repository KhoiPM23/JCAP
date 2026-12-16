import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/jcap/Icon';
import { JpText } from '../../components/jcap/JpText';
import { getLearning } from '../../services/learnerLearningService';
import { LevelBadge } from './LearningShared';

interface VocabularyRecommendation {
  id: number;
  word: string;
  reading: string | null;
  meaning: string;
  jlptLevel: string;
  reason: string;
  learnerSentence: string | null;
  suggestedSentence: string | null;
  conversationResultId: number | null;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: VocabularyRecommendation[] };

export function LearningRecommendationsView() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let request: AbortController;
    function refresh() {
      request?.abort();
      request = new AbortController();
      const signal = request.signal;
      void getLearning<VocabularyRecommendation[]>('recommendations/vocabularies', signal)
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

  return (
    <div className="mx-auto w-full max-w-5xl pb-10">
      <header className="mb-6 border-b border-line pb-5">
        <h1 className="m-0 text-2xl font-extrabold tracking-tight text-sumi sm:text-4xl">Đề xuất luyện tập</h1>
      </header>

      <section aria-labelledby="recommendation-vocabulary" aria-busy={state.status === 'loading'}>
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ai-soft text-ai" aria-hidden="true">
            <Icon name="translate" size={19} />
          </div>
          <h2 id="recommendation-vocabulary" className="m-0 text-lg font-bold text-sumi">Từ vựng cần ôn</h2>
          {state.status === 'ready' && state.items.length > 0 && (
            <span className="ml-auto text-sm text-sumi-muted">{state.items.length} từ</span>
          )}
        </div>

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
        {state.status === 'ready' && (state.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line-strong bg-paper-50 p-5">
            <p className="m-0 mb-3 text-sm text-sumi-muted">Hiện chưa có từ vựng cần ôn từ các bài bạn đã luyện.</p>
            <Link className="jc-btn jc-btn--ghost jc-btn--sm no-underline" to="/learning/topics">Mở kho học liệu</Link>
          </div>
        ) : (
          <ul className="m-0 list-none divide-y divide-line overflow-hidden rounded-2xl border border-line bg-paper-50 p-0 shadow-jc-sm">
            {state.items.map(item => <VocabularyItem key={item.id} item={item} />)}
          </ul>
        ))}
      </section>
    </div>
  );
}

function VocabularyItem({ item }: { item: VocabularyRecommendation }) {
  return (
    <li className="px-4 py-4 sm:px-6 sm:py-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <JpText text={item.word} className="break-words text-xl font-bold leading-relaxed text-sumi" />
            <LevelBadge level={item.jlptLevel} />
          </div>
          {item.reading && <p lang="ja" className="m-0 mt-0.5 font-jp text-xs text-sumi-muted">{item.reading}</p>}
          <p className="m-0 mt-1 break-words text-sm font-medium text-sumi">{item.meaning}</p>
          <p className="m-0 mt-2 text-sm leading-relaxed text-sumi-muted">{item.reason}</p>
        </div>
        <Link
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-ai no-underline hover:bg-ai-soft"
          to={`/learning/vocabularies/${item.id}`}
          aria-label={`Xem chi tiết từ ${item.word}`}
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
