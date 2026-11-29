"use client";
import { useEffect, useRef, useState } from "react";

type Msg = { role: "user" | "assistant"; content: string; hidden?: boolean; steps?: Step[]; order?: Order };
type Step = { tool: string; args: any; result: any };
type Order = { id: string; scanUrl?: string; deepLink?: string };
type Job = { status: string; agentId?: number; paymentTx?: string; error?: string; order?: any; cashback?: any };

const EXPLORER = process.env.NEXT_PUBLIC_EXPLORER ?? "https://celo-sepolia.blockscout.com";
const LABEL: Record<string, string> = {
  get_menu: "Read the menu", list_promos: "Looked for discounts", place_order: "Placed the order", check_order: "Checked the order",
};
const SUGGEST = ["Get me something spicy for dinner, use any discount", "What's on the menu?", "Order jollof for me"];

export default function AgentChat() {
  const [msgs, setMsgs] = useState<Msg[]>([
    { role: "assistant", content: "Hi, I'm your shopping agent. Tell me what you fancy and I'll order it from QuickChop, pay over x402, and claim any first-order cashback for you." },
  ]);
  const [input, setInput] = useState("");
  const [wallet, setWallet] = useState("");
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<{ id: string; data?: Job } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [msgs, job]);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  async function send(text: string, hidden = false) {
    if (!text.trim() || busy) return;
    const next = [...msgs, { role: "user" as const, content: text.trim(), hidden }];
    setMsgs(next); setInput(""); setBusy(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: wallet.trim(), messages: next.map(({ role, content }) => ({ role, content })) }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setMsgs((m) => [...m, { role: "assistant", content: j.reply, steps: j.steps, order: j.order }]);
      if (j.order) follow(j.order.id);
    } catch (e: any) {
      setMsgs((m) => [...m, { role: "assistant", content: `Sorry, something went wrong: ${e.message}` }]);
    } finally { setBusy(false); }
  }

  function follow(id: string) {
    setJob({ id });
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(async () => {
      const data: Job = await (await fetch(`/api/order/${id}`)).json();
      setJob({ id, data });
      if (data.status === "done" || data.status === "error") {
        clearInterval(timer.current!);
        send(`The order ${id} has finished. Check it and tell me what happened.`, true);
      }
    }, 2500);
  }

  const status = job?.data?.status;

  return (
    <div className="chat">
      <label className="field" style={{ marginBottom: 12 }}>
        <span>Your Celo wallet for cashback</span>
        <input value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" />
      </label>

      <div className="chat-log" ref={scroller}>
        {msgs.filter((m) => !m.hidden).map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.steps?.length ? (
              <div className="agent-steps">
                {m.steps.map((s, k) => (
                  <span key={k} className={s.result?.error ? "bad" : ""}>{LABEL[s.tool] ?? s.tool}{s.tool === "place_order" && s.args?.promo ? ` · ${s.args.promo}` : ""}</span>
                ))}
              </div>
            ) : null}
            <p>{m.content}</p>
            {m.order?.scanUrl && job?.id === m.order.id && (!status || status === "scan") && (
              <div className="chat-qr">
                <img className="qr" src={m.order.scanUrl} alt="Self verification QR code" />
                {m.order.deepLink && <a className="btn block" href={m.order.deepLink}>Open in Self app</a>}
              </div>
            )}
          </div>
        ))}
        {job && status && status !== "scan" && (
          <div className="bubble assistant">
            <ul className="progress" style={{ margin: 0 }}>
              <li className="done">Verified human (Self agent #{job.data?.agentId})</li>
              <li className={status === "ordering" ? "now" : "done"}>Paid QuickChop over x402
                {job.data?.paymentTx && <> · <a href={`${EXPLORER}/tx/${job.data.paymentTx}`} target="_blank" rel="noreferrer">tx</a></>}</li>
              <li className={status === "cashback" ? "now" : status === "done" ? "done" : ""}>Cashback check by Nonce</li>
            </ul>
          </div>
        )}
        {busy && <div className="bubble assistant"><p className="muted">Thinking…</p></div>}
      </div>

      {msgs.length < 3 && (
        <div className="suggest">{SUGGEST.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>
      )}
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask your agent…" disabled={busy} />
        <button className="btn primary" disabled={busy || !input.trim()}>Send</button>
      </form>
    </div>
  );
}
