// 변경내역서 확정 비밀번호 — 숫자 4자리를 그대로 저장하지 않고 풀 수 없는 값(해시)으로 바꿔 둔다
import { adminUser, loginName } from '../auth';
import type { LockLog, Work } from '../model/work';

const K = (() => { const out: number[] = []; let n = 2; while (out.length < 64) { let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { p = false; break; } if (p) out.push(Math.floor((Math.cbrt(n) % 1) * 2 ** 32)); n++; } return out; })();
/** SHA-256 (http 로 연 화면에서는 브라우저 암호 기능을 못 써서 직접 계산) */
export function sha256(text: string): string {
  const b = new TextEncoder().encode(text), len = ((b.length + 8) >> 6 << 4) + 16, w = new Array<number>(len).fill(0);
  b.forEach((x, i) => { w[i >> 2] |= x << (24 - (i % 4) * 8); });
  w[b.length >> 2] |= 0x80 << (24 - (b.length % 4) * 8); w[len - 1] = b.length * 8;
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], r = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < len; o += 16) {
    const m = w.slice(o, o + 16); let [A, B, C, D, E, F, G, I] = H;
    for (let i = 0; i < 64; i++) {
      if (i >= 16) { const x = m[i - 15], y = m[i - 2]; m[i] = (m[i - 16] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + m[i - 7] + (r(y, 17) ^ r(y, 19) ^ (y >>> 10))) | 0; }
      const t1 = (I + (r(E, 6) ^ r(E, 11) ^ r(E, 25)) + ((E & F) ^ (~E & G)) + K[i] + m[i]) | 0, t2 = ((r(A, 2) ^ r(A, 13) ^ r(A, 22)) + ((A & B) ^ (A & C) ^ (B & C))) | 0;
      I = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
    }
    [A, B, C, D, E, F, G, I].forEach((x, i) => { H[i] = (H[i] + x) | 0; });
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
export const hashPin = (salt: string, pin: string) => { let h = `${salt}:${pin}`; for (let i = 0; i < 500; i++) h = sha256(h); return h; };
export const me = () => loginName() || '알 수 없음';
/** 회사 관리자 · 시스템 관리자 */
export const isAdmin = adminUser;
export const stamp = () => { const d = new Date(), z = (v: number) => String(v).padStart(2, '0'); return `${d.getFullYear()}.${z(d.getMonth() + 1)}.${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
export const log = (w: Work, what: string): LockLog[] => [{ at: stamp(), who: me(), what }, ...w.log];
export function newLock(pin: string, by = me()): NonNullable<Work['lock']> { const salt = Math.random().toString(36).slice(2) + Date.now().toString(36); return { salt, hash: hashPin(salt, pin), by, at: stamp() }; }

/** 틀리면 횟수를 세고, 5번 틀리면 5분 동안 막는다 */
export const MAX = 5, WAIT = 5 * 60_000;
export function tryPin(w: Work, pin: string, now = Date.now()): { ok: boolean; tries: Work['tries']; msg: string } {
  if (w.tries.until > now) return { ok: false, tries: w.tries, msg: `여러 번 틀려 잠겼습니다. ${Math.ceil((w.tries.until - now) / 60_000)}분 뒤에 다시 하세요` };
  if (!w.lock || hashPin(w.lock.salt, pin) === w.lock.hash) return { ok: true, tries: { n: 0, until: 0 }, msg: '' };
  const n = (w.tries.until ? 0 : w.tries.n) + 1;
  return n >= MAX ? { ok: false, tries: { n: 0, until: now + WAIT }, msg: '5번 틀려 5분 동안 잠깁니다' } : { ok: false, tries: { n, until: 0 }, msg: `비밀번호가 맞지 않습니다 (${MAX - n}번 남음)` };
}
