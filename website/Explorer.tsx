import { useEffect, useState, type FormEvent, type ReactNode } from "react";

const PROJEKT = "0x1a58b66b0cbf19d76cd0ee2d4fab41ef760f106d", BRANN = "0x000000000000000000000000000000000000dead";
const NAMN: Record<string, string> = { [PROJEKT]: "Project wallet", [BRANN]: "Burn address" };

const css = `
.exp{min-height:100vh;box-sizing:border-box;padding:clamp(16px,4vw,48px) clamp(16px,5vw,64px) 64px;color:#eef1ff;font:16px/1.55 Verdana,Geneva,sans-serif;
  background:radial-gradient(120% 70% at 85% 0%,#2b3f9e 0%,rgba(43,63,158,0) 60%),#0d1640}
.exp>*{max-width:1000px;margin-left:auto;margin-right:auto}
.exp a{color:#fecc02;text-decoration:none}
.exp a:hover{text-decoration:underline}
.exp :is(a,button,input):focus-visible{outline:3px solid #4d8dff;outline-offset:3px;border-radius:4px}
.exp .topp{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px 32px}
.exp .hem{font:900 24px/1.2 "Arial Black","Trebuchet MS",Verdana,sans-serif;letter-spacing:-.02em;color:#fff}
.exp .hem .y{color:#fecc02}
.exp .hem .b{color:#4d8dff}
.exp form{display:flex;flex:1 1 320px;max-width:560px;gap:8px}
.exp input{flex:1;min-width:0;padding:10px 14px;border:2px solid #3b4a8f;border-radius:8px;background:#0a1233;color:#fff;font:inherit;font-size:16px}
.exp input::placeholder{color:#9aa6db}
.exp button{padding:10px 16px;border:2px solid #050a24;border-radius:8px;background:#fecc02;color:#0d1640;font:700 15px/1.4 Verdana,sans-serif;cursor:pointer}
.exp button:hover{background:#ffd93d}
.exp button:disabled{background:#2c3a80;color:#9aa6db;cursor:default}
.exp h1{margin-top:40px;margin-bottom:0;font:900 clamp(28px,5vw,44px)/1.1 "Arial Black","Trebuchet MS",Verdana,sans-serif;letter-spacing:-.02em;color:#fff}
.exp h2{margin:44px 0 4px;font:700 20px/1.3 "Trebuchet MS",Verdana,sans-serif;color:#fff}
.exp p{margin-top:12px;margin-bottom:0;color:#c9d1f5}
.exp .id{overflow-wrap:anywhere;color:#c9d1f5}
.exp dl{margin-top:24px;margin-bottom:0}
.exp dl>div{display:grid;grid-template-columns:200px minmax(0,1fr);gap:2px 24px;padding:12px 0;border-top:1px solid #2c3a80}
.exp dt{color:#9aa6db}
.exp dd{margin:0;overflow-wrap:anywhere;color:#fff}
.exp .rull{overflow-x:auto}
.exp table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
.exp th{padding:10px 16px 10px 0;text-align:left;font-weight:400;color:#9aa6db;white-space:nowrap}
.exp td{padding:10px 16px 10px 0;border-top:1px solid #2c3a80;white-space:nowrap}
.exp .h{text-align:right;padding-right:0}
.exp .bl{display:flex;gap:8px;margin-top:16px}
@media(max-width:640px){.exp dl>div{grid-template-columns:minmax(0,1fr)}.exp .dolj{display:none}}
`;

