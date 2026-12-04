/**
 * Chặn rời trang khi đang ở giữa một việc chưa lưu (phiên ôn thẻ, bài kiểm tra).
 * App dùng BrowserRouter nên không có useBlocker của React Router; các nút điều hướng của khung trang
 * (thanh bên) hỏi requestLeave trước khi đi, còn liên kết <a> thì được chặn chung bằng useLeaveGuard.
 * Mỗi lúc chỉ có một chặn đang bật (trang đang mở).
 */
export type LeaveGuard = (dest: string) => boolean;

let current: LeaveGuard | null = null;

/** Bật chặn; trả về hàm gỡ (chỉ gỡ nếu chặn này còn là chặn đang bật) */
export function setLeaveGuard(guard: LeaveGuard): () => void {
  current = guard;
  return () => {
    if (current === guard) current = null;
  };
}

/** Hỏi trước khi điều hướng tới dest: true là đi luôn, false là trang đang mở sẽ tự hỏi người học */
export function requestLeave(dest: string): boolean {
  return current ? current(dest) : true;
}

/**
 * Đích của một liên kết nếu bấm vào nó là điều hướng trong app (cùng origin, không mở tab mới,
 * không tải file, không phải neo trong trang). Trả về null nếu không cần chặn.
 */
export function internalLinkTarget(
  link: { href: string; target?: string; hasDownload?: boolean },
  origin: string,
  current: string,
): string | null {
  if (!link.href || link.hasDownload || (link.target && link.target !== '_self')) return null;
  let url: URL;
  try {
    url = new URL(link.href, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  const dest = url.pathname + url.search + url.hash;
  const here = new URL(current, origin);
  if (url.pathname === here.pathname && url.search === here.search) return null;
  return dest;
}
