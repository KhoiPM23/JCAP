import { useAuth } from '../../contexts/AuthContext';
import { completeContentStudy, getLearning } from '../../services/learnerLearningService';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Badge, Icon, JpText, Switch } from '../../components/jcap';
import type { LearnerContentDetail } from '../../types/learnerLearning';
import { catalogHref, contentKind, exampleText, LEARNING_LEVELS, libraryHref, sourceHref } from './learningNavigation';
import {
  LearningFailure,
  LearningLoading,
  LearningPage,
  LevelBadge,
  useLearningResource,
} from './LearningShared';
import { groupLearningSources } from './learningSources';
import './learningDetail.css';

function LearningSources({ sources, examples }: Pick<LearnerContentDetail, 'sources' | 'examples'>) {
  const groups = groupLearningSources(sources, examples);
  if (groups.length === 0) return null;

  return <details className="ld-panel ld-sources" id="learning-sources">
    <summary>
      <span>Nguồn và giấy phép</span>
      <span className="ld-source-count">{groups.length} nguồn</span>
      <Icon name="expand_more" size={20} />
    </summary>
    <ul className="ld-source-list">
      {groups.map(({ key, source, contentRecords, examples: references }) => {
        const url = sourceHref(source.sourceUrl);
        const licenseUrl = sourceHref(source.licenseUrl);
        const contentIds = [...contentRecords].filter(Boolean).join(', ');
        return <li key={key}>
          <h3>{url ? <a href={url} target="_blank" rel="noreferrer">{source.name}<Icon name="open_in_new" size={14} /></a> : source.name}</h3>
          <p>Phiên bản {source.version} · {licenseUrl ? <a href={licenseUrl} target="_blank" rel="noreferrer">{source.license}</a> : source.license}</p>
          <p className="ld-source-attribution">{source.attribution}</p>
          {contentRecords.size > 0 && <p>
            <strong>Nội dung chính</strong>{contentIds && <> · Mã bản ghi {contentIds}</>}
          </p>}
          {references.length > 0 && <div>
            <strong>Câu ví dụ</strong>
            <ul className="ld-source-references">
              {references.map(({ number, externalId }) => <li key={number}>
                <a href={`#learning-example-${number}`}>Ví dụ {number}</a>
                {externalId && <> · Mã bản ghi {externalId}</>}
              </li>)}
            </ul>
          </div>}
        </li>;
      })}
    </ul>
  </details>;
}

function FinishReading({ kind, id, taskId, daily }: { kind: 'vocabulary' | 'grammar'; id: number; daily: boolean; taskId?: string | null }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'done' | 'error' | 'load-error'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ daily: String(daily) });
    if (taskId) query.set('taskId', taskId);
    setStatus('loading');
    getLearning<boolean>('recommendations/study/' + kind + '/' + id + '?' + query, controller.signal)
      .then(done => { if (!controller.signal.aborted) setStatus(done ? 'done' : 'ready'); })
      .catch(() => { if (!controller.signal.aborted) setStatus('load-error'); });
    return () => controller.abort();
  }, [kind, id, taskId, daily, attempt]);
  async function finish() {
    setStatus('saving');
    try { setStatus(await completeContentStudy(kind, id, taskId) ? 'done' : 'error'); }
    catch { setStatus('error'); }
  }
  return <div className="mt-4">
    <button className="jc-btn jc-btn--primary" disabled={status === 'loading' || status === 'saving' || status === 'done'}
      onClick={() => status === 'load-error' ? setAttempt(value => value + 1) : void finish()}>{status === 'loading' ? 'Đang tải…' : status === 'load-error' ? 'Tải lại trạng thái đã học' : status === 'done' ? 'Đã học' : status === 'saving' ? 'Đang lưu…' : 'Đánh dấu đã học'}</button>
    {status === 'error' && <p role="alert">Chưa lưu được. Bạn có thể thử lại.</p>}
  </div>;
}

