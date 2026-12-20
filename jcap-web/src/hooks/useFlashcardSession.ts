import { useCallback, useEffect, useRef, useState } from 'react';
import { flashcardService } from '../services/flashcardService';
import { DEMO_GRAMMAR_SET, DEMO_VOCAB_SET } from '../views/self-study/demoFlashcardData';
import { MAX_RETRIES, cardKey, extractJapaneseSentence, speakable, type StudyParams } from '../components/flashcards/study/sessionLogic';
import { speakJa } from '../components/flashcards/speech';
import { resolveApiUrl } from '../utils/apiBase';
import { shareInFlight } from '../utils/shareInFlight';
import type { FlashcardCardItem, FlashcardRating, FlashcardSession, FlashcardSessionSummary } from '../types/flashcard';

const stopSpeech = () => {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
};

/**
 * Chốt phiên dở khi rời trang mà không qua nút Thoát (Back trình duyệt, đăng xuất, đóng tab):
 * cùng API như nút Thoát (complete?isEarlyExit=true), gửi kèm keepalive để vẫn tới máy chủ khi trang đang đóng.
 * Phiên chưa đánh giá thẻ nào thì máy chủ xoá phiên rỗng; phiên đã ôn thì giữ dở và cập nhật mốc lần ôn gần nhất.
 */
function pauseSessionInBackground(sessionId: number, token: string | null) {
  try {
    void fetch(resolveApiUrl(`/api/flashcards/sessions/${sessionId}/complete?isEarlyExit=true`), {
      method: 'POST',
      keepalive: true,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }).catch(() => undefined);
  } catch {
    /* trình duyệt không gửi được: phiên vẫn dở ở máy chủ, lần mở sau dùng lại */
  }
}

/**
 * Phiên ôn thẻ: bắt đầu phiên, hàng đợi, đánh giá, Cần học lại tối đa 2 lần, Cần chú ý, ôn nhanh thẻ khó,
 * ôn thêm tự do, thoát giữa chừng và tiếp tục. Chuyển từ màn phiên ôn cũ, giữ nguyên cách gọi API.
 * Component dùng hook này được dựng lại (đổi key) mỗi lần điều hướng nên tham số không đổi trong vòng đời.
 */
