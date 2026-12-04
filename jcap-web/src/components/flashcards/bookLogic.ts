/** Logic thuần của cuốn sổ: lọc chủ đề, việc hôm nay, hạn mức, thẻ đã lưu, lịch sử */
import type {
  BookmarkItem,
  FlashcardCardItem,
  FlashcardQuota,
  FlashcardReviewLogItem,
  FlashcardSessionHistoryItem,
  FlashcardSetSummary,
} from '../../types/flashcard';
import type { FlashcardQuizHistoryItem } from '../../types/flashcardQuiz';
import { parseApiDate, vnDayKey } from './format.ts';

export type Level = 'N5' | 'N4' | 'N3';
export const LEVELS: Level[] = ['N5', 'N4', 'N3'];
export type TypeFilter = 'all' | 'vocabulary' | 'grammar';

export const QUESTION_TYPE_LABEL = { true_false: 'Đúng / Sai', multiple_choice: 'Trắc nghiệm', matching: 'Ghép thẻ', written: 'Tự gõ' } as const;

export const topicKey = (s: Pick<FlashcardSetSummary, 'topicId' | 'contentType'>) => `${s.topicId}-${s.contentType.toLowerCase()}`;
export const typeLabel = (contentType: string) =>
  contentType.toLowerCase() === 'grammar' ? 'Ngữ pháp' : contentType.toLowerCase() === 'mixed' ? 'Hỗn hợp' : 'Từ vựng';

export function filterSets(sets: FlashcardSetSummary[], level: string, type: TypeFilter): FlashcardSetSummary[] {
  return sets.filter((s) => s.jlptLevel === level && (type === 'all' || s.contentType.toLowerCase() === type));
}

/** Chủ đề mở đầu tiên: chủ đề đầu có thẻ đến hạn, không có thì trang đầu */
export function defaultTopicIndex(list: FlashcardSetSummary[]): number {
  const i = list.findIndex((s) => s.dueCards > 0);
  return i < 0 ? 0 : i;
}

export type TopicState = 'due' | 'ok' | 'lr' | 'new';
/** Màu chấm chọn trang: có thẻ đến hạn, đã nhớ hết, đang học, chưa học */
export function topicState(s: FlashcardSetSummary): TopicState {
  if (s.dueCards > 0) return 'due';
  if (s.totalCards > 0 && s.newCards === 0) return 'ok';
  return s.learnedCards > 0 ? 'lr' : 'new';
}

export const percentLearned = (s: FlashcardSetSummary) => (s.totalCards > 0 ? Math.round((100 * s.learnedCards) / s.totalCards) : 0);

export function topicStateText(s: FlashcardSetSummary): string {
  const state = topicState(s);
  if (state === 'due') return `${s.dueCards} thẻ đến hạn`;
  if (state === 'ok') return 'Hoàn thành hôm nay';
  return state === 'lr' ? `Đang học ${percentLearned(s)}%` : 'Chưa học';
}

/** Nút hàng 1 của trang chủ đề (bảng tình huống ở HANDOFF 9l) */
export function topicActions(s: FlashcardSetSummary) {
  const due = s.dueCards > 0;
  const hasNew = s.newCards > 0;
  return {
    due,
    learnNew: hasNew,
    newLabel: s.learnedCards === 0 ? 'Bắt đầu học bộ này' : `Học tiếp ${s.newCards} thẻ mới`,
    newVariant: (due ? 'secondary' : 'primary') as 'secondary' | 'primary',
    free: !due && s.totalCards > 0 && (!hasNew || s.learnedCards > 0),
    freeVariant: (hasNew ? 'ghost' : 'primary') as 'ghost' | 'primary',
  };
}

export function searchTopics(sets: FlashcardSetSummary[], query: string): FlashcardSetSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return sets.filter((s) => [s.setTitle, s.topicTitle, s.topicDescription].some((v) => v?.toLowerCase().includes(q)));
}

export function dueSummary(quota: FlashcardQuota | null, sets: FlashcardSetSummary[]) {
  const sum = (type: string) => sets.filter((s) => s.contentType === type).reduce((a, s) => a + s.dueCards, 0);
  const total = typeof quota?.totalDueCardsToday === 'number' ? quota.totalDueCardsToday : sets.reduce((a, s) => a + s.dueCards, 0);
  const learnedAny =
    typeof quota?.totalLearnedCards === 'number'
      ? quota.totalLearnedCards > 0
      : (quota?.studiedNewCardsToday ?? 0) > 0 || sets.some((s) => s.learnedCards > 0);
  return {
    total,
    vocabulary: quota?.dueVocabularyCount ?? sum('Vocabulary'),
    grammar: quota?.dueGrammarCount ?? sum('Grammar'),
    state: (total > 0 ? 'due' : learnedAny ? 'done' : 'fresh') as 'due' | 'done' | 'fresh',
  };
}

