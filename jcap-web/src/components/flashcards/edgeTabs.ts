import { LEVELS } from './bookLogic';
import type { EdgeTab } from './FlashcardBook';
import { bookUrl } from './paths';

export type ActiveTab = 'N5' | 'N4' | 'N3' | 'saved' | 'history' | 'test' | 'study';

/** Tab cạnh sổ: ba cấp, Đã lưu, Lịch sử; khi đang ôn hoặc kiểm tra thì thêm một tab riêng */
export function edgeTabs(active: ActiveTab, savedCount: number, go: (url: string) => void): EdgeTab[] {
  const tabs: EdgeTab[] = [
    ...LEVELS.map((level) => ({ id: level, label: level, on: active === level, onSelect: () => go(bookUrl({ level })) })),
    { id: 'saved', label: 'Đã lưu', count: savedCount, on: active === 'saved', onSelect: () => go('/flashcards/bookmarks') },
    { id: 'history', label: 'Lịch sử', on: active === 'history', onSelect: () => go('/flashcards/history') },
  ];
  if (active === 'study') tabs.push({ id: 'study', label: 'Ôn thẻ', on: true, onSelect: () => {} });
  if (active === 'test') tabs.push({ id: 'test', label: 'Kiểm tra', on: true, onSelect: () => {} });
  return tabs;
}
