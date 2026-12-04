/**
 * Cách hiển thị dùng chung cho trang Kết quả (HANDOFF mục 9f).
 */

/** Chữ Hán biểu trưng tình huống. "hỏi đường" phải xét trước "ga" (câu "Hỏi đường ra ga"). */
export function scenarioEmblem(title: string): string {
  const t = (title || '').toLowerCase();
  if (/hỏi đường|chỉ đường/.test(t)) return '道';
  if (/quán|món|nhà hàng|ramen|cà phê/.test(t)) return '食';
  if (/ga |nhà ga|tàu|sân bay|vé/.test(t)) return '駅';
  if (/cửa hàng|mua đồ|mua sắm|siêu thị|konbini/.test(t)) return '店';
  if (/khách sạn|nhận phòng|đặt phòng/.test(t)) return '宿';
  if (/khám|bệnh|thuốc/.test(t)) return '医';
  return '会';
}

const pad = (n: number) => String(n).padStart(2, '0');

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * Thời điểm thân thiện theo giờ máy người dùng: "Hôm nay, 21:40", "Hôm qua, 20:15",
 * ngày cũ hơn "18/11, 22:02", khác năm "18/11/2025, 22:02".
 */
export function friendlyDateTime(value: string | Date | null | undefined, now: Date = new Date()): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (sameDay(d, now)) return `Hôm nay, ${time}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(d, yesterday)) return `Hôm qua, ${time}`;
  const day = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  return d.getFullYear() === now.getFullYear() ? `${day}, ${time}` : `${day}/${d.getFullYear()}, ${time}`;
}

/** Mức của một kỹ năng hoặc một điểm: ≥ 80 Tốt, ≥ 60 Khá, còn lại Cần luyện thêm */
export function skillLevel(value: number): { label: string; tone: 'good' | 'mid' | 'low' } {
  if (value >= 80) return { label: 'Tốt', tone: 'good' };
  if (value >= 60) return { label: 'Khá', tone: 'mid' };
  return { label: 'Cần luyện thêm', tone: 'low' };
}

export type TimeGroup = 'Hôm nay' | 'Hôm qua' | 'Tuần này' | 'Trước đó';
export const TIME_GROUPS: TimeGroup[] = ['Hôm nay', 'Hôm qua', 'Tuần này', 'Trước đó'];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Nhóm theo thời gian (giờ máy người dùng). "Tuần này" tính từ thứ Hai của tuần hiện tại. */
export function timeGroup(value: string | Date, now: Date = new Date()): TimeGroup {
  const d = value instanceof Date ? value : new Date(value);
  const today = startOfDay(now);
  const day = startOfDay(d);
  const diff = Math.round((today.getTime() - day.getTime()) / 86400000);
  if (diff <= 0) return 'Hôm nay';
  if (diff === 1) return 'Hôm qua';
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  return day >= monday ? 'Tuần này' : 'Trước đó';
}

/** Giờ trên dòng danh sách: "21:40" cho hôm nay và hôm qua, "18/11, 22:02" cho ngày cũ hơn (khác năm thì thêm năm) */
export function rowTime(value: string | Date, now: Date = new Date()): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const g = timeGroup(d, now);
  if (g === 'Hôm nay' || g === 'Hôm qua') return time;
  const day = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  return d.getFullYear() === now.getFullYear() ? `${day}, ${time}` : `${day}/${d.getFullYear()}, ${time}`;
}

/** Gom các dòng theo nhóm thời gian, giữ thứ tự nhóm và thứ tự dòng */
export function groupByTime<T>(items: T[], dateOf: (item: T) => string, now: Date = new Date()): Array<{ name: TimeGroup; items: T[] }> {
  const map = new Map<TimeGroup, T[]>();
  for (const it of items) {
    const g = timeGroup(dateOf(it), now);
    map.set(g, [...(map.get(g) ?? []), it]);
  }
  return TIME_GROUPS.filter((g) => map.has(g)).map((name) => ({ name, items: map.get(name)! }));
}

/** Hạng Shadowing: S ≥ 90 Rất xuất sắc, A ≥ 80 Rất tốt, B ≥ 65 Khá, C Cần luyện thêm */
export function shadowingRank(score: number): string {
  if (score >= 90) return 'Hạng S · Rất xuất sắc';
  if (score >= 80) return 'Hạng A · Rất tốt';
  if (score >= 65) return 'Hạng B · Khá';
  return 'Hạng C · Cần luyện thêm';
}
