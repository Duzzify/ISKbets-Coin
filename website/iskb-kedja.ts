// ISKBets Coin block checks. The website keeps a copy of the chain and checks every block before saving it:
// that it follows the previous block, has the right difficulty and real proof of work, and that its contents match.
import { fromRlp, toRlp, keccak256, recoverTransactionAddress } from "viem";

export const GENESIS = ((globalThis as any).process?.env?.ISKB_GENESIS as string | undefined)
  ?? "0xb6bc50536ce2f1d4596060421fe8f9ba6f4fde228f470c2f5f35757e845abc36";
export const BRANN = "0x000000000000000000000000000000000000dead";
const MIN_SVARIGHET = 131072n;
const TOM_FARBROR = "0x1dcc4de8dec75d7aab85b567b6ccd41ad312451b948a7413f0a142fd40d49347";

// --- Keccak (256 and 512) ---
const M = (1n << 64n) - 1n;
const RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
  0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
  0x000000000000800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];
const rotl = (x: bigint, n: number) => (n ? ((x << BigInt(n)) | (x >> BigInt(64 - n))) & M : x);
function keccakF(s: bigint[]) {
  for (let r = 0; r < 24; r++) {
    const c = [0, 1, 2, 3, 4].map((x) => s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20]);
    for (let x = 0; x < 5; x++) { const d = c[(x + 4) % 5] ^ rotl(c[(x + 1) % 5], 1); for (let y = 0; y < 25; y += 5) s[y + x] ^= d; }
    const b = new Array<bigint>(25);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(s[x + 5 * y], ROT[x + 5 * y]);
    for (let y = 0; y < 25; y += 5) for (let x = 0; x < 5; x++) s[y + x] = b[y + x] ^ (~b[y + (x + 1) % 5] & M & b[y + (x + 2) % 5]);
    s[0] ^= RC[r];
  }
}
function keccak(data: Uint8Array, utBytes: number): Uint8Array {
  const rate = 200 - 2 * utBytes, s = new Array<bigint>(25).fill(0n);
  const p = new Uint8Array(Math.floor(data.length / rate) * rate + rate);
  p.set(data); p[data.length] ^= 0x01; p[p.length - 1] ^= 0x80;
  for (let o = 0; o < p.length; o += rate) {
    for (let i = 0; i < rate / 8; i++) { let v = 0n; for (let k = 7; k >= 0; k--) v = (v << 8n) | BigInt(p[o + i * 8 + k]); s[i] ^= v; }
    keccakF(s);
  }
  const ut = new Uint8Array(utBytes);
  for (let i = 0; i < utBytes; i++) ut[i] = Number((s[i >> 3] >> BigInt(8 * (i & 7))) & 0xffn);
  return ut;
}
export const keccak512 = (d: Uint8Array) => keccak(d, 64);
const bytes = (h: string) => { const s = h.slice(2); const u = new Uint8Array(s.length / 2); for (let i = 0; i < u.length; i++) u[i] = parseInt(s.substr(2 * i, 2), 16); return u; };
const hexa = (u: Uint8Array) => "0x" + Array.from(u, (b) => b.toString(16).padStart(2, "0")).join("");
const tal = (h: string) => (h === "0x" ? 0n : BigInt(h));

// --- Transaction root (Ethereum's ordered Patricia trie) ---
type Nod = any;
function nibbles(u: Uint8Array) { const n: number[] = []; for (const b of u) n.push(b >> 4, b & 15); return n; }
function prefix(n: number[], lov: boolean): string {
  const flagga = (lov ? 2 : 0) + (n.length % 2), alla = n.length % 2 ? [flagga, ...n] : [flagga, 0, ...n];
  const u = new Uint8Array(alla.length / 2); for (let i = 0; i < u.length; i++) u[i] = alla[2 * i] * 16 + alla[2 * i + 1];
  return hexa(u);
}
const ref = (n: Nod): Nod => { const e = toRlp(n); return (e.length - 2) / 2 < 32 ? n : keccak256(e); };
function bygg(poster: [number[], string][], djup: number): Nod {
  if (poster.length === 1) return [prefix(poster[0][0].slice(djup), true), poster[0][1]];
  let gem = 0;
  while (poster.every((p) => p[0].length > djup + gem && p[0][djup + gem] === poster[0][0][djup + gem])) gem++;
  if (gem) return [prefix(poster[0][0].slice(djup, djup + gem), false), ref(bygg(poster, djup + gem))];
  const gren: Nod[] = new Array(17).fill("0x");
  for (let x = 0; x < 16; x++) { const g = poster.filter((p) => p[0].length > djup && p[0][djup] === x); if (g.length) gren[x] = ref(bygg(g, djup + 1)); }
  const har = poster.find((p) => p[0].length === djup); if (har) gren[16] = har[1];
  return gren;
}
export function tradrot(varden: string[]): string {
  if (!varden.length) return keccak256(toRlp("0x"));
  const nyckel = (i: number) => { if (!i) return "0x"; const x = i.toString(16); return "0x" + (x.length % 2 ? "0" + x : x); };
  const poster = varden.map((v, i): [number[], string] => [nibbles(bytes(toRlp(nyckel(i) as `0x${string}`))), v]);
  return keccak256(toRlp(bygg(poster, 0)));
}

