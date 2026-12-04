import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildUserTurns, deltaChip, fixTitle, hintText, issueTitle, metricsLine, pickIssues, rubyHtmlToBraces, turnStatus } from './detailLogic.ts';

const ai = (id: number, jp: string) => ({ id, sender: 'Ai', japaneseText: jp, createdAt: '' });
const me = (id: number, status: string, aspect = 'Ngữ pháp') => ({
  id, sender: 'User', japaneseText: 'x', createdAt: '',
  linguisticFeedback: { summary: 's', quickStatus: status, details: [{ type: 'success', aspect: 'Tốt', comment: '' }, { type: 'error', aspect, comment: 'c' }] },
});

test('lượt nói kèm câu hỏi của nhân vật ngay trước đó', () => {
  const turns = buildUserTurns([ai(1, 'A'), me(2, 'good'), ai(3, 'B'), me(4, 'warning'), me(5, 'error')] as any);
  assert.deepEqual(turns.map((t) => [t.n, t.prompt?.japaneseText, t.status]), [[1, 'A', 'good'], [2, 'B', 'warning'], [3, 'B', 'error']]);
});

test('tối đa 3 điều nên sửa, Cần sửa trước Cần chú ý', () => {
  const turns = buildUserTurns([me(1, 'warning'), me(2, 'error'), me(3, 'warning'), me(4, 'error'), me(5, 'good'), me(6, 'warning')] as any);
  const { issues, extra } = pickIssues(turns);
  assert.deepEqual(issues.map((t) => t.n), [2, 4, 1]);
  assert.equal(extra, 2);
});

test('tiêu đề tầng 2 và thẻ sửa', () => {
  assert.equal(fixTitle(3, false), 'Ba điều nên sửa');
  assert.equal(fixTitle(2, true), 'Hai điều nên sửa');
  assert.equal(fixTitle(1, true), 'Một điều có thể hay hơn');
  assert.equal(issueTitle(me(1, 'error', 'Sai dạng của tính từ い').linguisticFeedback as any), 'Sai dạng của tính từ い');
  assert.equal(turnStatus({ status: 'Error' }), 'error');
});

test('số liệu giọng nói, gợi ý và so với lần trước', () => {
  assert.equal(metricsLine({ isTextInput: true }), 'Nhập bàn phím · Không có số liệu giọng nói');
  assert.equal(metricsLine({ speechConfidence: 0.82, responseLatencySeconds: 3.4, speechPace: 3 }), 'Nói qua micro · Độ rõ 82% · Phản xạ 3,4 giây · Nhịp vừa phải');
  assert.equal(hintText({ hintLevelUsed: 2, turnAutonomyScore: 72 }), '72đ · Cấp 2');
  assert.equal(hintText({ hintLevelUsed: 0 }), null);
  assert.equal(deltaChip(undefined, 0, false).text, 'Lần đầu luyện tình huống này');
  assert.equal(deltaChip(60, 14, true).text, '+14 so với lần trước, kỷ lục mới');
  assert.equal(deltaChip(60, -9, false).text, '−9 so với lần trước');
  assert.equal(deltaChip(60, 0, false).cls, 'eq');
});

test('furigana ruby sang cú pháp JpText', () => {
  assert.equal(rubyHtmlToBraces('<ruby>一人<rt>ひとり</rt></ruby>です。'), '{一人|ひとり}です。');
  assert.equal(rubyHtmlToBraces('<span><ruby>注文<rp>(</rp><rt>ちゅうもん</rt><rp>)</rp></ruby></span>'), '{注文|ちゅうもん}');
});
