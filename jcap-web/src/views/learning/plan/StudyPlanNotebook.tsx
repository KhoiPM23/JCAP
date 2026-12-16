import { useState } from 'react';
import { usePhoneViewport } from '../../../hooks/usePhoneViewport';
import { Link } from 'react-router-dom';
import { Button, Icon, JpText, SegmentedControl } from '../../../components/jcap';
import { RECOMMENDATION_TEST_URL } from '../../../components/flashcards/paths';
import { LevelBadge, useLearningResource } from '../LearningShared';
import { shortTime } from './studyPlanPresentation';

type ContentType = 'vocabulary' | 'grammar';

interface NotebookPage {
  items: NotebookItem[];
  page: number;
  pages: number;
  total: number;
  reviewedWindowDays: number;
}

interface NotebookItem {
  id: number;
  kind: ContentType;
  text: string;
  reading: string | null;
  meaning: string;
  level: string;
  reason: string;
  learnerSentence: string | null;
  suggestedSentence: string | null;
  conversationResultId: number | null;
  reviewedAt: string | null;
  sources: string[];
  outstandingMistakes: number | null;
}

interface NotebookEvent {
  key: string;
  source: 'flashcard' | 'quiz' | 'conversation';
  outcome: 'correct' | 'incorrect';
  at: string;
  prompt: string | null;
  userAnswer: string | null;
  correctAnswer: string | null;
}

const sourceNames: Record<string, string> = { quiz: 'Quiz', flashcard: 'Flashcard', conversation: 'Hội thoại AI' };
const maxQuizItems = 10;
const quizCardKey = (item: NotebookItem) => `${item.kind === 'grammar' ? 'g' : 'v'}_${item.id}`;
const statuses = [{ value: 'pending', label: 'Cần ôn' }, { value: 'reviewed', label: 'Đã sửa gần đây' }];

