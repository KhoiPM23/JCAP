import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shareInFlight } from './shareInFlight.ts';

test('hai lời gọi cùng khoá khi lời đầu chưa xong: chỉ chạy một lần, cùng kết quả', async () => {
  let calls = 0;
  const run = () => new Promise<number>((r) => { calls++; setTimeout(() => r(42), 5); });
  const [a, b] = await Promise.all([shareInFlight('k', run), shareInFlight('k', run)]);
  assert.equal(calls, 1);
  assert.equal(a, 42);
  assert.equal(b, 42);
});

test('xong rồi thì lời gọi sau chạy lại; khoá khác chạy riêng; lỗi cũng được nhả khoá', async () => {
  let calls = 0;
  const run = async () => ++calls;
  await shareInFlight('k', run);
  await shareInFlight('k', run);
  await shareInFlight('khac', run);
  assert.equal(calls, 3);
  await assert.rejects(shareInFlight('loi', async () => { throw new Error('x'); }));
  assert.equal(await shareInFlight('loi', async () => 'ok'), 'ok');
});
