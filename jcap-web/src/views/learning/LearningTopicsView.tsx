import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge, Button, EmptyState, Icon } from '../../components/jcap';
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
    subtitle: 'Khám phá kho từ vựng theo tình huống giao tiếp thực tế và trình độ JLPT.',
  },
  grammars: {
    title: 'Chủ đề ngữ pháp',
    unit: 'mẫu ngữ pháp',
    icon: 'menu_book',
    searchLabel: 'Tìm ngữ pháp',
    placeholder: 'Tìm mẫu, cách đọc hoặc nghĩa…',
    subtitle: 'Hệ thống mẫu câu và cấu trúc ngữ pháp phân theo mục đích diễn đạt chuẩn JLPT.',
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

  const hasFilters = Boolean(keyword || level);

  return (
    <LearningPage rememberScroll={!!data && !loading}>
      <div className="flex flex-col gap-5 text-sumi font-sans">
        {/* ==================== 1. HEADER ==================== */}
        <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="min-w-0">
            <span className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ai">
              <Icon name="local_library" size={16} />
              Kho học liệu JLPT
            </span>
            <h1 className="m-0 text-[28px] font-bold leading-[36px] text-sumi">
              {searchContents ? catalog.searchLabel : catalog.title}
            </h1>
            <p className="m-0 mt-1 text-sm text-sumi-muted">{catalog.subtitle}</p>
          </div>

          <nav
            className="inline-flex shrink-0 gap-1 self-start rounded-2xl border border-line bg-paper-50 p-1.5 shadow-jc-sm lg:self-auto"
            aria-label="Danh mục chủ đề"
          >
            {(['vocabularies', 'grammars'] as const).map(value => {
              const active = value === kind;
              return (
                <Link
                  key={value}
                  to={libraryHref(value, params, 1)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                    active
                      ? 'bg-ai text-on-ai shadow-jc-sm'
                      : 'text-sumi-muted hover:bg-paper-100 hover:text-sumi'
                  }`}
                >
                  <Icon name={catalogs[value].icon} size={18} fill={active} />
                  <span>{value === 'vocabularies' ? 'Từ vựng' : 'Ngữ pháp'}</span>
                </Link>
              );
            })}
          </nav>
        </header>

        {/* ==================== 2. SEARCH & FILTER TOOLBAR ==================== */}
        <section
          className="flex flex-col gap-3.5 rounded-2xl border border-line bg-paper-50 p-4 shadow-jc-sm"
          aria-label="Tìm kiếm và lọc học liệu"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-0 flex-1 max-w-lg">
              <span className="pointer-events-none absolute left-3.5 top-1/2 flex -translate-y-1/2 text-sumi-faint">
                <Icon name="search" size={18} />
              </span>
              <input
                type="text"
                ref={searchInput}
                aria-label={scope === 'keyword' ? 'Tìm chủ đề' : catalog.searchLabel}
                placeholder={scope === 'keyword' ? 'Tìm tên hoặc mô tả chủ đề…' : catalog.placeholder}
                maxLength={200}
                value={keyword}
                onChange={event => search(event.target.value)}
                className="w-full rounded-xl border border-line bg-paper-100 py-2 pl-10 pr-9 text-sm text-sumi placeholder:text-sumi-faint outline-none transition focus:border-ai focus:bg-paper-50 focus:ring-2 focus:ring-ai/20"
              />
              {keyword && (
                <button
                  type="button"
                  aria-label="Xóa tìm kiếm"
                  onClick={clearSearch}
                  className="absolute right-2.5 top-1/2 flex -translate-y-1/2 cursor-pointer rounded-md p-1 text-sumi-faint transition hover:bg-paper-200 hover:text-sumi"
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2" aria-live="polite">
              <Badge tone={loading ? 'neutral' : 'ai'}>
                {loading
                  ? 'Đang tải…'
                  : `${(data?.total ?? 0).toLocaleString('vi-VN')} ${searchContents ? catalog.unit : 'chủ đề'}${level ? ` · ${level}` : ''}`}
              </Badge>
            </div>
          </div>

          {searching && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold" role="group" aria-label="Phạm vi tìm kiếm">
              {(['q', 'keyword'] as const).map(value => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={scope === value}
                  onClick={() => search(keyword, value)}
                  className="cursor-pointer rounded-lg border border-line bg-paper-100 px-3 py-2 min-h-11 text-sumi-muted transition hover:text-sumi sm:min-h-0 aria-pressed:border-ai aria-pressed:bg-ai-soft aria-pressed:text-ai"
                >
                  {value === 'q' ? 'Học liệu' : 'Chủ đề'}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-sumi-muted">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>TRÌNH ĐỘ:</span>
              <div className="inline-flex flex-wrap rounded-xl border border-line bg-paper-100 p-0.5">
                {(['', ...LEARNING_LEVELS] as const).map(lv => (
                  <button
                    key={lv || 'ALL'}
                    type="button"
                    onClick={() => filterLevel(lv)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      level === lv
                        ? 'bg-ai text-on-ai shadow-jc-sm'
                        : 'text-sumi-muted hover:text-sumi'
                    }`}
                  >
                    {lv === '' ? 'Tất cả' : lv}
                  </button>
                ))}
              </div>
            </div>

            {hasFilters && (
              <Button variant="ghost" size="sm" icon="filter_alt_off" onClick={clearFilters}>
                Xóa bộ lọc
              </Button>
            )}
          </div>
        </section>

        {/* ==================== 3. CONTENT ==================== */}
        {error ? (
          <LearningFailure error={error} reload={reload} back={`?kind=${kind}`} />
        ) : loading ? (
          <div className="rounded-2xl border border-line bg-paper-50 p-10 shadow-jc-sm">
            <LearningLoading />
          </div>
        ) : searchContents ? (
          results.data && (
            results.data.items.length ? (
              <section aria-label={`Kết quả tìm ${catalog.unit}`}>
                <LearningContentList
                  kind={kind}
                  items={results.data.items}
                  showLevel
                  href={id => `/learning/${kind}/${id}?${params}`}
                />
                <Pagination
                  page={results.data.page}
                  pageSize={results.data.pageSize}
                  total={results.data.total}
                  label={catalog.unit}
                  busy={loading}
                  onPage={onPage}
                />
              </section>
            ) : (
              <div className="rounded-2xl border border-line bg-paper-50 px-5 py-12 shadow-jc-sm">
                <EmptyState
                  icon="search_off"
                  title={`Không tìm thấy ${catalog.unit} phù hợp`}
                  action={(
                    <Button variant="secondary" size="sm" onClick={clearFilters}>Xóa bộ lọc</Button>
                  )}
                >
                  Thử thay đổi từ khóa hoặc trình độ.
                </EmptyState>
              </div>
            )
          )
        ) : (
          topics.data && (
            <>
              {topics.data.items.length ? (
                <ul
                  className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2 lg:grid-cols-3"
                  aria-label={catalog.title}
                >
                  {topics.data.items.map(topic => {
                    const count =
                      kind === 'vocabularies' ? topic.vocabularyCount : topic.grammarCount;
                    return (
                      <li key={topic.id} className="flex">
                        <Link
                          to={topicHref(topic.id, params, kind, true)}
                          className="group flex w-full flex-col gap-3 rounded-2xl border border-line bg-paper-50 p-5 text-sumi no-underline shadow-jc-sm transition-all hover:-translate-y-0.5 hover:border-ai hover:shadow-jc-md focus-visible:outline-2 focus-visible:outline-focus"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ai-soft text-ai transition-colors group-hover:bg-ai group-hover:text-on-ai">
                              <Icon name={catalog.icon} size={20} />
                            </span>
                            <LevelBadge level={topic.jlptLevel} />
                          </div>

                          <div className="min-w-0 flex-1">
                            <h2 className="m-0 text-base font-bold leading-snug text-sumi transition-colors group-hover:text-ai">
                              {topic.name}
                            </h2>
                            {topic.description && (
                              <p className="m-0 mt-1.5 line-clamp-2 text-xs leading-relaxed text-sumi-muted">
                                {topic.description}
                              </p>
                            )}
                          </div>

                          <div className="mt-1 flex items-center justify-between border-t border-line pt-3 text-xs font-medium text-sumi-muted">
                            <span className="inline-flex items-center gap-1.5">
                              <Icon name="layers" size={15} className="text-sumi-faint" />
                              <strong className="font-bold text-sumi">{count}</strong>{' '}
                              {catalog.unit}
                            </span>
                            <span className="inline-flex items-center gap-0.5 font-semibold text-ai opacity-80 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100">
                              Xem chi tiết
                              <Icon name="chevron_right" size={18} />
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="rounded-2xl border border-line bg-paper-50 px-5 py-12 shadow-jc-sm">
                  <EmptyState
                    icon="search_off"
                    title="Chưa có chủ đề phù hợp"
                    action={
                      hasFilters ? (
                        <Button variant="secondary" size="sm" onClick={clearFilters}>
                          Xóa bộ lọc
                        </Button>
                      ) : undefined
                    }
                  >
                    Thử thay đổi trình độ hoặc từ khóa tìm kiếm.
                  </EmptyState>
                </div>
              )}

              <Pagination
                page={topics.data.page}
                pageSize={topics.data.pageSize}
                total={topics.data.total}
                label="chủ đề"
                busy={loading}
                onPage={onPage}
              />
            </>
          )
        )}
      </div>
    </LearningPage>
  );
}