export function StudyPlanNotebook() {
  const mobile = usePhoneViewport();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [status, setStatus] = useState('pending');
  const [kind, setKind] = useState('');
  const [source, setSource] = useState('');
  const [level, setLevel] = useState('');
  const filterCount = [kind, source, level].filter(Boolean).length;
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState('');
  const [selected, setSelected] = useState<NotebookItem[]>([]);
  const params = new URLSearchParams({ status, page: String(page) });
  if (kind) params.set('kind', kind);
  if (source) params.set('source', source);
  if (level) params.set('level', level);
  if (search.trim()) params.set('query', search.trim());
  const { data, error, loading, reload } = useLearningResource<NotebookPage>(`plan/notebook?${params}`, search ? 250 : 0);
  const reset = () => { setPage(1); setExpanded(''); };
  const selectedKeys = new Set(selected.map(quizCardKey));
  const quizQuery = new URLSearchParams({ from: 'plan-notebook' });
  selected.forEach(item => quizQuery.append('card', quizCardKey(item)));

  function toggleItem(item: NotebookItem) {
    setSelected(current => {
      const found = current.some(value => quizCardKey(value) === quizCardKey(item));
      return found ? current.filter(value => quizCardKey(value) !== quizCardKey(item))
        : current.length < maxQuizItems ? [...current, item] : current;
    });
  }

  function selectPage() {
    setSelected(current => {
      const keys = new Set(current.map(quizCardKey));
      const remaining = (data?.items ?? []).filter(item => !keys.has(quizCardKey(item)));
      return [...current, ...remaining].slice(0, maxQuizItems);
    });
  }

  return (
    <section className="sp-agenda sp-notebook lc-paper" aria-labelledby="sp-notebook-title">
      <header className="sp-section-header">
        <div><h2 id="sp-notebook-title">Sổ lỗi</h2>
          <p>Xem lại mục từng gặp khó, câu đã trả lời và quá trình sửa lỗi.</p></div>
        {data && <span className="sp-small-count">{data.total} mục</span>}
      </header>
      <div className="sp-notebook-filters">
        <SegmentedControl ariaLabel="Tình trạng ôn tập" options={statuses} value={status} onChange={value => {
          setStatus(value);
          setSelected([]);
          reset();
        }} />
        {mobile && (
          <Button variant="secondary" icon="filter_list" aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(value => !value)}>
            Lọc{filterCount > 0 && ` (${filterCount})`}
          </Button>
        )}
        {(!mobile || filtersOpen) && (
          <>
            <label className="sp-field">
              <span>Loại học liệu</span>
              <select value={kind} onChange={event => { setKind(event.target.value); reset(); }}>
                <option value="">Tất cả</option><option value="vocabulary">Từ vựng</option><option value="grammar">Ngữ pháp</option>
              </select>
            </label>
            <label className="sp-field">
              <span>Nguồn lỗi</span>
              <select value={source} onChange={event => { setSource(event.target.value); reset(); }}>
                <option value="">Tất cả</option>
                {Object.entries(sourceNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="sp-field">
              <span>Trình độ</span>
              <select value={level} onChange={event => { setLevel(event.target.value); reset(); }}>
                <option value="">Tất cả</option>
                {['N5', 'N4', 'N3', 'N2', 'N1'].map(value => <option key={value}>{value}</option>)}
              </select>
            </label>
          </>
        )}
        <label className="sp-field">
          <span>Tìm trong sổ lỗi</span>
          <input type="search" placeholder={mobile ? 'Tìm từ hoặc mẫu' : 'Từ, cách đọc hoặc nghĩa'} maxLength={120} value={search} onChange={event => {
            setSearch(event.target.value);
            reset();
          }} />
        </label>
      </div>
      {status === 'pending' && (!mobile || selected.length > 0 || !!data?.items.length) && (
        <div className="sp-quiz-selection" aria-label="Chọn nhóm ôn tập">
          <div>
            <strong>{selected.length}/{maxQuizItems} mục được chọn</strong>
            <small>Chọn từ vựng và ngữ pháp để luyện chung trong một bài quiz.</small>
          </div>
          <div className="sp-hero-actions">
            <Button size="sm" variant="ghost" disabled={!data?.items.length || selected.length >= maxQuizItems ||
              data.items.every(item => selectedKeys.has(quizCardKey(item)))} onClick={selectPage}>Chọn mục trên trang</Button>
            {selected.length > 0 && <>
              <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Bỏ chọn hết</Button>
              {!mobile && <Link className="jc-btn jc-btn--primary jc-btn--sm sp-action-link" to={`${RECOMMENDATION_TEST_URL}?${quizQuery}`}>
                <Icon name="quiz" size={18} /> Làm quiz đã chọn
              </Link>}
            </>}
          </div>
          {selected.length > 0 && <ul aria-label="Các mục đã chọn">
            {selected.map(item => <li key={quizCardKey(item)}>
              <button type="button" aria-label={`Bỏ ${item.text} khỏi quiz`} onClick={() => toggleItem(item)}>
                <JpText text={item.text} /><Icon name="close" size={16} />
              </button>
            </li>)}
          </ul>}
        </div>
      )}
      {status === 'reviewed' && data && <p className="sp-notebook-note">Các mục được ôn lại thành công trong {data.reviewedWindowDays} ngày gần đây.</p>}
      {loading && <p className="sp-loading" role="status">Đang tải sổ lỗi…</p>}
      {error && <div className="sp-error-panel" role="alert"><p>{error.message}</p>
        <Button size="sm" variant="ghost" onClick={reload}>Thử lại</Button></div>}
      {data?.items.length === 0 && <div className="sp-empty-inline">
        <Icon name="edit_note" size={24} /><p>{status === 'pending' ? 'Chưa có mục cần ôn khớp bộ lọc.' : 'Chưa có mục đã sửa khớp bộ lọc.'}</p>
      </div>}
      {!!data?.items.length && (
        <ul className="sp-notebook-list">
          {data.items.map(item => {
            const key = `${item.kind}-${item.id}`;
            const checked = selectedKeys.has(quizCardKey(item));
            return <NotebookRow item={item} key={key} open={expanded === key}
              onToggle={() => setExpanded(value => value === key ? '' : key)}
              checked={checked} selectionFull={!checked && selected.length >= maxQuizItems}
              onSelect={status === 'pending' ? () => toggleItem(item) : undefined} />;
          })}
        </ul>
      )}
      {mobile && selected.length > 0 && (
        <div className="sp-quiz-dock">
          <Link className="jc-btn jc-btn--primary" to={`${RECOMMENDATION_TEST_URL}?${quizQuery}`}>
            <Icon name="quiz" size={18} /> Làm quiz · {selected.length} mục
          </Link>
        </div>
      )}
      {data && data.pages > 1 && <nav className="sp-pagination" aria-label="Phân trang sổ lỗi">
        <Button variant="secondary" size="sm" disabled={data.page === 1} onClick={() => setPage(data.page - 1)}>Trang trước</Button>
        <span>Trang {data.page}/{data.pages}</span>
        <Button variant="secondary" size="sm" disabled={data.page === data.pages} onClick={() => setPage(data.page + 1)}>Trang sau</Button>
      </nav>}
    </section>
  );
}

function NotebookRow({ item, open, onToggle, checked, selectionFull, onSelect }: {
  item: NotebookItem; open: boolean; onToggle: () => void;
  checked: boolean; selectionFull: boolean; onSelect?: () => void;
}) {
  const query = new URLSearchParams({ focusKind: item.kind, focusId: String(item.id), from: 'plan-notebook' });
  const segment = item.kind === 'vocabulary' ? 'vocabularies' : 'grammars';
  return (
    <li className="sp-notebook-row">
      <div className="sp-notebook-item">
        <div>
          <div className="sp-task-meta"><span>{item.kind === 'vocabulary' ? 'Từ vựng' : 'Ngữ pháp'}</span>
            <LevelBadge level={item.level} /></div>
          <h3><JpText text={item.text} /></h3>
          {item.reading && <p lang="ja">{item.reading}</p>}
          <p>{item.meaning}</p>
          <small>{item.reason}{item.reviewedAt && <> · {shortTime(item.reviewedAt)}</>}</small>
          {(item.sources?.length > 0 || item.outstandingMistakes != null) && <div className="sp-task-meta sp-notebook-sources">
            {item.sources?.map(source => <span className="sp-status" key={source}>{sourceNames[source] ?? source}</span>)}
            {item.outstandingMistakes != null && <span>{item.outstandingMistakes} lượt cần ôn</span>}
          </div>}
        </div>
        <div className="sp-notebook-links">
          {onSelect && <label className="sp-pick-quiz-item">
            <input type="checkbox" checked={checked} disabled={selectionFull} onChange={onSelect} aria-label={`Chọn ${item.text} cho quiz`} />
            <span>Chọn</span>
          </label>}
          {!item.reviewedAt && <Link className="jc-btn jc-btn--primary jc-btn--sm sp-action-link"
            to={`${RECOMMENDATION_TEST_URL}?${query}`}>Kiểm tra mục này</Link>}
          <Link to={`/learning/${segment}/${item.id}?from=plan-notebook`} className="jc-btn jc-btn--ghost jc-btn--sm sp-action-link">
            Mở học liệu
          </Link>
          <Button variant="ghost" size="sm" aria-expanded={open} onClick={onToggle}>{open ? 'Ẩn lịch sử' : 'Xem lịch sử'}</Button>
        </div>
      </div>
      {open && <NotebookHistory item={item} />}
    </li>
  );
}

function NotebookHistory({ item }: { item: NotebookItem }) {
  const { data, error, loading, reload } = useLearningResource<NotebookEvent[]>(`plan/notebook/${item.kind}/${item.id}`);
  return (
    <div className="sp-notebook-history">
      {item.learnerSentence && item.suggestedSentence && (
        <div className="sp-correction">
          <div><strong>Câu đã nói</strong><p lang="ja">{item.learnerSentence}</p></div>
          <div><strong>Câu gợi ý</strong><p lang="ja">{item.suggestedSentence}</p></div>
          {item.conversationResultId && <Link to={`/roleplay/results/${item.conversationResultId}`}>Xem kết quả hội thoại</Link>}
        </div>
      )}
      {loading && <p role="status">Đang tải lịch sử…</p>}
      {error && <p role="alert">{error.message} <button className="sp-inline-link" type="button" onClick={reload}>Thử lại</button></p>}
      {data?.length === 0 && <p>Chưa có lượt Quiz, Flashcard hoặc hội thoại nào khớp mục này.</p>}
      {!!data?.length && (
        <ol>
          {data.map(event => (
            <li key={event.key}>
              <div className="sp-history-event">
                <strong>{event.source === 'quiz' ? 'Quiz' : event.source === 'flashcard' ? 'Flashcard' : 'Hội thoại AI'}</strong>
                <span className={`sp-status ${event.outcome === 'correct' ? 'completed' : 'overdue'}`}>
                  {event.outcome === 'correct' ? 'Ôn thành công' : 'Cần ôn lại'}
                </span>
                <time dateTime={event.at}>{shortTime(event.at)}</time>
              </div>
              {event.prompt && <p>{event.prompt}</p>}
              {event.userAnswer && <p>Bạn trả lời {event.userAnswer}</p>}
              {event.correctAnswer && <p>Đáp án {event.correctAnswer}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
