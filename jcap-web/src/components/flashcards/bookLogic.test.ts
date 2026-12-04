import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BookmarkItem, FlashcardQuota, FlashcardSetSummary } from '../../types/flashcard';
import {
  defaultTopicIndex,
  dueSummary,
  filterByDays,
  filterCards,
  filterSets,
  groupSessionLogs,
  mergeBookmarks,
  needsQuotaDialog,
  removeLocalBookmark,
  reviewStats,
  searchTopics,
  todayTasks,
  topicActions,
  topicState,
} from './bookLogic.ts';
import { bookUrl, parseFlashcardPath, resumeSessionUrl } from './paths.ts';
import { formatDuration, shortDate, todayLabel } from './format.ts';

const set = (over: Partial<FlashcardSetSummary> = {}): FlashcardSetSummary => ({
  topicId: 1,
  topicTitle: 'Giới thiệu bản thân',
  topicDescription: 'Chào hỏi, xuất thân',
  jlptLevel: 'N5',
  contentType: 'Vocabulary',
  setTitle: 'Từ vựng – Giới thiệu bản thân',
  totalCards: 10,
  learnedCards: 0,
  dueCards: 0,
  newCards: 10,
  ...over,
});

const quota = (over: Partial<FlashcardQuota> = {}): FlashcardQuota => ({
  freeNewCardsLimit: 20,
  extraUnlockedToday: 0,
  totalAllowedNewCardsToday: 20,
  studiedNewCardsToday: 12,
  remainingNewCardsToday: 8,
  unlockBatchSize: 10,
  unlockCreditCost: 5,
  userCreditBalance: 120,
  hasActiveSubscription: false,
  ...over,
});

test('lọc chủ đề theo cấp, loại và trang mở đầu tiên', () => {
  const sets = [set(), set({ topicId: 2, dueCards: 3 }), set({ topicId: 3, jlptLevel: 'N4' }), set({ topicId: 4, contentType: 'Grammar' })];
  assert.deepEqual(filterSets(sets, 'N5', 'all').map((s) => s.topicId), [1, 2, 4]);
  assert.deepEqual(filterSets(sets, 'N5', 'grammar').map((s) => s.topicId), [4]);
  assert.equal(defaultTopicIndex(filterSets(sets, 'N5', 'all')), 1);
});

test('trạng thái chủ đề và nút hàng đầu theo tình huống', () => {
  assert.equal(topicState(set({ dueCards: 1 })), 'due');
  assert.equal(topicState(set({ learnedCards: 10, newCards: 0 })), 'ok');
  assert.equal(topicState(set({ learnedCards: 4, newCards: 6 })), 'lr');
  assert.equal(topicState(set()), 'new');
  assert.deepEqual(topicActions(set()), { due: false, learnNew: true, newLabel: 'Bắt đầu học bộ này', newVariant: 'primary', free: false, freeVariant: 'ghost' });
  const some = topicActions(set({ learnedCards: 4, newCards: 6, dueCards: 2 }));
  assert.equal(some.newVariant, 'secondary');
  assert.equal(some.free, false);
  assert.equal(topicActions(set({ learnedCards: 10, newCards: 0 })).freeVariant, 'primary');
});

test('tìm chủ đề theo tên hoặc mô tả', () => {
  const sets = [set(), set({ topicId: 2, topicTitle: 'Bữa ăn', topicDescription: null, setTitle: 'Từ vựng – Bữa ăn' })];
  assert.deepEqual(searchTopics(sets, 'xuất thân').map((s) => s.topicId), [1]);
  assert.deepEqual(searchTopics(sets, 'bữa').map((s) => s.topicId), [2]);
  assert.deepEqual(searchTopics(sets, '  '), []);
});

test('dải thẻ đến hạn có ba trạng thái', () => {
  assert.equal(dueSummary(quota({ totalDueCardsToday: 4, totalLearnedCards: 9 }), []).state, 'due');
  assert.equal(dueSummary(quota({ totalDueCardsToday: 0, totalLearnedCards: 9 }), []).state, 'done');
  assert.equal(dueSummary(quota({ totalDueCardsToday: 0, totalLearnedCards: 0 }), []).state, 'fresh');
  const bySets = dueSummary(null, [set({ dueCards: 2 }), set({ topicId: 2, contentType: 'Grammar', dueCards: 1 })]);
  assert.deepEqual([bySets.total, bySets.vocabulary, bySets.grammar], [3, 2, 1]);
});

test('hộp hạn mức mở khi hết lượt hoặc không đủ cho cả bộ', () => {
  assert.equal(needsQuotaDialog(quota(), 8), false);
  assert.equal(needsQuotaDialog(quota(), 9), true);
  assert.equal(needsQuotaDialog(quota({ remainingNewCardsToday: 0 }), 0), true);
  assert.equal(needsQuotaDialog(null, 99), false);
});

