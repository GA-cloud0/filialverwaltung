import { API } from './config.js';

const FRIST = 90000;

let token = '';
let laufend = 0;
const hoerer = { last: null, auth: null };

export function setToken(t) {
  token = t || '';
}

export function beiLast(fn) {
  hoerer.last = fn;
}

export function beiAuth(fn) {
  hoerer.auth = fn;
}

function last(delta) {
  laufend += delta;
  if (hoerer.last) hoerer.last(laufend > 0);
}

export function rid() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => ('0' + b.toString(16)).slice(-2)).join('');
}

export async function ruf(action, daten, still) {
  const body = JSON.stringify(Object.assign({ action, tok: token }, daten || {}));
  const ab = new AbortController();
  const uhr = setTimeout(() => ab.abort(), FRIST);
  if (!still) last(1);
  try {
    const antwort = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      redirect: 'follow',
      signal: ab.signal
    });
    const r = await antwort.json();
    if (r && r.code === 'auth' && hoerer.auth) hoerer.auth();
    return r;
  } catch (err) {
    return { ok: false, code: 'netz' };
  } finally {
    clearTimeout(uhr);
    if (!still) last(-1);
  }
}
