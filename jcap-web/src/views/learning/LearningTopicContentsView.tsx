import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Badge, Button, EmptyState, Icon, JpText } from '../../components/jcap';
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
  LevelBadge,
  Pagination,
  useLearningResource,
} from './LearningShared';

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
      <div className="flex flex-col gap-5 text-sumi font-sans">
        {/* ==================== 1. BREADCRUMB & HEADER ==================== */}
        <header className="flex flex-col gap-3">
          <nav
            className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-sumi-muted"
            aria-label="Đường dẫn"
          >
            <Link to={back} className="font-semibold text-ai no-underline hover:underline">
              Kho học liệu
            </Link>
            <Icon name="chevron_right" size={16} />
            <span className="font-semibold text-sumi" aria-current="page">
              {topic?.name || 'Chủ đề'}
            </span>
          </nav>

          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                {topic && <LevelBadge level={topic.jlptLevel} />}
                <Badge tone="ai" icon={isVocabulary ? 'translate' : 'menu_book'}>
                  {isVocabulary ? 'Từ vựng' : 'Ngữ pháp'}
                </Badge>
              </div>
              <h1 className="m-0 text-[28px] font-bold leading-[36px] text-sumi">
                {topic?.name || 'Học theo chủ đề'}
              </h1>
              {topic?.description && (
                <p className="m-0 mt-1 max-w-2xl text-sm leading-relaxed text-sumi-muted">
                  {topic.description}
                </p>
              )}
            </div>

            {showTabs && (
              <div
                className="inline-flex shrink-0 gap-1 self-start rounded-2xl border border-line bg-paper-50 p-1.5 shadow-jc-sm lg:self-auto"
                role="tablist"
                aria-label="Loại học liệu"
              >
                {(['vocabularies', 'grammars'] as const).map(value => {
                  const active = kind === value;
                  const count = topic
                    ? value === 'vocabularies'
                      ? topic.vocabularyCount
                      : topic.grammarCount
                    : undefined;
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
                        const target =
                          event.key === 'Home'
                            ? 'vocabularies'
                            : event.key === 'End'
                              ? 'grammars'
                              : kind === 'vocabularies'
                                ? 'grammars'
                                : 'vocabularies';
                        tab(target);
                        document.getElementById(`lc-tab-${target}`)?.focus();
                      }}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                        active
                          ? 'bg-ai text-on-ai shadow-jc-sm'
                          : 'text-sumi-muted hover:bg-paper-100 hover:text-sumi'
                      }`}
                    >
                      <Icon
                        name={value === 'vocabularies' ? 'translate' : 'menu_book'}
                        size={18}
                        fill={active}
                      />
                      <span>{value === 'vocabularies' ? 'Từ vựng' : 'Ngữ pháp'}</span>
                      {count !== undefined && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                            active
                              ? 'bg-paper-50/20 text-on-ai'
                              : 'bg-paper-200 text-sumi-muted'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </header>

        {/* ==================== 2. SEARCH TOOLBAR ==================== */}
        <section
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper-50 p-4 shadow-jc-sm"
          aria-label="Tìm kiếm trong chủ đề"
        >
          <div className="relative min-w-[240px] flex-1 max-w-lg">
            <span className="pointer-events-none absolute left-3.5 top-1/2 flex -translate-y-1/2 text-sumi-faint">
              <Icon name="search" size={18} />
            </span>
            <input
              type="text"
              aria-label="Tìm học liệu trong chủ đề"
              placeholder={
                isVocabulary ? 'Tìm từ, cách đọc hoặc nghĩa…' : 'Tìm mẫu, cách đọc hoặc nghĩa…'
              }
              maxLength={200}
              value={keyword}
              onChange={event => search(event.target.value)}
              className="w-full rounded-xl border border-line bg-paper-100 py-2 pl-10 pr-9 text-sm text-sumi placeholder:text-sumi-faint outline-none transition focus:border-ai focus:bg-paper-50 focus:ring-2 focus:ring-ai/20"
            />
            {keyword && (
              <button
                type="button"
                aria-label="Xóa tìm kiếm"
                onClick={() => search('')}
                className="absolute right-2.5 top-1/2 flex -translate-y-1/2 cursor-pointer rounded-md p-1 text-sumi-faint transition hover:bg-paper-200 hover:text-sumi"
              >
                <Icon name="close" size={16} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Badge tone={loading ? 'neutral' : 'ai'}>
              {loading
                ? 'Đang tải…'
                : `${(data?.contents.total ?? 0).toLocaleString('vi-VN')} ${unit}`}
            </Badge>
            <Link
              to={back}
              className="jc-btn jc-btn--secondary jc-btn--sm no-underline"
            >
              <Icon name="arrow_back" size={16} />
              <span className="jc-btn__label">Đổi chủ đề</span>
            </Link>
          </div>
        </section>

        {/* ==================== 3. CONTENT LIST ==================== */}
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
            <div className="rounded-2xl border border-line bg-paper-50 p-10 shadow-jc-sm">
              <LearningLoading />
            </div>
          ) : (
            data && (
              <>
                <div aria-live="polite" className="sr-only">
                  {data.contents.total} kết quả · trang {data.contents.page}
                </div>

                {data.contents.items.length ? (
                  <div className="overflow-hidden rounded-2xl border border-line bg-paper-50 shadow-jc-sm">
                    <div
                      className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_auto] gap-6 border-b border-line bg-paper-100 px-6 py-3 text-[11px] font-bold uppercase tracking-wider text-sumi-muted sm:grid"
                      aria-hidden="true"
                    >
                      <span>{isVocabulary ? 'Từ và cách đọc' : 'Mẫu và cách đọc'}</span>
                      <span>Nghĩa tiếng Việt</span>
                      <span className="w-20 text-right">Chi tiết</span>
                    </div>

                    <ul className="m-0 divide-y divide-line p-0 list-none">
                      {data.contents.items.map(item => (
                        <li key={item.id}>
                          <Link
                            className="group grid grid-cols-1 items-center gap-3 px-6 py-4 text-sumi no-underline transition-colors hover:bg-paper-100/80 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_auto] sm:gap-6"
                            to={`/learning/topics/${topicId}/${kind}/${item.id}?${params}`}
                          >
                            <div className="min-w-0">
                              <JpText
                                text={item.text}
                                className="block text-xl font-semibold leading-relaxed text-sumi transition-colors group-hover:text-ai"
                              />
                              {item.reading && (
                                <p className="m-0 mt-0.5 font-jp text-xs text-sumi-muted" lang="ja">
                                  {item.reading}
                                </p>
                              )}
                            </div>

                            <div className="min-w-0">
                              <p className="m-0 text-sm font-medium leading-relaxed text-sumi">
                                {item.meaning}
                              </p>
                              {item.partOfSpeech && (
                                <span className="mt-1.5 inline-flex rounded-md bg-paper-200 px-2 py-0.5 text-[11px] font-medium text-sumi-muted">
                                  {item.partOfSpeech}
                                </span>
                              )}
                            </div>

                            <span className="inline-flex items-center justify-end gap-1 text-xs font-semibold text-ai opacity-80 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100">
                              <span className="hidden sm:inline">Chi tiết</span>
                              <Icon name="chevron_right" size={18} />
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-line bg-paper-50 px-5 py-12 shadow-jc-sm">
                    <EmptyState
                      icon={keyword ? 'search_off' : 'menu_book'}
                      title={
                        keyword
                          ? 'Không có học liệu phù hợp'
                          : isVocabulary
                            ? 'Chưa có từ vựng trong chủ đề'
                            : 'Chưa có ngữ pháp trong chủ đề'
                      }
                      action={
                        keyword ? (
                          <Button variant="secondary" size="sm" onClick={() => search('')}>
                            Xóa tìm kiếm
                          </Button>
                        ) : (
                          <Link className="jc-btn jc-btn--secondary jc-btn--sm no-underline" to={back}>
                            Về kho học liệu
                          </Link>
                        )
                      }
                    >
                      {keyword
                        ? 'Thử tìm bằng tiếng Nhật, cách đọc hoặc nghĩa tiếng Việt.'
                        : 'Chọn chủ đề khác trong kho học liệu.'}
                    </EmptyState>
                  </div>
                )}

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
            )
          )}
        </section>
      </div>
    </LearningPage>
  );
}
