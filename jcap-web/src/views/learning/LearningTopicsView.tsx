import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Icon } from '../../components/jcap';
import type {
  LearnerContentRow,
  LearnerPage,
  LearnerTopic,
} from '../../types/learnerLearning';
import { contentKind, LEARNING_LEVELS, libraryHref, positivePage, topicHref } from './learningNavigation';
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

const catalogs = {
  vocabularies: {
    title: 'Chủ đề từ vựng',
    unit: 'từ vựng',
    icon: 'translate',
    searchLabel: 'Tìm từ vựng',
    placeholder: 'Tìm từ, cách đọc hoặc nghĩa…',
  },
  grammars: {
    title: 'Chủ đề ngữ pháp',
    unit: 'mẫu ngữ pháp',
    icon: 'menu_book',
    searchLabel: 'Tìm ngữ pháp',
    placeholder: 'Tìm mẫu, cách đọc hoặc nghĩa…',
  },
} as const;

export function LearningTopicsView() {
  const [params, setParams] = useSearchParams();
  const kind = contentKind(params.get('kind'));
  const catalog = catalogs[kind];
  const page = positivePage(params.get('page'));
  const scope = !params.has('q') && params.has('keyword') ? 'keyword' : 'q';
  const keyword = (params.get(scope) || '').slice(0, 200);
  const searching = !!keyword.trim();
  const searchContents = scope === 'q' && searching;
  const selectedLevel = params.get('level') || '';
  const level = LEARNING_LEVELS.includes(selectedLevel) ? selectedLevel : '';
  const query = new URLSearchParams({ page: String(page), pageSize: searchContents ? '20' : '12' });
  if (!searchContents) query.set('kind', kind);
  if (searching) query.set('keyword', keyword.trim());
  if (level) query.set('jlptLevel', level);
  const topics = useLearningResource<LearnerPage<LearnerTopic>>(searchContents ? null : `topics?${query}`, 200);
  const results = useLearningResource<LearnerPage<LearnerContentRow>>(searchContents ? `${kind}?${query}` : null, 200);
  const { data, loading, error, reload } = searchContents ? results : topics;
  const latestParams = useRef(params);

  useLayoutEffect(() => {
    latestParams.current = params;
  }, [params]);

  useEffect(() => {
    if (latestParams.current === params && data && data.page !== page) {
      const next = new URLSearchParams(params);
      next.set('page', String(data.page));
      latestParams.current = next;
      setParams(next, { replace: true });
    }
  }, [data, page, params, setParams]);

  function updateParams(update: (next: URLSearchParams) => void, replace = true) {
    // A second input event can arrive before the router renders the first URL change.
    const next = new URLSearchParams(latestParams.current);
    update(next);
    latestParams.current = next;
    setParams(next, { replace });
  }

  function filterLevel(value: string) {
    updateParams(next => {
      if (value) next.set('level', value);
      else next.delete('level');
      next.delete('page');
    });
  }
  function search(value: string, nextScope?: 'q' | 'keyword') {
    updateParams(next => {
      const target = nextScope ?? (!next.has('q') && next.has('keyword') ? 'keyword' : 'q');
      next.delete('q');
      next.delete('keyword');
      next.delete('page');
      if (value) next.set(target, value);
    });
  }
  function clearFilters() {
    updateParams(next => {
      next.delete('q');
      next.delete('keyword');
      next.delete('level');
      next.delete('page');
    });
  }

  function onPage(value: number) {
    updateParams(next => next.set('page', String(value)), false);
  }

  const unit = searchContents ? catalog.unit : 'chủ đề';
  const title = searchContents ? 'Kết quả tìm kiếm' : catalog.title;
  const topicPage = topics.data;
  const spread = !searchContents && topicPage && topicPage.items.length > 6;

  return (
    <LearningPage rememberScroll={!!data && !loading}>
      <header className="lc-header">
        <h1>Kho học liệu <span lang="ja">教材</span></h1>
        <LearningSearch
          keyword={keyword}
          onSearch={search}
          label={scope === 'keyword' ? 'Tìm chủ đề' : catalog.searchLabel}
          placeholder={scope === 'keyword' ? 'Tìm tên hoặc mô tả chủ đề…' : catalog.placeholder}
        />
      </header>

      <div className="lc-toolbar">
        <nav className="lc-tabs" aria-label="Danh mục chủ đề">
          {(['vocabularies', 'grammars'] as const).map(value => (
            <Link key={value} to={libraryHref(value, params, 1)} aria-current={value === kind ? 'page' : undefined}>
              <Icon name={catalogs[value].icon} size={19} fill={value === kind} />
              {value === 'vocabularies' ? 'Từ vựng' : 'Ngữ pháp'}
            </Link>
          ))}
        </nav>
        <div className="lc-levels" role="group" aria-label="Trình độ">
          <span>Trình độ</span>
          {['', ...LEARNING_LEVELS].map(lv => (
            <button key={lv} type="button" aria-pressed={level === lv} onClick={() => filterLevel(lv)}>
              {lv || 'Tất cả'}
            </button>
          ))}
        </div>
      </div>
      {searching && (
        <div className="lc-scope" role="group" aria-label="Phạm vi tìm kiếm">
          <span>Tìm trong</span>
          {(['q', 'keyword'] as const).map(value => (
            <button key={value} type="button" aria-pressed={scope === value} onClick={() => search(keyword, value)}>
              {value === 'q' ? 'Học liệu' : 'Chủ đề'}
            </button>
          ))}
          <Button variant="ghost" size="sm" icon="filter_alt_off" onClick={clearFilters}>Xóa bộ lọc</Button>
        </div>
      )}

      {error ? (
        <LearningFailure error={error} reload={reload} back={`?kind=${kind}`} />
      ) : loading ? (
        <LearningLoading />
      ) : data && (
        <>
          <section className={`lc-paper lc-catalog${spread ? ' lc-spread' : ''}`} aria-label={title}>
            <header className="lc-index-head">
              <h2>{title}</h2>
              <span aria-live="polite">{data.total.toLocaleString('vi-VN')} {unit}</span>
              {data.total > data.pageSize && (
                <small>Trang {data.page} / {Math.ceil(data.total / data.pageSize)}</small>
              )}
            </header>
            {!data.items.length ? (
              <EmptyState
                icon="search_off"
                title={searchContents ? `Không tìm thấy ${catalog.unit} phù hợp` : 'Chưa có chủ đề phù hợp'}
                action={(keyword || level) ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>Xóa bộ lọc</Button>
                ) : undefined}
              >
                Thử thay đổi từ khóa hoặc trình độ.
              </EmptyState>
            ) : searchContents && results.data ? (
              <LearningContentList
                kind={kind}
                items={results.data.items}
                showLevel
                href={id => `/learning/${kind}/${id}?${params}`}
              />
            ) : topicPage && (
              <ol
                className="lc-index"
                aria-label={catalog.title}
                start={(topicPage.page - 1) * topicPage.pageSize + 1}
                style={{ '--rows': Math.ceil(topicPage.items.length / 2) } as React.CSSProperties}
              >
                {topicPage.items.map((topic, index) => {
                  const count = kind === 'vocabularies' ? topic.vocabularyCount : topic.grammarCount;
                  const number = (topicPage.page - 1) * topicPage.pageSize + index + 1;
                  return (
                    <li key={topic.id}>
                      <Link to={topicHref(topic.id, params, kind, true)} className="lc-entry">
                        <span className="lc-number" aria-hidden="true">{String(number).padStart(2, '0')}</span>
                        <div className="lc-entry-body">
                          <div className="lc-entry-line">
                            <h3>{topic.name}</h3>
                            <LevelBadge level={topic.jlptLevel} />
                            <span className="lc-leader" />
                            <span className="lc-count">{count} {kind === 'vocabularies' ? 'từ' : 'mẫu'}</span>
                          </div>
                          {topic.description && <p>{topic.description}</p>}
                        </div>
                        <Icon name="chevron_right" size={18} />
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} label={unit} busy={loading} onPage={onPage} />
        </>
      )}
    </LearningPage>
  );
}
