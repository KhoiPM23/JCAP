import { useEffect, useRef } from 'react';
import { internalLinkTarget, setLeaveGuard } from '../utils/leaveGuard';

/**
 * Khi active: mọi cách rời trang trong app (nút thanh bên, liên kết <a> ở thanh dưới, chân trang…)
 * đều gọi onLeave(dest) thay vì đi ngay, để trang hiện hộp xác nhận và lưu phiên trước khi rời.
 * Đóng hoặc tải lại tab: trình duyệt hỏi lại (beforeunload) khi warnOnUnload.
 * Nút Back của trình duyệt không chặn được với BrowserRouter; phần lưu khi trang bị gỡ do hook phiên tự lo.
 */
export function useLeaveGuard(active: boolean, onLeave: (dest: string) => void, warnOnUnload = active) {
  const leaveRef = useRef(onLeave);
  leaveRef.current = onLeave;

  useEffect(() => {
    if (!active) return;
    const off = setLeaveGuard((dest) => {
      leaveRef.current(dest);
      return false;
    });

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      // Liên kết trong chính hộp xác nhận thì để nó tự xử lý
      if (!a || a.closest('.jc-modal')) return;
      const dest = internalLinkTarget(
        { href: a.href, target: a.target, hasDownload: a.hasAttribute('download') },
        window.location.origin,
        window.location.pathname + window.location.search,
      );
      if (!dest) return;
      e.preventDefault();
      e.stopPropagation();
      // Đóng ngăn "Thêm" của thanh dưới nếu liên kết nằm trong đó
      (a.closest('dialog[open]') as HTMLDialogElement | null)?.close();
      leaveRef.current(dest);
    };
    document.addEventListener('click', onClick, true);
    return () => {
      off();
      document.removeEventListener('click', onClick, true);
    };
  }, [active]);

  useEffect(() => {
    if (!warnOnUnload) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [warnOnUnload]);
}
