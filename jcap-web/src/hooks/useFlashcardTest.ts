import { useCallback, useEffect, useMemo, useState } from 'react';
import { flashcardService } from '../services/flashcardService';
import { flashcardQuizService } from '../services/flashcardQuizService';
import { DEMO_GRAMMAR_SET, DEMO_VOCAB_SET, getDemoSetDetail } from '../views/self-study/demoFlashcardData';
import {
  DEFAULT_CONFIG,
  buildAttemptPayload,
  buildQuestions,
  eligibleCards,
  evaluateAnswer,
  finalizeAnswers,
  isAnswered,
  type AnswerRecord,
  type Answers,
  type QuizConfig,
  type QuizQuestion,
} from '../components/flashcards/test/quizLogic';
import type { FlashcardCardItem, FlashcardContentType } from '../types/flashcard';

export interface TestSource {
  isDemo: boolean;
  isBookmark: boolean;
  topicId: number;
  contentType: FlashcardContentType;
}

export function readTestSource(topicId: string, contentType: string, query: URLSearchParams): TestSource {
  const isBookmark = query.get('source') === 'bookmark' || topicId === 'bookmarks';
  const isDemo = topicId === 'demo' || (topicId === '0' && !isBookmark);
  return {
    isDemo,
    isBookmark,
    topicId: !isDemo && !isBookmark ? parseInt(topicId, 10) : 101,
    contentType: contentType.toLowerCase() === 'grammar' ? 'Grammar' : 'Vocabulary',
  };
}

const same = (a: FlashcardCardItem, b: FlashcardCardItem) => a.itemId === b.itemId && a.itemType === b.itemType;

export type SaveState = { status: 'idle' } | { status: 'saving' } | { status: 'saved'; id: number } | { status: 'error'; message: string };