export function LearningContentDetailView() {
  const { user } = useAuth();
  const { topicId, kind: routeKind, contentId } = useParams();
  const [params] = useSearchParams();
  const [furigana, setFurigana] = useState(true);
  const origin = params.get('from');
  const back = origin === 'recommendations'
    ? { label: 'Đề xuất luyện tập', to: params.get('mode') === 'challenge' ? '/learning/recommendations?mode=challenge' : '/learning/recommendations' }
    : origin === 'plan-notebook' ? { label: 'Sổ tra lỗi', to: '/learning/plan?tab=notebook' }
    : origin === 'plan' ? { label: 'Kế hoạch học', to: '/learning/plan' } : null;
  const kind = contentKind(routeKind ?? null);
  const isVocabulary = kind === 'vocabularies';
  const validKind = routeKind === 'vocabularies' || routeKind === 'grammars';
  const detailPath = topicId ? `topics/${topicId}/${kind}` : kind;
  const request = new URLSearchParams({ pageSize: '20' });
  const keyword = (params.get(topicId ? 'keyword' : 'q') || '').slice(0, 200);
  if (keyword) request.set('keyword', keyword);
  const level = params.get('level');
  if (!topicId && level && LEARNING_LEVELS.includes(level)) request.set('jlptLevel', level);
  const { data, loading, error, reload } = useLearningResource<LearnerContentDetail>(
    `${validKind ? detailPath : 'invalid'}/${contentId}?${request}`
  );
  const listParams = new URLSearchParams(params);
  listParams.delete('task');
  if (topicId) listParams.set('tab', kind);
  const list = topicId ? `/learning/topics/${topicId}?${listParams}` : libraryHref(kind, params);
  function neighbor(id: number, page: number) {
    const next = new URLSearchParams(listParams);
    next.set('page', String(page));
    return `/learning/${detailPath}/${id}?${next}`;
  }


  return (
    <LearningPage>
      <div className="ld-page">
        <nav
          className="lc-breadcrumb"
          aria-label="Đường dẫn"
        >
          {back && <>
            <Link to={back.to} className="font-semibold text-ai no-underline hover:underline">{back.label}</Link>
            <Icon name="chevron_right" size={16} />
          </>}
          <Link to={topicId ? catalogHref(params) : list} className="font-semibold text-ai no-underline hover:underline">
            Kho học liệu
          </Link>
          {topicId && (
            <>
              <Icon name="chevron_right" size={16} />
              <Link to={list} className="font-semibold text-ai no-underline hover:underline">
                {data?.topic?.name || 'Chủ đề'}
              </Link>
            </>
          )}
          <Icon name="chevron_right" size={16} />
          <span className="font-semibold text-sumi" aria-current="page">
            {isVocabulary ? 'Chi tiết từ vựng' : 'Chi tiết ngữ pháp'}
          </span>
        </nav>

        {error ? (
          <LearningFailure error={error} reload={reload} back={list} />
        ) : loading ? (
          <div className="rounded-2xl border border-line bg-paper-50 p-10 shadow-jc-sm">
            <LearningLoading />
          </div>
        ) : (
          data && (
            <>
              <article className="lc-paper ld-article">
                <header className="ld-hero">
                  <div className="ld-word">
                    <div className="ld-labels">
                      <Badge tone="ai" icon={isVocabulary ? 'translate' : 'menu_book'}>
                        {isVocabulary ? 'Từ vựng' : 'Ngữ pháp'}
                      </Badge>
                      <LevelBadge level={data.item.jlptLevel} />
                    </div>
                    <h1 lang="ja">{data.item.text}</h1>
                    {data.item.reading && (
                      <p className="ld-reading" lang="ja">
                        {data.item.reading}
                      </p>
                    )}
                  </div>
                  <div className="ld-definition">
                    <span className="ld-caption">Nghĩa tiếng Việt</span>
                    <p className="ld-meaning">{data.item.meaning}</p>
                    {data.item.partOfSpeech && (
                      <span className="mt-2 inline-flex rounded-md bg-paper-200 px-2.5 py-0.5 text-xs font-medium text-sumi-muted">
                        {data.item.partOfSpeech}
                      </span>
                    )}
                  </div>
                </header>

                {data.item.formation && (
                  <section className="ld-panel" id="learning-formation">
                    <h2>
                      <Icon name="schema" size={18} className="text-ai" />
                      Cấu trúc
                    </h2>
                    <p className="ld-formation" lang="ja">
                      {data.item.formation}
                    </p>
                  </section>
                )}

                <section className="ld-panel" id="learning-explanation">
                  <h2>
                    <Icon name="menu_book" size={18} className="text-ai" />
                    Giải thích
                  </h2>
                  <p className="ld-prose">
                    {data.explanation || 'Chưa có giải thích chi tiết cho mục này.'}
                  </p>
                </section>

                <section className="ld-panel" id="learning-examples">
                  <div className="ld-section-heading">
                    <h2>
                      <Icon name="format_quote" size={18} className="text-ai" />
                      Câu ví dụ
                      {data.examples.length > 0 && (
                        <Badge tone="neutral">{data.examples.length}</Badge>
                      )}
                    </h2>
                    {data.examples.length > 0 && (
                      <Switch
                        label="Hiện cách đọc"
                        checked={furigana}
                        onChange={setFurigana}
                      />
                    )}
                  </div>
                  {data.examples.length ? (
                    <ul className="ld-examples">
                      {data.examples.map((example, index) => (
                        <li key={example.id || `legacy-${index}`} id={`learning-example-${index + 1}`}>
                          <JpText
                            as="p"
                            text={exampleText(example.japaneseText, example.furigana)}
                            furigana={furigana}
                            size="lg"
                          />
                          <p className="ld-translation">
                            {example.vietnameseTranslation || 'Chưa có bản dịch tiếng Việt.'}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ld-prose">Chưa có câu ví dụ cho mục này.</p>
                  )}
                </section>

                {data.usageNotes && (
                  <section className="ld-panel ld-usage" id="learning-usage">
                    <h2>
                      <Icon name="lightbulb" size={18} className="text-warning" />
                      Lưu ý sử dụng
                    </h2>
                    <p className="ld-prose">{data.usageNotes}</p>
                  </section>
                )}

                <LearningSources sources={data.sources} examples={data.examples} />
                {user?.role?.toLowerCase() === 'learner' && <FinishReading daily={origin === 'recommendations'} taskId={origin === 'plan' ? params.get('task') : null} key={JSON.stringify([user.id, kind, data.item.id, origin, params.get('task')])} kind={isVocabulary ? 'vocabulary' : 'grammar'} id={data.item.id} />}
              </article>

              <nav
                className="ld-navigation"
                aria-label="Chuyển học liệu"
              >
                {data.previousId !== null ? (
                  <Link
                    to={neighbor(data.previousId, data.previousPage)}
                    aria-label="Mục trước" className="jc-btn jc-btn--secondary jc-btn--sm no-underline"
                  >
                    <Icon name="arrow_back" size={18} />
                    <span className="jc-btn__label">Mục trước</span>
                  </Link>
                ) : (
                  <span />
                )}

                <Link className="jc-btn jc-btn--ghost jc-btn--sm no-underline" to={list}>
                  <Icon name="list" size={18} />
                  <span className="jc-btn__label">Về danh sách</span>
                </Link>

                {data.nextId !== null ? (
                  <Link
                    to={neighbor(data.nextId, data.nextPage)}
                    aria-label="Mục tiếp theo" className="jc-btn jc-btn--primary jc-btn--sm no-underline"
                  >
                    <span className="jc-btn__label">Mục tiếp theo</span>
                    <Icon name="arrow_forward" size={18} />
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            </>
          )
        )}
      </div>
    </LearningPage>
  );
}
