"use client";
import React, { useEffect, useRef, useState } from "react";

type Source = { title: string; url: string };
type Rewards = { kind: "None" | "Welcome" | "Loyalty"; reason?: string; welcomeLeft?: number; purchases?: number; untilLoyalty?: number };
type Session = { id: string; status: "scan" | "ready" | "error"; agentId?: string; wallet: string; currency: string; scanUrl?: string; deepLink?: string; error?: string; rewards?: Rewards };
type Answer = {
  id: string; question: string; answer: string; sources: Source[]; paymentTx?: string;
  promo?: { verified: boolean; reason?: string; next?: Rewards };
  reward?: { status: string; result?: any; error?: string } | null;
};

const EXPLORER = process.env.NEXT_PUBLIC_EXPLORER ?? "https://celo-sepolia.blockscout.com";
const CURRENCIES = [
  { code: "cNGN", label: "Nigerian naira" }, { code: "wBRL", label: "Brazilian real" }, { code: "wARS", label: "Argentine peso" },
  { code: "wMXN", label: "Mexican peso" }, { code: "wCOP", label: "Colombian peso" },
];
const SUGGEST = ["What is the naira to dollar rate today?", "Best stablecoin on-ramps in Nigeria right now", "What did the Celo network ship this month?"];
const short = (h?: string) => (h ? `${h.slice(0, 8)}…${h.slice(-6)}` : "");
const isTx = (h?: string) => !!h && /^0x[0-9a-f]{64}$/i.test(h);
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} } };