export function useFlashcardSession(params: StudyParams) {
  const { isDemo, isDueReview, isBookmarkSource, isExtraPractice, studyMode, topicId, contentType } = params;

  const [session, setSession] = useState<FlashcardSession | null>(null);
  const [queue, setQueue] = useState<FlashcardCardItem[]>([]);
  const [initialKeys, setInitialKeys] = useState<string[]>([]);
  const [totalCards, setTotalCards] = useState(0);
  const [resolved, setResolved] = useState(0);
  const [index, setIndex] = useState(0);
  const [againMap, setAgainMap] = useState<Record<string, number>>({});
  const [results, setResults] = useState<Record<string, FlashcardRating>>({});
  const [leech, setLeech] = useState<FlashcardCardItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [miniRound, setMiniRound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [earlyExit, setEarlyExit] = useState(false);
  const [summary, setSummary] = useState<FlashcardSessionSummary | null>(null);
  const [counts, setCounts] = useState({ again: 0, good: 0, easy: 0 });
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  /** Token lúc mở phiên (đăng xuất xoá token trước khi trang bị gỡ) */
  const tokenRef = useRef<string | null>(null);
  /** Đã chốt phiên qua nút Thoát hoặc khi rời trang */
  const exitedRef = useRef(false);
  /** Phiên đang dở cần chốt nếu người học rời trang */
  const openRef = useRef<number | null>(null);

  const demoSet = contentType === 'Grammar' ? DEMO_GRAMMAR_SET : DEMO_VOCAB_SET;

  useEffect(() => {
    // StrictMode (bản dev) chạy effect này hai lần: lần đầu bị huỷ thì bỏ kết quả của nó
    let alive = true;
    const init = async () => {
      setLoading(true);
      setLoadError(null);
      setAgainMap({});
      setResults({});
      setLeech([]);
      setNotice(null);
      setMiniRound(false);
      setResolved(0);

      // Bộ mẫu: chạy hoàn toàn trong trình duyệt, không gọi API
      if (isDemo) {
        const cards = demoSet.cards.map((c) => ({ ...c }));
        setSession({
          sessionId: 999999,
          sourceType: 'TopicSet',
          setTitle: demoSet.title,
          contentType,
          isExtraPractice: false,
          totalCardsInSession: cards.length,
          remainingCardsCount: cards.length,
          requeuedCount: 0,
          startedAt: new Date().toISOString(),
          cards,
        });
        setQueue(cards);
        setInitialKeys(cards.map(cardKey));
        setTotalCards(cards.length);
        setIndex(0);
        setCompleted(false);
        setCounts({ again: 0, good: 0, easy: 0 });
        setLoading(false);
        return;
      }

      const request = {
        sourceType: params.sourceType,
        dailyMode: params.dailyMode,
        studyTaskId: params.studyTaskId,
        topicId: isDueReview || params.isRecommendation ? null : isBookmarkSource ? undefined : topicId,
        contentType,
        isExtraPractice,
        studyMode,
      };
      // Hai lần mở cùng lúc (StrictMode, bấm đúp) dùng chung một yêu cầu, không tạo hai phiên
      const token = localStorage.getItem('jcap_token');
      const res = await shareInFlight(`fc-start:${token}:${JSON.stringify(request)}:${reloadKey}`, () =>
        flashcardService.startSession(request),
      );
      if (!alive) return;
      if (res.success && res.data) {
        tokenRef.current = token;
        exitedRef.current = false;
        const cards = Array.isArray(res.data.cards) ? res.data.cards : [];
        const before = res.data.previouslyReviewedCount || 0;
        setSession(res.data);
        setQueue(cards);
        setInitialKeys(cards.map(cardKey));
        setTotalCards(res.data.totalCardsInSession || before + cards.length);
        setResolved(before);
        setIndex(0);
        setFlipped(false);
        setCompleted(false);
        setEarlyExit(false);
        setUnlockError(null);
      } else {
        setSession(null);
        setLoadError(res.message || 'Không bắt đầu được phiên ôn.');
      }
      setLoading(false);
    };
    void init();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey, params.dailyMode, params.studyTaskId]);

  const card: FlashcardCardItem | undefined = queue[index];
  const isGrammarCard = card ? card.itemType === 'Grammar' : contentType === 'Grammar';

  const flip = useCallback(() => {
    stopSpeech();
    setFlipped((f) => !f);
  }, []);

  useEffect(() => {
    stopSpeech();
  }, [index]);
  useEffect(() => stopSpeech, []);

  /** Nghe mẫu: ngữ pháp đọc câu ví dụ và chỉ đọc khi đã lật (tránh lộ bài), từ vựng đọc từ */
  const playTarget = useCallback(() => {
    if (!card) return;
    if (isGrammarCard) {
      if (!flipped) return;
      const { ja } = extractJapaneseSentence(card.exampleSentence);
      speakJa(speakable(ja || card.frontText));
    } else speakJa(card.frontText);
  }, [card, isGrammarCard, flipped]);

  const playExample = useCallback(() => {
    if (!card || !flipped) return;
    speakJa(speakable(extractJapaneseSentence(card.exampleSentence).ja));
  }, [card, flipped]);

  const rate = useCallback(
    async (rating: FlashcardRating) => {
      // Chỉ đánh giá sau khi đã lật thẻ; chặn bấm đúp khi đang gửi
      if (!card || !session || !flipped || pendingRef.current || completed || isExtraPractice) return;
      pendingRef.current = true;
      setPending(true);
      try {
        const key = cardKey(card);
        const before = againMap[key] || 0;
        const next = {
          again: counts.again + (rating === 'Again' ? 1 : 0),
          good: counts.good + (rating === 'Good' ? 1 : 0),
          easy: counts.easy + (rating === 'Easy' ? 1 : 0),
        };
        // Bộ mẫu và ôn nhanh thẻ khó không ghi lịch ôn
        let preview = card.intervalPreview;
        if (!isDemo && !miniRound) {
          const res = await flashcardService.rateCard(session.sessionId, { itemType: card.itemType, itemId: card.itemId, rating });
          if (!res.success) {
            setNotice(res.message || 'Không lưu được đánh giá. Vui lòng thử lại.');
            return;
          }
          if (res.data?.nextIntervalPreview) preview = res.data.nextIntervalPreview;
        }

        setCounts(next);
        setResults((r) => ({ ...r, [key]: rating }));

        let requeue = false;
        let nextLeech = leech;
        if (rating === 'Again') {
          const again = before + 1;
          setAgainMap((m) => ({ ...m, [key]: again }));
          if (again <= MAX_RETRIES) {
            requeue = true;
            setQueue((q) => [...q, { ...card, intervalPreview: preview }]);
            setNotice(null);
          } else {
            setResolved((n) => Math.min(totalCards, n + 1));
            if (!leech.some((c) => cardKey(c) === key)) {
              nextLeech = [...leech, card];
              setLeech(nextLeech);
            }
            setNotice(`“${card.frontText}” đã lặp lại quá ${MAX_RETRIES} lần và được đưa vào danh sách Cần chú ý.`);
          }
        } else {
          setResolved((n) => Math.min(totalCards, n + 1));
          setNotice(null);
        }

        const length = queue.length + (requeue ? 1 : 0);
        if (index + 1 < length) {
          setFlipped(false);
          setIndex((i) => i + 1);
        } else {
          setCompleted(true);
          if (isDemo || miniRound) {
            setSummary({
              sessionId: 999999,
              sourceType: 'TopicSet',
              setTitle: demoSet.title,
              contentType,
              isExtraPractice: false,
              startedAt: new Date().toISOString(),
              endedAt: new Date().toISOString(),
              totalReviewed: next.again + next.good + next.easy,
              againCount: next.again,
              goodCount: next.good,
              easyCount: next.easy,
              difficultItems: [],
              durationSeconds: 0,
            });
          } else {
            const res = await flashcardService.getSessionSummary(session.sessionId);
            if (res.success && res.data) setSummary(res.data);
          }
        }
      } finally {
        pendingRef.current = false;
        setPending(false);
      }
    },
    [card, session, flipped, completed, isExtraPractice, againMap, counts, isDemo, miniRound, leech, queue.length, index, totalCards, demoSet.title, contentType],
  );

  /** Ôn nhanh các thẻ Cần chú ý: miễn phí, không đổi lịch ôn */
  const startMiniRound = useCallback(() => {
    if (leech.length === 0) return;
    setQueue([...leech]);
    setInitialKeys(leech.map(cardKey));
    setResults({});
    setTotalCards(leech.length);
    setResolved(0);
    setIndex(0);
    setAgainMap({});
    setNotice(null);
    setMiniRound(true);
    setCompleted(false);
    setEarlyExit(false);
    setFlipped(false);
  }, [leech]);

  const previous = useCallback(() => {
    if (index === 0) return;
    setIndex((i) => i - 1);
    setFlipped(false);
  }, [index]);

  const finishExtra = useCallback(async () => {
    if (session?.sessionId && !isDemo) {
      const res = await flashcardService.getSessionSummary(session.sessionId);
      if (res.success && res.data) setSummary(res.data);
    }
    setCompleted(true);
  }, [session, isDemo]);

  const forward = useCallback(() => {
    if (session?.sessionId && card && !isDemo) {
      // Ghi lại thẻ đã xem của phiên ôn tự do (máy chủ không đổi lịch ôn cho phiên này)
      void flashcardService.rateCard(session.sessionId, { itemId: card.itemId, itemType: card.itemType, rating: 'Good' });
    }
    if (index < queue.length - 1) {
      setIndex((i) => i + 1);
      setFlipped(false);
    } else void finishExtra();
  }, [session, card, isDemo, index, queue.length, finishExtra]);

  const toggleBookmark = useCallback(async () => {
    if (!card) return;
    const key = cardKey(card);
    const before = !!card.isBookmarked;
    const apply = (value: boolean) => setQueue((q) => q.map((c) => (cardKey(c) === key ? { ...c, isBookmarked: value } : c)));
    apply(!before);
    if (isDemo) return;
    const res = await flashcardService.toggleBookmark(card.itemType, card.itemId);
    if (!res.success) apply(before);
    else if (res.data) apply(res.data.isBookmarked);
  }, [card, isDemo]);

  const rated = counts.again + counts.good + counts.easy;

  useEffect(() => {
    openRef.current = session?.sessionId && !isDemo && !completed && !miniRound ? session.sessionId : null;
  }, [session, isDemo, completed, miniRound]);

  // Rời phiên không qua nút Thoát: trang bị gỡ (Back, đăng xuất) hoặc tab đóng
  useEffect(() => {
    const flush = () => {
      if (openRef.current && !exitedRef.current) {
        exitedRef.current = true;
        pauseSessionInBackground(openRef.current, tokenRef.current);
      }
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) exitedRef.current = false; // quay lại từ bộ nhớ đệm trang: phiên vẫn mở ở máy chủ
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('pageshow', onPageShow);
      flush();
    };
  }, []);
  /** Đã có gì để mất khi rời phiên chưa */
  const hasProgress = !completed && (isExtraPractice ? index > 0 : rated > 0);

  const clearNotice = useCallback(() => setNotice(null), []);

  /** Thoát phiên. 'paused': đã chốt phiên dở và hiện màn Tạm dừng; 'leave': rời hẳn */
  const exit = useCallback(async (): Promise<'paused' | 'leave' | 'end'> => {
    if (completed || isDemo) return 'leave';
    // Ôn nhanh thẻ khó nằm sau một phiên đã xong: quay về màn kết thúc, không chốt lại phiên
    if (miniRound) {
      setCompleted(true);
      return 'end';
    }
    exitedRef.current = true;
    if (rated === 0) {
      // Chưa đánh giá thẻ nào: dọn phiên rỗng
      if (session?.sessionId) await flashcardService.getSessionSummary(session.sessionId, true);
      return 'leave';
    }
    if (session?.sessionId) {
      const res = await flashcardService.getSessionSummary(session.sessionId, true);
      if (res.success && res.data) setSummary(res.data);
    }
    setEarlyExit(true);
    setCompleted(true);
    return 'paused';
  }, [completed, isDemo, miniRound, rated, session]);

  const resume = useCallback(() => {
    exitedRef.current = false;
    setCompleted(false);
    setEarlyExit(false);
  }, []);

  const unlockQuota = useCallback(async () => {
    setUnlocking(true);
    setUnlockError(null);
    const res = await flashcardService.unlockExtraNewCards();
    setUnlocking(false);
    if (res.success) setReloadKey((k) => k + 1);
    else setUnlockError(res.message || 'Không mở thêm được thẻ mới.');
  }, []);

  return {
    session, loading, loadError, queue, initialKeys, totalCards, resolved, index, card, isGrammarCard, againMap, results,
    leech, notice, clearNotice, miniRound, flipped, flip, completed, earlyExit, summary, counts,
    pending, hasProgress, rate, previous, forward, finishExtra, toggleBookmark, playTarget, playExample, startMiniRound,
    exit, resume, unlocking, unlockError, unlockQuota, reload: () => setReloadKey((k) => k + 1),
  };
}

export type FlashcardSessionState = ReturnType<typeof useFlashcardSession>;
