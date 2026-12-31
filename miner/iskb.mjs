// ISKBets Coin (ISKB): starts the network program (geth), finds other computers through the directory, mines and shows a status page.
import { createECDH, createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { createInterface } from 'node:readline/promises';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, createWriteStream } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as regler from './regler.mjs';
import { rapportera } from './rapport.mjs';

const HERE = process.env.OPPAR_DIR || dirname(fileURLToPath(import.meta.url));
const at = (...p) => join(HERE, ...p);
const RPC = Number(process.env.OPPAR_RPC || 8547);
const WEB = Number(process.env.OPPAR_WEB || 6771), AUTH = Number(process.env.OPPAR_AUTH || 8553);
const DATA = at('data'), CONFIG = at('min-dator.json');
const WANTED = '1.12.23';

const GETH_ZIP = 'https://github.com/etclabscore/core-geth/releases/download/v1.12.23/core-geth-win64-v1.12.23.zip';
const GETH_SHA = '0067b5114da10c5aab7655e996f97a011db6d10167da87d1f23b25862a61b29b';
const PULS = Number(process.env.OPPAR_PULS || 1); // for testing only: shortens the waits

const stop = msg => { console.error('\n' + msg); process.exit(1); };
const isAddress = s => /^0x[0-9a-fA-F]{40}$/.test(s) && !/^0x0{40}$/.test(s);
const read = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const URL_ = read(at('natet.json'))?.url;
const isEnode = s => /^enode:\/\/[0-9a-f]{128}@(\d{1,3}\.){3}\d{1,3}:\d{1,5}$/.test(s);

async function findGeth() {
  let path = process.env.OPPAR_GETH || [at('geth.exe'), at('geth')].find(existsSync);
  if (!path && process.platform === 'win32') {
    console.log('Downloading the network program core-geth from GitHub (31 MB)...');
    try {
      const r = await fetch(GETH_ZIP);
      if (!r.ok) throw new Error('status ' + r.status);
      const zip = Buffer.from(await r.arrayBuffer());
      if (createHash('sha256').update(zip).digest('hex') !== GETH_SHA) throw new Error('the file is not the expected one');
      writeFileSync(at('geth.zip'), zip);
      const t = spawnSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', 'geth.zip'], { cwd: HERE });
      rmSync(at('geth.zip'), { force: true });
      if (t.status !== 0 || !existsSync(at('geth.exe'))) throw new Error('it could not be unpacked');
      path = at('geth.exe');
    } catch (e) { stop(`The download failed (${e.message}). Check your internet connection and that your antivirus is not blocking it. You can also download it yourself:\n${GETH_ZIP}\nUnpack geth.exe into this folder.`); }
  }
  if (!path) stop('Could not find geth. Put it in the same folder as this file.');
  const v = spawnSync(path, ['version'], { encoding: 'utf8' });
  const version = v.stdout?.match(/^Version: (\S+)/m)?.[1];
  if (!version) stop('geth could not run. Is it the right file for your computer?');
  if (version.split('-')[0] !== WANTED) stop(`Wrong version of geth: ${version}. It should be ${WANTED}.`);
  return path;
}

async function setup() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  // Read line by line, so that answers pasted all at once are not lost.
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (q, ok, err) => {
    for (;;) {
      process.stdout.write(q);
      const { value, done } = await lines.next();
      if (done) stop('Cancelled.');
      if (ok(value.trim())) return value.trim();
      console.log(err);
    }
  };
  console.log(`
ISKBETS COIN (ISKB)

ISKBets Coin is a peer-to-peer network. Your computer connects directly to other miners,
who can see your IP address, and asks your router to open one port.
Mining uses your graphics card if it is good enough, otherwise one processor core.
It needs about 3 GB of disk space.
`);
  await ask('Type yes to continue: ', x => /^yes$/i.test(x), 'Type yes, or close this window if you changed your mind.');
  const miner = await ask('\nYour 0x address from MetaMask, where your mined coins will go: ', isAddress, 'That is not an address. It starts with 0x and is 42 characters long. NEVER paste your secret words here.');
  rl.close();
  mkdirSync(DATA, { recursive: true });
  writeFileSync(CONFIG, JSON.stringify({ minaTill: miner, processorkarnor: 1, grafikkort: true, port: 40700 + Math.floor(Math.random() * 9000), andraDatorer: [] }, null, 2));
}

