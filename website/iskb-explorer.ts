// The ISKBets Coin block explorer. Reads blocks that are already checked and confirmed. Never writes when someone views a page.
import { fromRlp, keccak256, parseTransaction, recoverTransactionAddress, toRlp } from "viem";
import { packaUpp } from "./iskb-kedja";

const PER_GANG = 250; // blocks added at a time
const PER_SIDA = 15;
const HASH = /^0x[0-9a-f]{64}$/, ADR = /^0x[0-9a-f]{40}$/;
const PROJEKT = "0x1a58b66b0cbf19d76cd0ee2d4fab41ef760f106d", BRANN = "0x000000000000000000000000000000000000dead";
const GENESIS: Record<string, string> = { [PROJEKT]: "50000000000000000000000000", "0xfd6e72079750cdc0df60c24b5b6df885b364ab9f": "20000000000000000000000000" };
const num = (x: string) => (x === "0x" ? 0n : BigInt(x));
const ok = (r: { error: any; data?: any }) => { if (r.error) throw new Error("database: " + r.error.message); return r.data; };

// The reward follows the chain rules: it drops 16% every 2.4 million blocks, in 60 steps.
export function beloning(block: number): bigint {
  const ar = Math.floor(block / 2_400_000);
  if (block < 1 || ar >= 60) return 0n;
  return BigInt(Math.round(Math.floor(((29_000_000 * 0.16) / 2_400_000) * 0.84 ** ar * 1e6))) * 10n ** 12n;
}

// Gas used by a plain transfer.
const grundgas = (data: string, till: string | null) => {
  let g = till ? 21000 : 53000;
  for (let i = 2; i < data.length; i += 2) g += data.slice(i, i + 2) === "00" ? 4 : 16;
  return g;
};

async function plocka(rad: any) {
  const rlp = await packaUpp(rad.data);
  const [h, txs, sido] = fromRlp(rlp as `0x${string}`, "hex") as any[];
  const nummer = Number(rad.nummer), tid = Number(num(h[11]));
  const ut = [];
  let gas = 0;
  for (let i = 0; i < txs.length; i++) {
    const raw = (Array.isArray(txs[i]) ? toRlp(txs[i]) : txs[i]) as `0x${string}`;
    const t: any = parseTransaction(raw), data = t.data ?? "0x", till = t.to ? t.to.toLowerCase() : null, g = grundgas(data, till);
    gas += g;
    ut.push({ hash: rad.txs[i], block: nummer, ordning: i, fran: (await recoverTransactionAddress({ serializedTransaction: raw as any })).toLowerCase(),
      till, varde: String(t.value ?? 0n), avgift: String(BigInt(g) * (t.gasPrice ?? 0n)), nonce: t.nonce ?? 0, tid, data: data === "0x" ? null : data.slice(0, 2050) });
  }
  // If the gas does not add up, the block ran a program. Then the fee is unknown and nothing is claimed.
  if (gas !== Number(num(h[10]))) for (const t of ut) t.avgift = null as any;
  return {
    txs: ut,
    block: { nummer, hash: rad.hash, minare: h[2].toLowerCase(), tid, svarighet: String(num(h[7])), gas: Number(num(h[10])), gasgrans: Number(num(h[9])),
      storlek: (rlp.length - 2) / 2, antal: txs.length, sido: sido.map((u: any) => ({ hash: keccak256(toRlp(u)), nummer: Number(num(u[8])), minare: u[2].toLowerCase() })) },
  };
}

// Adds new blocks, up to the latest confirmed one. Those never change, so each block is read only once.
export async function indexera(visat: number, db: any): Promise<void> {
  const sist = ok(await db.from("iskb_minat").select("nummer").order("nummer", { ascending: false }).limit(1))[0];
  const fran = sist ? Number(sist.nummer) + 1 : 0, till = Math.min(visat, fran + PER_GANG - 1);
  if (till < fran) return;
  const kedja = ok(await db.from("iskb_kedja").select("nummer, hash").gte("nummer", fran).lte("nummer", till).order("nummer"));
  const block = new Map(ok(await db.from("iskb_block").select("hash, nummer, txs, data").gte("nummer", fran).lte("nummer", till)).map((b: any) => [b.hash, b]));
  const rader = [], txs = [];
  for (let i = 0; i < kedja.length; i++) {
    const b = block.get(kedja[i].hash);
    if (Number(kedja[i].nummer) !== fran + i || !b) break;
    const x = await plocka(b);
    rader.push(x.block); txs.push(...x.txs);
  }
  // Transactions first. Blocks last, because they decide where the next round starts.
  for (let i = 0; i < txs.length; i += 500) ok(await db.from("iskb_tx").upsert(txs.slice(i, i + 500), { onConflict: "hash" }));
  if (rader.length) ok(await db.from("iskb_minat").upsert(rader, { onConflict: "nummer" }));
}

const minne = new Map<string, { tid: number; svar: any }>();

