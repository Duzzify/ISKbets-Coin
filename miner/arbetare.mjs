// Runs in its own thread in the browser: asks the miner on this computer for work, lets the graphics card calculate and hands in solutions.
import { byggCache, dagByte, EPOK, fro, hexOrd, ordHex, rakna, talet } from './ethash.mjs';
import { byggKod, sokKod } from './kod.mjs';

const GRUPP = 64, vanta = ms => new Promise(f => setTimeout(f, ms));
const sag = x => postMessage(x);
let kort = '', nej = '', senFart = 0, halv = false, provat = 0;
onmessage = e => { if ('halv' in e.data) halv = e.data.halv; };
let arbete = null, enhet = null, tabell = null, dod = null, hashar = 0, funna = 0, fel = 0;

async function oppna() {
  if (!navigator.gpu) throw Object.assign(new Error('This browser cannot use the graphics card.'), { slut: true });
  const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }) ?? await navigator.gpu.requestAdapter();
  if (!a) throw Object.assign(new Error('No graphics card was found.'), { slut: true });
  const i = a.info ?? {}, g = a.limits;
  if (i.isFallbackAdapter && !globalThis.TEST) throw Object.assign(new Error('No graphics card was found.'), { slut: true });
  const vill = ['maxStorageBufferBindingSize', 'maxBufferSize', 'maxStorageBuffersPerShaderStage'];
  enhet = await a.requestDevice({ requiredLimits: Object.fromEntries(vill.map(k => [k, g[k]])) });
  dod = null;
  enhet.lost.then(x => { dod = x.message || 'The graphics card stopped.'; });
  enhet.onuncapturederror = e => { dod = e.error.message; };
  kort = i.description || [i.vendor, i.architecture].filter(Boolean).join(' ') || 'graphics card';
  sag({ kort });
}
const buffert = (size, usage) => enhet.createBuffer({ size, usage });
async function program(kod) {
  const m = enhet.createShaderModule({ code: kod }), f = (await m.getCompilationInfo()).messages.filter(x => x.type === 'error');
  if (f.length) throw new Error('shader: ' + f[0].message);
  return enhet.createComputePipelineAsync({ layout: 'auto', compute: { module: m, entryPoint: 'main' } });
}
const bind = (p, l) => enhet.createBindGroup({ layout: p.getBindGroupLayout(0), entries: l.map((buffer, binding) => ({ binding, resource: { buffer } })) });
async function kor(p, b, x, y = 1, sedan) {
  const e = enhet.createCommandEncoder(), c = e.beginComputePass();
  c.setPipeline(p); c.setBindGroup(0, b); c.dispatchWorkgroups(x, y); c.end();
  sedan?.(e);
  enhet.queue.submit([e.finish()]);
}