const heltal = (n: number) => n.toLocaleString("en-US");
// Amounts in whole ISKB. Rounding is always visible.
function iskb(wei: string, decimaler = 18) {
  const s = BigInt(wei).toString().padStart(19, "0"), hela = s.slice(0, -18).replace(/\B(?=(\d{3})+$)/g, ","), rest = s.slice(-18).replace(/0+$/, "");
  const d = rest.slice(0, decimaler).replace(/0+$/, "");
  if (hela === "0" && !d && rest) return "<0." + "0".repeat(decimaler - 1) + "1";
  return hela + (d ? "." + d : "");
}
const kort = (x: string) => x.slice(0, 8) + "…" + x.slice(-6);
function sedan(tid: number) {
  const s = Math.max(0, Math.round(Date.now() / 1000 - tid));
  const [n, e] = s < 60 ? [s, "second"] : s < 3600 ? [Math.floor(s / 60), "minute"] : s < 86400 ? [Math.floor(s / 3600), "hour"] : [Math.floor(s / 86400), "day"];
  return `${n} ${e}${n === 1 ? "" : "s"} ago`;
}
const datum = (tid: number) => new Date(tid * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";

const Adress = ({ a, hel }: { a: string | null; hel?: boolean }) =>
  a ? <a href={"/address/" + a} title={a}>{hel ? a : NAMN[a] ?? kort(a)}{hel && NAMN[a] ? ` (${NAMN[a]})` : ""}</a> : <>New contract</>;
const Rad = ({ n, children }: { n: string; children: ReactNode }) => <div><dt>{n}</dt><dd>{children}</dd></div>;

function Txs({ rader, jag }: { rader: any[]; jag?: string }) {
  return (
    <div className="rull"><table>
      <thead><tr><th scope="col">Transaction</th><th scope="col" className="dolj">Block</th><th scope="col">Age</th>{jag && <th scope="col">Direction</th>}<th scope="col" className="dolj">From</th><th scope="col" className="dolj">To</th><th scope="col" className="h">ISKB</th></tr></thead>
      <tbody>{rader.map((t) => (
        <tr key={t.hash}>
          <td><a href={"/tx/" + t.hash} title={t.hash}>{kort(t.hash)}</a></td>
          <td className="dolj"><a href={"/block/" + t.block}>{t.block}</a></td>
          <td title={datum(t.tid)}>{sedan(t.tid)}</td>
          {jag && <td>{t.fran === t.till ? "To itself" : t.fran === jag ? "Out" : "In"}</td>}
          <td className="dolj"><Adress a={t.fran} /></td><td className="dolj"><Adress a={t.till} /></td>
          <td className="h">{iskb(t.varde, 6)}</td>
        </tr>))}</tbody>
    </table></div>
  );
}

function Block({ rader, minare = true }: { rader: any[]; minare?: boolean }) {
  return (
    <div className="rull"><table>
      <thead><tr><th scope="col">Block</th><th scope="col">Age</th>{minare && <th scope="col">Miner</th>}<th scope="col" className="h">Transactions</th></tr></thead>
      <tbody>{rader.map((b) => (
        <tr key={b.nummer}>
          <td><a href={"/block/" + b.nummer}>{b.nummer}</a></td>
          <td title={datum(b.tid)}>{b.nummer ? sedan(b.tid) : "Genesis"}</td>
          {minare && <td>{b.nummer ? <Adress a={b.minare} /> : "–"}</td>}
          <td className="h">{b.antal}</td>
        </tr>))}</tbody>
    </table></div>
  );
}

const Bladdra = ({ n, fler, satt, vad }: { n: number; fler: boolean; satt: (n: number) => void; vad: string }) =>
  n || fler ? (
    <div className="bl">
      <button type="button" disabled={!n} onClick={() => satt(n - 1)} aria-label={"Newer " + vad}>Newer</button>
      <button type="button" disabled={!fler} onClick={() => satt(n + 1)} aria-label={"Older " + vad}>Older</button>
    </div>
  ) : null;

export default function Explorer({ vy, id = "" }: { vy: "start" | "block" | "tx" | "adress"; id?: string }) {
  const [d, setD] = useState<any>(null);
  const [siffror, setSiffror] = useState<any>(null);
  const [fel, setFel] = useState(false);
  const [b, setB] = useState(0);
  const [t, setT] = useState(0);
  const [sok, setSok] = useState("");
  const [sokfel, setSokfel] = useState("");

  useEffect(() => {
    let kvar = true;
    const hamta = () => {
      fetch(`/api/public/rpc?vy=${vy}&id=${encodeURIComponent(id)}&b=${b}&t=${t}`).then((r) => { if (!r.ok) throw new Error(); return r.json(); })
        .then((x) => { if (kvar) { setD(x); setFel(false); } }).catch(() => { if (kvar) setFel(true); });
      if (vy === "start") fetch("/api/public/rpc?data=1").then((r) => r.json()).then((x) => { if (kvar && typeof x?.block === "number") setSiffror(x); }).catch(() => {});
    };
    hamta();
    const i = setInterval(() => { if (!document.hidden) hamta(); }, 60_000);
    return () => { kvar = false; clearInterval(i); };
  }, [vy, id, b, t]);

  async function leta(e: FormEvent) {
    e.preventDefault();
    const q = sok.trim().replace(/,/g, "");
    if (!q) return;
    setSokfel("");
    try {
      const r = await (await fetch("/api/public/rpc?vy=sok&id=" + encodeURIComponent(q))).json();
      if (r.till) window.location.href = r.till;
      else setSokfel("Nothing found. Search for a block number, a transaction hash or an address.");
    } catch { setSokfel("The search did not work. Try again in a moment."); }
  }

  const x = d?.detta;
  const rubrik = vy === "start" ? "Block explorer" : vy === "block" ? `Block ${x?.nummer ?? (/^\d+$/.test(id) ? id : "")}` : vy === "tx" ? "Transaction" : NAMN[id.toLowerCase()] ?? "Address";
  const bekraftelser = x && x.block !== null ? Math.max(1, d.block - x.block + 1) : 0;

  let inne: ReactNode;
  if (!d) inne = <p>{fel ? "Can't load this right now. Trying again every minute." : "Loading."}</p>;
  else if (d.fel) inne = <p>{vy === "block" ? "This block is not on the site yet, or it does not exist." : vy === "tx" ? "This transaction was not found. A new one can take a few minutes to show up." : "This is not a valid address."} <a href="/explorer">Go to the latest blocks</a></p>;
  else if (vy === "start") inne = (
    <>
      <dl>
        <Rad n="Latest block">{d.block < 0 ? "–" : heltal(d.block)}</Rad>
        <Rad n="Total supply">{siffror ? heltal(Math.floor(siffror.skapade - (siffror.brant ?? 0))) + " ISKB" : "–"}</Rad>
        <Rad n="Burned">{siffror ? <a href={"/address/" + BRANN}>{heltal(Math.floor(siffror.brant ?? 0))} ISKB</a> : "–"}</Rad>
        <Rad n="Chain ID">4752387</Rad>
      </dl>
      {d.efter > 20 && <p>The explorer is still reading {heltal(d.efter)} blocks. The newest ones show up soon.</p>}
      <section><h2>Transactions</h2>{d.txs.rader.length ? <Txs rader={d.txs.rader} /> : <p>No transactions here.</p>}<Bladdra n={t} fler={d.txs.fler} satt={setT} vad="transactions" /></section>
      <section><h2>Blocks</h2>{d.blocken.rader.length ? <Block rader={d.blocken.rader} /> : <p>No blocks here.</p>}<Bladdra n={b} fler={d.blocken.fler} satt={setB} vad="blocks" /></section>
    </>
  );
  else if (vy === "block") inne = (
    <>
      <dl>
        <Rad n="Hash">{x.hash}</Rad>
        <Rad n="Time">{datum(x.tid)} ({sedan(x.tid)})</Rad>
        {x.nummer > 0 && <Rad n="Mined by"><Adress a={x.minare} hel /></Rad>}
        {x.nummer > 0 && <Rad n="Block reward">{iskb(x.beloning)} ISKB{x.sidoBonus !== "0" && ` + ${iskb(x.sidoBonus)} for including side blocks`}</Rad>}
        {x.sido.map((u: any) => <Rad key={u.hash} n={"Side block " + u.nummer}><Adress a={u.minare} hel /> got {iskb(u.beloning)} ISKB</Rad>)}
        {x.nummer === 0 && <Rad n="Created">70,000,000 ISKB: 50,000,000 to <Adress a={PROJEKT} /> and 20,000,000 to <Adress a="0xfd6e72079750cdc0df60c24b5b6df885b364ab9f" /></Rad>}
        <Rad n="Transactions">{x.antal}</Rad>
        <Rad n="Difficulty">{BigInt(x.svarighet).toLocaleString("en-US")}</Rad>
        <Rad n="Gas used">{heltal(x.gas)} of {heltal(x.gasgrans)}</Rad>
        <Rad n="Size">{heltal(x.storlek)} bytes</Rad>
      </dl>
      <div className="bl">
        <button type="button" disabled={x.nummer < 1} onClick={() => { window.location.href = "/block/" + (x.nummer - 1); }}>Previous block</button>
        <button type="button" disabled={x.nummer >= d.block} onClick={() => { window.location.href = "/block/" + (x.nummer + 1); }}>Next block</button>
      </div>
      {x.antal > 0 && <section><h2>Transactions</h2><Txs rader={d.txs.rader} /><Bladdra n={t} fler={d.txs.fler} satt={setT} vad="transactions" /></section>}
    </>
  );
  else if (vy === "tx") inne = (
    <dl>
      <Rad n="Hash">{x.hash}</Rad>
      <Rad n="Status">{x.block === null ? "Waiting to be mined" : `${x.avgift === null ? "In a block" : "Confirmed"}, ${heltal(bekraftelser)} confirmation${bekraftelser === 1 ? "" : "s"}`}</Rad>
      {x.block !== null && <Rad n="Block"><a href={"/block/" + x.block}>{x.block}</a></Rad>}
      {x.tid !== null && <Rad n="Time">{datum(x.tid)} ({sedan(x.tid)})</Rad>}
      <Rad n="From"><Adress a={x.fran} hel /></Rad>
      <Rad n="To"><Adress a={x.till} hel /></Rad>
      <Rad n="Amount">{iskb(x.varde)} ISKB</Rad>
      {x.avgift !== null && <Rad n="Fee">{iskb(x.avgift)} ISKB</Rad>}
      <Rad n="Nonce">{x.nonce}</Rad>
      {x.data && <Rad n="Data">{x.data}</Rad>}
    </dl>
  );
  else inne = (
    <>
      <p className="id">{x.adress}</p>
      <dl>
        <Rad n="Balance">{iskb(x.saldo)} ISKB</Rad>
        {x.genesis && <Rad n="From the first block">{iskb(x.genesis)} ISKB</Rad>}
        <Rad n="Transactions sent">{heltal(x.skickade)}</Rad>
        <Rad n="Blocks mined">{heltal(x.minade)}</Rad>
      </dl>
      <section><h2>Transactions</h2>{d.txs.rader.length ? <Txs rader={d.txs.rader} jag={x.adress} /> : <p>No transactions here.</p>}<Bladdra n={t} fler={d.txs.fler} satt={setT} vad="transactions" /></section>
      {x.minade > 0 && <section><h2>Blocks mined</h2><Block rader={d.blocken.rader} minare={false} /><Bladdra n={b} fler={d.blocken.fler} satt={setB} vad="blocks" /></section>}
    </>
  );

  return (
    <div className="exp">
      <style>{css}</style>
      <header className="topp">
        <a className="hem" href="/"><span className="y">ISK</span><span className="b">Bets</span> Coin</a>
        <form role="search" onSubmit={leta}>
          <input value={sok} onChange={(e) => setSok(e.target.value)} aria-label="Search" placeholder="Block, transaction or address" autoComplete="off" spellCheck={false} />
          <button type="submit">Search</button>
        </form>
      </header>
      {sokfel && <p role="alert">{sokfel}</p>}
      <h1>{rubrik}</h1>
      <main>
        {fel && d && <p>Can't load new data right now. Trying again every minute.</p>}
        {inne}
      </main>
      {vy !== "start" && <p style={{ marginTop: 40 }}><a href="/explorer">Latest blocks and transactions</a></p>}
    </div>
  );
}