export async function utforska(q: URLSearchParams, s: any, db: any): Promise<any> {
  const vy = q.get("vy") ?? "", id = String(q.get("id") ?? "").trim().toLowerCase().slice(0, 80);
  const sida = (k: string) => Math.min(10_000, Math.max(0, Math.floor(Number(q.get(k)) || 0)));
  const nyckel = [vy, id, sida("b"), sida("t")].join("|"), m = minne.get(nyckel);
  if (m && Date.now() - m.tid < 30_000) return m.svar;
  const svar = await fraga(vy, id, sida("b"), sida("t"), s, db);
  if (minne.size > 300) minne.clear();
  minne.set(nyckel, { tid: Date.now(), svar });
  return svar;
}

const TX = "hash, block, fran, till, varde, avgift, tid", BL = "nummer, hash, minare, tid, antal";
const del = (rader: any[]) => ({ rader: rader.slice(0, PER_SIDA), fler: rader.length > PER_SIDA });

async function fraga(vy: string, id: string, b: number, t: number, s: any, db: any): Promise<any> {
  const topp = ok(await db.from("iskb_minat").select("nummer").order("nummer", { ascending: false }).limit(1))[0];
  const block = topp ? Number(topp.nummer) : -1, visat = s ? Number(s.block) : -1;
  const bas = { block, efter: Math.max(0, visat - block) };
  const blockFran = b * PER_SIDA, txFran = t * PER_SIDA;

  if (vy === "start") {
    const [bl, tx] = await Promise.all([
      db.from("iskb_minat").select(BL).order("nummer", { ascending: false }).range(blockFran, blockFran + PER_SIDA),
      db.from("iskb_tx").select(TX).order("block", { ascending: false }).order("ordning").range(txFran, txFran + PER_SIDA),
    ]);
    return { ...bas, blocken: del(ok(bl)), txs: del(ok(tx)) };
  }

  if (vy === "block") {
    if (!HASH.test(id) && !/^\d{1,12}$/.test(id)) return { fel: "not found" };
    const f = db.from("iskb_minat").select("*"), r = ok(await (HASH.test(id) ? f.eq("hash", id) : f.eq("nummer", Number(id))).maybeSingle());
    if (!r) return { ...bas, fel: "not found" };
    const tx = ok(await db.from("iskb_tx").select(TX).eq("block", r.nummer).order("ordning").range(txFran, txFran + PER_SIDA));
    const full = beloning(Number(r.nummer));
    return { ...bas, detta: { ...r, beloning: String(full), sido: r.sido.map((u: any) => ({ ...u, beloning: String((full * BigInt(u.nummer + 8 - Number(r.nummer))) / 8n) })),
      sidoBonus: String((full / 32n) * BigInt(r.sido.length)) }, txs: del(tx) };
  }

  if (vy === "tx") {
    if (!HASH.test(id)) return { fel: "not found" };
    const r = ok(await db.from("iskb_tx").select("*").eq("hash", id).maybeSingle());
    if (r) return { ...bas, detta: r };
    const k = ok(await db.from("iskb_ko").select("raw, fran, klar, kvitto").eq("hash", id).maybeSingle());
    if (!k || (k.klar && !k.kvitto)) return { ...bas, fel: "not found" };
    const x: any = parseTransaction(k.raw);
    return { ...bas, detta: { hash: id, block: null, fran: k.fran, till: x.to?.toLowerCase() ?? null, varde: String(x.value ?? 0n), avgift: null, nonce: x.nonce ?? 0, tid: null, data: null } };
  }

  if (vy === "adress") {
    if (!ADR.test(id)) return { fel: "not found" };
    const [tx, bl, antal] = await Promise.all([
      db.from("iskb_tx").select(TX).or(`fran.eq.${id},till.eq.${id}`).order("block", { ascending: false }).order("ordning").range(txFran, txFran + PER_SIDA),
      db.from("iskb_minat").select(BL).eq("minare", id).order("nummer", { ascending: false }).range(blockFran, blockFran + PER_SIDA),
      db.from("iskb_minat").select("nummer", { count: "exact", head: true }).eq("minare", id),
    ]);
    ok(antal);
    return { ...bas, detta: { adress: id, saldo: String(BigInt(s?.konton[id]?.[0] ?? "0x0")), skickade: Number(s?.konton[id]?.[1] ?? 0), genesis: GENESIS[id] ?? null, minade: antal.count ?? 0 },
      txs: del(ok(tx)), blocken: del(ok(bl)) };
  }

  if (vy === "sok") {
    if (ADR.test(id)) return { till: "/address/" + id };
    if (/^\d{1,12}$/.test(id)) return Number(id) <= block ? { till: "/block/" + Number(id) } : { fel: "not found" };
    if (HASH.test(id)) {
      if (ok(await db.from("iskb_minat").select("nummer").eq("hash", id).maybeSingle())) return { till: "/block/" + id };
      if (ok(await db.from("iskb_tx").select("hash").eq("hash", id).maybeSingle()) || ok(await db.from("iskb_ko").select("hash").eq("hash", id).maybeSingle())) return { till: "/tx/" + id };
    }
    return { fel: "not found" };
  }
  return { fel: "unknown view" };
}