// Tabellen på drygt 1 GB. Byts var 30 000:e block.
async function byggTabell(epok) {
  tabell?.delar.forEach(b => b.destroy()); tabell?.ovrigt.forEach(b => b.destroy()); tabell = null;
  sag({ lage: 'Preparing the graphics card. This takes a minute or two.', del: 0 });
  const byte = globalThis.TEST?.byte ?? dagByte(epok), cache = byggCache(epok, globalThis.TEST?.cache), rader = cache.length / 16, sidor = byte / 128;
  const L = enhet.limits, max = Math.min(L.maxStorageBufferBindingSize, L.maxBufferSize, globalThis.TEST?.max ?? Infinity);
  // Ett enda stycke när det går. Annars jämna bitar.
  let skift = 0; while ((128 * 2 ** (skift + 1) <= max || byte <= max) && 2 ** skift < sidor) skift++;
  const per = 2 ** skift, bitar = Math.ceil(sidor / per);
  if (bitar + 1 > L.maxStorageBuffersPerShaderStage) throw Object.assign(new Error('The graphics card has too little memory.'), { slut: true });
  enhet.pushErrorScope('out-of-memory');
  const delar = Array.from({ length: bitar }, (_, d) => buffert(128 * Math.min(per, sidor - d * per), GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC));
  const cb = buffert(cache.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST), pb = buffert(16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
  if (await enhet.popErrorScope()) throw Object.assign(new Error('The graphics card has too little free memory.'), { slut: true });
  enhet.queue.writeBuffer(cb, 0, cache);
  const p = await program(byggKod(rader, GRUPP));
  let grupper = 64;
  for (let d = 0; d < bitar; d++) {
    const b = bind(p, [pb, cb, delar[d]]), forsta = 2 * d * per, slut = Math.min(2 * sidor, forsta + 2 * per);
    for (let i = forsta; i < slut;) {
      const antal = Math.min(slut - i, grupper * GRUPP), t = performance.now();
      enhet.queue.writeBuffer(pb, 0, new Uint32Array([i, antal, forsta, 0]));
      kor(p, b, Math.ceil(antal / GRUPP));
      await enhet.queue.onSubmittedWorkDone();
      if (dod) throw new Error(dod);
      i += antal;
      const ms = performance.now() - t;
      if (ms < 60) grupper = Math.min(65535, grupper * 2); else if (ms > 250) grupper = Math.max(1, grupper >> 1);
      sag({ del: i / (2 * sidor) });
    }
  }
  cb.destroy(); pb.destroy();
  const sok = await program(sokKod(sidor, bitar, skift, GRUPP));
  const platser = Array.from({ length: 2 }, () => { const p = buffert(48, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST), ut = buffert(208, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST), las = buffert(208, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    return { p, ut, las, b: bind(sok, [p, ut, ...delar]) }; });
  tabell = { epok, cache, sidor, delar, sok, platser, ovrigt: platser.flatMap(x => [x.p, x.ut, x.las]) };
  await prova();
}

// Lämnar en portion till kortet och läser av svaren: [nummer, blandning].
async function portion(pl, huvud, mal, start, y) {
  const p = new Uint32Array(12); p.set(huvud, 0);
  p[8] = Number(start & 0xffffffffn); p[9] = Number(start >> 32n); p[10] = Number(mal >> 32n); p[11] = Number(mal & 0xffffffffn);
  enhet.queue.writeBuffer(pl.p, 0, p); enhet.queue.writeBuffer(pl.ut, 0, new Uint32Array(4));
  kor(tabell.sok, pl.b, 256, y, e => e.copyBufferToBuffer(pl.ut, 0, pl.las, 0, 208));
  await pl.las.mapAsync(GPUMapMode.READ);
  const u = new Uint32Array(pl.las.getMappedRange()).slice(); pl.las.unmap();
  return Array.from({ length: Math.min(4, u[0]) }, (_, i) => { const o = 4 + 12 * i; return [BigInt(u[o]) | BigInt(u[o + 1]) << 32n, ordHex(u.slice(o + 4, o + 12))]; });
}
const raknaOm = (huvud, nr) => rakna(tabell.cache, tabell.sidor, huvud, Number(nr & 0xffffffffn), Number(nr >> 32n));

// Provräkning med ett lätt mål. Varje svar räknas om i vanlig JavaScript. Stämmer inte alla är kortet trasigt, för hårt klockat eller har en felaktig drivrutin.
async function prova() {
  sag({ lage: 'Checking that the graphics card calculates correctly.' });
  const LATT = 2n ** 256n / 8192n;
  let ratt = 0;
  for (let i = 0; i < 6 && ratt < 8; i++) {
    const huvud = crypto.getRandomValues(new Uint32Array(8)), start = crypto.getRandomValues(new BigUint64Array(1))[0] >> 1n;
    for (const [nr, mix] of await portion(tabell.platser[i % 2], huvud, LATT >> 192n, start, 4)) {
      const r = raknaOm(huvud, nr);
      if (globalThis.TEST?.trasig || ordHex(r.mix) !== mix || talet(r.svar) > LATT) throw Object.assign(new Error('It gave a wrong answer in the test calculation.'), { slut: true });
      ratt++;
    }
    if (dod) throw new Error(dod);
  }
  if (ratt < 4) throw Object.assign(new Error('It gave no answer in the test calculation.'), { slut: true });
  sag({ provad: ratt });
}

async function hamta() {
  for (;; await vanta(arbete ? 700 : 2000)) {
    try {
      const r = await (await fetch('/arbete?' + new URLSearchParams({ fart: Math.round(senFart), kort, nej, v: new URLSearchParams(location.search).get('v') ?? '' }), { signal: AbortSignal.timeout(8000) })).json();
      arbete = r.huvud ? r : null;
      if (!r.huvud) sag({ lage: r.lage || 'Waiting.' });
    } catch { arbete = null; sag({ lage: 'The miner window is closed. Start it again.' }); }
  }
}

async function lamna(w, nr, mix) {
  const r = raknaOm(hexOrd(w.huvud), nr);
  if (ordHex(r.mix) !== mix || talet(r.svar) > BigInt(w.mal)) {
    if (ordHex(r.mix) !== mix) { sag({ fel: ++fel }); if (fel >= 3 && fel > funna) dod = 'The graphics card gives wrong answers. Trying again.'; } // startar om, och provräkningen avgör
    return;
  }
  for (let i = 0; i < 3; i++) { // ett hittat block får inte tappas bort för att minern var upptagen just då
    const j = await fetch('/losning', { method: 'POST', body: JSON.stringify({ nr: '0x' + nr.toString(16).padStart(16, '0'), huvud: w.huvud, mix }), signal: AbortSignal.timeout(10_000) }).then(x => x.json()).catch(() => null);
    if (j?.ok) return sag({ funna: ++funna });
    if (j && 'ok' in j) return; // någon annan hann före
    await vanta(500);
  }
}

async function sok() {
  let nr = crypto.getRandomValues(new BigUint64Array(1))[0], rader = 16, tid = performance.now(), sedan = 0;
  const ett = async pl => {
    const w = arbete; if (!w) return void await vanta(200);
    const epok = Math.floor(w.block / EPOK);
    if (tabell.epok !== epok) return;
    const y = rader, antal = 256 * GRUPP * y, start = nr, mal = BigInt(w.mal) >> 192n;
    nr = BigInt.asUintN(64, nr + BigInt(antal));
    const t = performance.now(), svar = await portion(pl, hexOrd(w.huvud), mal, start, y);
    hashar += antal; sedan += antal;
    // Lagom stora portioner: skärmen ska inte hacka, och Windows stoppar kortet om något tar för lång tid.
    const ms = performance.now() - t;
    if (ms < 60) rader = Math.min(1024, rader * 2); else if (ms > 200) rader = Math.max(1, rader >> 1);
    for (const [n, mix] of svar) lamna(w, n, mix).catch(() => {});
    const nu = performance.now();
    if (nu - tid > 2000) { senFart = sedan / (nu - tid) * 1000; tid = nu; sedan = 0; sag({ lage: 'Mining.', fart: senFart });
      // Slower than a processor core: then it is not worth it.
      if (senFart < 150_000 && !halv && !globalThis.TEST?.sakta) { if (++provat > 10) throw Object.assign(new Error('It is slower than the processor.'), { slut: true }); } else provat = 0;
    }
    if (halv) await vanta(performance.now() - t);
  };
  while (!dod && tabell && (!arbete || Math.floor(arbete.block / EPOK) === tabell.epok)) {
    if (!arbete) { tid = performance.now(); sedan = 0; senFart = 0; await vanta(300); continue; }
    await Promise.all(tabell.platser.map(ett)); // två portioner åt gången, så att kortet aldrig väntar
  }
}

(async () => {
  if (globalThis.TEST === undefined) globalThis.TEST = null;
  hamta();
  for (;;) {
    try {
      if (!enhet || dod) { tabell = null; await oppna(); }
      while (!arbete) await vanta(500);
      const e = Math.floor(arbete.block / EPOK);
      if (tabell?.epok !== e) await byggTabell(e);
      await sok();
      if (dod) throw new Error(dod);
    } catch (e) {
      senFart = 0; if (e.slut) nej = e.message;
      sag({ lage: e.message, slut: Boolean(e.slut) });
      enhet?.destroy(); enhet = null; tabell = null;
      if (e.slut) return; // the processor takes over
      await vanta(15_000); // drivrutinen kan behöva en stund efter ett stopp
    }
  }
})();
