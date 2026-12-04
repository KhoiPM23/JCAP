import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kanjiRankFromScore, notPassedReason, resolveRank } from './roleplayRank.ts';

test('thang hạng giống server: 極 ≥ 95, 優 ≥ 90, 良 ≥ 80, 可 ≥ 60, 研 < 60', () => {
  const cases: Array<[number, string]> = [[100, '極'], [95, '極'], [94, '優'], [90, '優'], [89, '良'], [80, '良'], [79, '可'], [60, '可'], [59, '研'], [0, '研']];
  for (const [score, code] of cases) assert.equal(kanjiRankFromScore(score), code, `điểm ${score}`);
});

test('ưu tiên hạng server gửi, tên hạng không có chữ "đạt"', () => {
  assert.deepEqual(resolveRank('良', 50), { code: '良', name: 'Tốt' });
  assert.deepEqual(resolveRank(undefined, 61), { code: '可', name: 'Khá' });
  assert.deepEqual(resolveRank('lạ', 96), { code: '極', name: 'Xuất sắc' });
  for (const score of [0, 60, 80, 90, 95]) assert.doesNotMatch(resolveRank(null, score).name, /đạt/i);
});

test('buổi điểm cao còn thiếu nhiệm vụ: nói rõ lý do chưa đạt', () => {
  assert.equal(notPassedReason(true, 85, 2, 3), null);
  assert.equal(notPassedReason(false, 85, 2, 3), 'Chưa đạt: còn 1 nhiệm vụ chưa xong');
  assert.equal(notPassedReason(false, 40, 1, 3), 'Chưa đạt: còn 2 nhiệm vụ chưa xong và điểm dưới 60');
  assert.equal(notPassedReason(false, 52, 3, 3), 'Chưa đạt: điểm 52/100, cần từ 60');
});