/** Bài kiểm tra: tải thẻ, thiết lập, làm bài, nộp, lưu kết quả. Chuyển từ màn kiểm tra cũ, bỏ hẹn giờ */
export function useFlashcardTest(source: TestSource) {
  const [title, setTitle] = useState('');
  const [level, setLevel] = useState('N5');
  const [cards, setCards] = useState<FlashcardCardItem[]>([]);
  const [pool, setPool] = useState<FlashcardCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [config, setConfig] = useState<QuizConfig>(DEFAULT_CONFIG);
  const [phase, setPhase] = useState<'setup' | 'testing' | 'result'>('setup');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Answers>({});
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [save, setSave] = useState<SaveState>({ status: 'idle' });
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState('');
  /** Tăng mỗi lần sinh đề mới để giao diện quay về câu 1 */
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setLoading(true);
      setError('');
      const fallback = [...DEMO_VOCAB_SET.cards, ...DEMO_GRAMMAR_SET.cards];
      const accept = (name: string, jlpt: string, list: FlashcardCardItem[], count: number) => {
        setTitle(name);
        setLevel(jlpt);
        setCards(list);
        setPool([...list, ...fallback]);
        setConfig((c) => ({ ...c, questionCount: count }));
      };
      if (source.isDemo) {
        const demo = getDemoSetDetail(source.contentType);
        accept(demo.summary.topicTitle, demo.summary.jlptLevel, demo.cards, demo.cards.length);
      } else if (source.isBookmark) {
        const res = await flashcardService.getBookmarks('All', 'All', '');
        if (!alive) return;
        if (res.success && res.data && Array.isArray(res.data.items)) {
          const list: FlashcardCardItem[] = res.data.items.map((b) => ({
            itemId: b.itemId,
            itemType: b.itemType,
            frontText: b.frontText,
            readingOrFormation: b.readingOrFormation,
            meaning: b.meaning,
            partOfSpeech: b.partOfSpeech,
            explanation: b.explanation,
            exampleSentence: b.exampleSentence,
            audioUrl: b.audioUrl,
            jlptLevel: b.jlptLevel || 'N5',
            isBookmarked: true,
            srsState: b.srsState,
            repetitions: 1,
            intervalDays: b.intervalDays,
            easeFactor: 2.5,
            nextReviewAt: b.nextReviewAt,
            intervalPreview: { againDays: 1, goodDays: 1, easyDays: 3 },
          }));
          // Tên này được lưu cùng kết quả trong lịch sử
          accept('Kho thẻ đã lưu (Bookmarks)', 'N5 - N3', list, Math.min(20, Math.max(1, list.length)));
        } else setError(res.message || 'Không tải được danh sách thẻ đã lưu.');
      } else {
        const res = await flashcardService.getSetDetail(source.topicId, source.contentType);
        if (!alive) return;
        if (res.success && res.data) accept(res.data.summary.topicTitle, res.data.summary.jlptLevel, res.data.cards, Math.min(20, Math.max(1, res.data.cards.length)));
        else setError(res.message || 'Không tải được thẻ để tạo đề.');
      }
      setLoading(false);
    };
    void load();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  useEffect(() => {
    if (phase !== 'testing') return;
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [phase, startedAt]);

  const eligible = useMemo(() => eligibleCards(cards, config.cardScope), [cards, config.cardScope]);

  useEffect(() => {
    if (eligible.length === 0) return;
    if (config.questionCount > eligible.length) setConfig((c) => ({ ...c, questionCount: eligible.length }));
    else if (config.questionCount === 0) setConfig((c) => ({ ...c, questionCount: Math.min(10, eligible.length) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligible.length]);

  const build = (list: FlashcardCardItem[]) => {
    setQuestions(buildQuestions(list, pool, config));
    setAnswers({});
    setStartedAt(Date.now());
    setElapsed(0);
    setRevealed({});
    setBulkMessage('');
    setSave({ status: 'idle' });
    setRound((n) => n + 1);
    setPhase('testing');
  };

  const start = () => eligible.length > 0 && build(eligible);

  const retakeMissed = () => {
    const missed = questions.filter((q) => !answers[q.id]?.isCorrect).map((q) => q.card);
    if (missed.length === 0) return;
    setConfig((c) => ({ ...c, questionCount: missed.length }));
    build(missed);
  };

  /** Chấm ngay thì câu đã chấm bị khoá, không đổi đáp án */
  const isJudged = useCallback((q: QuizQuestion) => config.instantFeedback && !!answers[q.id]?.isSubmitted, [config.instantFeedback, answers]);

  const put = (q: QuizQuestion, rec: Omit<AnswerRecord, 'questionId'>) => setAnswers((a) => ({ ...a, [q.id]: { questionId: q.id, ...rec } }));

  const select = (q: QuizQuestion, value: string) => {
    if (isJudged(q)) return;
    put(q, { userAnswer: value, isSubmitted: true, isCorrect: evaluateAnswer(q, value), isSkipped: false });
  };
  const clear = (q: QuizQuestion) => {
    if (isJudged(q)) return;
    setAnswers((a) => {
      const next = { ...a };
      delete next[q.id];
      return next;
    });
  };
  const type = (q: QuizQuestion, value: string) => {
    if (isJudged(q)) return;
    put(q, { userAnswer: value, isSubmitted: false, isCorrect: evaluateAnswer(q, value), isSkipped: false });
  };
  const confirm = (q: QuizQuestion) => {
    const value = answers[q.id]?.userAnswer || '';
    if (isJudged(q) || !value.trim()) return;
    put(q, { userAnswer: value, isSubmitted: true, isCorrect: evaluateAnswer(q, value), isSkipped: false });
  };
  const skip = (q: QuizQuestion) => {
    if (isJudged(q)) return;
    put(q, { userAnswer: '', isSubmitted: true, isCorrect: false, isSkipped: true });
  };

  const persist = async (list: QuizQuestion[], final: Answers, seconds: number) => {
    if (source.isDemo || list.length === 0) return;
    setSave({ status: 'saving' });
    const res = await flashcardQuizService.submitAttempt(
      buildAttemptPayload(list, final, config, { isBookmark: source.isBookmark, topicId: source.topicId, setTitle: title }, seconds),
    );
    setSave(res.success && res.data ? { status: 'saved', id: res.data.attemptId } : { status: 'error', message: res.message || 'Chưa lưu được kết quả.' });
  };

  const submit = () => {
    if (phase !== 'testing') return;
    const final = finalizeAnswers(questions, answers);
    const seconds = Math.max(1, Math.floor((Date.now() - startedAt) / 1000));
    setAnswers(final);
    setElapsed(seconds);
    setPhase('result');
    void persist(questions, final, seconds);
  };

  const markSaved = (list: FlashcardCardItem[], value: boolean) => {
    const hit = (c: FlashcardCardItem) => list.some((x) => same(x, c));
    setCards((all) => all.map((c) => (hit(c) ? { ...c, isBookmarked: value } : c)));
    setQuestions((all) => all.map((q) => (hit(q.card) ? { ...q, card: { ...q.card, isBookmarked: value } } : q)));
  };

  const toggleSave = async (card: FlashcardCardItem) => {
    const next = !card.isBookmarked;
    markSaved([card], next);
    if (source.isDemo) return;
    const res = await flashcardService.toggleBookmark(card.itemType, card.itemId);
    if (!res.success) {
      markSaved([card], !next);
      setBulkMessage(res.message || 'Chưa lưu được thẻ.');
    }
  };

  /** Thẻ của các câu sai hoặc bỏ qua mà chưa lưu, không trùng */
  const missedUnsaved = useMemo(() => {
    const out: FlashcardCardItem[] = [];
    for (const q of questions) {
      if (answers[q.id]?.isCorrect || q.card.isBookmarked || out.some((c) => same(c, q.card))) continue;
      out.push(q.card);
    }
    return out;
  }, [questions, answers]);

  const saveMissed = async () => {
    if (bulkBusy || missedUnsaved.length === 0) return;
    const list = missedUnsaved;
    setBulkBusy(true);
    setBulkMessage('');
    if (!source.isDemo) await Promise.all(list.map((c) => flashcardService.toggleBookmark(c.itemType, c.itemId)));
    markSaved(list, true);
    setBulkBusy(false);
    setBulkMessage(`Đã lưu ${list.length} thẻ làm sai vào kho Đã lưu.`);
  };

  return {
    title, level, cards, loading, error, reload: () => setReloadKey((k) => k + 1),
    config, setConfig, eligible, phase, questions, answers, round, elapsed, revealed,
    reveal: (id: string) => setRevealed((r) => ({ ...r, [id]: true })),
    answered: questions.filter((q) => isAnswered(answers[q.id])).length,
    start, retakeMissed, toSetup: () => setPhase('setup'), select, clear, type, confirm, skip, isJudged, submit,
    save, retrySave: () => void persist(questions, answers, elapsed),
    toggleSave, missedUnsaved, saveMissed, bulkBusy, bulkMessage,
  };
}

export type FlashcardTestState = ReturnType<typeof useFlashcardTest>;
