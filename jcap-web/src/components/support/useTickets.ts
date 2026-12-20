import { useCallback, useEffect, useRef, useState } from 'react';
import type { FeedbackTicket } from '../../services/feedbackService';
import type { ApiResponse } from '../../types/auth';

const FALLBACK_REFRESH_MS = 30_000;
const WAIT_ABORT_MS = 22_000;

export type TicketUpdatesWaiter = (
  afterVersion: number,
  signal?: AbortSignal
) => Promise<{ version: number; changed: boolean } | null>;

/**
 * Danh sách phiếu: tải lần đầu, lắng nghe thay đổi tức thì bằng Long Polling (có tự phục hồi & backoff),
 * đồng bộ ngay khi quay lại tab và giữ chu kỳ dự phòng 30 giây.
 */
export function useTickets(
  load: () => Promise<ApiResponse<FeedbackTicket[]>>,
  waitForUpdates?: TicketUpdatesWaiter
) {
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [tickets, setTickets] = useState<FeedbackTicket[]>([]);
  const loadedRef = useRef(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  const waiterRef = useRef(waitForUpdates);
  waiterRef.current = waitForUpdates;
  /** Tăng sau mỗi thao tác của mình: kết quả tải bắt đầu trước đó đã cũ, bỏ qua */
  const mutationRef = useRef(0);

  const refresh = useCallback(async () => {
    const before = mutationRef.current;
    const res = await loadRef.current();
    if (before !== mutationRef.current) return;
    if (res.success && res.data) {
      loadedRef.current = true;
      setTickets(res.data);
      setStatus('ok');
    } else if (!loadedRef.current) {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void refresh();

    let disposed = false;
    let activeController: AbortController | undefined;
    let retryTimer: number | undefined;
    let retryDelay = 1000;
    let currentVersion = 0;

    async function listen() {
      const waiter = waiterRef.current;
      if (!waiter || disposed) return;

      const controller = new AbortController();
      activeController = controller;
      const abortTimer = window.setTimeout(() => controller.abort(), WAIT_ABORT_MS);

      try {
        const result = await waiter(currentVersion, controller.signal);
        if (disposed) return;

        if (result) {
          retryDelay = 1000;
          const hadChange = result.changed || (currentVersion > 0 && result.version !== currentVersion);
          currentVersion = result.version;
          if (hadChange) {
            await refresh();
          }
          if (!disposed) {
            retryTimer = window.setTimeout(() => void listen(), 50);
          }
          return;
        }
      } finally {
        window.clearTimeout(abortTimer);
      }

      if (!disposed) {
        retryTimer = window.setTimeout(() => void listen(), retryDelay);
        retryDelay = Math.min(retryDelay * 2, 10_000);
      }
    }

    if (waiterRef.current) {
      void listen();
    }

    const fallbackTimer = window.setInterval(() => void refresh(), FALLBACK_REFRESH_MS);
    const onFocus = () => void refresh();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      activeController?.abort();
      window.clearTimeout(retryTimer);
      window.clearInterval(fallbackTimer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh]);

  const retry = () => {
    setStatus('loading');
    void refresh();
  };
  /** Thêm hoặc thay một phiếu bằng bản server vừa trả về */
  const put = useCallback((ticket: FeedbackTicket) => {
    mutationRef.current += 1;
    setTickets((prev) => (prev.some((t) => t.id === ticket.id) ? prev.map((t) => (t.id === ticket.id ? ticket : t)) : [ticket, ...prev]));
  }, []);

  return { status, tickets, refresh, retry, put };
}
