// Grafikkortets program (WGSL). Skrivs ut för just det här datorns gränser: hur många bitar den stora tabellen delas i.
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];
const rot = (v, n) => n === 0 ? v : n === 32 ? `${v}.yx` : n < 32 ? `((${v} << vec2(${n}u)) | (${v}.yx >> vec2(${32 - n}u)))` : `((${v}.yx << vec2(${n - 32}u)) | (${v} >> vec2(${64 - n}u)))`;
const ti = f => Array.from({ length: 5 }, (_, x) => f(x)).join('\n    ');
const KECCAK = `
const RC = array<vec2<u32>, 24>(vec2(1u,0u),vec2(0x8082u,0u),vec2(0x808au,0x80000000u),vec2(0x80008000u,0x80000000u),vec2(0x808bu,0u),vec2(0x80000001u,0u),vec2(0x80008081u,0x80000000u),vec2(0x8009u,0x80000000u),
  vec2(0x8au,0u),vec2(0x88u,0u),vec2(0x80008009u,0u),vec2(0x8000000au,0u),vec2(0x8000808bu,0u),vec2(0x8bu,0x80000000u),vec2(0x8089u,0x80000000u),vec2(0x8003u,0x80000000u),
  vec2(0x8002u,0x80000000u),vec2(0x80u,0x80000000u),vec2(0x800au,0u),vec2(0x8000000au,0x80000000u),vec2(0x80008081u,0x80000000u),vec2(0x8080u,0x80000000u),vec2(0x80000001u,0u),vec2(0x80008008u,0x80000000u));
fn keccak(p: ptr<function, array<vec2<u32>, 25>>) {
  ${Array.from({ length: 25 }, (_, i) => `var a${i} = (*p)[${i}];`).join(' ')}
  for (var r = 0u; r < 24u; r++) {
    ${ti(x => `let c${x} = a${x} ^ a${x + 5} ^ a${x + 10} ^ a${x + 15} ^ a${x + 20};`)}
    ${ti(x => `let d${x} = c${(x + 4) % 5} ^ ${rot(`c${(x + 1) % 5}`, 1)};`)}
    ${Array.from({ length: 25 }, (_, i) => { const x = i % 5, y = (i - x) / 5, till = y + 5 * ((2 * x + 3 * y) % 5); return `let t${i} = a${i} ^ d${x}; let b${till} = ${rot(`t${i}`, ROT[i])};`; }).join('\n    ')}
    ${Array.from({ length: 25 }, (_, i) => { const x = i % 5, y = i - x; return `a${i} = b${i} ^ (~b${y + (x + 1) % 5} & b${y + (x + 2) % 5});`; }).join('\n    ')}
    a0 = a0 ^ RC[r];
  }
  ${Array.from({ length: 8 }, (_, i) => `(*p)[${i}] = a${i};`).join(' ')}
}
const F = 0x01000193u;
`;
const fyra = (a, i) => `vec4(${a}[${2 * i}], ${a}[${2 * i + 1}])`;
const till = (s, m) => Array.from({ length: 4 }, (_, i) => `${s}[${2 * i}] = ${m}${i}.xy; ${s}[${2 * i + 1}] = ${m}${i}.zw;`).join(' ');

// Bygger den stora tabellen ur cachen, en rad (64 byte) per anrop.
export const byggKod = (rader, grupp) => `${KECCAK}
struct P { start: u32, antal: u32, bas: u32, tom: u32 }
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read> cache: array<vec4<u32>>;
@group(0) @binding(2) var<storage, read_write> ut: array<vec4<u32>>;
@compute @workgroup_size(${grupp}) fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  if (g.x >= p.antal) { return; }
  let i = p.start + g.x; var s: array<vec2<u32>, 25>;
  let q = (i % ${rader}u) * 4u;
  var m0 = cache[q]; var m1 = cache[q + 1u]; var m2 = cache[q + 2u]; var m3 = cache[q + 3u];
  m0.x ^= i;
  ${till('s', 'm')} s[8] = vec2(1u, 0x80000000u);
  keccak(&s);
  ${[0, 1, 2, 3].map(k => `m${k} = ${fyra('s', k)};`).join(' ')}
  for (var j = 0u; j < 256u; j += 16u) {
    ${Array.from({ length: 16 }, (_, k) => `{ let c = ((((i ^ (j + ${k}u)) * F) ^ m${k >> 2}.${'xyzw'[k & 3]}) % ${rader}u) * 4u; m0 = (m0 * F) ^ cache[c]; m1 = (m1 * F) ^ cache[c + 1u]; m2 = (m2 * F) ^ cache[c + 2u]; m3 = (m3 * F) ^ cache[c + 3u]; }`).join('\n    ')}
  }
  for (var k = 9; k < 25; k++) { s[k] = vec2(0u, 0u); }
  ${till('s', 'm')} s[8] = vec2(1u, 0x80000000u);
  keccak(&s);
  let o = (i - p.bas) * 4u;
  ${[0, 1, 2, 3].map(k => `ut[o + ${k}u] = ${fyra('s', k)};`).join(' ')}
}`;

