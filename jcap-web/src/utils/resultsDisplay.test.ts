import assert from 'node:assert/strict';
import { test } from 'node:test';
import { friendlyDateTime, scenarioEmblem, skillLevel } from './resultsDisplay.ts';

test('chữ Hán biểu trưng: "hỏi đường" xét trước "ga"', () => {
  assert.equal(scenarioEmblem('Hỏi đường ra nhà ga'), '道');
  assert.equal(scenarioEmblem('Mua vé tàu ở nhà ga'), '駅');
  assert.equal(scenarioEmblem('Gọi món tại quán Ramen'), '食');
  assert.equal(scenarioEmblem('Nhận phòng khách sạn'), '宿');
  assert.equal(scenarioEmblem('Phỏng vấn làm thêm'), '会');
});

test('thời điểm thân thiện theo giờ máy', () => {
  const now = new Date(2026, 11, 3, 15, 0);
  assert.equal(friendlyDateTime(new Date(2026, 11, 3, 9, 5), now), 'Hôm nay, 09:05');
  assert.equal(friendlyDateTime(new Date(2026, 11, 2, 21, 40), now), 'Hôm qua, 21:40');
  assert.equal(friendlyDateTime(new Date(2026, 10, 18, 22, 2), now), '18/11, 22:02');
  assert.equal(friendlyDateTime(new Date(2025, 10, 18, 22, 2), now), '18/11/2025, 22:02');
  // đầu tháng: hôm qua là ngày cuối tháng trước
  assert.equal(friendlyDateTime(new Date(2026, 10, 30, 8, 0), new Date(2026, 11, 1, 8, 0)), 'Hôm qua, 08:00');
  assert.equal(friendlyDateTime('không phải ngày'), '');
});

test('mức kỹ năng', () => {
  assert.deepEqual(skillLevel(80), { label: 'Tốt', tone: 'good' });
  assert.deepEqual(skillLevel(60), { label: 'Khá', tone: 'mid' });
  assert.deepEqual(skillLevel(59), { label: 'Cần luyện thêm', tone: 'low' });
});
