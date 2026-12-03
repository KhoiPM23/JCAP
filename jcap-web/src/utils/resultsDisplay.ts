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
