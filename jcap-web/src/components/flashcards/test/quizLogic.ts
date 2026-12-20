/**
 * Sinh đề, chấm và so khớp đáp án của bài kiểm tra Flashcard.
 * Chuyển nguyên từ màn kiểm tra cũ (không đổi cách sinh đề, đáp án nhiễu và chấm), chỉ bỏ hẹn giờ.
 */
import type { FlashcardCardItem, FlashcardContentType } from '../../../types/flashcard';
import type { SubmitFlashcardQuizAttemptRequest } from '../../../types/flashcardQuiz';

export type QuizQuestionType = 'true_false' | 'multiple_choice' | 'matching' | 'written';
export type AnswerDirection = 'ja_to_vi' | 'vi_to_ja' | 'mixed';
export type CardScope = 'all' | 'learned' | 'due' | 'bookmarked';

export interface QuizConfig {
  questionCount: number;
  includeTrueFalse: boolean;
  includeMultipleChoice: boolean;
  includeMatching: boolean;
  includeWritten: boolean;
  direction: AnswerDirection;
  cardScope: CardScope;
  instantFeedback: boolean;
  listeningMode: boolean;
}

export const DEFAULT_CONFIG: QuizConfig = {
  questionCount: 10,
  includeTrueFalse: true,
  includeMultipleChoice: true,
  includeMatching: true,
  includeWritten: false,
  direction: 'ja_to_vi',
  cardScope: 'all',
  instantFeedback: false,
  listeningMode: false,
};

export interface QuizQuestion {
  id: string;
  index: number;
  type: QuizQuestionType;
  direction: 'ja_to_vi' | 'vi_to_ja';
  card: FlashcardCardItem;
  promptText: string;
  promptSub?: string | null;
  correctAnswer: string;
  acceptableAnswers: string[];
  /** Đúng/Sai: nghĩa (hoặc chữ) được ghép với đề */
  displayedPairing?: string;
  /** Trắc nghiệm */
  options?: string[];
  /** Ghép thẻ: ngân hàng đáp án dùng chung */
  matchingOptions?: string[];
}

export interface AnswerRecord {
  questionId: string;
  userAnswer: string;
  isSubmitted: boolean;
  isCorrect: boolean;
  isSkipped?: boolean;
}

export type Answers = Record<string, AnswerRecord>;

export const normalizeAnswer = (raw: string | null | undefined): string =>
  raw
    ? raw
        .toLowerCase()
        .replace(/[〜～・、。！？!?,.\s\(\)（）\-\+\/「」『』]/g, '')
        .trim()
    : '';

export const stripTilde = (raw: string | null | undefined): string => (raw ? raw.replace(/^[〜～]+|[〜～]+$/g, '').trim() : '');

export function shuffle<T>(arr: T[], random: () => number = Math.random): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function enabledTypes(config: QuizConfig): QuizQuestionType[] {
  const types: QuizQuestionType[] = [];
  if (config.includeTrueFalse) types.push('true_false');
  if (config.includeMultipleChoice) types.push('multiple_choice');
  if (config.includeMatching) types.push('matching');
  if (config.includeWritten) types.push('written');
  return types;
}

/** Smaller recommendation decks still use the same quiz with viable question types. */
export function recommendationQuestionTypes(cards: FlashcardCardItem[]): QuizQuestionType[] {
  const distinctPrompt = new Set(cards.map(card => card.frontText)).size;
  const distinctMeaning = new Set(cards.map(card => card.meaning)).size;
  const options = Math.min(distinctPrompt, distinctMeaning);
  if (options < 2) return ['written'];
  return options < 4 ? ['true_false', 'written'] : ['true_false', 'multiple_choice', 'matching', 'written'];
}

export const RECOMMENDED_QUIZ_LIMIT = 15;

export function configureRecommendedQuiz(config: QuizConfig, cards: FlashcardCardItem[], limit = RECOMMENDED_QUIZ_LIMIT): QuizConfig {
  const available = recommendationQuestionTypes(cards);
  const configured = {
    ...config,
    questionCount: Math.min(limit, cards.length),
    includeTrueFalse: config.includeTrueFalse && available.includes('true_false'),
    includeMultipleChoice: config.includeMultipleChoice && available.includes('multiple_choice'),
    includeMatching: config.includeMatching && available.includes('matching'),
  };
  if (enabledTypes(configured).length === 0) configured.includeWritten = true;
  return configured;
}