/** Học thẻ mới khi hết hạn mức hoặc bộ còn nhiều thẻ mới hơn hạn mức thì phải hỏi trước */
export function needsQuotaDialog(quota: FlashcardQuota | null, newCards: number): boolean {
  return !!quota && (quota.remainingNewCardsToday <= 0 || newCards > quota.remainingNewCardsToday);
}

export interface TodayTask {
  key: string;
  strong: string;
  text: string;
  done: boolean;
  /** Chủ đề mà dòng này mở */
  topic?: string;
}

export function todayTasks(
  sets: FlashcardSetSummary[],
  quota: FlashcardQuota | null,
  tests: FlashcardQuizHistoryItem[],
  now: Date,
): TodayTask[] {
  const tasks: TodayTask[] = sets
    .filter((s) => s.dueCards > 0)
    .sort((a, b) => b.dueCards - a.dueCards)
    .slice(0, 3)
    .map((s) => ({ key: topicKey(s), strong: `Ôn ${s.dueCards} thẻ`, text: s.topicTitle, done: false, topic: topicKey(s) }));
  if (quota) {
    const left = Math.max(0, quota.remainingNewCardsToday);
    const next = sets.find((s) => s.newCards > 0 && s.learnedCards > 0) ?? sets.find((s) => s.newCards > 0);
    tasks.push(
      left > 0
        ? { key: 'new', strong: `Học ${left} thẻ mới,`, text: `hạn mức còn ${left}/${quota.totalAllowedNewCardsToday}`, done: false, topic: next ? topicKey(next) : undefined }
        : { key: 'new', strong: 'Đã học hết thẻ mới', text: 'hôm nay', done: true, topic: next ? topicKey(next) : undefined },
    );
  }
  const today = vnDayKey(now);
  const test = tests.find((t) => vnDayKey(parseApiDate(t.completedAt)) === today);
  if (test) tasks.push({ key: 'test', strong: 'Kiểm tra', text: `${test.setTitle}, ${test.scorePercent}%`, done: true });
  return tasks;
}

export type CardStatusFilter = 'all' | 'Due' | 'Learning' | 'New' | 'saved';
export function filterCards(cards: FlashcardCardItem[], status: CardStatusFilter, query: string): FlashcardCardItem[] {
  const q = query.trim().toLowerCase();
  return cards.filter((c) => {
    if (status === 'saved' ? !c.isBookmarked : status !== 'all' && c.srsState !== status) return false;
    if (!q) return true;
    return [c.frontText, c.readingOrFormation, c.meaning, c.exampleSentence].some((v) => v?.toLowerCase().includes(q));
  });
}

export const LOCAL_SAVED_KEY = 'jcap_saved_flashcards';
/** Thẻ chỉ lưu trong trình duyệt (từ phòng hội thoại, trang kết quả) được đánh số từ đây */
export const LOCAL_ID_BASE = 90000;
export const isLocalBookmark = (item: BookmarkItem) => item.bookmarkId >= LOCAL_ID_BASE;

const bookmarkKey = (type: string, front: string) => `${type.toLowerCase()}:${front.trim().toLowerCase()}`;
const localType = (it: any) => (it.type === 'grammar' || it.itemType === 'grammar' || it.pattern ? 'Grammar' : 'Vocabulary');
const localFront = (it: any): string => it.word || it.pattern || it.frontText || '';

