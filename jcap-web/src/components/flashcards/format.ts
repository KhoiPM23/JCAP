/** Định dạng ngày giờ, thời lượng dùng chung cho Flashcard (giờ Việt Nam) */

const VN = 'Asia/Ho_Chi_Minh';
const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/** API trả giờ UTC, có lúc thiếu chữ Z */
export function parseApiDate(value: string): Date {
  return new Date(value.endsWith('Z') || /[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);
}

/** Các phần ngày theo giờ Việt Nam (UTC+7, không đổi mùa) */
function vnParts(date: Date) {
  const d = new Date(date.getTime() + 7 * 3600 * 1000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay() };
}

export function vnDayKey(date: Date): string {
  const p = vnParts(date);
  return `${p.y}-${p.m}-${p.d}`;
}

/** "Thứ Hai, 30 tháng 11" */
export function todayLabel(now: Date): string {
  const p = vnParts(now);
  return `${WEEKDAYS[p.wd]}, ${p.d} tháng ${p.m}`;
}

/** "03/12" */
export function shortDate(value: string): string {
  const p = vnParts(parseApiDate(value));
  return `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}`;
}

export function formatVnDate(value: string): string {
  return parseApiDate(value).toLocaleDateString('vi-VN', { timeZone: VN, day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatVnDateTime(value?: string | null): string {
  if (!value) return '';
  return parseApiDate(value).toLocaleString('vi-VN', {
    timeZone: VN,
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/** "6 phút 12 giây", "45 giây" */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (!m) return `${s} giây`;
  return s ? `${m} phút ${s} giây` : `${m} phút`;
}

/** "03:07" cho đồng hồ làm bài */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
