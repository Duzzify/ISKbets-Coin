// Ethash i vanlig JavaScript: cachen (16 MB) som grafikkortet räknar ut allt annat från, och en egen kontroll av varje lösning.
const RC = new Uint32Array([1, 0, 0x8082, 0, 0x808a, 0x80000000, 0x80008000, 0x80000000, 0x808b, 0, 0x80000001, 0, 0x80008081, 0x80000000, 0x8009, 0x80000000, 0x8a, 0, 0x88, 0, 0x80008009, 0, 0x8000000a, 0,
  0x8000808b, 0, 0x8b, 0x80000000, 0x8089, 0x80000000, 0x8003, 0x80000000, 0x8002, 0x80000000, 0x80, 0x80000000, 0x800a, 0, 0x8000000a, 0x80000000, 0x80008081, 0x80000000, 0x8080, 0x80000000, 0x80000001, 0, 0x80008008, 0x80000000]);
const ROT = [1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 2, 14, 27, 41, 56, 8, 25, 43, 62, 18, 39, 61, 20, 44], PIL = [10, 7, 11, 17, 18, 3, 5, 16, 8, 21, 24, 4, 15, 23, 19, 13, 12, 2, 20, 14, 22, 9, 6, 1];
const S = new Uint32Array(50), C = new Uint32Array(10);
function f1600() {
  for (let r = 0; r < 24; r++) {
    for (let i = 0; i < 10; i++) C[i] = S[i] ^ S[i + 10] ^ S[i + 20] ^ S[i + 30] ^ S[i + 40];
    for (let x = 0; x < 5; x++) {
      const n = 2 * ((x + 1) % 5), p = 2 * ((x + 4) % 5), l = C[p] ^ (C[n] << 1 | C[n + 1] >>> 31), h = C[p + 1] ^ (C[n + 1] << 1 | C[n] >>> 31);
      for (let y = 0; y < 50; y += 10) { S[y + 2 * x] ^= l; S[y + 2 * x + 1] ^= h; }
    }
    let tl = S[2], th = S[3];
    for (let i = 0; i < 24; i++) {
      const j = 2 * PIL[i], bl = S[j], bh = S[j + 1]; let n = ROT[i], l = tl, h = th;
      if (n >= 32) { [l, h] = [h, l]; n -= 32; }
      S[j] = n ? l << n | h >>> (32 - n) : l; S[j + 1] = n ? h << n | l >>> (32 - n) : h;
      tl = bl; th = bh;
    }
    for (let y = 0; y < 50; y += 10) {
      for (let i = 0; i < 10; i++) C[i] = S[y + i];
      for (let i = 0; i < 10; i++) S[y + i] = C[i] ^ (~C[(i + 2) % 10] & C[(i + 4) % 10]);
    }
    S[0] ^= RC[2 * r]; S[1] ^= RC[2 * r + 1];
  }
}
// Keccak av hela 32-bitarsord. ut = 16 ord (512 bitar) eller 8 (256 bitar).
export function keccak(ord, ut, till = new Uint32Array(ut)) {
  const plats = 50 - 2 * ut;
  S.fill(0);
  let k = 0;
  for (let i = 0; i < ord.length; i++) { S[k++] ^= ord[i]; if (k === plats) { f1600(); k = 0; } }
  S[k] ^= 1; S[plats - 1] ^= 0x80000000;
  f1600();
  for (let i = 0; i < ut; i++) till[i] = S[i];
  return till;
}
const FNV = 0x01000193, prim = n => { for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false; return n % 2 === 1; };
export const EPOK = 30000;
export const cacheOrd = e => { let s = 2 ** 24 + 2 ** 17 * e - 64; while (!prim(s / 64)) s -= 128; return s / 4; };
export const dagByte = e => { let s = 2 ** 30 + 2 ** 23 * e - 128; while (!prim(s / 128)) s -= 256; return s; };
export const hexOrd = h => { const b = h.replace(/^0x/, ''), u = new Uint8Array(b.length / 2); for (let i = 0; i < u.length; i++) u[i] = parseInt(b.substr(2 * i, 2), 16); return new Uint32Array(u.buffer); };
export const ordHex = o => '0x' + [...new Uint8Array(o.buffer, o.byteOffset, o.byteLength)].map(x => x.toString(16).padStart(2, '0')).join('');
export function fro(e) { let s = new Uint32Array(8); for (let i = 0; i < e; i++) s = keccak(s, 8); return s; }

export function byggCache(e, ord = cacheOrd(e)) {
  const n = ord / 16, c = new Uint32Array(ord), x = new Uint32Array(16);
  let f = keccak(fro(e), 16);
  c.set(f, 0);
  for (let i = 1; i < n; i++) { f = keccak(f, 16); c.set(f, 16 * i); }
  for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) {
    const a = 16 * ((i + n - 1) % n), b = 16 * (c[16 * i] % n);
    for (let k = 0; k < 16; k++) x[k] = c[a + k] ^ c[b + k];
    keccak(x, 16, f); c.set(f, 16 * i);
  }
  return c;
}
const fnv = (a, b) => (Math.imul(a, FNV) ^ b) >>> 0;
export function dagRad(cache, i) {
  const n = cache.length / 16; let m = cache.slice(16 * (i % n), 16 * (i % n) + 16);
  m[0] ^= i; m = keccak(m, 16);
  for (let j = 0; j < 256; j++) { const p = 16 * (fnv(i ^ j, m[j & 15]) % n); for (let k = 0; k < 16; k++) m[k] = fnv(m[k], cache[p + k]); }
  return keccak(m, 16);
}
// Den riktiga uträkningen för ett nummer: ger blandningen och resultatet.
export function rakna(cache, sidor, huvud, lo, hi) {
  const f = keccak(new Uint32Array([...huvud, lo, hi]), 16), m = new Uint32Array(32);
  m.set(f, 0); m.set(f, 16);
  for (let i = 0; i < 64; i++) {
    const p = fnv(i ^ f[0], m[i & 31]) % sidor, a = dagRad(cache, 2 * p), b = dagRad(cache, 2 * p + 1);
    for (let k = 0; k < 16; k++) { m[k] = fnv(m[k], a[k]); m[k + 16] = fnv(m[k + 16], b[k]); }
  }
  const mix = new Uint32Array(8);
  for (let i = 0; i < 8; i++) mix[i] = fnv(fnv(fnv(m[4 * i], m[4 * i + 1]), m[4 * i + 2]), m[4 * i + 3]);
  return { mix, svar: keccak(new Uint32Array([...f, ...mix]), 8) };
}
export const talet = o => BigInt(ordHex(o));
