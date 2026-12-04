import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import type { FlashcardBookData } from '../../hooks/useFlashcardBook';
import type { FlashcardCardItem, FlashcardContentType, FlashcardSetSummary } from '../../types/flashcard';
import { getDemoSetDetail } from '../../views/self-study/demoFlashcardData';
import { Button, Toast } from '../jcap';
import {
  LEVELS,
  defaultTopicIndex,
  dueSummary,
  filterSets,
  needsQuotaDialog,
  searchTopics,
  todayTasks,
  topicKey,
  typeLabel,
  type Level,
  type TypeFilter,
} from './bookLogic';
import { BookPager } from './BookPager';
import { BookSearchResults } from './BookSearchResults';
import { edgeTabs } from './edgeTabs';
import { FlashcardBook, PageMessage, PageSkeleton } from './FlashcardBook';
import { HistoryTab } from './HistoryTab';
import { SavedTab } from './SavedTab';
import { todayLabel } from './format';
import { SAVED_EXTRA_URL, SAVED_STUDY_URL, bookUrl, cardsUrl, dueUrl, studyUrl, testUrl, type BookRoute } from './paths';
import { DueModeModal, QuotaModal, type QuotaTarget } from './QuotaModal';
import { SrsSandboxCard } from './SrsSandboxCard';
import { TodayPage } from './TodayPage';
import { systemSettingsService } from '../../services/systemSettingsService';
import { TopicCards } from './TopicCards';
import { TopicPage } from './TopicPage';
import { TopicToc } from './TopicToc';
import { isFirstOpenThisLogin, markOpenedThisLogin, rememberPlace } from './bookMemory';

const ref = (s: FlashcardSetSummary) => ({ topicId: s.topicId, contentType: s.contentType });

/** Hai bộ mẫu để học thử khi hệ thống chưa có bộ thẻ nào; không lưu kết quả */
const DemoSets: React.FC<{ go: (url: string) => void }> = ({ go }) => (
  <PageMessage big icon="menu_book" title="Sổ chưa có trang nào" text="Bộ thẻ được tạo từ các chủ đề trong Kho học liệu. Trong lúc chờ, bạn có thể học thử hai bộ mẫu, kết quả không được lưu.">
    {(['Vocabulary', 'Grammar'] as FlashcardContentType[]).map((type) => {
      const set = getDemoSetDetail(type).summary;
      const at = { topicId: 'demo' as const, contentType: type };
      return (
        <div key={type} className="fcb-demo">
          <b>{set.setTitle}</b>
          <div>
            <Button size="sm" variant="primary" icon="school" onClick={() => go(studyUrl(at, 'plain'))}>
              Học thử bộ mẫu
            </Button>
            <Button size="sm" icon="visibility" onClick={() => go(cardsUrl(at))}>
              Xem thẻ
            </Button>
            <Button size="sm" icon="quiz" onClick={() => go(testUrl(at))}>
              Kiểm tra thử
            </Button>
          </div>
        </div>
      );
    })}
  </PageMessage>
);

