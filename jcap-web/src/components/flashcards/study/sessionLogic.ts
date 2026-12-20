/** Logic thuần của phiên ôn thẻ (chuyển từ màn phiên ôn cũ, không đổi hành vi) */
import type { FlashcardCardItem, FlashcardSessionSource, FlashcardStudyMode } from '../../../types/flashcard';

/** Mỗi thẻ được quay lại hàng đợi tối đa 2 lần trong phiên chính */
export const MAX_RETRIES = 2;

/** Bóc câu ví dụ tiếng Nhật và phần dịch (nếu có) */
export function extractJapaneseSentence(raw: string | null | undefined): { ja: string; vi?: string } {
  if (!raw) return { ja: '' };
  const match = raw.match(/^(.*?)[(（](.*?)[)）]$/);
  if (match) return { ja: match[1].trim(), vi: match[2].trim() };
  if (raw.includes(' - ')) {
    const parts = raw.split(' - ');
    return { ja: parts[0].trim(), vi: parts.slice(1).join(' - ').trim() };
  }
  return { ja: raw.trim() };
}

/** Chữ để đọc bằng giọng máy: bỏ phần cách đọc trong cú pháp {漢字|かんじ} */
export const speakable = (text: string) => text.replace(/\{([^|}]+)\|[^}]+\}/g, '$1');

export const cardKey = (c: Pick<FlashcardCardItem, 'itemType' | 'itemId'>) => `${c.itemType}_${c.itemId}`;

export type DailyMode = 'consolidate' | 'challenge';

export function readDailyMode(query: URLSearchParams): DailyMode | undefined {
  const value = query.get('dailyMode');
  return value === 'consolidate' || value === 'challenge' ? value : undefined;
}

export interface StudyParams {
  studyTaskId?: string;
  dailyMode?: DailyMode;
  isDemo: boolean;
  isDueReview: boolean;
  isBookmarkSource: boolean;
  isRecommendation: boolean;
  isExtraPractice: boolean;
  studyMode: FlashcardStudyMode;
  topicId: number;
  contentType: 'Vocabulary' | 'Grammar' | 'Mixed';
  sourceType: FlashcardSessionSource;
}

export function readStudyParams(topicId: string, contentType: string | undefined, query: URLSearchParams): StudyParams {
  const isRecommendation = topicId === 'recommendations';
  const isBookmarkSource = !isRecommendation && query.get('source') === 'bookmark';
  const rawMode = query.get('studyMode')?.toLowerCase();
  // Thẻ đã lưu dùng đường dẫn /study/0/...?source=bookmark nên "0" chỉ là bộ mẫu khi không phải thẻ đã lưu
  const isDemo = topicId === 'demo' || (topicId === '0' && !isBookmarkSource);
  const isDueReview = topicId === 'due';
  const rawType = (contentType || query.get('type') || query.get('contentType') || '').toLowerCase();
  return {
    studyTaskId: isRecommendation ? query.get('task') || undefined : undefined,
    dailyMode: isRecommendation ? readDailyMode(query) : undefined,
    isDemo,
    isDueReview,
    isBookmarkSource,
    isRecommendation,
    isExtraPractice: !isRecommendation && (query.get('extraPractice') === 'true' || query.get('mode') === 'extra'),
    studyMode: isRecommendation ? 'All' : rawMode === 'due' ? 'DueOnly' : rawMode === 'new' ? 'NewOnly' : 'All',
    topicId: !isDemo && !isDueReview && !isBookmarkSource && !isRecommendation ? parseInt(topicId, 10) : 101,
    contentType: isRecommendation || rawType === 'mixed' ? 'Mixed' : rawType === 'grammar' ? 'Grammar' : 'Vocabulary',
    sourceType: isRecommendation ? 'Recommendation' : isDueReview ? 'DueReview' : isBookmarkSource ? 'Bookmark' : 'TopicSet',
  };
}

export function sessionModeLabel(p: StudyParams, miniRound: boolean): string {
  if (miniRound) return 'Ôn nhanh thẻ khó';
  if (p.isRecommendation) return 'Ôn thẻ đề xuất';
  if (p.isExtraPractice) return 'Ôn thêm tự do';
  if (p.isDueReview || p.studyMode === 'DueOnly') return 'Ôn thẻ đến hạn';
  if (p.studyMode === 'NewOnly') return 'Học thẻ mới';
  return p.isBookmarkSource ? 'Luyện thẻ đã lưu' : 'Ôn thẻ';
}

export function ratingHints(card: FlashcardCardItem, againCount: number) {
  const iv = card.intervalPreview;
  return {
    again: againCount < MAX_RETRIES ? `Lặp lại lần ${againCount + 1}/${MAX_RETRIES}` : 'Ghim vào Cần chú ý',
    good: `Ôn lại sau ${iv?.goodIntervalDays ?? iv?.goodDays ?? 1} ngày`,
    easy: `Ôn lại sau ${iv?.easyIntervalDays ?? iv?.easyDays ?? 3} ngày`,
  };
}

/** Số thẻ đang xếp chờ lặp lại ở phía sau thẻ hiện tại */
export function waitingCount(queue: FlashcardCardItem[], index: number, againMap: Record<string, number>): number {
  return queue.slice(index + 1).filter((c) => (againMap[cardKey(c)] || 0) > 0).length;
}