test('việc hôm nay: tối đa ba chủ đề đến hạn, thẻ mới và bài kiểm tra trong ngày', () => {
  const sets = [1, 2, 3, 4].map((id) => set({ topicId: id, topicTitle: `T${id}`, dueCards: id, learnedCards: id, newCards: 2 }));
  const tests = [{ completedAt: '2026-11-30T01:00:00', setTitle: 'Bộ A', scorePercent: 85 } as any];
  const tasks = todayTasks(sets, quota(), tests, new Date('2026-11-30T05:00:00Z'));
  assert.deepEqual(tasks.map((t) => t.strong), ['Ôn 4 thẻ', 'Ôn 3 thẻ', 'Ôn 2 thẻ', 'Học 8 thẻ mới,', 'Kiểm tra']);
  const none = todayTasks([], quota({ remainingNewCardsToday: 0 }), tests, new Date('2026-12-05T05:00:00Z'));
  assert.deepEqual(none.map((t) => [t.strong, t.done]), [['Đã học hết thẻ mới', true]]);
});

test('lọc thẻ trong bộ theo trạng thái và từ khoá', () => {
  const cards = [
    { frontText: '兄', readingOrFormation: 'あに', meaning: 'Anh trai', srsState: 'Due', isBookmarked: true },
    { frontText: '姉', readingOrFormation: 'あね', meaning: 'Chị gái', srsState: 'New', isBookmarked: false },
  ] as any[];
  assert.equal(filterCards(cards, 'Due', '').length, 1);
  assert.equal(filterCards(cards, 'saved', '')[0].frontText, '兄');
  assert.equal(filterCards(cards, 'all', 'あね')[0].frontText, '姉');
});

test('gộp thẻ đã lưu với kho trong trình duyệt và bỏ lưu', () => {
  const api = [{ bookmarkId: 1, itemType: 'Vocabulary', itemId: 5, frontText: '兄', meaning: 'Anh' } as BookmarkItem];
  const raw = JSON.stringify([{ word: '兄', meaning: 'trùng' }, { pattern: 'ながら', meaning: 'vừa... vừa' }]);
  const merged = mergeBookmarks(api, raw);
  assert.deepEqual(merged.map((m) => [m.frontText, m.itemType]), [['兄', 'Vocabulary'], ['ながら', 'Grammar']]);
  const { raw: next, removed } = removeLocalBookmark(raw, { itemType: 'Grammar', frontText: 'ながら' });
  assert.equal(removed.length, 1);
  assert.equal(JSON.parse(next).length, 1);
  assert.deepEqual(mergeBookmarks([], 'không phải json'), []);
});

test('số tổng lịch sử và gom lượt đánh giá theo thẻ', () => {
  const s = reviewStats([
    { startedAt: '2026-11-29T01:00:00', reviewedCardsCount: 4, againCount: 1, goodCount: 2, easyCount: 1, isIncomplete: false, totalCards: 4 },
    { startedAt: '2026-11-29T09:00:00', reviewedCardsCount: 2, againCount: 0, goodCount: 1, easyCount: 0, isIncomplete: true, totalCards: 6 },
  ] as any);
  assert.deepEqual(s, { reviewed: 6, completed: 1, total: 2, retention: 67, days: 1 });
  const logs = groupSessionLogs([
    { itemType: 'Vocabulary', itemId: 1, frontText: 'a', meaning: 'b', rating: 'Again', intervalBefore: 3, intervalAfter: 1 },
    { itemType: 'Vocabulary', itemId: 1, frontText: 'a', meaning: 'b', rating: 'Good', intervalBefore: 1, intervalAfter: 1 },
  ] as any);
  assert.deepEqual([logs[0].again, logs[0].rating, logs[0].before, logs[0].after], [1, 'Good', 3, 1]);
  const items = [{ completedAt: '2026-11-01T00:00:00' }, { completedAt: '2026-11-29T00:00:00' }] as any;
  assert.equal(filterByDays(items, '7', new Date('2026-11-30T00:00:00Z')).length, 1);
});

test('đường dẫn cũ chọn đúng tab và chế độ', () => {
  assert.deepEqual(parseFlashcardPath('/flashcards'), { kind: 'book' });
  assert.deepEqual(parseFlashcardPath('/flashcards/bookmarks'), { kind: 'saved' });
  assert.deepEqual(parseFlashcardPath('/flashcards/history'), { kind: 'history', section: 'review' });
  assert.deepEqual(parseFlashcardPath('/flashcards/test/history'), { kind: 'history', section: 'test' });
  assert.deepEqual(parseFlashcardPath('/flashcards/test/bookmarks/mixed'), { kind: 'test', topicId: 'bookmarks', contentType: 'mixed' });
  assert.deepEqual(parseFlashcardPath('/flashcards/study/7'), { kind: 'study', topicId: '7', contentType: undefined });
  assert.deepEqual(parseFlashcardPath('/flashcards/sets/demo/grammar'), { kind: 'cards', topicId: 'demo', contentType: 'Grammar' });
  assert.equal(bookUrl({ level: 'N4', type: 'all', topic: { topicId: 3, contentType: 'Grammar' } }), '/flashcards?cap=N4&chuDe=3-grammar');
  assert.equal(resumeSessionUrl({ sourceType: 'Bookmark', contentType: 'Mixed' } as any), '/flashcards/study/0/mixed?source=bookmark');
});

test('ngày và thời lượng theo giờ Việt Nam', () => {
  assert.equal(todayLabel(new Date('2026-11-29T18:00:00Z')), 'Thứ Hai, 30 tháng 11');
  assert.equal(shortDate('2026-12-02T20:00:00'), '03/12');
  assert.equal(formatDuration(372), '6 phút 12 giây');
  assert.equal(formatDuration(45), '45 giây');
});