function parseLocal(raw: string | null): any[] {
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Gộp thẻ đã lưu từ API với thẻ vừa lưu trong trình duyệt, không trùng (theo loại và chữ) */
export function mergeBookmarks(apiItems: BookmarkItem[], raw: string | null): BookmarkItem[] {
  const map = new Map<string, BookmarkItem>();
  apiItems.forEach((it) => map.set(bookmarkKey(it.itemType, it.frontText), it));
  parseLocal(raw).forEach((it: any, i: number) => {
    const itemType = localType(it);
    const key = bookmarkKey(itemType, localFront(it));
    if (map.has(key)) return;
    map.set(key, {
      bookmarkId: LOCAL_ID_BASE + i,
      itemType,
      itemId: it.id || i + 1,
      frontText: localFront(it),
      readingOrFormation: it.reading || it.formation || it.readingOrFormation || '',
      meaning: it.meaning || '',
      partOfSpeech: it.partOfSpeech || (itemType === 'Grammar' ? 'Cấu trúc' : 'Từ vựng'),
      explanation: it.explanation || it.reason || '',
      exampleSentence: it.exampleSentence || '',
      jlptLevel: String(it.jlptLevel || 'N5').toUpperCase(),
      isAvailable: true,
      srsState: 'New',
      intervalDays: 0,
      bookmarkedAt: it.savedAt || it.addedAt || new Date().toISOString(),
    });
  });
  return Array.from(map.values());
}

/** Bỏ một thẻ khỏi kho trong trình duyệt; trả về chuỗi mới và các mục đã bỏ (để hoàn tác) */
export function removeLocalBookmark(raw: string | null, item: Pick<BookmarkItem, 'itemType' | 'frontText'>) {
  const key = bookmarkKey(item.itemType, item.frontText);
  const list = parseLocal(raw);
  const removed = list.filter((it) => bookmarkKey(localType(it), localFront(it)) === key);
  const kept = list.filter((it) => bookmarkKey(localType(it), localFront(it)) !== key);
  return { raw: JSON.stringify(kept), removed };
}

export function filterSaved(items: BookmarkItem[], type: TypeFilter, level: string, query: string): BookmarkItem[] {
  const q = query.trim().toLowerCase();
  return items.filter(
    (it) =>
      (type === 'all' || it.itemType.toLowerCase() === type) &&
      (level === 'all' || (it.jlptLevel || 'N5').toUpperCase() === level) &&
      (!q || [it.frontText, it.readingOrFormation, it.meaning].some((v) => v?.toLowerCase().includes(q))),
  );
}

export function reviewStats(items: FlashcardSessionHistoryItem[]) {
  let completed = 0;
  let reviewed = 0;
  let good = 0;
  for (const it of items) {
    if (!it.isIncomplete) completed += 1;
    reviewed += it.reviewedCardsCount ?? (it.againCount + it.goodCount + it.easyCount || it.totalCards);
    good += it.goodCount + it.easyCount;
  }
  return {
    reviewed,
    completed,
    total: items.length,
    retention: reviewed > 0 ? Math.round((good / reviewed) * 100) : 0,
    days: new Set(items.map((it) => vnDayKey(parseApiDate(it.startedAt)))).size,
  };
}

export type DaysFilter = '7' | '30' | 'all';
export function filterByDays(items: FlashcardQuizHistoryItem[], days: DaysFilter, now: Date): FlashcardQuizHistoryItem[] {
  if (days === 'all') return items;
  const cutoff = Number(days) * 86400 * 1000;
  return items.filter((it) => now.getTime() - parseApiDate(it.completedAt).getTime() <= cutoff);
}

export function quizStats(items: FlashcardQuizHistoryItem[]) {
  const questions = items.reduce((a, x) => a + x.totalQuestions, 0);
  const correct = items.reduce((a, x) => a + x.correctCount, 0);
  return {
    attempts: items.length,
    average: items.length ? Math.round(items.reduce((a, x) => a + x.scorePercent, 0) / items.length) : 0,
    accuracy: questions ? Math.round((correct / questions) * 100) : 0,
    highest: items.reduce((a, x) => Math.max(a, x.scorePercent), 0),
  };
}

/** Gom các lượt đánh giá theo thẻ: số lượt học lại, khoảng cách ôn trước và sau, đánh giá cuối */
export function groupSessionLogs(logs: FlashcardReviewLogItem[]) {
  const map = new Map<string, { key: string; frontText: string; meaning: string; rating: string; again: number; before: number; after: number }>();
  for (const log of logs) {
    const key = `${log.itemType}_${log.itemId}`;
    const seen = map.get(key);
    if (!seen) {
      map.set(key, { key, frontText: log.frontText, meaning: log.meaning, rating: log.rating, again: log.rating === 'Again' ? 1 : 0, before: log.intervalBefore, after: log.intervalAfter });
    } else {
      if (log.rating === 'Again') seen.again += 1;
      seen.rating = log.rating;
      seen.after = log.intervalAfter;
    }
  }
  return Array.from(map.values());
}
