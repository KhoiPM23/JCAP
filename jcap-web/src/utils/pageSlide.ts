/**
 * Chuyển cảnh giữa danh sách Kết quả và trang chi tiết (HANDOFF 9m "Chuyển động"):
 * trang cũ trượt ra 0,18s rồi mới điều hướng; trang mới đọc `state.slide` để trượt vào 0,36s.
 * Vào chi tiết thì từ phải, về danh sách thì từ trái. Tắt khi prefers-reduced-motion.
 */
export type SlideIn = 'in-r' | 'in-l';

const calm = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/** Cho phần tử rời đi (thêm lớp `cls`) rồi mới chạy `then` */
export function slideOut(el: Element | null, cls: string, then: () => void, ms = 180): void {
  if (!el || calm()) {
    then();
    return;
  }
  el.classList.add(cls);
  window.setTimeout(then, ms);
}

/** Lớp trượt vào từ state điều hướng (chỉ nhận hai giá trị hợp lệ) */
export function slideInClass(state: unknown, prefix: string): string {
  const v = (state as { slide?: unknown } | null)?.slide;
  return v === 'in-r' || v === 'in-l' ? ` ${prefix}-${v}` : '';
}
