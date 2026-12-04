/**
 * Sổ nhớ mình đang ở đâu.
 * - Lần đầu mở sổ sau mỗi lần đăng nhập: trang phải là Mục lục.
 * - Rời sang mục khác (Kho học liệu, Hội thoại…) rồi quay lại: mở đúng trang xem gần nhất.
 * Mỗi lần đăng nhập có token mới, nên chỉ lưu dấu băm của token để biết dữ liệu thuộc phiên nào.
 */
type Get = Pick<Storage, 'getItem'>;
type Set = Pick<Storage, 'setItem'>;

const FIRST_KEY = 'jcap_fc_toc_login';
const LAST_KEY = 'jcap_fc_last_page';

/** Trang gần nhất: đường dẫn trong sổ và Mục lục có đang mở không */
export interface BookPlace {
  url: string;
  toc: boolean;
}

/** Băm ngắn (djb2) để không phải lưu lại token */
export function loginMark(token: string): string {
  let h = 5381;
  for (let i = 0; i < token.length; i++) h = ((h * 33) ^ token.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Đây có phải lần đầu mở sổ trong phiên đăng nhập này không */
export function isFirstOpenThisLogin(token: string | null, store: Get | null = storage('local')): boolean {
  if (!token || !store) return false;
  try {
    return store.getItem(FIRST_KEY) !== loginMark(token);
  } catch {
    return false;
  }
}

/** Ghi nhận đã mở sổ trong phiên đăng nhập này */
export function markOpenedThisLogin(token: string | null, store: Set | null = storage('local')): void {
  if (!token || !store) return;
  try {
    store.setItem(FIRST_KEY, loginMark(token));
  } catch {
    /* trình duyệt chặn bộ nhớ: lần sau vẫn hiện Mục lục, không sao */
  }
}

/** Nhớ trang đang xem (chỉ trong tab này và phiên đăng nhập này) */
export function rememberPlace(token: string | null, place: BookPlace, store: Set | null = storage('session')): void {
  if (!token || !store || !place.url.startsWith('/flashcards')) return;
  try {
    store.setItem(LAST_KEY, JSON.stringify({ m: loginMark(token), url: place.url, toc: place.toc }));
  } catch {
    /* không nhớ được thì quay lại trang đầu như cũ */
  }
}

/** Trang xem gần nhất trong phiên đăng nhập này; dữ liệu của phiên khác hoặc hỏng thì bỏ qua */
export function lastPlace(token: string | null, store: Get | null = storage('session')): BookPlace | null {
  if (!token || !store) return null;
  try {
    const v = JSON.parse(store.getItem(LAST_KEY) ?? 'null') as { m?: unknown; url?: unknown; toc?: unknown } | null;
    if (!v || v.m !== loginMark(token) || typeof v.url !== 'string' || !v.url.startsWith('/flashcards')) return null;
    if (v.url === '/flashcards' && v.toc !== true) return null;
    return { url: v.url, toc: v.toc === true };
  } catch {
    return null;
  }
}

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    if (kind === 'local') return typeof localStorage === 'undefined' ? null : localStorage;
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}