/** Số câu mỗi dạng của đề sẽ sinh (chia đều lần lượt) */
export function typeCounts(count: number, config: QuizConfig): Partial<Record<QuizQuestionType, number>> {
  const types = enabledTypes(config);
  const out: Partial<Record<QuizQuestionType, number>> = {};
  for (let i = 0; types.length > 0 && i < count; i++) {
    const t = types[i % types.length];
    out[t] = (out[t] ?? 0) + 1;
  }
  return out;
}

export function eligibleCards(cards: FlashcardCardItem[], scope: CardScope): FlashcardCardItem[] {
  if (scope === 'learned') return cards.filter((c) => c.srsState === 'Learning' || c.srsState === 'Due');
  if (scope === 'due') return cards.filter((c) => c.srsState === 'Due');
  if (scope === 'bookmarked') return cards.filter((c) => c.isBookmarked);
  return cards;
}

const TYPE_ORDER: Record<QuizQuestionType, number> = { true_false: 1, multiple_choice: 2, matching: 3, written: 4 };

export function buildQuestions(
  sourceCards: FlashcardCardItem[],
  distractorPool: FlashcardCardItem[],
  config: QuizConfig,
  random: () => number = Math.random,
): QuizQuestion[] {
  const types = enabledTypes(config);
  if (types.length === 0) types.push('multiple_choice');

  const picked = shuffle(sourceCards, random).slice(0, Math.max(1, Math.min(config.questionCount, sourceCards.length)));
  // Gom theo dạng: Đúng/Sai, Trắc nghiệm, Ghép thẻ, Tự gõ
  const assigned = picked.map((_, i) => types[i % types.length]).sort((a, b) => TYPE_ORDER[a] - TYPE_ORDER[b]);
  const matchingCards = picked.filter((_, i) => assigned[i] === 'matching');

  return picked.map((card, idx) => {
    const type = assigned[idx];
    // Ghép thẻ giữ một chiều để ngân hàng đáp án thống nhất
    const direction: 'ja_to_vi' | 'vi_to_ja' =
      type === 'matching'
        ? config.direction === 'vi_to_ja'
          ? 'vi_to_ja'
          : 'ja_to_vi'
        : config.direction === 'mixed'
          ? random() < 0.5
            ? 'ja_to_vi'
            : 'vi_to_ja'
          : config.direction;
    const answerOf = (c: FlashcardCardItem) => (direction === 'ja_to_vi' ? c.meaning : c.frontText);
    const correctAnswer = answerOf(card);

    const acceptableAnswers: string[] = [correctAnswer];
    if (direction === 'vi_to_ja') {
      acceptableAnswers.push(stripTilde(card.frontText));
      if (card.readingOrFormation) acceptableAnswers.push(card.readingOrFormation);
    } else {
      // Chấp nhận từng phần của nghĩa tách bởi "/" hoặc ";"
      card.meaning.split(/[\/;]/).forEach((part) => {
        if (part.trim().length > 1) acceptableAnswers.push(part.trim());
      });
    }

    // Đáp án nhiễu ưu tiên thẻ cùng loại
    const differs = (d: FlashcardCardItem) =>
      (d.itemId !== card.itemId || d.itemType !== card.itemType) && answerOf(d) !== correctAnswer;
    const sameType = distractorPool.filter((d) => d.itemType === card.itemType && differs(d));
    const others = new Set(sameType.map(answerOf)).size >= 3 ? sameType : distractorPool.filter(differs);

    const base = {
      id: `q_${idx}_${card.itemId}`,
      index: idx + 1,
      type,
      direction,
      card,
      promptText: direction === 'ja_to_vi' ? card.frontText : card.meaning,
      promptSub: direction === 'ja_to_vi' ? card.readingOrFormation : card.partOfSpeech || card.jlptLevel,
      correctAnswer,
      acceptableAnswers,
    };

    if (type === 'true_false') {
      const isTrue = random() < 0.5 || others.length === 0;
      const paired = isTrue ? card : shuffle(others, random)[0] || card;
      return { ...base, correctAnswer: isTrue ? 'TRUE' : 'FALSE', acceptableAnswers: [isTrue ? 'TRUE' : 'FALSE'], displayedPairing: answerOf(paired) };
    }
    if (type === 'multiple_choice') {
      const wrong = Array.from(new Set(shuffle(others, random).map(answerOf))).slice(0, 3);
      return { ...base, options: shuffle([correctAnswer, ...wrong], random) };
    }
    if (type === 'matching') {
      // Ngân hàng: đáp án của mọi câu ghép, thêm cho đủ ít nhất 4 mảnh
      const bank = Array.from(new Set(matchingCards.map(answerOf)));
      const extra = Array.from(new Set(shuffle(others, random).map(answerOf)))
        .filter(answer => !bank.includes(answer))
        .slice(0, Math.max(0, 4 - bank.length));
      return { ...base, matchingOptions: shuffle([...bank, ...extra], random) };
    }
    return base;
  });
}