function nodeId() {
  const file = join(DATA, 'nodekey');
  const key = createECDH('secp256k1');
  if (existsSync(file)) key.setPrivateKey(readFileSync(file, 'utf8').trim(), 'hex');
  else {
    key.setPrivateKey(randomBytes(32));
    writeFileSync(file, key.getPrivateKey('hex').padStart(64, '0'), { mode: 0o600 });
  }
  return key.getPublicKey('hex').slice(2);
}

function lanAddress() {
  if (process.env.OPPAR_IP) return process.env.OPPAR_IP;
  const ips = Object.values(networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal).map(i => i.address);
  return ips.find(ip => ip.startsWith('192.168.')) || ips.find(ip => ip.startsWith('10.')) || ips[0] || '127.0.0.1';
}

async function rpc(method, params = []) {
  const r = await fetch(`http://127.0.0.1:${RPC}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(4000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

// Commands that only this computer may give (connect, start mining) use a local channel, never the network.
const ipcMed = ms => (method, ...params) => new Promise((resolve, reject) => {
  const s = connect(process.platform === 'win32' ? `\\\\.\\pipe\\${IPC}` : join(DATA, IPC));
  let buf = '';
  s.setEncoding('utf8').setTimeout(ms, () => s.destroy(new Error('geth is not responding')));
  s.on('connect', () => s.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) + '\n'));
  s.on('data', d => {
    buf += d;
    let j; try { j = JSON.parse(buf); } catch { return; }
    s.destroy();
    j.error ? reject(new Error(j.error.message)) : resolve(j.result);
  });
  s.on('error', reject).on('close', () => reject(new Error('the channel was closed')));
});
const ipc = ipcMed(8000), ipcLangsam = ipcMed(120_000);

async function hej(x) {
  const r = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'oppar_hej', params: [x] }) });
  const j = await r.json();
  if (!Array.isArray(j.result?.datorer)) throw new Error(j.error?.message || j.result?.fel || 'the directory does not know this chain');
  return j.result;
}
const num = hex => Number(BigInt(hex));
const coins = hex => Number(BigInt(hex) / 10n ** 12n) / 1e6;


async function status(config) {
  const [head, peers, mined, project] = await Promise.all([
    rpc('eth_getBlockByNumber', ['latest', false]), rpc('net_peerCount'),
    rpc('eth_getBalance', [config.minaTill, 'latest']),
    rpc('eth_getBalance', [regler.PROJEKT.adress, 'latest']),
  ]);
  const height = num(head.number);
  const recent = (await Promise.all(Array.from({ length: Math.min(8, height) }, (_, i) =>
    rpc('eth_getBlockByNumber', ['0x' + (height - i).toString(16), false])))).filter(Boolean)
    .map(b => ({ nummer: num(b.number), tid: num(b.timestamp), minare: b.miner, betalningar: b.transactions.length }));
  return {
    block: height, senaste: num(head.timestamp), svarighet: num(head.difficulty), andra: num(peers),
    saldo: coins(mined), projekt: coins(project), beloning: regler.rewardAt(height + 1), skapade: null, blocken: recent,
  };
}

// --- The graphics card. It runs in a small browser window (Edge or Chrome), so no extra mining program is needed. ---
// The window asks for work here, and geth checks every solution before it becomes a block.
const MAPP = dirname(fileURLToPath(import.meta.url)), GPUFILER = ['/arbetare.mjs', '/ethash.mjs', '/kod.mjs'];
const gpu = { sedd: 0, fart: 0, kort: '', nej: '', start: 0, arbete: 0, extra: false, nr: 0, fonster: null };
const gpuIgang = () => gpu.fart > 0 && Date.now() - gpu.sedd < 20_000;
// The five minutes it gets to prepare count from its first piece of work, because a new computer downloads the chain first.
const gpuVantar = () => Boolean(gpu.start) && !gpu.nej && !gpuIgang()
  && (gpu.sedd ? Date.now() - gpu.sedd < 90_000 && (!gpu.arbete || Date.now() - gpu.arbete < 300_000 * PULS) : Date.now() - gpu.start < 90_000 * PULS);
async function gpuArbete(q) {
  if (q.get('v') && q.get('v') !== String(gpu.nr)) return { lage: 'This window is old. You can close it.' }; // a new one has taken over
  gpu.sedd = Date.now(); gpu.fart = Math.max(0, Number(q.get('fart')) || 0); gpu.kort = String(q.get('kort') ?? '').replace(/[^\w .()-]/g, '').slice(0, 60); gpu.nej = String(q.get('nej') ?? '').replace(/[^\w .,'()-]/g, '').slice(0, 200);
  if (/^(No graphics card was found|This browser cannot use)/.test(gpu.nej) && !gpu.extra) return omstart();
  if (!minar) return { lage };
  const [huvud, , mal, block] = await ipc('eth_getWork');
  gpu.arbete ||= Date.now();
  return { huvud, mal, block: Number(block) };
}
async function gpuLosning(req) {
  if (req.method !== 'POST' || req.headers.origin !== `http://${req.headers.host}`) return { ok: false }; // only our own page
  let t = '';
  for await (const d of req) if ((t += d).length > 1000) return { ok: false };
  const { nr, huvud, mix } = JSON.parse(t);
  if (!/^0x[0-9a-f]{16}$/.test(nr) || !/^0x[0-9a-f]{64}$/.test(huvud) || !/^0x[0-9a-f]{64}$/.test(mix)) return { ok: false };
  const ok = await ipc('eth_submitWork', nr, huvud, mix);
  if (ok) console.log(`${kl()}  Your graphics card found a block!`);
  return { ok };
}
// Edge and Chrome refuse some older graphics cards unless they are asked to try anyway. That shows a warning in the window, so it is only the second attempt.
function omstart() {
  gpu.extra = true; gpu.nej = ''; gpu.sedd = 0; gpu.start = Date.now();
  const f = gpu.fonster;
  if (f) { f.once('exit', () => setTimeout(() => closing || oppnaGpu(), 2000)); f.kill(); } else oppnaGpu();
  return { lage: 'Trying another way to use the graphics card.' };
}
function oppnaGpu() {
  const e = process.env, m = [e['ProgramFiles(x86)'], e.ProgramFiles, e.LOCALAPPDATA].filter(Boolean);
  const vag = e.OPPAR_WEBB || [...m.map(x => join(x, 'Microsoft', 'Edge', 'Application', 'msedge.exe')), ...m.map(x => join(x, 'Google', 'Chrome', 'Application', 'chrome.exe'))].find(existsSync);
  if (!vag) { gpu.nej = 'Edge or Chrome was not found.'; return; }
  gpu.start = Date.now(); gpu.nr = Date.now();
  // Its own profile, used only for this page. The switches pick the fast graphics card in laptops and keep the window working when it is minimized.
  const p = spawn(vag, [`--app=http://localhost:${WEB}/gpu?v=${gpu.nr}`, `--user-data-dir=${join(DATA, 'webb')}`, '--window-size=480,560', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-extensions',
    '--force-high-performance-gpu', '--use-webgpu-power-preference=default-high-performance', ...(gpu.extra ? ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] : []), '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion', ...(e.OPPAR_WEBBARG?.split(' ') ?? [])], { stdio: 'ignore' });
  p.on('error', x => { gpu.nej = x.message; }); p.on('exit', () => { gpu.fonster = null; gpu.fart = 0; });
  gpu.fonster = p;
}

