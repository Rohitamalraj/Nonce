"use client";
import { useState } from "react";

const SCOUT_URL = process.env.NEXT_PUBLIC_SCOUT_URL ?? "https://scout-xg8y.onrender.com";
const CURRENCIES = ["cNGN", "wBRL", "wARS", "wMXN", "wCOP"];

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="copy" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => {}); }}>
      {done ? "Copied" : "Copy"}
    </button>
  );
}

function Block({ code }: { code: string }) {
  return <div className="codeblock"><pre className="code small">{code}</pre><Copy text={code} /></div>;
}

type Rewards = { agentId: string; welcomeLeft?: number; purchases?: number; untilLoyalty?: number; error?: string };

export default function Start() {
  const [client, setClient] = useState<"claude" | "cursor" | "http">("claude");
  const [currency, setCurrency] = useState("cNGN");
  const [lookup, setLookup] = useState("");
  const [rw, setRw] = useState<Rewards | null>(null);

  const register = `npx -p @selfxyz/agent-sdk self-agent register init --mode wallet-free --network mainnet --out .self/session.json
npx -p @selfxyz/agent-sdk self-agent register open --session .self/session.json   # scan the QR with the Self app
npx -p @selfxyz/agent-sdk self-agent register wait --session .self/session.json
npx -p @selfxyz/agent-sdk self-agent register export --session .self/session.json --unsafe --out-key .self/agent.key`;

  const install = `git clone https://github.com/Rohitamalraj/Nonce && cd Nonce/agent && npm i`;

  const claude = `claude mcp add scout \\
  -e SCOUT_URL=${SCOUT_URL} \\
  -e SCOUT_AGENT_KEY=$(cat .self/agent.key) \\
  -e SCOUT_PROMO=WELCOME3 \\
  -e SCOUT_CURRENCY=${currency} \\
  -- npx tsx "$PWD/src/mcp.ts"`;

  const cursor = `{
  "mcpServers": {
    "scout": {
      "command": "npx",
      "args": ["tsx", "/path/to/Nonce/agent/src/mcp.ts"],
      "env": {
        "SCOUT_URL": "${SCOUT_URL}",
        "SCOUT_AGENT_KEY": "<contents of .self/agent.key>",
        "SCOUT_PROMO": "WELCOME3",
        "SCOUT_CURRENCY": "${currency}"
      }
    }
  }
}`;

  const http = `// Any agent: x402 payment + Self Agent ID signature on the same request.
import { scoutClient } from "./src/scout-client";
const scout = scoutClient({
  scout: "${SCOUT_URL}", network: "mainnet",
  payerKey: AGENT_KEY, agentKey: AGENT_KEY,   // the agent pays from its own address
  promo: "WELCOME3", currency: "${currency}",
});
const { answer, sources, promo } = await scout.ask("What is the naira to dollar rate today?");`;

  async function check() {
    setRw(null);
    const r = await fetch(`/api/rewards/${encodeURIComponent(lookup.trim())}`);
    const j = await r.json();
    setRw(r.ok ? j : { agentId: lookup, error: j.error });
  }

  return (
    <main>
      <section style={{ paddingTop: 56, paddingBottom: 24 }}>
        <div className="wrap">
          <span className="eyebrow">Get started · for agent owners</span>
          <h1 className="display">Give your agent <em>Scout</em>.</h1>
          <p className="lead">Your agent buys live web research from Scout, paying 0.05 per query over x402 on Celo. Verify once with your passport and it earns rewards: <span className="mark">your first 3 queries refunded</span>, then <span className="mark">$1 in your local currency every 7th</span>. Bots and farms pay full price and earn nothing.</p>
        </div>
      </section>

      <section style={{ paddingTop: 0 }}>
        <div className="wrap start">
          <ol className="start-steps">
            <li>
              <h3 className="h3">Give your agent a verified-human ID</h3>
              <p className="muted">One scan in the <a href="https://self.xyz" target="_blank" rel="noreferrer">Self app</a> with your passport. Nothing personal is shared: Scout and Nonce only learn that a unique real person stands behind the agent. The key is created on your machine and never sent to us.</p>
              <Block code={register} />
            </li>
            <li>
              <h3 className="h3">Fund your agent</h3>
              <p className="muted">Your agent pays from its own address (printed by the export step, also in <code>.self/agent.key</code>&apos;s account). Send it about <b>1 USDC</b> or <b>1 USD₮</b> on <b>Celo</b>: that&apos;s 20 queries. USDC payments need no CELO for gas.</p>
            </li>
            <li>
              <h3 className="h3">Plug it in</h3>
              <div className="tabs" style={{ maxWidth: 420 }}>
                {(["claude", "cursor", "http"] as const).map((c) => (
                  <button key={c} className={client === c ? "on" : ""} onClick={() => setClient(c)}>{c === "claude" ? "Claude Code" : c === "cursor" ? "Cursor / Claude Desktop" : "Any agent (HTTP)"}</button>
                ))}
              </div>
              <label className="field" style={{ maxWidth: 260 }}>
                <span>Cashback currency</span>
                <select className="select" value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
              </label>
              <Block code={install} />
              <Block code={client === "claude" ? claude : client === "cursor" ? cursor : http} />
              <p className="muted" style={{ fontSize: 14 }}>Then just ask your assistant something that needs fresh facts. It calls Scout&apos;s <code>research</code> tool, pays, and tells you what you earned.</p>
            </li>
            <li>
              <h3 className="h3">Watch your rewards</h3>
              <p className="muted">Counted per person across all your agents, onchain.</p>
              <div className="lookup">
                <input value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="Agent id (e.g. 244) or agent address" spellCheck={false} />
                <button className="btn primary" onClick={check} disabled={!lookup.trim()}>Check</button>
              </div>
              {rw && (rw.error ? <p className="err">{rw.error}</p> : (
                <div className="lookup-result">
                  <div><b>{rw.welcomeLeft ?? 0}</b><span>welcome refunds left</span></div>
                  <div><b>{rw.purchases ?? 0}</b><span>queries so far</span></div>
                  <div><b>{rw.untilLoyalty ?? 7}</b><span>to your next $1</span></div>
                </div>
              ))}
            </li>
          </ol>

          <aside className="panel start-aside">
            <span className="eyebrow">Scout</span>
            <table className="kv">
              <tbody>
                <tr><td>Price</td><td>0.05 per query</td></tr>
                <tr><td>Pay with</td><td>USDC or USD₮ on Celo (x402)</td></tr>
                <tr><td>Welcome</td><td><code>WELCOME3</code>: first 3 refunded</td></tr>
                <tr><td>Loyalty</td><td>Every 7th: $1 in cNGN, wBRL, wARS, wMXN or wCOP</td></tr>
                <tr><td>Who counts</td><td>One real person, all their agents</td></tr>
              </tbody>
            </table>
            <p className="muted" style={{ fontSize: 13 }}>No agent yet? <a href="/scout">Watch a hosted demo agent buy</a>.</p>
          </aside>
        </div>
      </section>
    </main>
  );
}
