import { useCallback, useEffect, useRef, useState } from 'react';
import { flashcardService } from '../services/flashcardService';
import { flashcardQuizService } from '../services/flashcardQuizService';
import { getDemoSetDetail } from '../views/self-study/demoFlashcardData';
import { LOCAL_SAVED_KEY, mergeBookmarks } from '../components/flashcards/bookLogic';
import type { BookmarkItem, FlashcardContentType, FlashcardQuota, FlashcardSetDetail, FlashcardSetSummary } from '../types/flashcard';
import type { FlashcardQuizHistoryItem } from '../types/flashcardQuiz';

export type LoadStatus = 'loading' | 'ok' | 'error';
export type DetailEntry = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ok'; data: FlashcardSetDetail };

const readLocal = () => {
  try {
    return localStorage.getItem(LOCAL_SAVED_KEY);
  } catch {
    return null;
  }
};

/** Dữ liệu của cuốn sổ: danh sách bộ, hạn mức, thẻ đã lưu, bài kiểm tra gần đây và thẻ của từng bộ (lưu tạm) */
export function useFlashcardBook() {
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [sets, setSets] = useState<FlashcardSetSummary[]>([]);
  const [quota, setQuota] = useState<FlashcardQuota | null>(null);
  const [tests, setTests] = useState<FlashcardQuizHistoryItem[]>([]);
  const [saved, setSaved] = useState<BookmarkItem[]>([]);
  const [savedStatus, setSavedStatus] = useState<LoadStatus>('loading');
  const [details, setDetails] = useState<Record<string, DetailEntry>>({});
  /** Bộ đang tải hoặc đã có trong bộ nhớ tạm */
  const pending = useRef(new Set<string>());
  const cached = useRef(new Set<string>());
  const loadId = useRef(0);

  const reload = useCallback(async (silent = false) => {
    const id = ++loadId.current;
    if (!silent) setStatus('loading');
    const [setsRes, quotaRes] = await Promise.all([flashcardService.getSets(), flashcardService.getDailyQuota()]);
    if (id !== loadId.current) return;
    setQuota(quotaRes.success && quotaRes.data ? quotaRes.data : null);
    if (setsRes.success && Array.isArray(setsRes.data)) {
      setSets(setsRes.data);
      setStatus('ok');
    } else if (!silent) {
      setStatus('error');
    }
    const history = await flashcardQuizService.getHistory();
    if (id === loadId.current && history.success && Array.isArray(history.data)) setTests(history.data);
  }, []);

  const reloadSaved = useCallback(async () => {
    const res = await flashcardService.getBookmarks();
    const items = res.success && res.data && Array.isArray(res.data.items) ? res.data.items : [];
    const merged = mergeBookmarks(items, readLocal());
    setSaved(merged);
    setSavedStatus(res.success || merged.length > 0 ? 'ok' : 'error');
  }, []);

  useEffect(() => {
    void reload();
    void reloadSaved();
  }, [reload, reloadSaved]);

  useEffect(() => {
    const onProfile = (e: Event) => {
      const balance = (e as CustomEvent).detail?.creditBalance;
      if (typeof balance === 'number') setQuota((q) => (q ? { ...q, userCreditBalance: balance } : q));
    };
    const onSaved = () => void reloadSaved();
    window.addEventListener('jcap_profile_updated', onProfile);
    window.addEventListener('jcap_bookmarks_updated', onSaved);
    return () => {
      window.removeEventListener('jcap_profile_updated', onProfile);
      window.removeEventListener('jcap_bookmarks_updated', onSaved);
    };
  }, [reloadSaved]);

  const loadDetail = useCallback(async (key: string, topicId: string, contentType: FlashcardContentType, force = false) => {
    if (pending.current.has(key) || (cached.current.has(key) && !force)) return;
    if (topicId === 'demo') {
      cached.current.add(key);
      setDetails((d) => ({ ...d, [key]: { status: 'ok', data: getDemoSetDetail(contentType) } }));
      return;
    }
    pending.current.add(key);
    setDetails((d) => (d[key]?.status === 'ok' ? d : { ...d, [key]: { status: 'loading' } }));
    const res = await flashcardService.getSetDetail(Number(topicId), contentType);
    pending.current.delete(key);
    if (res.success && res.data) cached.current.add(key);
    setDetails((d) => ({
      ...d,
      [key]: res.success && res.data ? { status: 'ok', data: res.data } : { status: 'error', message: res.message || 'Không tải được các thẻ của bộ này.' },
    }));
  }, []);

  /** Đổi trạng thái lưu của một thẻ trong bộ đã tải: đổi ngay, lỗi thì trả lại */
  const toggleCardSaved = useCallback(
    async (key: string, itemType: FlashcardContentType, itemId: number) => {
      let before = false;
      const apply = (value: boolean) =>
        setDetails((d) => {
          const entry = d[key];
          if (entry?.status !== 'ok') return d;
          const cards = entry.data.cards.map((c) => (c.itemId === itemId && c.itemType === itemType ? { ...c, isBookmarked: value } : c));
          return { ...d, [key]: { status: 'ok', data: { ...entry.data, cards } } };
        });
      const entry = details[key];
      if (entry?.status === 'ok') before = !!entry.data.cards.find((c) => c.itemId === itemId && c.itemType === itemType)?.isBookmarked;
      apply(!before);
      if (key.startsWith('demo-')) return { ok: true, saved: !before };
      const res = await flashcardService.toggleBookmark(itemType, itemId);
      if (!res.success) {
        apply(before);
        return { ok: false, saved: before, message: res.message };
      }
      const now = res.data ? res.data.isBookmarked : !before;
      apply(now);
      void reloadSaved();
      return { ok: true, saved: now };
    },
    [details, reloadSaved],
  );

  /** Sau khi ôn hoặc kiểm tra: số liệu đã đổi, tải lại ngầm và bỏ thẻ đã lưu tạm */
  const refresh = useCallback(async () => {
    setDetails({});
    pending.current.clear();
    cached.current.clear();
    await Promise.all([reload(true), reloadSaved()]);
  }, [reload, reloadSaved]);

  return { status, sets, quota, setQuota, tests, saved, setSaved, savedStatus, reloadSaved, details, loadDetail, toggleCardSaved, reload, refresh };
}

export type FlashcardBookData = ReturnType<typeof useFlashcardBook>;
