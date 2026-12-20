import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flashcardService } from '../services/flashcardService';
import { flashcardQuizService } from '../services/flashcardQuizService';
import { DEMO_GRAMMAR_SET, DEMO_VOCAB_SET, getDemoSetDetail } from '../views/self-study/demoFlashcardData';
import {
  DEFAULT_CONFIG,
  buildAttemptPayload,
  buildQuestions,
  configureRecommendedQuiz,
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

import { readDailyMode, type DailyMode } from '../components/flashcards/study/sessionLogic';

export interface TestSource {
  studyTaskId?: string;
  dailyMode?: DailyMode;
  isDemo: boolean;
  isBookmark: boolean;
  isRecommendation: boolean;
  focus?: { kind: 'vocabulary' | 'grammar'; id: number };
  selectedCards?: string[];
  topicId: number;
  contentType: FlashcardContentType;
}

export function readTestSource(topicId: string, contentType: string, query: URLSearchParams): TestSource {
  const isRecommendation = topicId === 'recommendations';
  const isBookmark = !isRecommendation && (query.get('source') === 'bookmark' || topicId === 'bookmarks');
  const isDemo = topicId === 'demo' || (topicId === '0' && !isBookmark);
  const kind = query.get('focusKind');
  const id = Number(query.get('focusId'));
  const focus: TestSource['focus'] = isRecommendation && (kind === 'vocabulary' || kind === 'grammar') && Number.isSafeInteger(id) && id > 0
    ? { kind, id } : undefined;
  return {
    studyTaskId: isRecommendation ? query.get('task') || undefined : undefined,
    dailyMode: isRecommendation ? readDailyMode(query) : undefined,
    isDemo,
    isBookmark,
    isRecommendation,
    focus,
    selectedCards: isRecommendation && query.has('card') ? query.getAll('card') : undefined,
    topicId: !isDemo && !isBookmark && !isRecommendation ? parseInt(topicId, 10) : 101,
    contentType: contentType.toLowerCase() === 'grammar' ? 'Grammar' : 'Vocabulary',
  };
}

const same = (a: FlashcardCardItem, b: FlashcardCardItem) => a.itemId === b.itemId && a.itemType === b.itemType;

function createSubmissionId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export type SaveState = { status: 'idle' } | { status: 'saving' } | { status: 'saved'; id: number } | { status: 'error'; message: string };

/** Bài kiểm tra: tải thẻ, thiết lập, làm bài, nộp, lưu kết quả. Chuyển từ màn kiểm tra cũ, bỏ hẹn giờ */
export function useFlashcardTest(source: TestSource, questionLimit = Infinity) {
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
  const submissionId = useRef<string | undefined>(undefined);
  const saving = useRef(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState('');
  /** Tăng mỗi lần sinh đề mới để giao diện quay về câu 1 */
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError('');
      const fallback = [...DEMO_VOCAB_SET.cards, ...DEMO_GRAMMAR_SET.cards];
      const accept = (name: string, jlpt: string, list: FlashcardCardItem[], count: number) => {
        setTitle(name);
        setLevel(jlpt);
        setCards(list);
        setPool(source.isRecommendation ? list : [...list, ...fallback]);
        setConfig(c => source.isRecommendation ? configureRecommendedQuiz(c, list, source.studyTaskId ? 20 : undefined) : { ...c, questionCount: count });
      };
      if (source.isRecommendation) {
        const result = await flashcardService.getRecommendedQuizCards(controller.signal, source.focus, source.selectedCards, source.dailyMode, source.studyTaskId);
        if (!alive) return;
        if (result.success && Array.isArray(result.data)) {
          const list = result.data;
          const levels = [...new Set(list.map(card => card.jlptLevel))];
          const name = source.selectedCards ? 'Quiz theo mục đã chọn' : source.focus ? 'Quiz ôn một mục' : 'Quiz đề xuất';
          accept(name, levels.length === 1 ? levels[0] : 'N5 - N3', list, list.length);
        } else setError(result.message || 'Không tải được thẻ cho bài quiz đề xuất.');
      } else if (source.isDemo) {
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
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey, source.studyTaskId]);

  useEffect(() => {
    if (phase !== 'testing') return;
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [phase, startedAt]);

  const eligible = useMemo(() => eligibleCards(cards, config.cardScope), [cards, config.cardScope]);
  const maxQuestions = Math.min(eligible.length, questionLimit);

  useEffect(() => {
    if (maxQuestions === 0) return;
    if (config.questionCount > maxQuestions) setConfig((c) => ({ ...c, questionCount: maxQuestions }));
    else if (config.questionCount === 0) setConfig((c) => ({ ...c, questionCount: Math.min(10, maxQuestions) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxQuestions]);

  const build = (list: FlashcardCardItem[]) => {
    if (source.isRecommendation) submissionId.current = createSubmissionId();
    setQuestions(buildQuestions(list, pool, { ...config, questionCount: Math.min(config.questionCount, questionLimit) }));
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

  const newQuiz = () => {
    if (!source.isRecommendation) {
      start();
      return;
    }
    setPhase('setup');
    setReloadKey(key => key + 1);
  };

  const retakeMissed = () => {
    if (source.isRecommendation && save.status !== 'saved') return;
    const missed = questions.filter(q => !answers[q.id]?.isCorrect).map(q => q.card);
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
    if (source.isDemo || list.length === 0 || saving.current) return;
    saving.current = true;
    setSave({ status: 'saving' });
    try {
      const res = await flashcardQuizService.submitAttempt(
        buildAttemptPayload(list, final, config, {
          isBookmark: source.isBookmark,
          isRecommendation: source.isRecommendation,
          clientSubmissionId: submissionId.current,
          studyTaskId: source.studyTaskId,
          topicId: source.topicId,
          setTitle: title,
        }, seconds),
      );
      setSave(res.success && res.data ? { status: 'saved', id: res.data.attemptId } : { status: 'error', message: res.message || 'Chưa lưu được kết quả.' });
    } finally {
      saving.current = false;
    }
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
      const answer = answers[q.id];
      if (answer?.isCorrect || q.card.isBookmarked || out.some((c) => same(c, q.card))) continue;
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
    title, level, cards, loading, error, isRecommendation: source.isRecommendation, reload: () => setReloadKey((k) => k + 1),
    config, setConfig, eligible, maxQuestions, phase, questions, answers, round, elapsed, revealed,
    reveal: (id: string) => setRevealed((r) => ({ ...r, [id]: true })),
    answered: questions.filter((q) => isAnswered(answers[q.id])).length,
    start, newQuiz, retakeMissed, toSetup: () => {
      if (source.isRecommendation && phase === 'result') newQuiz();
      else setPhase('setup');
    }, select, clear, type, confirm, skip, isJudged, submit,
    save, retrySave: () => void persist(questions, answers, elapsed),
    toggleSave, missedUnsaved, saveMissed, bulkBusy, bulkMessage,
  };
}

export type FlashcardTestState = ReturnType<typeof useFlashcardTest>;