function web(config) {
  const page = readFileSync(join(MAPP, 'sida.html'));
  createServer(async (req, res) => {
    // Only this computer may ask, even if another website tries.
    if (![`localhost:${WEB}`, `127.0.0.1:${WEB}`].includes(req.headers.host)) return res.writeHead(403).end();
    if (req.url === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
    const [vag, fraga] = req.url.split('?');
    if (vag === '/gpu') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(join(MAPP, 'gpu.html')));
    if (GPUFILER.includes(vag)) return res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }).end(readFileSync(join(MAPP, vag.slice(1))));
    if (vag === '/arbete' || vag === '/losning') {
      const json = x => res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(x));
      try { return json(vag === '/arbete' ? await gpuArbete(new URLSearchParams(fraga)) : await gpuLosning(req)); } catch (e) { return json({ lage: 'Waiting for the miner.' }); }
    }
    if (vag !== '/status') return res.writeHead(404).end();
    let body;
    try { body = { ok: true, min: config.minaTill, chainId: regler.CHAIN_ID, rpc: URL_ || `http://localhost:${RPC}`, lage, ...(await status(config)) }; }
    catch { body = { ok: false }; }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
  }).on('error', () => console.log(`The status page could not start (port ${WEB} is already in use).`)).listen(WEB, '127.0.0.1');
}

