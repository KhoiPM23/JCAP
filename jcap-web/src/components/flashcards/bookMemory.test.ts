import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFirstOpenThisLogin, lastPlace, loginMark, markOpenedThisLogin, rememberPlace } from './bookMemory.ts';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

test('lần đầu sau đăng nhập thì hiện Mục lục, lần sau thì không', () => {
  const s = memory();
  assert.equal(isFirstOpenThisLogin('token-a', s), true);
  markOpenedThisLogin('token-a', s);
  assert.equal(isFirstOpenThisLogin('token-a', s), false);
});

test('đăng nhập lại (token mới) thì hiện Mục lục lần nữa', () => {
  const s = memory();
  markOpenedThisLogin('token-a', s);
  assert.equal(isFirstOpenThisLogin('token-b', s), true);
});

test('chưa đăng nhập hoặc không có bộ nhớ thì không ép mở Mục lục', () => {
  assert.equal(isFirstOpenThisLogin(null, memory()), false);
  assert.equal(isFirstOpenThisLogin('token-a', null), false);
});

test('không lưu nguyên token', () => {
  assert.notEqual(loginMark('abc.def.ghi'), 'abc.def.ghi');
  assert.equal(loginMark('x'), loginMark('x'));
});

test('nhớ trang gần nhất và Mục lục đang mở', () => {
  const s = memory();
  assert.equal(lastPlace('t', s), null);
  rememberPlace('t', { url: '/flashcards?cap=N5&chuDe=6-vocabulary', toc: false }, s);
  assert.deepEqual(lastPlace('t', s), { url: '/flashcards?cap=N5&chuDe=6-vocabulary', toc: false });
  rememberPlace('t', { url: '/flashcards?cap=N4', toc: true }, s);
  assert.deepEqual(lastPlace('t', s), { url: '/flashcards?cap=N4', toc: true });
});

test('trang gần nhất của phiên đăng nhập khác thì bỏ qua', () => {
  const s = memory();
  rememberPlace('t1', { url: '/flashcards/bookmarks', toc: false }, s);
  assert.equal(lastPlace('t2', s), null);
});

test('bỏ qua đường dẫn ngoài sổ, dữ liệu hỏng và trang đầu không có gì để khôi phục', () => {
  const s = memory();
  rememberPlace('t', { url: '/scenarios', toc: false }, s);
  assert.equal(lastPlace('t', s), null);
  s.setItem('jcap_fc_last_page', '{hỏng');
  assert.equal(lastPlace('t', s), null);
  rememberPlace('t', { url: '/flashcards', toc: false }, s);
  assert.equal(lastPlace('t', s), null);
});
