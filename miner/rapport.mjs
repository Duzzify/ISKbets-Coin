// Reports this computer's view of the chain to the website, and passes on payments that people send from MetaMask.
// The website compares reports from several miners, so no single computer has to be trusted or kept running.
// Only reads from the local chain. No private keys are used.
import * as regler from './regler.mjs';
import { gzipSync } from 'zlib';

const hex = n => '0x' + n.toString(16);
const CHAIN = hex(regler.CHAIN_ID);
const BRANN = '0x000000000000000000000000000000000000dead';
const SENASTE = 16, BLOCK_PER_ANROP = 100;
const VAR = 4; // reports the state at every 4th block, a couple of blocks back, so that the reporting computers agree

export function rapportera({ url, rpc, ipc, id, nyckel, logg, publicerad, adresser, puls = 1 }) {
  const sleep = ms => new Promise(r => setTimeout(r, ms * puls));

  async function geth(calls) { // [[method, params], …] → results in the same order
    const out = [];
    for (let i = 0; i < calls.length; i += 100) {
      const part = calls.slice(i, i + 100);
      const r = await fetch(rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20_000),
        body: JSON.stringify(part.map(([method, params], id) => ({ jsonrpc: '2.0', id, method, params }))) });
      const a = await r.json();
      out.push(...part.map((_, id) => a.find(x => x.id === id)));
    }
    return out;
  }
  const en = async (m, ...p) => { const [r] = await geth([[m, p]]); if (r.error) throw new Error(r.error.message); return r.result; };

  async function ring(body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-iskb-minare': `${id}.${nyckel}` },
      body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    const t = await r.text();
    let j; try { j = JSON.parse(t); } catch { /* not JSON */ }
    if (j?.fel) throw Object.assign(new Error(j.fel), { fel: j.fel });
    if (!r.ok || !Array.isArray(j?.ko)) throw new Error(`unexpected answer from the website (${r.status})`);
    return j;
  }

  // Every address that has ever sent, received or mined, so that all balances can be reported.
  let adr = adresser.las();
  async function samla(till) {
    const start = await en('eth_getBlockByNumber', '0x0', false);
    if (adr?.start !== start.hash || adr.block > till) adr = { start: start.hash, block: 0, lista: [regler.PROJEKT, regler.GRUNDARE].map(x => x.adress.toLowerCase()) };
    const set = new Set(adr.lista);
    while (adr.block < till) {
      const n = Math.min(100, till - adr.block);
      const bl = (await geth(Array.from({ length: n }, (_, i) => ['eth_getBlockByNumber', [hex(adr.block + 1 + i), true]]))).map(x => x.result);
      const farbror = bl.flatMap(b => b.uncles.map((_, i) => ['eth_getUncleByBlockHashAndIndex', [b.hash, hex(i)]]));
      for (const u of farbror.length ? await geth(farbror) : []) {
        if (!u.result) throw new Error('the chain did not answer about a side block');
        set.add(u.result.miner.toLowerCase());
      }
      for (const b of bl) { set.add(b.miner.toLowerCase()); for (const t of b.transactions) { set.add(t.from.toLowerCase()); if (t.to) set.add(t.to.toLowerCase()); } }
      adr = { start: start.hash, block: adr.block + n, lista: [...set] };
      if (adr.block % 1000 < 100) adresser.spara(adr);
    }
    adresser.spara(adr);
  }

  // Backupen: blocken skickas till sidan, så att kedjan finns kvar även när alla datorer är avstängda.
  let uppTill = null; // högsta blocket som sidan har från den här kedjan
  async function nyaBlock(head) {
    if (uppTill === null || uppTill >= head) return [];
    const till = Math.min(head, uppTill + BLOCK_PER_ANROP), ut = [];
    for (let n = uppTill + 1; n <= till; n++) {
      const raw = await ipc('debug_getRawBlock', hex(n));
      ut.push({ d: gzipSync(Buffer.from(raw.slice(2), 'hex')).toString('base64') });
    }
    return ut;
  }
  async function backupSvar(topp) { // var sidans backup slutar, och om den hänger ihop med den här kedjan
    if (!topp) { uppTill = -1; return; }
    const egen = await en('eth_getBlockByNumber', hex(topp.nummer), false).catch(() => null);
    uppTill = egen?.hash === topp.hash ? topp.nummer : Math.max(-1, Math.min(uppTill ?? topp.nummer, topp.nummer) - BLOCK_PER_ANROP);
  }

  async function laget(block) {
    const n = Number(block);
    if (adr) adr.block = Math.max(0, adr.block - 20); // read the last blocks again, in case the order changed
    await samla(n);
    const [avgift, ...bl] = (await geth([['eth_gasPrice', []], ...Array.from({ length: Math.min(SENASTE, n + 1) }, (_, i) => ['eth_getBlockByNumber', [hex(n - i), false]])])).map(x => x.result);
    if (bl.some(b => !b) || bl[0].number !== block) throw new Error('the chain moved while reading, trying again');
    const svar = await geth(adr.lista.flatMap(a => [['eth_getBalance', [a, block]], ['eth_getTransactionCount', [a, block]]]));
    const konton = {};
    adr.lista.forEach((a, i) => {
      const s = svar[2 * i].result, c = svar[2 * i + 1].result;
      if (s === undefined || c === undefined) throw new Error('the chain did not answer all balances');
      konton[a] = [s, c];
    });
    const senaste = bl.map(b => ({ number: b.number, hash: b.hash, parentHash: b.parentHash, timestamp: b.timestamp, miner: b.miner,
      difficulty: b.difficulty, totalDifficulty: b.totalDifficulty, gasLimit: b.gasLimit, gasUsed: b.gasUsed, baseFeePerGas: b.baseFeePerGas,
      nonce: b.nonce, mixHash: b.mixHash, sha3Uncles: b.sha3Uncles, transactionsRoot: b.transactionsRoot,
      stateRoot: b.stateRoot, receiptsRoot: b.receiptsRoot, extraData: b.extraData, size: b.size, uncles: b.uncles, transactions: b.transactions }));
    return { block, avgift, senaste, konton };
  }

  async function skota(ko) { // payments from the website → into the chain, and receipts back
    const kvitton = [];
    for (const { hash, raw } of ko) {
      const [receipt, tx] = (await geth([['eth_getTransactionReceipt', [hash]], ['eth_getTransactionByHash', [hash]]])).map(x => x.result);
      if (receipt) { kvitton.push({ hash, kvitto: { receipt, tx, block: await en('eth_getBlockByHash', receipt.blockHash, false) } }); continue; }
      if (tx) continue; // waiting for the next block
      const [r] = await geth([['eth_sendRawTransaction', [raw]]]);
      if (!r.error) logg(`Passed on a payment: ${hash.slice(0, 12)}…`);
    }
    return kvitton;
  }

  // Only a few computers report (the website picks them). The others just check in every five minutes.
  let ko = [], roll = false, forraCp = null, sist = 0, fel = '', stopp = false;
  (async () => {
    for (;;) {
      try {
        if (stopp) return;
        if (await en('eth_chainId').catch(() => null) !== CHAIN) throw new Error('waiting for the network program');
        const [block, synkar] = await Promise.all([en('eth_blockNumber'), en('eth_syncing')]);
        const cp = Math.max(0, Math.floor((Number(block) - 2) / VAR) * VAR);
        const nyCp = roll && cp !== forraCp && !(synkar && Number(synkar.highestBlock) > Number(synkar.currentBlock));
        const efter = roll && uppTill !== null && uppTill + BLOCK_PER_ANROP <= Number(block); // backupen ligger långt efter
        const vila = (roll ? (efter ? 3_000 : ko.length ? 20_000 : 60_000) : 300_000) * puls;
        if (nyCp || Date.now() - sist > vila) {
          const skylt = nyCp ? await laget(hex(cp)) : null;
          const kvitton = roll ? await skota(ko) : [];
          const block_ = roll ? await nyaBlock(Number(block)) : [];
          const svar = await ring({ kedja: CHAIN, skylt, kvitton, block: block_ });
          if (svar.rapportera) await backupSvar(svar.backup); else uppTill = null;
          if (nyCp) forraCp = cp;
          if (Boolean(svar.rapportera) !== roll) logg(svar.rapportera ? 'This computer now reports to the website.' : 'Enough computers report to the website right now. This one checks in every five minutes.');
          roll = Boolean(svar.rapportera);
          sist = Date.now(); fel = '';
          ko = svar.ko;
          publicerad(svar.publicerad);
        }
      } catch (e) {
        if (e.fel === 'avstängd') { logg('The website has shut this computer out of reporting. Mining continues.'); stopp = true; return; }
        const m = e.name === 'TimeoutError' || e.message === 'fetch failed' ? "can't reach the website" : e.message;
        if (m !== fel && !/waiting for the network program/.test(m)) logg(`Reporting: ${m}. Trying again.`);
        if (/block/.test(m)) uppTill = null; // ask the website again where its copy of the chain ends
        fel = m; publicerad(undefined);
        sist = Date.now() - Math.max(0, (roll ? 60_000 : 300_000) * puls - 30_000 * puls); // try again in about half a minute
      }
      await sleep(4000);
    }
  })();
}
