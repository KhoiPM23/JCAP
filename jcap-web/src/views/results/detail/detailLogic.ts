/**
 * Logic thuần của trang chi tiết một buổi Hội thoại AI (HANDOFF 9m, vòng 4 hướng B).
 * Không gọi API, không đụng DOM, để kiểm thử được bằng node --test.
 */
import type { LinguisticFeedbackDto, RoleplayMessageDto, SpeechDeliveryMetricsDto } from '../../../types/roleplay';

export type TurnStatus = 'good' | 'warning' | 'error';

export const isUserMessage = (m: Pick<RoleplayMessageDto, 'sender'>) => {
  const s = (m.sender || '').toLowerCase().trim();
  return s === 'user' || s === 'learner' || s === 'me';
};

/** Mức của một lượt nói từ đánh giá: lỗi → Cần sửa, cảnh báo → Cần chú ý, còn lại đạt chuẩn */
export function turnStatus(fb?: Pick<LinguisticFeedbackDto, 'quickStatus' | 'status'> | null): TurnStatus {
  const s = (fb?.quickStatus || fb?.status || 'good').toLowerCase();
  if (s === 'error' || s === 'bad' || s === 'danger') return 'error';
  if (s === 'warning' || s === 'warn') return 'warning';
  return 'good';
}

export const LEVEL_VIEW: Record<TurnStatus, { word: string; cls: 'low' | 'mid' | 'good' }> = {
  error: { word: 'Cần sửa', cls: 'low' },
  warning: { word: 'Cần chú ý', cls: 'mid' },
  good: { word: 'Đạt chuẩn', cls: 'good' },
};

export interface UserTurn {
  /** Số thứ tự lượt nói của học viên, từ 1 */
  n: number;
  message: RoleplayMessageDto;
  /** Câu nhân vật nói ngay trước lượt này */
  prompt?: RoleplayMessageDto;
  status: TurnStatus;
}

/** Các lượt nói của học viên kèm câu hỏi của nhân vật ngay trước đó */
export function buildUserTurns(messages: RoleplayMessageDto[] = []): UserTurn[] {
  const turns: UserTurn[] = [];
  let lastAi: RoleplayMessageDto | undefined;
  for (const m of messages) {
    if (isUserMessage(m)) {
      turns.push({ n: turns.length + 1, message: m, prompt: lastAi, status: turnStatus(m.linguisticFeedback) });
    } else lastAi = m;
  }
  return turns;
}

/** Tối đa max lượt cần lưu ý, "Cần sửa" trước "Cần chú ý", trong cùng mức giữ thứ tự lượt */
export function pickIssues(turns: UserTurn[], max = 3): { issues: UserTurn[]; extra: number } {
  const flagged = turns.filter((t) => t.status !== 'good');
  const ordered = [...flagged.filter((t) => t.status === 'error'), ...flagged.filter((t) => t.status === 'warning')];
  return { issues: ordered.slice(0, max), extra: Math.max(0, ordered.length - max) };
}

/** Tiêu đề tầng 2 theo số mục */
export function fixTitle(count: number, passed: boolean): string {
  if (count >= 3) return 'Ba điều nên sửa';
  if (count === 2) return 'Hai điều nên sửa';
  if (count === 1) return passed ? 'Một điều có thể hay hơn' : 'Một điều nên sửa';
  return 'Điều nên sửa';
}

/** Tiêu đề một thẻ sửa: khía cạnh lỗi đầu tiên trong đánh giá, thiếu thì dùng tóm tắt */
export function issueTitle(fb?: LinguisticFeedbackDto | null): string {
  const first = fb?.details?.find((d) => (d.type || '').toLowerCase() !== 'success');
  const raw = first?.aspect?.trim() || fb?.summary?.trim() || 'Lượt cần lưu ý';
  return raw.replace(/^\[|\]$/g, '');
}

/** "72đ · Cấp 2" khi lượt có dùng gợi ý */
export function hintText(d?: SpeechDeliveryMetricsDto | null): string | null {
  if (!d?.hintLevelUsed || d.hintLevelUsed <= 0) return null;
  const score = typeof d.turnAutonomyScore === 'number' ? `${Math.round(d.turnAutonomyScore)}đ · ` : '';
  return `${score}Cấp ${d.hintLevelUsed}`;
}

export const isVoiceTurn = (d?: SpeechDeliveryMetricsDto | null) => Boolean(d && !d.isTextInput && (d.speechConfidence ?? 0) > 0);

export function paceWord(pace?: number | null): string | null {
  if (typeof pace !== 'number' || pace <= 0) return null;
  return pace < 2.5 ? 'Chậm' : pace <= 5 ? 'Vừa phải' : 'Nhanh';
}

const vnNum = (n: number, digits = 1) => n.toFixed(digits).replace('.', ',');

/** Dòng số liệu một lượt: "Nói qua micro · Độ rõ 82% · Phản xạ 3,4 giây · Nhịp vừa phải" */
export function metricsLine(d?: SpeechDeliveryMetricsDto | null): string {
  if (!isVoiceTurn(d)) return 'Nhập bàn phím · Không có số liệu giọng nói';
  const parts = ['Nói qua micro'];
  if (typeof d!.speechConfidence === 'number') {
    parts.push(`Độ rõ ${Math.round(d!.speechConfidence <= 1 ? d!.speechConfidence * 100 : d!.speechConfidence)}%`);
  }
  if (typeof d!.responseLatencySeconds === 'number' && d!.responseLatencySeconds > 0) parts.push(`Phản xạ ${vnNum(d!.responseLatencySeconds)} giây`);
  const pw = paceWord(d!.speechPace);
  if (pw) parts.push(`Nhịp ${pw.toLowerCase()}`);
  return parts.join(' · ');
}

/** Nhãn so với lần trước */
export function deltaChip(prev: number | null | undefined, delta: number, isRecord: boolean): { cls: 'up' | 'eq' | 'dn' | 'first'; icon: string; text: string } {
  if (prev === null || prev === undefined) return { cls: 'first', icon: 'flag', text: 'Lần đầu luyện tình huống này' };
  if (delta > 0) return { cls: 'up', icon: 'trending_up', text: `+${delta} so với lần trước${isRecord ? ', kỷ lục mới' : ''}` };
  if (delta < 0) return { cls: 'dn', icon: 'trending_down', text: `−${Math.abs(delta)} so với lần trước` };
  return { cls: 'eq', icon: 'trending_flat', text: 'Bằng lần trước' };
}

/** Đổi furigana dạng <ruby>漢字<rt>かんじ</rt></ruby> sang cú pháp {漢字|かんじ} của JpText; bỏ thẻ khác */
export function rubyHtmlToBraces(html?: string | null): string {
  if (!html) return '';
  return html
    .replace(/<rp>.*?<\/rp>/gi, '')
    .replace(/<ruby>\s*([^<]*?)\s*<rt>\s*([^<]*?)\s*<\/rt>\s*<\/ruby>/gi, (_m, base: string, rt: string) => (rt ? `{${base}|${rt}}` : base))
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

export type OmikujiStage = 'unclaimed' | 'shaking' | 'revealed' | 'claiming' | 'claimed' | 'error';

/** Tên Việt của quẻ */
export const OMIKUJI_VI: Record<string, string> = {
  大吉: 'Đại cát',
  中吉: 'Trung cát',
  小吉: 'Tiểu cát',
  吉: 'Cát',
  末吉: 'Mạt cát',
  凶: 'Hung',
};