// Minimal, safe rendering of the answer: paragraphs, "- " bullets and **bold** (no HTML injection).
function Rich({ text }: { text: string }) {
  const clean = text.replace(/\n+\**\s*Sources?\s*:?\**\s*:?[\s\S]*$/i, "").trim();
  const bold = (line: string) => line.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : p));
  const blocks: React.ReactElement[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { blocks.push(<ul key={blocks.length}>{list.map((l, i) => <li key={i}>{bold(l)}</li>)}</ul>); list = []; } };
  for (const raw of clean.split("\n")) {
    const line = raw.trim();
    if (/^[-*•]\s+/.test(line)) { list.push(line.replace(/^[-*•]\s+/, "")); continue; }
    flush();
    if (line) blocks.push(<p key={blocks.length}>{bold(line.replace(/^#+\s*/, ""))}</p>);
  }
  flush();
  return <>{blocks}</>;
}

function earned(a: Answer) {
  const r = a.reward?.result;
  if (a.promo && !a.promo.verified) return { tone: "no", text: "No reward: this agent isn't Self-verified" };
  if (!a.reward || a.reward.status === "processing") return { tone: "wait", text: a.promo?.next?.kind === "None" ? "Counting your query…" : "Paying your reward…" };
  if (a.reward.status === "error") return { tone: "no", text: `Reward failed: ${a.reward.error}` };
  if (r?.kind === "Welcome") return { tone: "ok", text: `Welcome refund: ${(Number(r.payout?.amountOut ?? 0) / 1e6).toFixed(2)} USD₮ back`, tx: r.payout?.tx };
  if (r?.kind === "Loyalty") return { tone: "ok", text: `7th-query cashback paid in ${r.payout?.currency}`, tx: r.payout?.tx };
  return { tone: "count", text: `Query #${r?.nth} counted${r?.reason === "AlreadyClaimed" ? " (welcome offer used)" : ""}` };
}

export default function Scout() {
  const [wallet, setWallet] = useState("");
  const [currency, setCurrency] = useState("cNGN");
  const [promo, setPromo] = useState("WELCOME3");
  const [session, setSession] = useState<Session | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const thread = useRef<HTMLDivElement>(null);

  // Remember the visitor's verified agent between visits.
  useEffect(() => {
    const id = store.get("scout-session");
    setWallet(store.get("scout-wallet") ?? "");
    setCurrency(store.get("scout-currency") ?? "cNGN");
    if (id) fetch(`/api/scout/session/${id}`).then((r) => (r.ok ? r.json() : null)).then((s) => s?.status === "ready" && setSession(s)).catch(() => {});
    return () => { if (poll.current) clearInterval(poll.current); };
  }, []);
  useEffect(() => { thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: "smooth" }); }, [answers.length, busy]);

  const refreshSession = async (id: string) => {
    const s: Session = await (await fetch(`/api/scout/session/${id}`)).json();
    setSession(s);
    return s;
  };

  async function start() {
    setErr("");
    if (!/^0x[0-9a-fA-F]{40}$/.test(wallet.trim())) return setErr("Enter your wallet address (0x…) for rewards.");
    setBusy(true);
    try {
      const r = await fetch("/api/scout/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: wallet.trim(), currency, promo, reuse: store.get("scout-session") }) });
      const s = await r.json();
      if (!r.ok) throw new Error(s.error);
      store.set("scout-session", s.id); store.set("scout-wallet", wallet.trim()); store.set("scout-currency", currency);
      setSession(s);
      if (s.status === "scan") {
        poll.current = setInterval(async () => {
          const x = await refreshSession(s.id);
          if (x.status !== "scan") clearInterval(poll.current!);
        }, 2500);
      }
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function ask(question: string) {
    if (!session || busy || question.trim().length < 3) return;
    setBusy(true); setErr(""); setQ("");
    try {
      const r = await fetch("/api/scout/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session: session.id, question }) });
      const a = await r.json();
      if (!r.ok) throw new Error(a.error);
      setAnswers((xs) => [...xs, a]);
      // Follow the reward for this query.
      for (let i = 0; i < 40; i++) {
        await new Promise((res) => setTimeout(res, 3000));
        const x: Answer = await (await fetch(`/api/scout/answer/${a.id}`)).json();
        setAnswers((xs) => xs.map((y) => (y.id === a.id ? { ...y, reward: x.reward } : y)));
        if (x.reward && x.reward.status !== "processing") break;
      }
      refreshSession(session.id);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const rw = session?.rewards;
  const purchases = rw?.purchases ?? 0;
  const stamps = purchases % 7;

  return (
    <main>
      <section style={{ paddingTop: 56, paddingBottom: 32 }}>
        <div className="wrap">
          <span className="eyebrow">Hosted demo agent · Scout sells research to agents</span>
          <h1 className="display">Research, paid <em>per question</em>.</h1>
          <p className="lead">Scout searches the live web and answers with sources, 0.05 USD₮ a query over x402 on Celo. Rewards run on Nonce: <span className="mark">your first 3 queries are refunded</span>, and <span className="mark">every 7th earns $1 in your local currency</span>, once per real person.</p>
        </div>
      </section>

      <section style={{ paddingTop: 0 }}>
        <div className="wrap shop-grid">
          <div className="scout-thread" ref={thread}>
            {answers.length === 0 && (
              <div className="scout-empty">
                <p className="muted">{session?.status === "ready" ? "Ask anything. Each answer is one paid query." : "Verify once with the Self app, then ask away."}</p>
                {session?.status === "ready" && <div className="suggest">{SUGGEST.map((s) => <button key={s} onClick={() => ask(s)} disabled={busy}>{s}</button>)}</div>}
              </div>
            )}
            {answers.map((a) => {
              const e = earned(a);
              return (
                <article key={a.id} className="scout-answer">
                  <h3 className="h3">{a.question}</h3>
                  <div className="scout-body"><Rich text={a.answer} /></div>
                  {a.sources?.length > 0 && (
                    <ol className="scout-sources">{a.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ol>
                  )}
                  <div className="scout-meta">
                    {isTx(a.paymentTx) && <a href={`${EXPLORER}/tx/${a.paymentTx}`} target="_blank" rel="noreferrer">Paid 0.05 · {short(a.paymentTx)}</a>}
                    <span className={`reward-chip ${e.tone}`}>{e.text}{e.tx && isTx(e.tx) && <> · <a href={`${EXPLORER}/tx/${e.tx}`} target="_blank" rel="noreferrer">tx</a></>}</span>
                  </div>
                </article>
              );
            })}
            {busy && session?.status === "ready" && <div className="scout-answer"><div className="spinner" /><p className="muted" style={{ textAlign: "center" }}>Scout is searching and paying…</p></div>}
            {session?.status === "ready" && (
              <form className="chat-input" onSubmit={(ev) => { ev.preventDefault(); ask(q); }}>
                <input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Ask Scout a question…" disabled={busy} />
                <button className="btn primary" disabled={busy || q.trim().length < 3}>Ask · 0.05</button>
              </form>
            )}
            <div className="err">{err}</div>
          </div>

          <aside className="panel">
            {(!session || session.status === "error") && (
              <>
                <div className="promo-box"><span>Welcome offer: first 3 queries refunded</span><code>WELCOME3</code></div>
                <label className="field">
                  <span>Wallet for your rewards</span>
                  <input value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" />
                </label>
                <label className="field">
                  <span>Promo code (optional)</span>
                  <input value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} placeholder="WELCOME3" spellCheck={false} autoComplete="off" />
                </label>
                <label className="field">
                  <span>Cashback currency</span>
                  <select className="select" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                    {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
                  </select>
                </label>
                {session?.error && <div className="err">{session.error}</div>}
                <button className="btn primary block" onClick={start} disabled={busy}>{busy ? "Starting…" : "Verify I'm human"}</button>
                <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>One scan with the Self app gives your agent a verified-human ID. No name, number or passport details are shared.</p>
              </>
            )}

            {session?.status === "scan" && (
              <>
                <span className="eyebrow">One time</span>
                <h3 className="h3">Scan with the Self app</h3>
                {session.scanUrl && <img className="qr" src={session.scanUrl} alt="Self verification QR code" />}
                {session.deepLink && <a className="btn block" href={session.deepLink}>Open in Self app</a>}
              </>
            )}

            {session?.status === "ready" && (
              <>
                <span className="eyebrow">Your rewards · agent #{session.agentId}</span>
                <div className="reward-block">
                  <b>Welcome refunds</b>
                  <div className="wdots">{[0, 1, 2].map((i) => <i key={i} className={i < (rw?.welcomeLeft ?? 3) ? "on" : ""} />)}</div>
                  <small>{rw?.welcomeLeft ?? 3} of 3 left</small>
                </div>
                <div className="reward-block">
                  <b>Loyalty card</b>
                  <div className="stamps">{Array.from({ length: 7 }, (_, i) => <i key={i} className={i < stamps ? "on" : i === 6 ? "gift" : ""}>{i === 6 ? "$1" : ""}</i>)}</div>
                  <small>{7 - stamps} {7 - stamps === 1 ? "query" : "queries"} to $1 in {session.currency}</small>
                </div>
                <p className="muted" style={{ fontSize: 13 }}>Code: <b>{(session as any).promo || "none"}</b>{rw?.reason === "BadCode" ? " (not valid)" : ""}. Counted per real person across all your agents. Rewards go to {short(session.wallet)}.</p>
              </>
            )}

            <details className="mcp">
              <summary>Use Scout from Claude or Cursor (MCP)</summary>
              <p className="muted" style={{ fontSize: 13 }}>Pay from your own wallet, signed by your own Self agent:</p>
              <pre className="code small">{`claude mcp add scout \\
  -e SCOUT_URL=https://scout.nonce.app \\
  -e SCOUT_PAYER_KEY=0x… \\
  -e SCOUT_AGENT_KEY=0x… \\
  -e SCOUT_PROMO=WELCOME3 \\
  -e SCOUT_CURRENCY=cNGN \\
  -- npx tsx agent/src/mcp.ts`}</pre>
            </details>
          </aside>
        </div>
      </section>
    </main>
  );
}
