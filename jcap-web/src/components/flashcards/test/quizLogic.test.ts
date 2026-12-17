import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_CONFIG,
  buildAttemptPayload,
  buildQuestions,
  configureRecommendedQuiz,
  eligibleCards,
  recommendationQuestionTypes,
  evaluateAnswer,
  finalizeAnswers,
  resultStats,
  typeCounts,
  type QuizQuestion,
} from './quizLogic.ts';

const card = (i: number, over: Record<string, unknown> = {}) =>
  ({ itemType: 'Vocabulary', itemId: i, frontText: `語${i}`, readingOrFormation: `ご${i}`, meaning: `nghĩa ${i}`, jlptLevel: 'N5', srsState: i % 2 ? 'Due' : 'New', isBookmarked: i === 3, ...over }) as any;
const cards = Array.from({ length: 12 }, (_, i) => card(i + 1));
test('quiz đề xuất giữ đủ 15 mục khi có đủ học liệu', () => {
  const items = Array.from({ length: 16 }, (_, i) => card(i + 1));
  for (const size of [10, 11, 15, 16]) {
    assert.equal(configureRecommendedQuiz(DEFAULT_CONFIG, items.slice(0, size)).questionCount, Math.min(size, 15));
  }
});

/** Số giả ngẫu nhiên cố định để đề ổn định */
const rng = () => {
  let s = 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

test('phạm vi thẻ', () => {
  assert.equal(eligibleCards(cards, 'all').length, 12);
  assert.equal(eligibleCards(cards, 'due').length, 6);
  assert.equal(eligibleCards(cards, 'learned').length, 6);
  assert.deepEqual(eligibleCards(cards, 'bookmarked').map((c) => c.itemId), [3]);
});

test('đề gom theo dạng, đủ lựa chọn, ngân hàng ghép chứa đáp án đúng', () => {
  const config = { ...DEFAULT_CONFIG, questionCount: 9, includeWritten: false };
  const qs = buildQuestions(cards, cards, config, rng());
  assert.equal(qs.length, 9);
  assert.deepEqual(qs.map((q) => q.type), ['true_false', 'true_false', 'true_false', 'multiple_choice', 'multiple_choice', 'multiple_choice', 'matching', 'matching', 'matching']);
  for (const q of qs) {
    if (q.type === 'multiple_choice') {
      assert.equal(q.options!.length, 4);
      assert.ok(q.options!.includes(q.correctAnswer));
    }
    if (q.type === 'matching') {
      // Mảnh thêm có thể trùng đáp án của câu ghép khác (bị gộp), nên ít nhất bằng số câu ghép
      assert.ok(q.matchingOptions!.length >= 3);
      assert.ok(q.matchingOptions!.includes(q.correctAnswer));
    }
    if (q.type === 'true_false') assert.equal(q.correctAnswer === 'TRUE', q.displayedPairing === q.card.meaning);
  }
  assert.deepEqual(typeCounts(9, config), { true_false: 3, multiple_choice: 3, matching: 3 });
});

test('tự gõ: nhận chữ Hán hoặc cách đọc, bỏ qua dấu ngã, dấu câu và hoa thường', () => {
  const g = card(1, { itemType: 'Grammar', frontText: '〜ながら', readingOrFormation: 'V + ながら', meaning: 'Vừa làm; trong khi' });
  const [toJa] = buildQuestions([g], cards, { ...DEFAULT_CONFIG, includeTrueFalse: false, includeMultipleChoice: false, includeMatching: false, includeWritten: true, direction: 'vi_to_ja' }, rng());
  assert.equal(evaluateAnswer(toJa, 'ながら'), true);
  assert.equal(evaluateAnswer(toJa, 'V+ながら'), true);
  assert.equal(evaluateAnswer(toJa, 'ばかり'), false);
  const [toVi] = buildQuestions([g], cards, { ...DEFAULT_CONFIG, includeTrueFalse: false, includeMultipleChoice: false, includeMatching: false, includeWritten: true }, rng());
  assert.equal(evaluateAnswer(toVi, 'TRONG KHI.'), true);
  assert.equal(evaluateAnswer(toVi, '  '), false);
});

test('chấm bài: câu trống là bỏ qua, điểm theo số câu đúng, dữ liệu gửi lên đúng', () => {
  const qs: QuizQuestion[] = buildQuestions(cards, cards, { ...DEFAULT_CONFIG, questionCount: 3, includeTrueFalse: false, includeMatching: false }, rng());
  const answers = finalizeAnswers(qs, {
    [qs[0].id]: { questionId: qs[0].id, userAnswer: qs[0].correctAnswer, isSubmitted: false, isCorrect: false },
    [qs[1].id]: { questionId: qs[1].id, userAnswer: 'sai', isSubmitted: true, isCorrect: true },
  });
  assert.deepEqual(resultStats(qs, answers), { total: 3, correct: 1, wrong: 1, skipped: 1, score: 33 });
  const payload = buildAttemptPayload(qs, answers, DEFAULT_CONFIG, { isBookmark: true, topicId: 101, setTitle: 'Kho' }, 0);
  assert.equal(payload.sourceType, 'Bookmark');
  assert.equal(payload.topicId, null);
  assert.equal(payload.durationSeconds, 1);
  assert.deepEqual(payload.items.map((i) => [i.isCorrect, i.isSkipped, i.userAnswer === null]), [[true, false, false], [false, false, false], [false, true, true]]);
});

test('a one-card recommendation uses the same written quiz and a stable submission source', () => {
  const grammar = card(1, { itemType: 'Grammar', frontText: '〜てもいい', meaning: 'Được phép' });
  const config = configureRecommendedQuiz(DEFAULT_CONFIG, [grammar]);
  const questions = buildQuestions([grammar], [grammar], config, rng());
  assert.deepEqual(recommendationQuestionTypes([grammar]), ['written']);
  assert.equal(questions[0].type, 'written');
  const answers = finalizeAnswers(questions, {
    [questions[0].id]: { questionId: questions[0].id, userAnswer: 'Được phép', isSubmitted: true, isCorrect: false },
  });
  const request = buildAttemptPayload(questions, answers, config, {
    isBookmark: false, isRecommendation: true, clientSubmissionId: 'quiz-attempt', topicId: 101, setTitle: 'Quiz đề xuất',
  }, 1);
  assert.equal(request.sourceType, 'Recommendation');
  assert.equal(request.clientSubmissionId, 'quiz-attempt');
  assert.equal(request.topicId, null);
  assert.equal(request.items[0].isCorrect, true);
});

test('short mixed recommendations keep both card types and use only supported questions', () => {
  const small = [card(1), card(1, { itemType: 'Grammar', frontText: '〜てください', meaning: 'Hãy làm' }), card(2)];
  const config = configureRecommendedQuiz(DEFAULT_CONFIG, small);
  const questions = buildQuestions(small, small, config, rng());
  assert.equal(questions.length, 3);
  assert.deepEqual(recommendationQuestionTypes(small), ['true_false', 'written']);
  assert.ok(questions.every(q => q.type === 'true_false' && q.displayedPairing));
  assert.ok(questions.some(q => q.card.itemType === 'Grammar'));
});