// --- Read and check a block ---
export async function packaUpp(b64: string): Promise<string> {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const ut = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return hexa(new Uint8Array(ut));
}

export type Block = {
  hash: string; nummer: number; foralder: string; svarighet: bigint; tid: number; farbror: boolean;
  txs: string[]; brannar: { tx: string; fran: string; varde: string }[]; header: string[]; kropp: any[];
};

// Decodes the block bytes and checks that the contents match the header.
export async function lasBlock(rlp: string): Promise<Block> {
  if (rlp.length > 2_000_000) throw new Error("the block is too large");
  const d = fromRlp(rlp as `0x${string}`, "hex") as any[];
  if (!Array.isArray(d) || d.length !== 3 || !Array.isArray(d[0]) || d[0].length !== 15 || !Array.isArray(d[1]) || !Array.isArray(d[2])) throw new Error("malformed block");
  const h = d[0] as string[];
  if (d[2].length > 2 || d[2].some((u: any) => !Array.isArray(u) || u.length !== 15)) throw new Error("malformed uncles");
  if (keccak256(toRlp(d[2])) !== h[1]) throw new Error("the uncles do not match the header");
  const kodade = d[1].map((t: any) => (Array.isArray(t) ? toRlp(t) : t)) as string[];
  if (tradrot(kodade) !== h[4]) throw new Error("the transactions do not match the header");
  const brannar = [];
  for (let i = 0; i < d[1].length; i++) {
    const t = d[1][i], f = Array.isArray(t) ? t : (fromRlp(("0x" + t.slice(4)) as `0x${string}`, "hex") as string[]);
    const [till, varde] = Array.isArray(t) ? [f[3], f[4]] : t.slice(0, 4) === "0x01" ? [f[4], f[5]] : t.slice(0, 4) === "0x02" ? [f[5], f[6]] : ["0x", "0x"];
    if (String(till).toLowerCase() === BRANN) {
      const fran = (await recoverTransactionAddress({ serializedTransaction: kodade[i] as any })).toLowerCase();
      brannar.push({ tx: keccak256(kodade[i] as `0x${string}`), fran, varde: tal(varde).toString() });
    }
  }
  return {
    hash: keccak256(toRlp(h as any)), nummer: Number(tal(h[8])), foralder: h[0], svarighet: tal(h[7]), tid: Number(tal(h[11])),
    farbror: h[1] !== TOM_FARBROR, txs: kodade.map((k) => keccak256(k as `0x${string}`)), brannar, header: h, kropp: d,
  };
}

// The difficulty follows the chain rule (EIP-100, no difficulty bomb), and the work must reach it.
export function granska(b: Block, f: { hash: string; nummer: number; svarighet: bigint; tid: number; farbror: boolean } | null): string | null {
  const h = b.header;
  if (b.nummer === 0) return b.hash === GENESIS ? null : "fel genesis";
  if (!f || f.hash !== b.foralder || f.nummer + 1 !== b.nummer) return "missing parent block";
  if (b.tid <= f.tid) return "the time goes backwards";
  if (b.tid > Date.now() / 1000 + 60) return "the block is in the future";
  if ((h[12].length - 2) / 2 > 32) return "extra data too long";
  if (tal(h[10]) > tal(h[9])) return "more gas than the limit";
  if ((h[13].length - 2) / 2 !== 32 || (h[14].length - 2) / 2 !== 8) return "malformed proof of work";
  let x = BigInt(Math.floor((b.tid - f.tid) / 9));
  x = (f.farbror ? 2n : 1n) - x;
  if (x < -99n) x = -99n;
  let ratt = f.svarighet + (f.svarighet / 2048n) * x;
  if (ratt < MIN_SVARIGHET) ratt = MIN_SVARIGHET;
  if (b.svarighet !== ratt) return "wrong difficulty";
  // Ethash quick check: the hash of the seed and mix digest must be below the difficulty target. It does not recompute the mix digest.
  const sigill = bytes(keccak256(toRlp(h.slice(0, 13) as any)));
  const fro = new Uint8Array(40); fro.set(sigill); fro.set(bytes(h[14]).reverse(), 32);
  const s = keccak512(fro), sm = new Uint8Array(96); sm.set(s); sm.set(bytes(h[13]), 64);
  if (BigInt(keccak256(sm)) > (1n << 256n) / b.svarighet) return "not enough work";
  return null;
}