// Söker efter ett nummer som ger ett tillräckligt litet resultat.
export const sokKod = (sidor, bitar, skift, grupp) => {
  // Hela tabellen i ett stycke: allt utskrivet, snabbast. Delad tabell: en slinga med ett val, annars blir programmet för stort.
  const M = k => `m${k >> 2}.${'xyzw'[k & 3]}`;
  const blanda = bitar === 1 ? `for (var i = 0u; i < 64u; i += 32u) {
    ${Array.from({ length: 32 }, (_, k) => `{ let o = ((((((i + ${k}u) ^ f0) * F) ^ ${M(k)}) % ${sidor}u)) * 8u; ${Array.from({ length: 8 }, (_, q) => `m${q} = (m${q} * F) ^ dag0[o + ${q}u];`).join(' ')} }`).join('\n    ')}
  }` : `var m = array<vec4<u32>, 8>(m0, m1, m2, m3, m4, m5, m6, m7);
  for (var i = 0u; i < 64u; i++) {
    let sida = (((i ^ f0) * F) ^ m[(i >> 2u) & 7u][i & 3u]) % ${sidor}u; let o = (sida & ${2 ** skift - 1}u) * 8u; let del = sida >> ${skift}u;
    for (var q = 0u; q < 8u; q++) {
      var v: vec4<u32>;
      switch (del) { ${Array.from({ length: bitar }, (_, d) => `${d === bitar - 1 ? 'default' : `case ${d}u:`} { v = dag${d}[o + q]; }`).join(' ')} }
      m[q] = (m[q] * F) ^ v;
    }
  }
  m0 = m[0]; m1 = m[1]; m2 = m[2]; m3 = m[3]; m4 = m[4]; m5 = m[5]; m6 = m[6]; m7 = m[7];`;
  return `${KECCAK}
struct P { h0: vec4<u32>, h1: vec4<u32>, start: vec2<u32>, mal: vec2<u32> }
struct Traff { nr: vec2<u32>, tom: vec2<u32>, m0: vec4<u32>, m1: vec4<u32> }
struct Ut { antal: atomic<u32>, a: u32, b: u32, c: u32, traff: array<Traff, 4> }
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<storage, read_write> ut: Ut;
${Array.from({ length: bitar }, (_, d) => `@group(0) @binding(${d + 2}) var<storage, read> dag${d}: array<vec4<u32>>;`).join('\n')}
fn bs(x: u32) -> u32 { return (x << 24u) | ((x & 0xff00u) << 8u) | ((x >> 8u) & 0xff00u) | (x >> 24u); }
@compute @workgroup_size(${grupp}) fn main(@builtin(global_invocation_id) g: vec3<u32>, @builtin(num_workgroups) w: vec3<u32>) {
  let nr0 = g.x + g.y * w.x * ${grupp}u;
  let lo = p.start.x + nr0; let nr = vec2(lo, p.start.y + select(0u, 1u, lo < nr0));
  var s: array<vec2<u32>, 25>;
  s[0] = p.h0.xy; s[1] = p.h0.zw; s[2] = p.h1.xy; s[3] = p.h1.zw; s[4] = nr; s[5] = vec2(1u, 0u); s[8] = vec2(0u, 0x80000000u);
  keccak(&s);
  let f0 = s[0].x;
  ${[0, 1, 2, 3].map(k => `var m${k} = ${fyra('s', k)}; var m${k + 4} = m${k};`).join(' ')}
  ${blanda}
  ${Array.from({ length: 8 }, (_, k) => `let c${k} = (((((m${k}.x * F) ^ m${k}.y) * F) ^ m${k}.z) * F) ^ m${k}.w;`).join(' ')}
  s[8] = vec2(c0, c1); s[9] = vec2(c2, c3); s[10] = vec2(c4, c5); s[11] = vec2(c6, c7); s[12] = vec2(1u, 0u);
  for (var k = 13; k < 25; k++) { s[k] = vec2(0u, 0u); }
  s[16] = vec2(0u, 0x80000000u);
  keccak(&s);
  let a = bs(s[0].x); let b = bs(s[0].y);
  if (a < p.mal.x || (a == p.mal.x && b <= p.mal.y)) {
    let n = atomicAdd(&ut.antal, 1u);
    if (n < 4u) { ut.traff[n].nr = nr; ut.traff[n].m0 = vec4(c0, c1, c2, c3); ut.traff[n].m1 = vec4(c4, c5, c6, c7); }
  }
}`;
};
