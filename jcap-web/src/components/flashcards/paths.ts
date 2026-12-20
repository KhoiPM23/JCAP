/** Đường dẫn của Flashcard: giữ nguyên URL cũ, mọi đường dẫn cùng mở một cuốn sổ (HANDOFF 9l "Đường dẫn") */
import type { FlashcardContentType, FlashcardSessionHistoryItem } from '../../types/flashcard';
import type { FlashcardQuizHistoryItem } from '../../types/flashcardQuiz';

export type BookRoute =
  | { kind: 'book' }
  | { kind: 'cards'; topicId: string; contentType: FlashcardContentType }
  | { kind: 'saved' }
  | { kind: 'history'; section: 'review' | 'test' }
  | { kind: 'study'; topicId: string; contentType?: string }
  | { kind: 'test'; topicId: string; contentType: string };

const toType = (raw: string | undefined): FlashcardContentType => (raw?.toLowerCase() === 'grammar' ? 'Grammar' : 'Vocabulary');

export function parseFlashcardPath(pathname: string): BookRoute {
  const seg = pathname.replace(/^\/flashcards\/?/, '').split('/').filter(Boolean);
  if (seg[0] === 'bookmarks') return { kind: 'saved' };
  if (seg[0] === 'history') return { kind: 'history', section: 'review' };
  if (seg[0] === 'test' && seg[1] === 'history') return { kind: 'history', section: 'test' };
  if (seg[0] === 'test' && seg[1] && seg[2]) return { kind: 'test', topicId: seg[1], contentType: seg[2] };
  if (seg[0] === 'study' && seg[1]) return { kind: 'study', topicId: seg[1], contentType: seg[2] };
  if (seg[0] === 'sets' && seg[1]) return { kind: 'cards', topicId: seg[1], contentType: toType(seg[2]) };
  return { kind: 'book' };
}

type SetRef = { topicId: number | 'demo'; contentType: FlashcardContentType };
const slug = (s: SetRef) => `${s.topicId}/${s.contentType.toLowerCase()}`;

export type StudyKind = 'due' | 'new' | 'extra' | 'plain';
const STUDY_QUERY: Record<StudyKind, string> = { due: '?studyMode=due', new: '?studyMode=new', extra: '?extraPractice=true', plain: '' };

export const studyUrl = (set: SetRef, kind: StudyKind) => `/flashcards/study/${slug(set)}${STUDY_QUERY[kind]}`;
export const testUrl = (set: SetRef) => `/flashcards/test/${slug(set)}`;
export const cardsUrl = (set: SetRef) => `/flashcards/sets/${slug(set)}`;
export const dueUrl = (kind: 'mixed' | 'vocabulary' | 'grammar') => `/flashcards/study/due/${kind}`;
export const RECOMMENDATION_STUDY_URL = '/flashcards/study/recommendations/mixed';
export const SAVED_STUDY_URL = '/flashcards/study/0/Mixed?source=bookmark';
export const SAVED_EXTRA_URL = '/flashcards/study/0/Mixed?source=bookmark&extraPractice=true';
export const RECOMMENDATION_TEST_URL = '/flashcards/test/recommendations/mixed';
export const SAVED_TEST_URL = '/flashcards/test/bookmarks/mixed?source=bookmark';

/** Trang chủ đề trong sổ: cấp, loại đang lọc và chủ đề đang mở nằm ở query để tải lại vẫn về đúng chỗ */
export function bookUrl(at: { level?: string; type?: string; topic?: SetRef } = {}): string {
  const q = new URLSearchParams();
  if (at.level) q.set('cap', at.level);
  if (at.type && at.type !== 'all') q.set('loai', at.type);
  if (at.topic) q.set('chuDe', `${at.topic.topicId}-${at.topic.contentType.toLowerCase()}`);
  const s = q.toString();
  return s ? `/flashcards?${s}` : '/flashcards';
}

export function resumeSessionUrl(item: FlashcardSessionHistoryItem): string {
  if (item.sourceType === 'Recommendation') {
    if (item.studyTaskId) return RECOMMENDATION_STUDY_URL + '?resume=1&from=plan&task=' + encodeURIComponent(item.studyTaskId);
    const mode = item.setTitle.endsWith(' · Thử thách') ? 'challenge' : item.setTitle.endsWith(' · Củng cố') ? 'consolidate' : null;
    return RECOMMENDATION_STUDY_URL + '?resume=1' + (mode ? '&dailyMode=' + mode : '');
  }
  const ct = item.contentType?.toLowerCase() || 'vocabulary';
  if (item.sourceType === 'DueReview') {
    if (item.topicId) return `/flashcards/study/${item.topicId}/${ct}?studyMode=due`;
    return `/flashcards/study/due/${item.contentType?.toLowerCase() || 'mixed'}`;
  }
  if (item.sourceType === 'Bookmark') {
    return `/flashcards/study/0/${item.contentType?.toLowerCase() || 'mixed'}?source=bookmark${item.isExtraPractice ? '&extraPractice=true' : ''}`;
  }
  if (item.topicId) return `/flashcards/study/${item.topicId}/${ct}${item.isExtraPractice ? '?extraPractice=true' : '?studyMode=new'}`;
  return '/flashcards';
}

export function retakeUrl(item: FlashcardQuizHistoryItem): string {
  if (item.sourceType === 'Recommendation') return bookUrl();
  const ct = item.contentType?.toLowerCase() === 'grammar' ? 'grammar' : 'vocabulary';
  if (item.sourceType === 'Bookmark' || !item.topicId) return `/flashcards/test/bookmarks/${ct}?source=bookmark`;
  return `/flashcards/test/${item.topicId}/${ct}`;
}