export function evaluateAnswer(q: QuizQuestion, raw: string): boolean {
  if (!raw.trim()) return false;
  if (q.type !== 'written') return raw === q.correctAnswer;
  const user = normalizeAnswer(raw);
  return !!user && q.acceptableAnswers.some((a) => normalizeAnswer(a) === user);
}

export const isAnswered = (rec: AnswerRecord | undefined): boolean => !!rec && (rec.userAnswer.trim() !== '' || !!rec.isSkipped);

/** Chốt bài khi nộp: câu để trống tính là bỏ qua */
export function finalizeAnswers(questions: QuizQuestion[], answers: Answers): Answers {
  const out: Answers = {};
  for (const q of questions) {
    const rec = answers[q.id];
    out[q.id] =
      rec && rec.userAnswer.trim()
        ? { ...rec, isSubmitted: true, isCorrect: evaluateAnswer(q, rec.userAnswer) }
        : { questionId: q.id, userAnswer: '', isSubmitted: true, isCorrect: false, isSkipped: true };
  }
  return out;
}

export type Outcome = 'ok' | 'bad' | 'skip';
export function outcomeOf(rec: AnswerRecord | undefined): Outcome {
  if (!rec || rec.isSkipped || !rec.userAnswer.trim()) return 'skip';
  return rec.isCorrect ? 'ok' : 'bad';
}

export function resultStats(questions: QuizQuestion[], answers: Answers) {
  let correct = 0;
  let skipped = 0;
  for (const q of questions) {
    const o = outcomeOf(answers[q.id]);
    if (o === 'ok') correct++;
    else if (o === 'skip') skipped++;
  }
  const total = questions.length;
  return { total, correct, wrong: total - correct - skipped, skipped, score: total ? Math.round((correct / total) * 100) : 0 };
}

export function verdictText(score: number): string {
  if (score === 100) return 'Tuyệt đối. Bạn nhớ hết các thẻ trong đề.';
  if (score >= 80) return 'Rất tốt. Chỉ còn vài thẻ cần ôn lại.';
  if (score >= 50) return 'Khá ổn. Hãy ôn lại các câu chưa đúng.';
  return 'Cần ôn thêm. Học lại bằng thẻ lật sẽ giúp bạn nhớ lâu hơn.';
}

/** Đáp án hiển thị cho người học (Đúng/Sai thay cho TRUE/FALSE) */
export const showAnswer = (q: QuizQuestion, value: string) => (q.type === 'true_false' ? (value === 'TRUE' ? 'Đúng' : 'Sai') : value);

export function buildAttemptPayload(
  questions: QuizQuestion[],
  answers: Answers,
  config: QuizConfig,
  source: { isBookmark: boolean; isRecommendation?: boolean; studyTaskId?: string; clientSubmissionId?: string; topicId: number; setTitle: string },
  durationSeconds: number,
): SubmitFlashcardQuizAttemptRequest {
  const vocab = questions.some((q) => q.card.itemType === 'Vocabulary');
  const grammar = questions.some((q) => q.card.itemType === 'Grammar');
  const contentType: FlashcardContentType | 'Mixed' = vocab && grammar ? 'Mixed' : grammar ? 'Grammar' : 'Vocabulary';
  return {
    sourceType: source.isRecommendation ? 'Recommendation' : source.isBookmark ? 'Bookmark' : 'TopicSet',
    clientSubmissionId: source.clientSubmissionId,
    studyTaskId: source.studyTaskId,
    topicId: source.isBookmark || source.isRecommendation ? null : source.topicId,
    contentType,
    setTitle: source.setTitle,
    direction: config.direction,
    cardScope: config.cardScope,
    instantFeedback: config.instantFeedback,
    durationSeconds: Math.max(1, durationSeconds),
    items: questions.map((q) => {
      const rec = answers[q.id];
      const isSkipped = !rec || !!rec.isSkipped || !rec.userAnswer.trim();
      return {
        questionIndex: q.index,
        questionType: q.type,
        direction: q.direction,
        itemType: q.card.itemType,
        itemId: q.card.itemId,
        promptText: q.promptText,
        correctAnswer: q.correctAnswer,
        displayedPairing: q.displayedPairing,
        userAnswer: isSkipped ? null : rec.userAnswer,
        isCorrect: !isSkipped && !!rec?.isCorrect,
        isSkipped,
      };
    }),
  };
}
