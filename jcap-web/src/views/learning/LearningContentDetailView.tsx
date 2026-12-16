import { useState } from 'react';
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

export function LearningContentDetailView() {
  const { topicId, kind: routeKind, contentId } = useParams();
  const [params] = useSearchParams();
  const [furigana, setFurigana] = useState(true);
  const origin = params.get('from');
  const planReturn = origin === 'plan-notebook' ? '/learning/plan?tab=notebook' : origin === 'plan' ? '/learning/plan' : null;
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
  if (topicId) listParams.set('tab', kind);
  const list = topicId ? `/learning/topics/${topicId}?${listParams}` : libraryHref(kind, params);
  function neighbor(id: number, page: number) {
    const next = new URLSearchParams(listParams);
    next.set('page', String(page));
    return `/learning/${detailPath}/${id}?${next}`;
  }


  return (
    <LearningPage>
      <div className="mx-auto flex max-w-[920px] flex-col gap-5 pb-4 font-sans text-sumi">
        <nav
          className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-sumi-muted"
          aria-label="Đường dẫn"
        >
          {planReturn && <>
            <Link to={planReturn} className="font-semibold text-ai no-underline hover:underline">{origin === 'plan-notebook' ? 'Sổ lỗi' : 'Kế hoạch học'}</Link>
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
              <article className="rounded-2xl border border-line bg-paper-50 p-6 shadow-jc-sm sm:p-9">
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
              </article>

              <nav
                className="flex flex-wrap items-center justify-between gap-3"
                aria-label="Chuyển học liệu"
              >
                {data.previousId !== null ? (
                  <Link
                    to={neighbor(data.previousId, data.previousPage)}
                    className="jc-btn jc-btn--secondary jc-btn--sm no-underline"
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
                    className="jc-btn jc-btn--secondary jc-btn--sm no-underline"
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
