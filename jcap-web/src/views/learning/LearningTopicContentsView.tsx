import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Icon } from '../../components/jcap';
import type {
  LearnerContentPage,
  LearnerTopic,
  LearningContentKind,
} from '../../types/learnerLearning';
import { catalogHref, contentKind, positivePage } from './learningNavigation';
import {
  LearningFailure,
  LearningLoading,
  LearningPage,
  LearningSearch,
  LevelBadge,
  Pagination,
  useLearningResource,
} from './LearningShared';
import { LearningContentList } from './LearningContentList';

export function LearningTopicContentsView() {
  const { topicId } = useParams();
  const [params, setParams] = useSearchParams();
  const kind = contentKind(params.get('tab'));
  const page = positivePage(params.get('page'));
  const keyword = (params.get('keyword') || '').slice(0, 200);
  const isVocabulary = kind === 'vocabularies';

  const query = new URLSearchParams({ page: String(page), pageSize: '20' });
  if (keyword) query.set('keyword', keyword);

  const { data, loading, error, reload } = useLearningResource<LearnerContentPage>(
    `topics/${topicId}/${kind}?${query}`,
    200,
  );
  const [knownTopic, setKnownTopic] = useState<LearnerTopic | null>(null);
  useEffect(() => {
    if (data) setKnownTopic(data.topic);
  }, [data]);
  const topic = data?.topic ?? (knownTopic?.id === Number(topicId) ? knownTopic : null);

  useEffect(() => {
    if (data && data.contents.page !== page) {
      const next = new URLSearchParams(params);
      next.set('page', String(data.contents.page));
      setParams(next, { replace: true });
    }
  }, [data, page, params, setParams]);

  function tab(nextKind: LearningContentKind) {
    const next = new URLSearchParams(params);
    next.set('tab', nextKind);
    next.delete('page');
    next.delete('keyword');
    setParams(next);
  }

  function search(value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set('keyword', value);
    else next.delete('keyword');
    next.delete('page');
    setParams(next, { replace: true });
  }

  const back = catalogHref(params);
  const showTabs = !params.has('catalogKind');
  const unit = isVocabulary ? 'từ vựng' : 'mẫu ngữ pháp';

  return (
    <LearningPage rememberScroll={!!data && !loading}>
      <nav className="lc-breadcrumb" aria-label="Đường dẫn">
        <Link to={back}>Kho học liệu</Link>
        <Icon name="chevron_right" size={16} />
        <span aria-current="page">{topic?.name || 'Chủ đề'}</span>
      </nav>
      <header className="lc-header">
        <h1>{topic?.name || 'Học theo chủ đề'} {topic && <LevelBadge level={topic.jlptLevel} />}</h1>
        <LearningSearch
          keyword={keyword}
          onSearch={search}
          label="Tìm học liệu trong chủ đề"
          placeholder={isVocabulary ? 'Tìm từ, cách đọc hoặc nghĩa…' : 'Tìm mẫu, cách đọc hoặc nghĩa…'}
        />
      </header>
      {topic?.description && <p className="lc-description">{topic.description}</p>}
      {showTabs && (
        <div className="lc-tabs" role="tablist" aria-label="Loại học liệu">
          {(['vocabularies', 'grammars'] as const).map(value => {
            const active = kind === value;
            const count = value === 'vocabularies' ? topic?.vocabularyCount : topic?.grammarCount;
            return (
              <button
                key={value}
                id={`lc-tab-${value}`}
                type="button"
                role="tab"
                aria-controls="lc-content-panel"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => tab(value)}
                onKeyDown={event => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const target = event.key === 'Home' ? 'vocabularies' : event.key === 'End' ? 'grammars'
                    : isVocabulary ? 'grammars' : 'vocabularies';
                  tab(target);
                  document.getElementById(`lc-tab-${target}`)?.focus();
                }}
              >
                {value === 'vocabularies' ? 'Từ vựng' : 'Ngữ pháp'} {count}
              </button>
            );
          })}
        </div>
      )}
      <section
        id="lc-content-panel"
        role={showTabs ? 'tabpanel' : undefined}
        aria-labelledby={showTabs ? `lc-tab-${kind}` : undefined}
        aria-label={showTabs ? undefined : `Danh sách ${unit}`}
        aria-busy={loading}
      >
        {error ? (
          <LearningFailure error={error} reload={reload} back={back} />
        ) : loading ? (
          <LearningLoading />
        ) : data && (
          <>
            <div className="lc-paper">
              <header className="lc-index-head">
                <h2>{isVocabulary ? 'Từ vựng' : 'Ngữ pháp'} <span lang="ja">{isVocabulary ? '語彙' : '文法'}</span></h2>
                <span aria-live="polite">{data.contents.total} {isVocabulary ? 'từ' : 'mẫu'}</span>
                <Link to={back}><Icon name="swap_horiz" size={18} /> Đổi chủ đề</Link>
              </header>
              {data.contents.items.length ? (
                <LearningContentList
                  kind={kind}
                  items={data.contents.items}
                  href={id => `/learning/topics/${topicId}/${kind}/${id}?${params}`}
                />
              ) : (
                <EmptyState
                  icon={keyword ? 'search_off' : 'menu_book'}
                  title={keyword ? 'Không có học liệu phù hợp' : `Chưa có ${unit} trong chủ đề`}
                  action={keyword ? (
                    <Button variant="secondary" size="sm" onClick={() => search('')}>Xóa tìm kiếm</Button>
                  ) : (
                    <Link className="jc-btn jc-btn--secondary jc-btn--sm no-underline" to={back}>Về kho học liệu</Link>
                  )}
                >
                  {keyword ? 'Thử tìm bằng tiếng Nhật, cách đọc hoặc nghĩa tiếng Việt.' : 'Chọn chủ đề khác trong kho học liệu.'}
                </EmptyState>
              )}
            </div>
            <Pagination
              page={data.contents.page}
              pageSize={data.contents.pageSize}
              total={data.contents.total}
              label={unit}
              busy={loading}
              onPage={value => {
                const next = new URLSearchParams(params);
                next.set('page', String(value));
                setParams(next);
              }}
            />
          </>
        )}
      </section>
    </LearningPage>
  );
}
