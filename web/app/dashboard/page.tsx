"use client";
import { useEffect, useState } from "react";
import LiveStats from "../live-stats";

type Item = {
  type: "claimed" | "rejected" | "paid" | string; tx: string; block: number; time: number | null;
  agentId?: string; reason?: string; human?: string; recipient?: string; amountOut?: string; orderRef?: string; kind?: string; nth?: number; reward?: string;
};
type Activity = { campaign: string; items: Item[] };

const EXPLORER = process.env.NEXT_PUBLIC_EXPLORER ?? "https://celo-sepolia.blockscout.com";
const REASON: Record<string, string> = {
  AlreadyClaimed: "Same human, again",
  SybilLimit: "Human running extra agents",
  NoHumanProof: "No verified human",
  BadSignature: "Unsigned / forged request",
  BadCode: "Wrong code",
  BudgetExhausted: "Budget used up",
  Expired: "Campaign ended",
  StaleProof: "Expired Self proof",
  Inactive: "Campaign closed",
};
const ago = (t: number | null) => {
  if (!t) return "";
  const s = Math.max(1, Math.round((Date.now() - t) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
};
const short = (h?: string) => (h ? `${h.slice(0, 8)}…${h.slice(-4)}` : "");

export default function Dashboard() {
  const [data, setData] = useState<Activity | null>(null);
  const [filter, setFilter] = useState<"all" | "paid" | "rejected" | "purchased">("all");
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/activity");
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        if (alive) { setData(j); setErr(""); }
      } catch (e: any) { if (alive) setErr(e.message || "Nonce agent unreachable"); }
    };
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const items = (data?.items ?? []).filter((i) => filter === "all" || i.type === filter || (filter === "paid" && i.type === "claimed"));

  return (
    <main>
      <section style={{ paddingTop: 56, paddingBottom: 48 }}>
        <div className="wrap">
          <span className="eyebrow">Merchant dashboard · Scout · WELCOME3 + loyalty</span>
          <div className="sec-head" style={{ marginBottom: 32 }}>
            <h1 className="display" style={{ fontSize: "clamp(36px,5vw,60px)" }}>Every reward, to a <em>real</em> person.</h1>
            {data && (
              <a className="link-arrow" href={`${EXPLORER}/address/${data.campaign}`} target="_blank" rel="noreferrer">
                Contract {short(data.campaign)} →
              </a>
            )}
          </div>
          <LiveStats />
        </div>
      </section>

      <section className="sec-paper" style={{ paddingTop: 56 }}>
        <div className="wrap">
          <div className="sec-head" style={{ marginBottom: 24 }}>
            <h2 className="h2">Activity, <em>onchain</em></h2>
            <span className="muted" style={{ fontSize: 14 }}>Updates every 5 seconds from Celo</span>
          </div>
          <div className="filters">
            {(["all", "purchased", "paid", "rejected"] as const).map((f) => (
              <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                {f === "all" ? "Everything" : f === "purchased" ? "Purchases" : f === "paid" ? "Rewards" : "Refusals"}
              </button>
            ))}
          </div>
          {err && <p className="err">{err}</p>}
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Event</th><th>Who</th><th>Detail</th><th>When</th><th>Tx</th></tr>
              </thead>
              <tbody>
                {!data && !err && <tr><td colSpan={5} className="muted">Loading from chain…</td></tr>}
                {data && items.length === 0 && <tr><td colSpan={5} className="muted">Nothing yet.</td></tr>}
                {items.map((i) => (
                  <tr key={i.tx + i.type}>
                    <td><span className={`tag ${i.type}`}>{i.type === "paid" ? "Paid" : i.type === "claimed" ? (i.kind ?? "Reward") : i.type === "rejected" ? "Refused" : i.type === "purchased" ? "Purchase" : i.type}</span></td>
                    <td className="mono">{i.agentId && i.agentId !== "0" ? `agent #${i.agentId}` : i.human ? `human ${i.human}…` : "unknown agent"}</td>
                    <td>
                      {i.type === "rejected" && (REASON[i.reason ?? ""] ?? i.reason)}
                      {i.type === "purchased" && <>Query #{i.nth} by this person</>}
                      {i.type === "claimed" && <>{i.kind === "Welcome" ? "Welcome refund" : "7th-query cashback"} · {(Number(i.reward) / 1e6).toFixed(2)} USD₮{i.recipient ? <> · to <span className="mono">{short(i.recipient)}</span></> : null}</>}
                      {i.type === "paid" && <>Payout sent{i.amountOut && i.amountOut !== "0" ? ` · ${i.amountOut} units` : ""}</>}
                    </td>
                    <td className="muted">{ago(i.time)}</td>
                    <td><a className="mono" style={{ textDecoration: "underline" }} href={`${EXPLORER}/tx/${i.tx}`} target="_blank" rel="noreferrer">{short(i.tx)}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </main>
  );
}
