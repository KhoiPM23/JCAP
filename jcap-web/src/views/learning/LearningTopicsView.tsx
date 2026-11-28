import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/jcap/Icon';
import { EmptyState } from '../../components/jcap/EmptyState';
import type { LearnerContentRow, LearnerPage, LearnerTopic } from '../../types/learnerLearning';
import { contentKind, LEARNING_LEVELS, libraryHref, positivePage, topicHref } from './learningNavigation';
import { LearningContentList } from './LearningContentList';
import { LearningFailure, LearningLoading, LearningPage, LevelBadge, Pagination, useLearningResource } from './LearningShared';
import './learningTopics.css';

const catalogs = {
  vocabularies: { title: 'Chủ đề từ vựng', unit: 'từ vựng', searchLabel: 'Tìm từ vựng', placeholder: 'Tìm từ, cách đọc hoặc nghĩa…' },
  grammars: { title: 'Chủ đề ngữ pháp', unit: 'mẫu ngữ pháp', searchLabel: 'Tìm ngữ pháp', placeholder: 'Tìm mẫu, cách đọc hoặc nghĩa…' },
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
  const searchInput = useRef<HTMLInputElement>(null);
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
  function clearSearch() {
    search('');
    searchInput.current?.focus();
  }
  function clearFilters() {
    updateParams(next => {
      next.delete('q');
      next.delete('keyword');
      next.delete('level');
      next.delete('page');
    });
    searchInput.current?.focus();
  }
  function onPage(value: number) {
    updateParams(next => next.set('page', String(value)), false);
  }

  return <LearningPage rememberScroll={!!data && !loading}>
    <div className="lt-page">
    <h1 className="sr-only">{searchContents ? catalog.searchLabel : catalog.title}</h1>
    <nav className="lc-tabs lc-catalog-tabs" aria-label="Loại học liệu">
      {(['vocabularies', 'grammars'] as const).map(value =>
        <Link key={value} to={libraryHref(value, params, 1)} aria-current={value === kind ? 'page' : undefined}>
          {value === 'vocabularies' ? 'Từ vựng' : 'Ngữ pháp'}
        </Link>)}
    </nav>
    <div className="lc-toolbar">
      <div className="lc-search">
        <Icon name="search" />
        <input ref={searchInput} aria-label={scope === 'keyword' ? 'Tìm chủ đề' : catalog.searchLabel}
          placeholder={scope === 'keyword' ? 'Tìm tên hoặc mô tả chủ đề…' : catalog.placeholder}
          maxLength={200} value={keyword} onChange={event => search(event.target.value)} />
        {keyword && <button type="button" aria-label="Xóa tìm kiếm" onClick={clearSearch}><Icon name="close" size={18} /></button>}
      </div>
      <label className="lt-filter"><span>Trình độ</span><select aria-label="Lọc theo trình độ JLPT" value={level} onChange={event => filterLevel(event.target.value)}><option value="">Tất cả</option>{LEARNING_LEVELS.map(value => <option key={value}>{value}</option>)}</select></label>
    </div>
    {searching && <div className="lt-search-scope" role="group" aria-label="Phạm vi tìm kiếm">
      <button type="button" aria-pressed={scope === 'q'} onClick={() => search(keyword, 'q')}>Học liệu</button>
      <button type="button" aria-pressed={scope === 'keyword'} onClick={() => search(keyword, 'keyword')}>Chủ đề</button>
    </div>}
    <div className="lc-section-meta" aria-live="polite">
      {data && <span>{data.total} {searchContents ? catalog.unit : 'chủ đề'}{level ? ` · ${level}` : ''}</span>}
    </div>
    {error ? <LearningFailure error={error} reload={reload} back={`?kind=${kind}`} /> : loading ? <LearningLoading /> : searchContents ? results.data && (
      results.data.items.length ? <section className="ll-page ll-sheet" aria-label={`Kết quả tìm ${catalog.unit}`}>
        <LearningContentList kind={kind} items={results.data.items} showLevel href={id => `/learning/${kind}/${id}?${params}`} />
        <Pagination page={results.data.page} pageSize={results.data.pageSize} total={results.data.total} label={catalog.unit} busy={loading} onPage={onPage} />
      </section> : <EmptyState icon="search_off" title={`Không tìm thấy ${catalog.unit} phù hợp`}
        action={<button type="button" className="jc-btn jc-btn--ghost" onClick={clearFilters}>Xóa bộ lọc</button>}>
        Thử thay đổi từ khóa hoặc trình độ.
      </EmptyState>
    ) : topics.data && <>
      {topics.data.items.length ? <ul className="lt-topic-list" aria-label={catalog.title}>
        {topics.data.items.map(topic => <li key={topic.id}>
          <Link className="lc-topic" to={topicHref(topic.id, params, kind, true)}>
            <div className="lt-topic-main">
              <h2>{topic.name}</h2>{topic.description && <p>{topic.description}</p>}
            </div>
            <div className="lt-topic-meta">
              <LevelBadge level={topic.jlptLevel} />
              <span>{kind === 'vocabularies' ? topic.vocabularyCount : topic.grammarCount} {catalog.unit}</span>
            </div>
            <span className="lt-topic-arrow"><Icon name="chevron_right" size={20} /></span>
          </Link>
        </li>)}
      </ul> : <EmptyState icon="search_off" title="Chưa có chủ đề phù hợp" action={<button type="button" className="jc-btn jc-btn--ghost" onClick={clearFilters}>Xóa bộ lọc</button>}>Thử thay đổi trình độ hoặc từ khóa tìm kiếm.</EmptyState>}
      <Pagination page={topics.data.page} pageSize={topics.data.pageSize} total={topics.data.total} label="chủ đề" busy={loading} onPage={onPage} />
    </>}
    </div>
  </LearningPage>;
}
