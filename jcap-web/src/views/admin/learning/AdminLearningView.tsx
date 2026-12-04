import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, EmptyState, Icon } from '../../../components/jcap';
import { adminLearningService } from '../../../services/adminLearningService';
import {
  JLPT_LEVELS,
  type ContentDetail,
  type ContentKind,
  type ContentRow,
  type LearningKind,
  type TopicDetail,
  type TopicOption,
  type TopicRow,
} from '../../../types/adminLearning';
import { useAdminToasts } from '../AdminExploreToasts';
import { ContentEditor } from './ContentEditor';
import { LearningImportModal } from './LearningImportModal';
import { ErrorBox, LearningModal, LevelBadge, StatusBadge, TopicChoices } from './LearningUi';
import { TopicEditor } from './TopicManager';
import './adminLearning.css';

type Editor =
  | { type: 'topic'; detail: TopicDetail | null }
  | { type: 'content'; detail: ContentDetail | null; readOnly: boolean }
  | { type: 'status'; id: number; name: string; active: boolean }
  | { type: 'bulkStatus'; active: boolean }
  | { type: 'assign' };

const names: Record<LearningKind, string> = {
  topics: 'Chủ đề',
  vocabularies: 'Từ vựng',
  grammars: 'Ngữ pháp',
};

const tabIcons: Record<LearningKind, string> = {
  topics: 'folder_copy',
  vocabularies: 'translate',
  grammars: 'menu_book',
};

const selectFilterClass =
  'rounded-xl border border-line bg-paper-100 px-3 py-1.5 text-xs font-semibold text-sumi outline-none transition focus:border-ai focus:bg-paper-50 focus:ring-2 focus:ring-ai/20';