if (!URL_) stop('The file natet.json is missing. Extract the whole zip file again.');
if (!existsSync(at('genesis.json'))) stop('The file genesis.json is missing. Extract the whole zip file again.');
const geth = await findGeth();
if (!existsSync(CONFIG)) await setup();
let config;
try { config = JSON.parse(readFileSync(CONFIG, 'utf8')); } catch { stop('min-dator.json could not be read. Delete it and start again.'); }
if (!isAddress(config.minaTill)) stop('The address in min-dator.json is wrong.');
if (!/^[0-9a-f]{32}$/.test(config.rapportId ?? '') || !/^[0-9a-f]{48}$/.test(config.rapportNyckel ?? '')) {
  // Each computer gets its own key for reporting to the website. It only identifies the computer, it can't move any coins.
  Object.assign(config, { rapportId: randomBytes(16).toString('hex'), rapportNyckel: randomBytes(24).toString('hex') });
  writeFileSync(CONFIG, JSON.stringify(config, null, 2));
}
const peers = (config.andraDatorer || []).filter(isEnode);
const P2P = Number(process.env.OPPAR_P2P || config.port || 40677), IPC = `iskb-${P2P}.ipc`;
const threads = Math.max(1, Math.min(64, Math.trunc(Number(config.processorkarnor)) || 1));

const init = spawnSync(geth, ['init', '--datadir', DATA, at('genesis.json')], { encoding: 'utf8' });
if (init.status !== 0) stop('The chain could not be created:\n' + (init.stderr || '').split('\n').filter(l => /Fatal|ERROR/.test(l)).join('\n'));

const enode = `enode://${nodeId()}@${lanAddress()}:${P2P}`;
writeFileSync(join(DATA, 'geth.toml'), `[Node.P2P]\nStaticNodes = [${peers.filter(p => p !== enode).map(p => `"${p}"`).join(', ')}]\n`);

