"use client";
import { useEffect, useRef, useState } from "react";
import AgentChat from "./agent-chat";

type Menu = { price: string; items: Record<string, string>; promo: string };
type Job = {
  status: "scan" | "ordering" | "cashback" | "done" | "error";
  scanUrl?: string; deepLink?: string; agentId?: number; paymentTx?: string; error?: string;
  order?: { id: string; item: string; promo?: { applied: boolean; reason?: string } };
  cashback?: { status: string; result?: any; error?: string };
};

const BLURB: Record<string, string> = {
  jollof: "Party-style, smoky, with grilled chicken",
  suya: "Spiced beef skewers, onions, yaji",
  puffpuff: "A dozen, hot, dusted in sugar",
};

const REASONS: Record<string, string> = {
  AlreadyClaimed: "This person already got the first-order cashback. It's one per human, even across wallets and agents.",
  SybilLimit: "This passport already runs another agent, so it can't be counted as a new customer.",
  NoHumanProof: "We couldn't confirm a verified human behind this agent.",
  BadSignature: "The order wasn't signed by a verified Self agent.",
  BadCode: "That promo code isn't valid.",
  BudgetExhausted: "The campaign budget is used up.",
  Expired: "The campaign has ended.",
};

const EXPLORER = process.env.NEXT_PUBLIC_EXPLORER ?? "https://celo-sepolia.blockscout.com";
const short = (h?: string) => (h ? `${h.slice(0, 8)}…${h.slice(-6)}` : "");
const isTx = (h?: string) => !!h && /^0x[0-9a-f]{64}$/i.test(h);

