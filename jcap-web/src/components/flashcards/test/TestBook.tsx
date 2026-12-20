import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { readTestSource, useFlashcardTest } from '../../../hooks/useFlashcardTest';
import { useLeaveGuard } from '../../../hooks/useLeaveGuard';
import { usePhoneViewport } from '../../../hooks/usePhoneViewport';
import { Button, Modal } from '../../jcap';
import { typeLabel } from '../bookLogic';
import { edgeTabs } from '../edgeTabs';
import { FlashcardBook, PageMessage, PageSkeleton } from '../FlashcardBook';
import { RECOMMENDATION_STUDY_URL, SAVED_STUDY_URL, bookUrl } from '../paths';
import { speakJa } from '../speech';
import { AnswerSheet, TestQuestion } from './TestDoing';
import { PER_PAGE, TestReview, TestScore, type ReviewFilter } from './TestResult';
import { TestSetup, TestSummary } from './TestSetup';
import { outcomeOf } from './quizLogic';

type Ask = { kind: 'submit' | 'tune' } | { kind: 'leave'; dest: string };

/** Kiểm tra trong cuốn sổ: Thiết lập, Làm bài, Kết quả */
export const TestBook: React.FC<{ topicId: string; contentType: string; savedCount: number }> = ({ topicId, contentType, savedCount }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [query] = useSearchParams();
  const phone = usePhoneViewport();
  const [source] = useState(() => readTestSource(topicId, contentType, query));
  const fromPlan = query.get('from') === 'plan' || query.get('from') === 'plan-notebook';
  const test = useFlashcardTest(source, fromPlan ? 20 : undefined);
  const [current, setCurrent] = useState(0);
  const [turn, setTurn] = useState('');
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [page, setPage] = useState(1);
  const [ask, setAsk] = useState<Ask | null>(null);

  const set = { topicId: source.isDemo ? ('demo' as const) : source.topicId, contentType: source.contentType };
  const fromState = (location.state as { from?: string } | null)?.from;
  const planReturn = query.get('from') === 'plan-notebook' ? '/learning/plan?tab=notebook' : '/learning/plan';
  const back = fromState ?? (fromPlan ? planReturn : source.isRecommendation
    ? '/learning/recommendations'
    : source.isBookmark ? '/flashcards/bookmarks' : source.isDemo ? '/flashcards' : bookUrl({ topic: set }));
  const backLabel = fromPlan ? 'Về kế hoạch học' : source.isRecommendation ? 'Về trang đề xuất' : 'Về sổ từ vựng';
  const typeText = source.isRecommendation ? 'Thẻ đề xuất' : source.isBookmark ? 'Kho cá nhân' : typeLabel(source.contentType);
  const doing = test.phase === 'testing' && test.questions.length > 0;
  const total = test.questions.length;
  const index = Math.min(current, Math.max(0, total - 1));

  // Đề mới: quay về câu 1 và trang chấm đầu
  useEffect(() => {
    setCurrent(0);
    setTurn('');
    setFilter('all');
    setPage(1);
  }, [test.round]);

  const goTo = (i: number) => {
    if (i < 0 || i >= total || i === index) return;
    setTurn((t) => `turn-${i > index ? 'n' : 'p'}${t.endsWith('0') ? 1 : 0}`);
    setCurrent(i);
  };
  const next = () => (index < total - 1 ? goTo(index + 1) : setAsk({ kind: 'submit' }));
  /** Đang làm bài mà rời đi thì hỏi: câu trả lời không được lưu */
  const leave = (dest: string) => (doing ? setAsk({ kind: 'leave', dest }) : navigate(dest));
  // Đang làm bài thì rời qua thanh bên, thanh dưới hay đóng tab cũng phải hỏi (bài chỉ lưu khi nộp)
  useLeaveGuard(doing, leave);

  const reviewPages = Math.max(1, Math.ceil(test.questions.filter((q) => filter === 'all' || outcomeOf(test.answers[q.id]) === filter).length / PER_PAGE));

  useEffect(() => {
    if (ask || phone || test.phase === 'setup') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [role="radiogroup"]')) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        if (doing) goTo(index + delta);
        else setPage((p) => Math.max(1, Math.min(reviewPages, p + delta)));
        return;
      }
      if (!doing) return;
      const q = test.questions[index];
      const key = e.key.toLowerCase();
      if (key === 'r') {
        if (q.direction === 'ja_to_vi') speakJa(q.card.frontText);
      } else if (q.type === 'true_false') {
        if (key === 't' || key === '1') test.select(q, 'TRUE');
        else if (key === 'f' || key === '2') test.select(q, 'FALSE');
      } else {
        const options = q.type === 'multiple_choice' ? q.options : q.type === 'matching' ? q.matchingOptions : undefined;
        const n = parseInt(e.key, 10);
        if (options && n >= 1 && n <= options.length) test.select(q, options[n - 1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const blank = total - test.answered;
  const dialog = ask && {
    submit: {
      title: blank > 0 ? `Còn ${blank} câu chưa trả lời` : 'Nộp bài?',
      text: blank > 0 ? 'Bạn có thể làm tiếp. Nếu nộp ngay, câu trống tính là bỏ qua.' : 'Sau khi nộp, bạn không sửa được câu trả lời.',
      no: 'Làm tiếp',
      yes: blank > 0 ? 'Vẫn nộp bài' : 'Nộp bài',
      danger: false,
    },
    tune: { title: 'Về lại thiết lập?', text: 'Bài đang làm sẽ bị huỷ và câu trả lời không được lưu.', no: 'Ở lại', yes: 'Về thiết lập', danger: true },
    leave: { title: 'Thoát bài kiểm tra?', text: 'Câu trả lời trong bài này sẽ không được lưu.', no: 'Ở lại', yes: 'Thoát bài', danger: true },
  }[ask.kind];

  const step = test.phase === 'setup' ? 0 : test.phase === 'testing' ? 1 : 2;
  let left: React.ReactNode;
  let right: React.ReactNode;
  if (test.loading) {
    left = <PageSkeleton label="" side="l" />;
    right = <PageSkeleton label="Đang chuẩn bị đề…" />;
  } else if (test.error || test.cards.length === 0) {
    left = <div className="pg-l tl" />;
    right = test.error ? (
      <PageMessage big icon="cloud_off" title="Chưa chuẩn bị được đề" text={test.error}>
        <Button variant="primary" icon="refresh" onClick={test.reload}>
          Thử lại
        </Button>
      </PageMessage>
    ) : (
      <PageMessage big icon="inbox" title="Chưa có thẻ nào để kiểm tra" text={source.focus || source.selectedCards ? 'Các mục đã được ôn hoặc không còn trong sổ tra lỗi.' : source.isRecommendation ? 'Các mục cần ôn sẽ xuất hiện sau khi bạn luyện tập.' : source.isBookmark ? 'Lưu vài thẻ rồi quay lại làm bài.' : 'Bộ này chưa có thẻ.'}>
        <Button variant="primary" icon="menu_book" onClick={() => navigate(back)}>
          {backLabel}
        </Button>
      </PageMessage>
    );
  } else if (test.phase === 'setup') {
    left = <TestSummary test={test} typeText={typeText} />;
    right = <TestSetup test={test} onHistory={() => navigate('/flashcards/test/history')} />;
  } else if (doing) {
    left = <AnswerSheet test={test} current={index} onGo={goTo} onSubmit={() => setAsk({ kind: 'submit' })} onTune={() => setAsk({ kind: 'tune' })} />;
    right = <TestQuestion key={test.questions[index].id} test={test} current={index} turnClass={turn} phone={phone} onNext={next} />;
  } else {
    left = (
      <TestScore
        test={test}
        typeText={typeText}
        demo={source.isDemo}
        onStudy={() => navigate(source.isRecommendation ? RECOMMENDATION_STUDY_URL : source.isBookmark
          ? SAVED_STUDY_URL
          : `/flashcards/study/${set.topicId}/${source.contentType.toLowerCase()}`, { state: { from: back } })}
        onHistory={() => navigate('/flashcards/test/history')}
      />
    );
    right = (
      <TestReview
        test={test}
        filter={filter}
        page={page}
        onFilter={(f) => {
          setFilter(f);
          setPage(1);
        }}
        onPage={setPage}
      />
    );
  }

  return (
    <FlashcardBook
      tabs={edgeTabs('test', savedCount, leave)}
      left={left}
      right={right}
      turnBack={doing && index > 0 ? { label: `Về câu ${index}`, onClick: () => goTo(index - 1) } : undefined}
      strip={
        <div className="strip kt">
          <Button size="sm" icon="arrow_back" aria-label={doing ? 'Thoát bài' : backLabel} onClick={() => leave(back)}>
            {phone ? undefined : doing ? 'Thoát bài' : backLabel}
          </Button>
          <ol className="ksteps" aria-label="Các bước kiểm tra">
            {['Thiết lập', 'Làm bài', 'Kết quả'].map((label, i) => (
              <li key={label} className={i === step ? 'on' : i < step ? 'done' : undefined} aria-current={i === step ? 'step' : undefined}>
                <span className="sn tnum">{i + 1}</span>
                <span>{label}</span>
              </li>
            ))}
          </ol>
          <p className="kh">{doing ? '← → đổi câu, 1–4 chọn, T / F đúng sai, R nghe lại' : test.phase === 'result' ? '← → lật trang chấm' : ''}</p>
        </div>
      }
    >
      {ask && dialog && (
        <Modal
          title={dialog.title}
          onClose={() => setAsk(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAsk(null)}>
                {dialog.no}
              </Button>
              <Button
                variant={dialog.danger ? 'danger' : 'primary'}
                onClick={() => {
                  const chosen = ask;
                  setAsk(null);
                  if (chosen.kind === 'submit') test.submit();
                  else if (chosen.kind === 'tune') test.toSetup();
                  else if (chosen.kind === 'leave') navigate(chosen.dest);
                }}
              >
                {dialog.yes}
              </Button>
            </>
          }
        >
          <p className="dlg-s">{dialog.text}</p>
        </Modal>
      )}
    </FlashcardBook>
  );
};
