/**
 * Hạng và trạng thái đạt của kết quả Hội thoại AI.
 * - Hạng (極 優 良 可 研) do server tính theo điểm; ở đây chỉ đặt tên tiếng Việt.
 * - Tên hạng không dùng chữ "đạt": đạt/chưa đạt là điều kiện riêng (xong hết nhiệm vụ và từ 60 điểm),
 *   nên một buổi điểm cao vẫn có thể chưa đạt.
 */
export type KanjiRankCode = '極' | '優' | '良' | '可' | '研';

const RANK_NAMES: Record<KanjiRankCode, string> = {
  極: 'Xuất sắc',
  優: 'Rất tốt',
  良: 'Tốt',
  可: 'Khá',
  研: 'Cần luyện thêm',
};

const isRankCode = (value: unknown): value is KanjiRankCode =>
  typeof value === 'string' && value in RANK_NAMES;

/** Giống RoleplayRankPolicy.KanjiRank ở server; chỉ dùng khi server chưa gửi hạng (bản cũ). */
export function kanjiRankFromScore(score: number): KanjiRankCode {
  if (score >= 95) return '極';
  if (score >= 90) return '優';
  if (score >= 80) return '良';
  if (score >= 60) return '可';
  return '研';
}

/** Hạng để hiển thị: ưu tiên hạng server gửi, thiếu thì tính theo cùng thang */
export function resolveRank(kanjiRank: string | null | undefined, score: number): { code: KanjiRankCode; name: string } {
  const code = isRankCode(kanjiRank) ? kanjiRank : kanjiRankFromScore(score);
  return { code, name: RANK_NAMES[code] };
}

/**
 * Lý do chưa đạt để ghi rõ cho học viên. null nếu buổi đã đạt.
 * Thiếu nhiệm vụ được nói trước, vì đó là lý do một buổi điểm cao vẫn chưa đạt.
 */
export function notPassedReason(
  passStatus: boolean,
  score: number,
  missionsDone: number,
  missionsTotal: number,
): string | null {
  if (passStatus) return null;
  const missing = Math.max(0, missionsTotal - missionsDone);
  if (missing > 0) {
    return score >= 60
      ? `Chưa đạt: còn ${missing} nhiệm vụ chưa xong`
      : `Chưa đạt: còn ${missing} nhiệm vụ chưa xong và điểm dưới 60`;
  }
  if (score < 60) return `Chưa đạt: điểm ${score}/100, cần từ 60`;
  return 'Chưa đạt: buổi này chưa có lượt nói nào được chấm';
}