export default function Shop() {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [item, setItem] = useState("jollof");
  const [wallet, setWallet] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [mode, setMode] = useState<"chat" | "form">("chat");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    fetch("/api/menu").then((r) => r.json()).then(setMenu).catch(() => setErr("The shop is offline right now."));
    return () => { if (timer.current) clearInterval(timer.current); };
  }, []);

  const price = menu ? (Number(menu.price) / 1e6).toFixed(2) : "0.10";

  async function order() {
    setErr("");
    if (!/^0x[0-9a-fA-F]{40}$/.test(wallet.trim())) return setErr("Enter your Celo wallet address (0x…). MiniPay, Valora or MetaMask all work.");
    setBusy(true);
    try {
      const r = await fetch("/api/order", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ item, wallet: wallet.trim(), promo: "NEW2000" }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setJob(j);
      timer.current = setInterval(async () => {
        const s: Job = await (await fetch(`/api/order/${j.id}`)).json();
        setJob(s);
        if (s.status === "done" || s.status === "error") clearInterval(timer.current!);
      }, 2500);
    } catch (e: any) {
      setErr(e.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const step = job?.status;
  const promo = job?.order?.promo;
  const paid = job?.cashback?.result?.status === "paid" ? job.cashback.result : null;
  const rejected = step === "done" && promo && !promo.applied;

  return (
    <main>
      <section style={{ paddingTop: 56, paddingBottom: 40 }}>
        <div className="wrap">
          <span className="eyebrow">Demo merchant · QuickChop, Lagos</span>
          <h1 className="display">Dinner, ordered by your <em>agent</em>.</h1>
          <p className="lead">QuickChop sells to shopping agents over x402. Your first order earns <span className="mark">₦2,000 cashback in cNGN</span>, once per real person, checked by Nonce.</p>
        </div>
      </section>

      <section style={{ paddingTop: 0 }}>
        <div className="wrap shop-grid">
          <div>
            <div className="menu">
              {Object.entries(menu?.items ?? { jollof: "Jollof rice & chicken", suya: "Suya platter", puffpuff: "Puff-puff (12)" }).map(([k, v]) => (
                <button key={k} className={`dish ${item === k ? "on" : ""}`} onClick={() => !job && setItem(k)} disabled={!!job}>
                  <span><b>{v}</b><small>{BLURB[k]}</small></span>
                  <span className="price">{price} USD₮</span>
                </button>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="tabs">
              <button className={mode === "chat" ? "on" : ""} onClick={() => setMode("chat")}>Chat with your agent</button>
              <button className={mode === "form" ? "on" : ""} onClick={() => setMode("form")}>Quick order</button>
            </div>
            {mode === "chat" ? <AgentChat /> : <>
            {!job && (
              <>
                <div className="promo-box"><span>First order cashback</span><code>NEW2000</code></div>
                <label className="field">
                  <span>Where should your ₦2,000 go? (Celo wallet)</span>
                  <input value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" />
                </label>
                <div className="err">{err}</div>
                <button className="btn primary block" onClick={order} disabled={busy}>{busy ? "Starting…" : "Order with my agent"}</button>
                <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>You&apos;ll scan once with the Self app. No name, number or passport details are shared, only proof you&apos;re a unique person.</p>
              </>
            )}

            {job && step === "scan" && (
              <>
                <span className="eyebrow">Step 1 of 3</span>
                <h3 className="h3">Scan with the Self app</h3>
                <p className="muted" style={{ fontSize: 15 }}>This gives your shopping agent a verified-human ID. On your phone, tap the button instead.</p>
                {job.scanUrl && <img className="qr" src={job.scanUrl} alt="Self verification QR code" />}
                {job.deepLink && <a className="btn block" href={job.deepLink}>Open in Self app</a>}
              </>
            )}

            {job && step !== "scan" && !(step === "done" || step === "error") && (
              <div className="result">
                <div className="spinner" />
                <h3 className="h3">{step === "ordering" ? "Your agent is ordering…" : "Paying your cashback…"}</h3>
                <ul className="progress" style={{ textAlign: "left" }}>
                  <li className="done">Verified human (Self agent #{job.agentId})</li>
                  <li className={step === "ordering" ? "now" : "done"}>Agent pays QuickChop over x402</li>
                  <li className={step === "cashback" ? "now" : ""}>Nonce checks the human, converts USD₮ → cNGN</li>
                </ul>
              </div>
            )}

            {job && step === "error" && (
              <div className="result">
                <div className="big">✕</div>
                <h3 className="h3">Something broke</h3>
                <p className="muted">{job.error}</p>
                <button className="btn" onClick={() => setJob(null)}>Try again</button>
              </div>
            )}

            {job && step === "done" && (
              <div className="result">
                <span className="tag paid">Order {job.order?.id} confirmed</span>
                {paid ? (
                  <>
                    <div className="big">₦{(Number(paid.cngn) / 1e6 || 2000).toLocaleString()}</div>
                    <h3 className="h3">Cashback sent in <em>cNGN</em></h3>
                  </>
                ) : rejected ? (
                  <>
                    <div className="big">₦0</div>
                    <h3 className="h3">No cashback this time</h3>
                    <p className="muted">{REASONS[promo?.reason ?? ""] ?? promo?.reason}</p>
                  </>
                ) : (
                  <>
                    <div className="big">…</div>
                    <h3 className="h3">Cashback pending</h3>
                    <p className="muted">{job.cashback?.error ?? job.cashback?.result?.reason ?? "Check the dashboard in a moment."}</p>
                  </>
                )}
                <div className="txs">
                  {isTx(job.paymentTx) && <div><span>x402 payment</span><a href={`${EXPLORER}/tx/${job.paymentTx}`} target="_blank" rel="noreferrer">{short(job.paymentTx)}</a></div>}
                  {paid && isTx(paid.claimTx) && <div><span>Claim (one per human)</span><a href={`${EXPLORER}/tx/${paid.claimTx}`} target="_blank" rel="noreferrer">{short(paid.claimTx)}</a></div>}
                  {paid && isTx(paid.treasuryTx) && <div><span>Merchant budget (Altana)</span><a href={`${EXPLORER}/tx/${paid.treasuryTx}`} target="_blank" rel="noreferrer">{short(paid.treasuryTx)}</a></div>}
                  {paid && isTx(paid.payoutTx) && <div><span>cNGN payout</span><a href={`${EXPLORER}/tx/${paid.payoutTx}`} target="_blank" rel="noreferrer">{short(paid.payoutTx)}</a></div>}
                </div>
                <button className="btn" style={{ marginTop: 20 }} onClick={() => setJob(null)}>Place another order</button>
              </div>
            )}
            </>}
          </div>
        </div>
      </section>
    </main>
  );
}