const log = createWriteStream(join(DATA, 'logg.txt'));
const child = spawn(geth, [
  '--config', join(DATA, 'geth.toml'), '--datadir', DATA, '--networkid', String(regler.CHAIN_ID),
  '--nodekey', join(DATA, 'nodekey'), '--port', String(P2P), '--nodiscover', '--nat', process.env.OPPAR_NAT || (URL_ ? 'any' : 'none'), '--maxpeers', '50', '--ipcpath', IPC,
  '--syncmode', 'full', '--gcmode', 'archive', // saves every block at once, so nothing is lost if the computer is turned off
  ...(URL_ ? [] : ['--mine', '--miner.threads', String(threads)]), '--miner.etherbase', config.minaTill,
  '--ethash.dagdir', process.env.OPPAR_DAG || join(DATA, 'gruva'),
  '--http', '--http.addr', '127.0.0.1', '--http.port', String(RPC), '--http.api', 'eth,net,web3', '--http.vhosts', 'localhost',
  '--authrpc.port', String(AUTH),
], { stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.pipe(log); child.stderr.pipe(log);
let closing = false;
child.on('exit', code => {
  if (!closing) console.error(`\nThe network program stopped (${code}). Look at the end of data/logg.txt.`);
  process.exit(closing ? 0 : 1);
});
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => {
  if (closing) return;
  closing = true; console.log('\nShutting down, please wait a few seconds...'); gpu.fonster?.kill(); child.kill('SIGINT');
});

let lage = 'Starting.', minar = false;
web(config);
console.log(`\nISKBets Coin is running. Keep this window open, close it with Ctrl+C.
Status page:  http://localhost:${WEB}
Mining to:   ${config.minaTill}

Preparing to mine. This takes a few minutes.\n`);
if (config.grafikkort !== false) oppnaGpu();

const kl = () => new Date().toLocaleTimeString('en-GB'), sleep = ms => new Promise(r => setTimeout(r, ms * PULS));
const saga = t => { if (t !== lage) { lage = t; console.log(`${kl()}  ${t}`); } };

// What the website shows as the latest confirmed block. A computer only mines on top of that,
// so a computer with an old or empty copy of the chain never starts a branch of its own.
let pub = null, pubTid = 0;
const sattPub = p => { if (p !== undefined) { pub = p; pubTid = Date.now(); } };

// Fetches the blocks this computer is missing from the website's copy of the chain. The node checks every block itself.
async function franBackup(pub, hojden) {
  const hamta = async q => {
    const r = await fetch(`${URL_}?${q}`, { headers: { 'x-iskb-minare': `${config.rapportId}.${config.rapportNyckel}` }, signal: AbortSignal.timeout(60_000) });
    const j = await r.json();
    if (j.fel) throw new Error(j.fel);
    return j;
  };
  const hex = n => '0x' + n.toString(16);
  // 1. The last block that this computer and the website agree on.
  let gemensam = -1;
  for (let topp = Math.min(hojden, pub.block), steg = 16; gemensam < 0 && topp >= 0; steg *= 4) {
    const fran = Math.max(0, topp - steg + 1);
    const { kedja } = await hamta(`kedja=${fran}-${topp}`);
    for (const { n, h } of kedja.sort((a, b) => b.n - a.n)) {
      if ((await ipc('eth_getBlockByNumber', hex(n), false).catch(() => null))?.hash === h) { gemensam = n; break; }
    }
    topp = fran - 1;
  }
  if (gemensam < 0) throw new Error('the website has no blocks in common with this computer');
  // 2. On another branch: step back to the common block.
  if (gemensam < hojden) await ipc('debug_setHead', hex(gemensam));
  // 3. Fetch and import the rest, a hundred blocks at a time.
  const fil = at('fran-sidan.rlp');
  for (let n = gemensam + 1; n <= pub.block; n += 100) {
    lage = `Downloading the chain: block ${n.toLocaleString('en-US')} of ${pub.block.toLocaleString('en-US')}. Mining starts when it has caught up.`; // for the small window, not logged
    const { block } = await hamta(`block=${n}-${Math.min(pub.block, n + 99)}`);
    if (!block.length) throw new Error(`the website is missing block ${n}`);
    writeFileSync(fil, Buffer.concat(block.map(b => gunzipSync(Buffer.from(b.d, 'base64')))));
    await ipcLangsam('admin_importChain', fil);
  }
  console.log(`${kl()}  Fetched blocks ${(gemensam + 1).toLocaleString('en-US')}–${pub.block.toLocaleString('en-US')} from the website.`);
}

async function natet() { // finds the others and mines when it makes sense
  const id = nodeId(), start = Date.now(), tillagda = new Set();
  for (;; await sleep(1000)) { // same chain as everyone else?
    const b = await ipc('eth_getBlockByNumber', '0x0', false).catch(() => null);
    if (b?.hash === regler.GENESIS_HASH) break;
    if (b) { console.error('\ngenesis.json has been changed, so this is not ISKBets Coin. Extract the whole zip file again.'); closing = true; child.kill(); return; }
  }
  rapportera({ url: URL_, rpc: `http://127.0.0.1:${RPC}`, ipc, id: config.rapportId, nyckel: config.rapportNyckel, publicerad: sattPub, puls: PULS,
    logg: t => console.log(`${kl()}  ${t}`),
    adresser: { las: () => read(at('adresser.json')), spara: x => writeFileSync(at('adresser.json'), JSON.stringify(x)) } });
  let lista = [], hojd = 0, nasta = 0, karnor = null, gpuText = '', kontakt = 0, senast = 0, bokfel = '', forraHojd = -1, stilla = 0, synkat = 0;
  for (;; await sleep(5000)) {
    let info, grannar, block, synkar;
    try {
      [info, grannar, block, synkar] = await Promise.all([ipc('admin_nodeInfo'), ipc('admin_peers'), ipc('eth_blockNumber'), ipc('eth_syncing')]);
    } catch { continue; } // geth is starting
    if (Date.now() >= nasta) {
      nasta = Date.now() + (grannar.length ? 300_000 : 60_000) * PULS;
      try {
        const r = await hej({ kedja: '0x' + regler.CHAIN_ID.toString(16), id, port: P2P, lan: lanAddress(), ip: info.ip });
        lista = r.datorer.filter(isEnode); hojd = r.block; bokfel = '';
        if (r.publicerad !== undefined) sattPub(r.publicerad);
      } catch (e) { if (e.message !== bokfel) console.log(`${kl()}  Can't reach the directory (${e.message}). Trying again.`); bokfel = e.message; }
      const inkopplade = new Set(grannar.map(g => g.enode.slice(8, 136)));
      for (const e of tillagda) if (!lista.includes(e) && !inkopplade.has(e.slice(8, 136))) { tillagda.delete(e); await ipc('admin_removePeer', e).catch(() => {}); }
      for (const e of lista) if (!tillagda.has(e)) { tillagda.add(e); await ipc('admin_addPeer', e).catch(() => {}); }
    }
    const nu = Date.now(), n = grannar.length, hojden = Number(block);
    if (n) { senast = nu; kontakt ||= nu; } else if (nu - senast > 60_000 * PULS) kontakt = 0;
    const ikapp = !(synkar && Number(synkar.highestBlock) > Number(synkar.currentBlock)) && (hojden >= hojd - 5 || nu - kontakt > 180_000 * PULS);
    let ska, vantar = '';
    if (nu - pubTid > 600_000 * PULS) { // can't reach the website: only mine together with others
      ska = Boolean(kontakt) && ikapp;
      if (!ska) vantar = "Can't reach the website, so this computer only mines together with others. Waiting.";
    } else if (!pub) { // nothing confirmed yet: a brand new chain
      ska = kontakt ? ikapp : nu - start > 10_000 * PULS;
    } else {
      const egen = hojden >= pub.block ? await ipc('eth_getBlockByNumber', '0x' + pub.block.toString(16), false).catch(() => null) : null;
      // The website confirms every 4th block, about once a minute, so some lead is normal. It grows with the time since the last answer.
      ska = egen?.hash === pub.hash && hojden - pub.block <= 32 + Math.floor((nu - pubTid) / (10_000 * PULS)) && ikapp;
      if (!ska) vantar = hojden < pub.block ? `Downloading the chain: block ${hojden.toLocaleString('en-US')} of ${pub.block.toLocaleString('en-US')}. Mining starts when it has caught up.`
        : egen && egen.hash !== pub.hash ? 'This computer is on a different branch than the rest of the network. Waiting to get the right one from the others.'
        : 'Waiting for the network to confirm the latest blocks.';
    }
    // Behind or on another branch, and nobody else can help: fetch the missing blocks from the website's copy.
    if (!ska && pub && nu - pubTid < 600_000 * PULS) {
      if (hojden !== forraHojd) { forraHojd = hojden; stilla = nu; }
      if ((!n || nu - stilla > 60_000 * PULS) && nu - synkat > 30_000 * PULS) {
        synkat = nu;
        try { await franBackup(pub, hojden); } catch (e) { console.log(`${kl()}  Could not fetch blocks from the website: ${e.message}. Trying again soon.`); }
        continue;
      }
    }
    // The processor only mines when the graphics card doesn't. 0 = geth hands out work but the processor rests.
    const vill = gpuIgang() || gpuVantar() ? 0 : threads;
    if (ska !== minar || (ska && vill !== karnor)) {
      try { await (ska ? ipc('miner_start', vill) : ipc('miner_stop')); minar = ska; karnor = vill; } catch (e) { console.log(`${kl()}  Mining: ${e.message}`); }
    }
    const gt = config.grafikkort === false ? '' : gpuIgang() ? `Mining with the graphics card (${gpu.kort}).` : gpuVantar() ? 'Getting the graphics card ready. Keep the small window open.'
      : gpu.nej ? `The graphics card can't be used: ${gpu.nej} Mining with ${threads} processor core${threads > 1 ? 's' : ''} instead.`
      : Date.now() - gpu.sedd < 90_000 ? 'The graphics card needs more time to get ready. The processor mines meanwhile.'
      : `The graphics card window is closed, so ${threads} processor core${threads > 1 ? 's mine' : ' mines'} instead. Start again to use the graphics card.`;
    if (gt && gt !== gpuText) { gpuText = gt; console.log(`${kl()}  ${gt}`); }
    if (minar) saga(n ? `Mining together with ${n} other computer${n > 1 ? 's' : ''}.` : lista.length ? `Mining. ${lista.length} others are online but can't be reached directly.` : 'Mining. Nobody else is online right now.');
    else if (vantar) saga(vantar);
    else if (kontakt) saga('Connected. Downloading the chain before mining starts.');
    else saga(lista.length ? `Found ${lista.length} in the directory. Trying to connect.` : 'Nobody else is online right now. Waiting, mining will start by itself.');
  }
}
if (URL_) natet();

let last = -1;
setInterval(async () => {
  try {
    const s = await status(config);
    if (s.block === last) return;
    last = s.block;
    console.log(`Block ${s.block}  |  you have ${s.saldo.toLocaleString('en-US')} ISKB`);
  } catch { /* geth is starting */ }
}, 5000);
