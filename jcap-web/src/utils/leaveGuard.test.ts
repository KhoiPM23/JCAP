import assert from 'node:assert/strict';
import { test } from 'node:test';
import { internalLinkTarget, requestLeave, setLeaveGuard } from './leaveGuard.ts';

test('không có chặn thì đi luôn; có chặn thì hỏi chặn, gỡ xong thì đi luôn', () => {
  assert.equal(requestLeave('/'), true);
  const asked: string[] = [];
  const off = setLeaveGuard((d) => { asked.push(d); return false; });
  assert.equal(requestLeave('/scenarios'), false);
  assert.deepEqual(asked, ['/scenarios']);
  off();
  assert.equal(requestLeave('/scenarios'), true);
});

test('gỡ chặn cũ không gỡ nhầm chặn mới', () => {
  const offOld = setLeaveGuard(() => false);
  const offNew = setLeaveGuard(() => false);
  offOld();
  assert.equal(requestLeave('/x'), false);
  offNew();
  assert.equal(requestLeave('/x'), true);
});

test('chỉ chặn liên kết điều hướng trong app', () => {
  const o = 'http://localhost:5173';
  const here = '/flashcards/study/49/vocabulary';
  assert.equal(internalLinkTarget({ href: `${o}/scenarios` }, o, here), '/scenarios');
  assert.equal(internalLinkTarget({ href: '/roleplay/results?tab=shadowing' }, o, here), '/roleplay/results?tab=shadowing');
  assert.equal(internalLinkTarget({ href: 'https://example.com/a' }, o, here), null);
  assert.equal(internalLinkTarget({ href: `${o}/a`, target: '_blank' }, o, here), null);
  assert.equal(internalLinkTarget({ href: `${o}/a.pdf`, hasDownload: true }, o, here), null);
  assert.equal(internalLinkTarget({ href: `${o}${here}#the` }, o, here), null);
});
