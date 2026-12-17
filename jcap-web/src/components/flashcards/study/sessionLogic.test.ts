import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractJapaneseSentence, ratingHints, readStudyParams, sessionModeLabel, speakable, waitingCount } from './sessionLogic.ts';

const params = (topicId: string, query = '', contentType?: string) => readStudyParams(topicId, contentType, new URLSearchParams(query));

test('ôn thẻ đã lưu không bị nhầm thành bộ mẫu', () => {
  const saved = params('0', 'source=bookmark', 'Mixed');
  assert.equal(saved.isDemo, false);
  assert.equal(saved.sourceType, 'Bookmark');
  assert.equal(saved.contentType, 'Mixed');
  assert.equal(params('demo', '', 'grammar').isDemo, true);
  assert.equal(params('0', '', 'vocabulary').isDemo, true);
});

test('tham số cũ của đường dẫn vẫn được hiểu', () => {
  assert.equal(params('7', 'studyMode=due').studyMode, 'DueOnly');
  assert.equal(params('7', 'studyMode=new').studyMode, 'NewOnly');
  assert.equal(params('7', 'mode=extra').isExtraPractice, true);
  assert.equal(params('due', '', 'mixed').sourceType, 'DueReview');
  assert.equal(params('7').topicId, 7);
});

test('tên kiểu phiên', () => {
  assert.equal(sessionModeLabel(params('7', 'extraPractice=true'), false), 'Ôn thêm tự do');
  assert.equal(sessionModeLabel(params('due'), false), 'Ôn thẻ đến hạn');
  assert.equal(sessionModeLabel(params('7', 'studyMode=new'), false), 'Học thẻ mới');
  assert.equal(sessionModeLabel(params('0', 'source=bookmark'), false), 'Luyện thẻ đã lưu');
  assert.equal(sessionModeLabel(params('7'), true), 'Ôn nhanh thẻ khó');
});

test('dòng phụ của ba mức đánh giá và số thẻ chờ ôn', () => {
  const card = { intervalPreview: { goodIntervalDays: 8, easyDays: 15 } } as any;
  assert.deepEqual(ratingHints(card, 0), { again: 'Lặp lại lần 1/2', good: 'Ôn lại sau 8 ngày', easy: 'Ôn lại sau 15 ngày' });
  assert.equal(ratingHints(card, 2).again, 'Ghim vào Cần chú ý');
  const q = [1, 2, 1, 3].map((itemId) => ({ itemType: 'Vocabulary', itemId }) as any);
  assert.equal(waitingCount(q, 1, { Vocabulary_1: 1 }), 1);
});

test('câu ví dụ: tách bản dịch và bỏ cách đọc khi đọc thành tiếng', () => {
  assert.deepEqual(extractJapaneseSentence('わたしも ベトナムじんです。(Tôi cũng là người Việt Nam.)'), { ja: 'わたしも ベトナムじんです。', vi: 'Tôi cũng là người Việt Nam.' });
  assert.equal(speakable('{兄|あに}です。'), '兄です。');
});
test('a recommended session uses standard mixed review even with a stale extra-practice query', () => {
  const selected = params('recommendations', 'mode=extra&studyMode=due&source=bookmark', 'grammar');
  assert.equal(selected.sourceType, 'Recommendation');
  assert.equal(selected.studyMode, 'All');
  assert.equal(selected.contentType, 'Mixed');
  assert.equal(selected.isExtraPractice, false);
  assert.equal(selected.isBookmarkSource, false);
  assert.equal(sessionModeLabel(selected, false), 'Ôn thẻ đề xuất');
});