export function AdminLearningView({ kind }: { kind: LearningKind }) {
  const isTopic = kind === 'topics';
  const [importOpen, setImportOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [level, setLevel] = useState('');
  const [topic, setTopic] = useState('');
  const [status, setStatus] = useState('');
  const [pos, setPos] = useState('');
  const [page, setPage] = useState(1);

  const [topics, setTopics] = useState<TopicOption[]>([]);
  const [rows, setRows] = useState<(TopicRow | ContentRow)[]>([]);
  const [total, setTotal] = useState(0);
  const [filterTopics, setFilterTopics] = useState<TopicOption[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [assignTopics, setAssignTopics] = useState<number[]>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [revision, setRevision] = useState(0);
  const { toast, toasts } = useAdminToasts();

  useEffect(() => {
    const controller = new AbortController();
    adminLearningService
      .options(controller.signal)
      .then(setTopics)
      .catch(cause => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (isTopic) return;
    const controller = new AbortController();
    adminLearningService
      .options(controller.signal, kind as ContentKind)
      .then(options => {
        if (controller.signal.aborted) return;
        setFilterTopics(options);
        setTopic(current =>
          current === 'none' || options.some(option => String(option.id) === current) ? current : '',
        );
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [kind, isTopic, revision]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setSelected([]);
    const timer = setTimeout(() => {
      const filters = {
        keyword,
        jlptLevel: level,
        isActive: status,
        page: String(page),
        pageSize: '20',
        ...(topic === 'none' ? { untopiced: 'true' } : { topicId: topic }),
        partOfSpeech: pos,
      };
      const promise = isTopic
        ? adminLearningService.topics(filters, controller.signal)
        : adminLearningService.contents(kind as ContentKind, filters, controller.signal);
      promise
        .then(data => {
          setRows(data.items);
          setTotal(data.total);
          setError('');
        })
        .catch(cause => {
          if (!controller.signal.aborted) {
            setError(cause.message || 'Không tải được dữ liệu.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [kind, isTopic, keyword, level, topic, status, pos, page, revision]);

  function refresh() {
    setEditor(null);
    setRevision(r => r + 1);
    setSelected([]);
    toast('Đã lưu thay đổi.');
  }

  function close() {
    if (!busy) {
      setEditor(null);
      setModalError('');
    }
  }

  async function open(id: number, mode: 'edit' | 'view') {
    setBusy(true);
    setError('');
    try {
      if (isTopic) {
        const detail = await adminLearningService.topic(id);
        setEditor({ type: 'topic', detail });
      } else {
        const detail = await adminLearningService.detail(kind as ContentKind, id);
        setEditor({ type: 'content', detail, readOnly: mode === 'view' });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được chi tiết.');
    } finally {
      setBusy(false);
    }
  }

  async function mutate() {
    if (!editor) return;
    setBusy(true);
    setModalError('');
    try {
      if (editor.type === 'status') {
        await adminLearningService.status(kind, editor.id, !editor.active);
      } else if (editor.type === 'bulkStatus') {
        await adminLearningService.bulkStatus(kind as ContentKind, selected, editor.active);
      } else if (editor.type === 'assign') {
        await adminLearningService.assign(kind as ContentKind, selected, assignTopics);
      }
      refresh();
    } catch (cause) {
      setModalError(cause instanceof Error ? cause.message : 'Không lưu được thay đổi.');
    } finally {
      setBusy(false);
    }
  }

  const hasFilters = Boolean(keyword || level || topic || status || pos);
  const resetFilters = () => {
    setKeyword('');
    setLevel('');
    setTopic('');
    setStatus('');
    setPos('');
    setPage(1);
  };

  const selectionLevel =
    !isTopic && selected.length
      ? (rows.filter(row => selected.includes(row.id)) as ContentRow[]).map(row => row.jlptLevel)
      : [];
  const canAssign = selected.length > 0 && new Set(selectionLevel).size === 1;
  const maxPage = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="mx-auto flex max-w-[1230px] flex-col gap-5 pb-10 font-sans text-sumi">
      {toasts}

      {/* ==================== 1. HEADER ==================== */}
      <header className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-sumi-muted">
            <span>Quản lý Nội dung</span>
            <span>/</span>
            <span>Kho học liệu</span>
            <span>/</span>
            <span className="font-semibold text-sumi">{names[kind]}</span>
          </div>
          <h1 className="m-0 text-[26px] font-bold leading-[34px] text-sumi">
            Quản lý kho học liệu
          </h1>
          <p className="m-0 mt-1 text-sm text-sumi-muted">
            Quản trị chủ đề, từ vựng và mẫu ngữ pháp theo trình độ JLPT N5 – N1 dùng chung toàn hệ thống.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            icon="upload_file"
            disabled={busy}
            onClick={() => setImportOpen(true)}
          >
            Nhập Excel
          </Button>
          <Button
            variant="primary"
            icon="add"
            disabled={busy}
            onClick={() => {
              setModalError('');
              setEditor(
                isTopic
                  ? { type: 'topic', detail: null }
                  : { type: 'content', detail: null, readOnly: false },
              );
            }}
          >
            Thêm {names[kind].toLowerCase()}
          </Button>
        </div>
      </header>

      {/* ==================== 2. NAVIGATION TABS ==================== */}
      <nav
        className="inline-flex flex-wrap gap-1 self-start rounded-2xl border border-line bg-paper-50 p-1.5 shadow-jc-sm"
        aria-label="Quản lý học liệu"
      >
        {(['topics', 'vocabularies', 'grammars'] as const).map(value => {
          const active = kind === value;
          return (
            <Link
              key={value}
              to={`/admin/${value}`}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                active
                  ? 'bg-ai text-on-ai shadow-jc-sm'
                  : 'text-sumi-muted hover:bg-paper-100 hover:text-sumi'
              }`}
            >
              <Icon name={tabIcons[value]} size={18} fill={active} />
              <span>{names[value]}</span>
            </Link>
          );
        })}
      </nav>

      {/* ==================== 3. ERROR ALERT ==================== */}
      <ErrorBox message={error} />

      {/* ==================== 4. SEARCH & FILTER TOOLBAR ==================== */}
      <section
        className="flex flex-col gap-3.5 rounded-2xl border border-line bg-paper-50 p-4 shadow-jc-sm"
        aria-label="Tìm kiếm và bộ lọc"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[260px] flex-1 max-w-lg">
            <span className="pointer-events-none absolute left-3.5 top-1/2 flex -translate-y-1/2 text-sumi-faint">
              <Icon name="search" size={18} />
            </span>
            <input
              type="text"
              aria-label="Tìm kiếm"
              placeholder={
                isTopic
                  ? 'Tìm tên hoặc mã chủ đề…'
                  : kind === 'grammars'
                    ? 'Tìm mẫu ngữ pháp, cách đọc hoặc nghĩa…'
                    : 'Tìm từ, cách đọc hoặc nghĩa…'
              }
              maxLength={200}
              value={keyword}
              onChange={e => {
                setKeyword(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-line bg-paper-100 py-2 pl-10 pr-9 text-sm text-sumi placeholder:text-sumi-faint outline-none transition focus:border-ai focus:bg-paper-50 focus:ring-2 focus:ring-ai/20"
            />
            {keyword && (
              <button
                type="button"
                aria-label="Xóa tìm kiếm"
                onClick={() => {
                  setKeyword('');
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 flex -translate-y-1/2 cursor-pointer rounded-md p-1 text-sumi-faint transition hover:bg-paper-200 hover:text-sumi"
              >
                <Icon name="close" size={16} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2" role="status">
            <Badge tone={loading ? 'neutral' : 'ai'}>
              {loading ? 'Đang tải…' : `${total.toLocaleString('vi-VN')} ${names[kind].toLowerCase()}`}
            </Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-sumi-muted">
          <div className="flex flex-wrap items-center gap-1.5">
            <span>TRÌNH ĐỘ:</span>
            <div className="inline-flex flex-wrap rounded-xl border border-line bg-paper-100 p-0.5">
              {(['', ...JLPT_LEVELS] as const).map(lv => (
                <button
                  key={lv || 'ALL'}
                  type="button"
                  onClick={() => {
                    setLevel(lv);
                    setTopic('');
                    setPage(1);
                  }}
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

          <div className="flex flex-wrap items-center gap-1.5">
            <span>TRẠNG THÁI:</span>
            <div className="inline-flex rounded-xl border border-line bg-paper-100 p-0.5">
              {[
                { id: '', label: 'Tất cả' },
                { id: 'true', label: 'Đang hiển thị' },
                { id: 'false', label: 'Đã ẩn' },
              ].map(st => (
                <button
                  key={st.id || 'all'}
                  type="button"
                  onClick={() => {
                    setStatus(st.id);
                    setPage(1);
                  }}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    status === st.id
                      ? 'bg-ai text-on-ai shadow-jc-sm'
                      : 'text-sumi-muted hover:text-sumi'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {!isTopic && (
            <select
              className={`${selectFilterClass} max-w-56`}
              aria-label="Lọc theo chủ đề"
              value={topic}
              onChange={e => {
                setTopic(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả chủ đề</option>
              <option value="none">Chưa có chủ đề</option>
              {filterTopics
                .filter(t => !level || t.jlptLevel === level)
                .map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.jlptLevel}
                  </option>
                ))}
            </select>
          )}

          {kind === 'vocabularies' && (
            <select
              className={selectFilterClass}
              aria-label="Lọc từ loại"
              value={pos}
              onChange={e => {
                setPos(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả từ loại</option>
              {['Danh từ', 'Động từ', 'Tính từ', 'Phó từ', 'Trợ từ'].map(value => (
                <option key={value}>{value}</option>
              ))}
            </select>
          )}

          {hasFilters && (
            <Button variant="ghost" size="sm" icon="filter_alt_off" onClick={resetFilters}>
              Xóa bộ lọc
            </Button>
          )}
        </div>
      </section>

      {/* ==================== 5. BULK ACTION BAR ==================== */}
      {!isTopic && selected.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ai/20 bg-ai-soft px-4 py-2.5 text-xs font-semibold text-sumi">
          <div className="flex items-center gap-2">
            <Icon name="checklist" size={18} className="text-ai" />
            <span>
              Đã chọn <strong>{selected.length}</strong> mục
              {!canAssign
                ? ' · Chọn các mục cùng trình độ JLPT để gán chủ đề.'
                : ` · ${selectionLevel[0]}`}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon="drive_file_move"
              disabled={!canAssign || busy}
              onClick={() => {
                setAssignTopics([]);
                setEditor({ type: 'assign' });
              }}
            >
              Gán chủ đề
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="visibility_off"
              disabled={busy}
              onClick={() => {
                setModalError('');
                setEditor({ type: 'bulkStatus', active: false });
              }}
            >
              Ẩn đã chọn
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="visibility"
              disabled={busy}
              onClick={() => {
                setModalError('');
                setEditor({ type: 'bulkStatus', active: true });
              }}
            >
              Khôi phục
            </Button>
          </div>
        </div>
      )}

      {/* ==================== 6. DATA TABLE ==================== */}
      <section
        className="overflow-hidden rounded-2xl border border-line bg-paper-50 shadow-jc-sm"
        aria-label={`Danh sách ${names[kind].toLowerCase()}`}
        aria-busy={loading}
      >
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-16 text-sumi-muted">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-ai" />
            <span className="text-sm font-medium">Đang tải dữ liệu…</span>
          </div>
        ) : !rows.length ? (
          <div className="px-5 py-12">
            <EmptyState
              icon={tabIcons[kind]}
              title="Chưa có nội dung phù hợp"
              action={
                hasFilters ? (
                  <Button variant="secondary" size="sm" onClick={resetFilters}>
                    Xóa bộ lọc
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    icon="add"
                    onClick={() => {
                      setModalError('');
                      setEditor(
                        isTopic
                          ? { type: 'topic', detail: null }
                          : { type: 'content', detail: null, readOnly: false },
                      );
                    }}
                  >
                    Thêm {names[kind].toLowerCase()} đầu tiên
                  </Button>
                )
              }
            >
              {hasFilters
                ? 'Thử thay đổi từ khóa tìm kiếm hoặc chọn lại bộ lọc phía trên.'
                : 'Kho học liệu hiện chưa có dữ liệu ở mục này.'}
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="al-table w-full border-collapse text-left text-sm">
              <caption className="sr-only">Danh sách {names[kind].toLowerCase()}</caption>
              <thead>
                <tr className="border-b border-line bg-paper-100 text-[11px] font-bold uppercase tracking-wider text-sumi-muted">
                  {!isTopic && (
                    <th className="w-10 px-4 py-3.5">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả trên trang"
                        className="accent-ai"
                        checked={rows.length > 0 && selected.length === rows.length}
                        disabled={loading}
                        onChange={e =>
                          setSelected(e.target.checked ? rows.map(r => r.id) : [])
                        }
                      />
                    </th>
                  )}
                  <th scope="col" className="min-w-48 px-5 py-3.5">
                    {isTopic ? 'Chủ đề' : names[kind]}
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    JLPT
                  </th>
                  <th scope="col" className="min-w-52 px-4 py-3.5">
                    {isTopic ? 'Nội dung' : 'Nghĩa và chủ đề'}
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Trạng thái
                  </th>
                  <th scope="col" className="min-w-44 px-5 py-3.5 text-right">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(row => (
                  <tr key={row.id} className="transition-colors hover:bg-paper-100/70">
                    {!isTopic && (
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          aria-label={`Chọn ${(row as ContentRow).text}`}
                          className="accent-ai"
                          checked={selected.includes(row.id)}
                          onChange={e =>
                            setSelected(old =>
                              e.target.checked
                                ? [...old, row.id]
                                : old.filter(id => id !== row.id),
                            )
                          }
                        />
                      </td>
                    )}

                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        className="cursor-pointer text-left font-bold text-sumi transition hover:text-ai disabled:opacity-50"
                        disabled={busy}
                        onClick={() => open(row.id, 'view')}
                      >
                        {isTopic ? (
                          (row as TopicRow).name
                        ) : (
                          <span className="font-jp text-lg font-medium" lang="ja">
                            {(row as ContentRow).text}
                          </span>
                        )}
                      </button>
                      <p
                        className={`mt-0.5 text-xs ${
                          isTopic ? 'font-mono text-sumi-faint' : 'text-sumi-muted'
                        }`}
                      >
                        {isTopic
                          ? (row as TopicRow).code
                          : (row as ContentRow).reading ||
                            (row as ContentRow).partOfSpeech ||
                            '—'}
                      </p>
                    </td>

                    <td className="px-4 py-3.5">
                      <LevelBadge level={row.jlptLevel} />
                    </td>

                    <td className="max-w-sm px-4 py-3.5">
                      {isTopic ? (
                        <>
                          <p className="font-semibold text-sumi">
                            {(row as TopicRow).vocabularyCount} từ vựng ·{' '}
                            {(row as TopicRow).grammarCount} ngữ pháp
                          </p>
                          <p className="mt-0.5 truncate text-xs text-sumi-muted">
                            {(row as TopicRow).description || 'Chưa có mô tả'}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="line-clamp-2 text-sumi">
                            {(row as ContentRow).meaning}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            {(row as ContentRow).topics.slice(0, 2).map(t => (
                              <span
                                key={t.id}
                                className="rounded-md bg-paper-200 px-2 py-0.5 text-[11px] font-medium text-sumi-muted"
                              >
                                {t.name}
                              </span>
                            ))}
                            {(row as ContentRow).topics.length > 2 && (
                              <span className="text-xs font-medium text-sumi-faint">
                                +{(row as ContentRow).topics.length - 2}
                              </span>
                            )}
                            {!(row as ContentRow).topics.length && (
                              <span className="text-xs italic text-sumi-faint">
                                Chưa có chủ đề
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5">
                      <StatusBadge active={row.isActive} />
                    </td>

                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon="edit"
                          disabled={busy}
                          onClick={() => open(row.id, 'edit')}
                        >
                          Sửa
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={row.isActive ? 'visibility_off' : 'visibility'}
                          disabled={busy}
                          className={
                            row.isActive
                              ? '!text-sumi-muted hover:!bg-paper-200 hover:!text-sumi'
                              : '!text-success hover:!bg-success-soft'
                          }
                          onClick={() => {
                            setModalError('');
                            setEditor({
                              type: 'status',
                              id: row.id,
                              name: isTopic
                                ? (row as TopicRow).name
                                : (row as ContentRow).text,
                              active: row.isActive,
                            });
                          }}
                        >
                          {row.isActive ? 'Ẩn' : 'Khôi phục'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper-50 px-5 py-3 text-xs text-sumi-muted">
          <span>
            Tổng <strong>{total.toLocaleString('vi-VN')}</strong> {names[kind].toLowerCase()} ·
            Trang <strong>{page}</strong>/{maxPage}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon="chevron_left"
              disabled={page <= 1 || loading}
              onClick={() => setPage(p => p - 1)}
            >
              Trước
            </Button>
            <Button
              variant="secondary"
              size="sm"
              iconRight="chevron_right"
              disabled={page >= maxPage || loading}
              onClick={() => setPage(p => p + 1)}
            >
              Sau
            </Button>
          </div>
        </footer>
      </section>

      {/* ==================== 7. MODALS ==================== */}
      {importOpen && (
        <LearningImportModal
          onClose={() => setImportOpen(false)}
          onSaved={() => {
            setImportOpen(false);
            refresh();
          }}
        />
      )}

      {editor?.type === 'topic' && (
        <TopicEditor detail={editor.detail} onClose={close} onSaved={refresh} />
      )}

      {editor?.type === 'content' && (
        <ContentEditor
          kind={kind as ContentKind}
          detail={editor.detail}
          topics={topics}
          readOnly={editor.readOnly}
          onClose={close}
          onSaved={refresh}
        />
      )}

      {editor?.type === 'status' && (
        <LearningModal
          wide={false}
          title={editor.active ? 'Ẩn nội dung' : 'Khôi phục nội dung'}
          busy={busy}
          onClose={close}
          footer={
            <>
              <Button variant="secondary" size="sm" onClick={close} disabled={busy}>
                Hủy
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={busy}
                disabled={busy}
                onClick={mutate}
              >
                {busy ? 'Đang lưu…' : 'Xác nhận'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <ErrorBox message={modalError} />
            <p className="text-sm leading-relaxed text-sumi">
              {editor.active ? 'Ẩn' : 'Khôi phục'} <strong>{editor.name}</strong>?
            </p>
            <p className="text-xs leading-relaxed text-sumi-muted">
              {isTopic
                ? 'Trạng thái chỉ áp dụng cho chủ đề này. Các từ vựng và ngữ pháp vẫn được giữ trong kho.'
                : 'Nội dung bị ẩn sẽ không hiển thị cho học viên tại các học phần sử dụng kho. Dữ liệu và liên kết vẫn được giữ lại để khôi phục.'}
            </p>
          </div>
        </LearningModal>
      )}

      {editor?.type === 'assign' && (
        <LearningModal
          wide={false}
          title={`Gán chủ đề cho ${selected.length} mục · ${selectionLevel[0]}`}
          busy={busy}
          onClose={close}
          footer={
            <>
              <Button variant="secondary" size="sm" onClick={close} disabled={busy}>
                Hủy
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={busy}
                disabled={busy || !assignTopics.length}
                onClick={mutate}
              >
                {busy ? 'Đang lưu…' : 'Gán chủ đề'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <ErrorBox message={modalError} />
            <p className="text-xs text-sumi-muted">
              Thêm các chủ đề được chọn, giữ nguyên các liên kết hiện có.
            </p>
            <TopicChoices
              topics={topics.filter(t => t.jlptLevel === selectionLevel[0])}
              selected={assignTopics}
              onChange={setAssignTopics}
            />
          </div>
        </LearningModal>
      )}

      {editor?.type === 'bulkStatus' && (
        <LearningModal
          wide={false}
          title={editor.active ? 'Khôi phục nhiều nội dung' : 'Ẩn nhiều nội dung'}
          busy={busy}
          onClose={close}
          footer={
            <>
              <Button variant="secondary" size="sm" onClick={close} disabled={busy}>
                Hủy
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={busy}
                disabled={busy}
                onClick={mutate}
              >
                {busy ? 'Đang lưu…' : 'Xác nhận'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <ErrorBox message={modalError} />
            <p className="text-sm text-sumi">
              {editor.active ? 'Khôi phục' : 'Ẩn'} <strong>{selected.length}</strong>{' '}
              {names[kind].toLowerCase()} đã chọn? Dữ liệu và liên kết vẫn được giữ nguyên.
            </p>
          </div>
        </LearningModal>
      )}
    </div>
  );
}