/** Cuốn sổ ở chế độ thư viện: trang trái là việc hôm nay, trang phải là chủ đề, mục lục, danh sách thẻ hoặc kết quả tìm */
export const LibraryBook: React.FC<{ route: Extract<BookRoute, { kind: 'book' | 'cards' | 'saved' | 'history' }>; data: FlashcardBookData }> = ({
  route,
  data,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const { sets, quota, status, loadDetail, details } = data;

  const [query, setQuery] = useState('');
  const { token } = useAuth();
  // Lần đầu mở sổ sau khi đăng nhập: trang phải là Mục lục để chọn chủ đề, không mở thẳng trang đầu.
  // Quay lại sổ từ mục khác mà lần trước đang mở Mục lục thì mở lại Mục lục (FlashcardBookView truyền qua state).
  const [toc, setToc] = useState(
    () =>
      route.kind === 'book' &&
      ((location.state as { toc?: unknown } | null)?.toc === true || (!params.get('chuDe') && isFirstOpenThisLogin(token))),
  );
  useEffect(() => {
    if (toc) markOpenedThisLogin(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [turn, setTurn] = useState<{ dir: 'n' | 'p'; n: number } | null>(null);
  const [quotaTarget, setQuotaTarget] = useState<QuotaTarget | null>(null);
  const [dueOpen, setDueOpen] = useState(false);
  const [error, setError] = useState('');
  const [srsSandboxEnabled, setSrsSandboxEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void systemSettingsService.getRuntimeSettings().then((res) => {
      if (!cancelled && res.success && res.data) {
        setSrsSandboxEnabled(Boolean(res.data.flashcardSrsTestEnabled));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- cấp, loại và chủ đề đang mở
  const routed = route.kind === 'cards' ? sets.find((s) => String(s.topicId) === route.topicId && s.contentType === route.contentType) : undefined;
  const rawType = params.get('loai');
  let type: TypeFilter = rawType === 'vocabulary' || rawType === 'grammar' ? rawType : 'all';
  const asked = params.get('cap') as Level | null;
  const named = sets.find((s) => topicKey(s) === params.get('chuDe'));
  const level: Level =
    (routed?.jlptLevel as Level) ??
    (asked && LEVELS.includes(asked) ? asked : ((named?.jlptLevel as Level) ?? LEVELS.find((l) => sets.some((s) => s.jlptLevel === l)) ?? 'N5'));
  const bookTab = route.kind === 'book' || route.kind === 'cards';
  if (routed && type !== 'all' && routed.contentType.toLowerCase() !== type) type = 'all';
  const list = useMemo(() => filterSets(sets, level, type), [sets, level, type]);
  const wanted = routed ? topicKey(routed) : params.get('chuDe');
  const found = list.findIndex((s) => topicKey(s) === wanted);
  const index = found >= 0 ? found : defaultTopicIndex(list);
  const current: FlashcardSetSummary | undefined = list[index];
  const demo = route.kind === 'cards' && route.topicId === 'demo' ? route : null;

  // Tải thẻ của chủ đề đang mở và nạp trước trang kế, trang trước
  const currentKey = demo ? `demo-${demo.contentType.toLowerCase()}` : current ? topicKey(current) : '';
  useEffect(() => {
    if (demo) {
      void loadDetail(currentKey, 'demo', demo.contentType);
      return;
    }
    if (!current) return;
    const around = [current, list[(index + 1) % list.length], list[(index - 1 + list.length) % list.length]];
    for (const s of around) if (s) void loadDetail(topicKey(s), String(s.topicId), s.contentType);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentKey, details[currentKey] === undefined]);

  // Nơi quay về sau khi ôn hoặc kiểm tra
  const here =
    route.kind === 'saved'
      ? '/flashcards/bookmarks'
      : route.kind === 'history'
        ? route.section === 'test'
          ? '/flashcards/test/history'
          : '/flashcards/history'
        : bookUrl({ level, type, topic: current ? ref(current) : undefined });
  const go = (url: string, replace = false) => navigate(url, { replace, state: { from: here } });

  // Nhớ trang đang xem để rời sang mục khác rồi quay lại vẫn đúng chỗ
  const place = route.kind === 'cards' ? (routed ? location.pathname + location.search : '') : route.kind === 'book' && !current ? '' : here;
  useEffect(() => {
    if (status === 'ok' && place && !demo) rememberPlace(token, { url: place, toc: route.kind === 'book' && toc });
  }, [status, place, demo, token, route.kind, toc]);

  const openIndex = (i: number, dir: 'n' | 'p', ofList = list, atType = type) => {
    const s = ofList[i];
    if (!s) return;
    setToc(false);
    setQuery('');
    setTurn((t) => ({ dir, n: t ? 1 - t.n : 0 }));
    navigate(bookUrl({ level: s.jlptLevel, type: atType, topic: ref(s) }), { replace: true });
  };
  const step = (delta: 1 | -1) => list.length > 1 && openIndex((index + delta + list.length) % list.length, delta > 0 ? 'n' : 'p');
  /** Mở một chủ đề bất kỳ (từ việc hôm nay hoặc ô tìm): bỏ lọc loại nếu nó đang che chủ đề đó */
  const openSet = (s: FlashcardSetSummary) => {
    const atType = type !== 'all' && s.contentType.toLowerCase() !== type ? 'all' : type;
    const next = filterSets(sets, s.jlptLevel, atType);
    openIndex(next.findIndex((x) => topicKey(x) === topicKey(s)), 'n', next, atType);
  };

  const canTurn = status === 'ok' && bookTab && !query.trim() && !toc && !demo && list.length > 1;
  useEffect(() => {
    if (!canTurn || quotaTarget || dueOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [role="radiogroup"], dialog')) return;
      e.preventDefault();
      step(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const quotaFor = (s: FlashcardSetSummary): QuotaTarget => ({
    setTitle: s.setTitle,
    newCards: s.newCards,
    learnedCards: s.learnedCards,
    studyUrl: studyUrl(ref(s), 'new'),
    extraUrl: studyUrl(ref(s), 'extra'),
  });
  const learnNew = (s: FlashcardSetSummary) => (needsQuotaDialog(quota, s.newCards) ? setQuotaTarget(quotaFor(s)) : go(studyUrl(ref(s), 'new')));

  /** Luyện thẻ đã lưu: không còn thẻ đến hạn mà thẻ mới vượt hạn mức thì hỏi trước */
  const practiceSaved = () => {
    const dueSaved = data.saved.filter((b) => b.srsState === 'Due').length;
    const newSaved = data.saved.filter((b) => b.srsState === 'New').length;
    if (dueSaved === 0 && newSaved > 0 && needsQuotaDialog(quota, newSaved)) {
      setQuotaTarget({
        setTitle: 'Kho thẻ cá nhân đã lưu',
        newCards: newSaved,
        learnedCards: data.saved.length - newSaved,
        studyUrl: SAVED_STUDY_URL,
        extraUrl: SAVED_EXTRA_URL,
      });
    } else go(SAVED_STUDY_URL);
  };

  const toggleSave = async (card: FlashcardCardItem) => {
    const res = await data.toggleCardSaved(currentKey, card.itemType, card.itemId);
    if (!res.ok) setError(res.message || 'Chưa lưu được thẻ. Thử lại sau.');
  };

  const due = dueSummary(quota, sets);
  const now = new Date();
  const tabs = edgeTabs(route.kind === 'saved' ? 'saved' : route.kind === 'history' ? 'history' : level, data.saved.length, (url) => {
    setQuery('');
    setToc(false);
    navigate(url);
  });

  // ---- trang phải
  let right: React.ReactNode;
  if (query.trim() && status === 'ok') {
    right = <BookSearchResults query={query} found={searchTopics(sets, query)} onOpen={openSet} onClear={() => setQuery('')} />;
  } else if (route.kind === 'saved') {
    right = <SavedTab data={data} onPractice={practiceSaved} onTest={go} onBrowse={() => navigate('/flashcards')} />;
  } else if (route.kind === 'history') {
    right = (
      <HistoryTab
        section={route.section}
        onSection={(s) => navigate(s === 'test' ? '/flashcards/test/history' : '/flashcards/history', { replace: true })}
        onOpen={go}
        onBrowse={() => navigate('/flashcards')}
      />
    );
  } else if (status === 'loading') right = <PageSkeleton label="Đang mở sổ…" />;
  else if (status === 'error') {
    right = (
      <PageMessage big icon="cloud_off" title="Chưa mở được sổ từ vựng" text="Kiểm tra kết nối mạng rồi thử lại. Tiến độ học của bạn vẫn được giữ.">
        <Button variant="primary" icon="refresh" onClick={() => void data.reload()}>
          Thử lại
        </Button>
      </PageMessage>
    );
  } else if (demo) {
    right = (
      <TopicCards
        key={currentKey}
        title={getDemoSetDetail(demo.contentType).summary.setTitle}
        detail={details[currentKey]}
        onBack={() => navigate('/flashcards', { replace: true })}
        onRetry={() => void loadDetail(currentKey, 'demo', demo.contentType, true)}
        onSave={toggleSave}
      />
    );
  } else if (sets.length === 0) right = <DemoSets go={go} />;
  else if (route.kind === 'cards' && !routed) {
    right = (
      <PageMessage big icon="search_off" title="Không tìm thấy bộ thẻ này">
        <Button variant="primary" icon="menu_book" onClick={() => navigate('/flashcards', { replace: true })}>
          Về sổ từ vựng
        </Button>
      </PageMessage>
    );
  } else if (!current) {
    right = (
      <PageMessage big icon="filter_alt_off" title={type === 'all' ? `Cấp ${level} chưa có bộ thẻ nào` : `Cấp ${level} chưa có bộ ${typeLabel(type).toLowerCase()}`}>
        {type !== 'all' && (
          <button type="button" className="more-b" onClick={() => navigate(bookUrl({ level }), { replace: true })}>
            Xem tất cả loại
          </button>
        )}
      </PageMessage>
    );
  } else if (toc) {
    right = (
      <TopicToc
        heading={`${level}${type === 'all' ? '' : ` (${typeLabel(type).toLowerCase()})`}`}
        list={list}
        current={index}
        onOpen={(i) => openIndex(i, 'n')}
      />
    );
  } else if (route.kind === 'cards') {
    right = (
      <TopicCards
        key={currentKey}
        title={current.topicTitle}
        detail={details[currentKey]}
        onBack={() => navigate(bookUrl({ level, type, topic: ref(current) }), { replace: true })}
        onRetry={() => void loadDetail(currentKey, String(current.topicId), current.contentType, true)}
        onSave={toggleSave}
      />
    );
  } else {
    right = (
      <TopicPage
        key={currentKey}
        set={current}
        position={index + 1}
        count={list.length}
        detail={details[currentKey]}
        turnClass={turn ? `turn-${turn.dir}${turn.n}` : ''}
        nextTitle={list[(index + 1) % list.length].topicTitle}
        onNext={() => step(1)}
        onRetry={() => void loadDetail(currentKey, String(current.topicId), current.contentType, true)}
        onCards={() => navigate(cardsUrl(ref(current)) + (type === 'all' ? '' : `?loai=${type}`), { replace: true })}
        onDue={() => go(studyUrl(ref(current), 'due'))}
        onNew={() => learnNew(current)}
        onFree={() => go(studyUrl(ref(current), 'extra'))}
        onTest={() => go(testUrl(ref(current)))}
      />
    );
  }

  const phoneToday = status === 'ok' && route.kind === 'book' && !toc && !query.trim();
  return (
    <FlashcardBook
      search={{ value: query, onChange: setQuery }}
      tabs={tabs}
      turnBack={canTurn ? { label: `Lật về trang trước: ${list[(index - 1 + list.length) % list.length].topicTitle}`, onClick: () => step(-1) } : undefined}
      left={
        status === 'loading' ? (
          <PageSkeleton label="" side="l" />
        ) : (
          <TodayPage
            date={todayLabel(now)}
            tasks={status === 'ok' ? todayTasks(sets, quota, data.tests, now) : []}
            quota={quota}
            due={due}
            phoneVisible={phoneToday}
            onOpenTopic={(key) => {
              const s = sets.find((x) => topicKey(x) === key);
              if (s) openSet(s);
            }}
            onBuy={() => setQuotaTarget(current ? quotaFor(current) : { setTitle: 'Thẻ mới hôm nay', newCards: 0, learnedCards: 0, studyUrl: '/flashcards' })}
            onDue={
              sets.length === 0
                ? undefined
                : () => {
                    if (due.state === 'due') setDueOpen(true);
                    else {
                      setQuery('');
                      setToc(true);
                      if (route.kind === 'cards') navigate(bookUrl({ level, type }), { replace: true });
                    }
                  }
            }
            footer={srsSandboxEnabled && status === 'ok' ? <SrsSandboxCard onMutated={data.refresh} /> : undefined}
          />
        )
      }
      right={right}
      strip={
        status === 'ok' && bookTab && !demo && !query.trim() && sets.length > 0 ? (
          <BookPager
            list={list}
            current={index}
            tocOpen={toc}
            type={type}
            onToc={() => {
              setToc((t) => !t);
              if (route.kind === 'cards') navigate(bookUrl({ level, type, topic: current ? ref(current) : undefined }), { replace: true });
            }}
            onType={(t) => navigate(bookUrl({ level, type: t }), { replace: true })}
            onSelect={(i) => openIndex(i, i > index ? 'n' : 'p')}
          />
        ) : undefined
      }
    >
      {quotaTarget && quota && (
        <QuotaModal
          target={quotaTarget}
          quota={quota}
          onQuota={data.setQuota}
          onGo={(url) => {
            setQuotaTarget(null);
            if (url !== '/flashcards') go(url);
          }}
          onClose={() => setQuotaTarget(null)}
        />
      )}
      {dueOpen && (
        <DueModeModal
          total={due.total}
          vocabulary={due.vocabulary}
          grammar={due.grammar}
          onPick={(kind) => {
            setDueOpen(false);
            go(dueUrl(kind));
          }}
          onClose={() => setDueOpen(false)}
        />
      )}
      {error && (
        <div className="fcb-toast">
          <Toast tone="danger" onClose={() => setError('')}>
            {error}
          </Toast>
        </div>
      )}
    </FlashcardBook>
  );
};
