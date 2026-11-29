import Link from "next/link";
import LiveStats from "./live-stats";

const Pix = ({ on }: { on: string }) => (
  <div className="pix" aria-hidden>
    {on.split("").map((c, i) => <i key={i} className={c === "1" ? "" : "o"} />)}
  </div>
);

const blocks = [
  { b: "Self Agent ID", s: "Proof of a unique human" },
  { b: "x402", s: "Agents pay per request" },
  { b: "Textile FX", s: "USD₮ → local money" },
  { b: "cNGN", s: "Naira stablecoin" },
  { b: "Altana", s: "Capped, revocable budget" },
  { b: "ERC-8004", s: "Agent identity" },
];

export default function Home() {
  return (
    <main>
      {/* Hero */}
      <section style={{ paddingTop: 64 }}>
        <div className="wrap">
          <div className="strip" aria-hidden>
            <div className="ticket"><span className="t-top">First order</span><span className="t-big">₦2,000<br /><em>back</em></span><span className="t-foot">NEW2000</span></div>
            <div className="ticket"><span className="t-top">Verified</span><span className="t-big"><em>One</em> human</span><span className="t-foot">self · zk</span></div>
            <div className="ticket"><span className="t-top">Farmer #48</span><span className="t-big">Re&shy;jected</span><span className="t-foot">onchain</span></div>
            <div className="ticket"><span className="t-top">Paid in</span><span className="t-big">cNGN</span><span className="t-foot">textile fx</span></div>
            <div className="ticket"><span className="t-top">Agent pays</span><span className="t-big">x402</span><span className="t-foot">0.10 usd₮</span></div>
          </div>
          <h1 className="display">Promo codes for the agent economy. <em>One</em> reward per real person.</h1>
          <p className="lead">
            When agents shop for people, one person can run a hundred agents. Nonce makes every promo and cashback count once per
            verified human, and pays it in money they can spend.
          </p>
          <div className="actions">
            <Link href="/shop" className="btn primary">Try the demo shop</Link>
            <Link href="/dashboard" className="link-arrow">See live rejections →</Link>
          </div>
        </div>
      </section>

      {/* Building blocks wall */}
      <section className="sec-paper">
        <div className="wrap">
          <div className="sec-head">
            <h2 className="h2">Built on the rails<br />agents already use</h2>
            <Link href="/#merchants" className="link-arrow">Integrate in ten lines →</Link>
          </div>
        </div>
        <div className="wrap">
          <div className="tiles">
            {blocks.map((x) => (
              <div className="tile" key={x.b}><small>{x.s}</small><b>{x.b}</b></div>
            ))}
          </div>
        </div>
      </section>

      {/* Why different (yellow) */}
      <section className="sec-yellow">
        <div className="wrap">
          <div className="sec-head"><h2 className="h2">How Nonce is <em>different</em></h2></div>
          <div className="cards">
            <div className="card">
              <span className="badge">ID</span>
              <div><h3 className="h3">Humans, not wallets</h3><p>Limits key on a zero-knowledge passport proof. Ten wallets or a hundred agents from one person still count as one.</p></div>
            </div>
            <div className="card">
              <Pix on="1100110000110011" />
              <div><h3 className="h3">Paid in local money</h3><p>Rewards convert from USD₮ to naira on Textile FX and land as cNGN, not points nobody can spend.</p></div>
            </div>
            <div className="card">
              <Pix on="0011001111001100" />
              <div><h3 className="h3">Rejections you can audit</h3><p>Every farmer, duplicate and unverified claim is refused onchain, with the reason, for anyone to check.</p></div>
            </div>
            <div className="card">
              <Pix on="1111100110011111" />
              <div><h3 className="h3">Budgets that can't run away</h3><p>The merchant's budget sits in their own wallet. Nonce spends under a capped session key they revoke in one tap.</p></div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how">
        <div className="wrap">
          <span className="eyebrow">How it works</span>
          <div className="sec-head"><h2 className="h2">From checkout to cashback<br />in one flow</h2></div>
          <div className="steps">
            <div className="step"><div className="n">1</div><h4>An agent shops</h4><p>Amara asks her agent to order dinner. It pays the shop over x402 and applies NEW2000.</p></div>
            <div className="step"><div className="n">2</div><h4>Nonce checks the human</h4><p>Her agent carries a Self Agent ID. Nonce reads the human behind it from the registry onchain.</p></div>
            <div className="step"><div className="n">3</div><h4>First time? Paid.</h4><p>₦2,000 converts on Textile FX and lands in her wallet as cNGN, from the merchant&apos;s capped budget.</p></div>
            <div className="step"><div className="n">4</div><h4>Again? Refused.</h4><p>Her second agent, a new wallet, or a bot gets the order but no cashback, and the refusal is public.</p></div>
          </div>
        </div>
      </section>

      {/* Live numbers */}
      <section className="sec-paper">
        <div className="wrap">
          <div className="sec-head">
            <h2 className="h2">Live from the <em>chain</em></h2>
            <Link href="/dashboard" className="link-arrow">Open the dashboard →</Link>
          </div>
          <LiveStats />
        </div>
      </section>

      {/* Merchants */}
      <section id="merchants" className="sec-black">
        <div className="wrap split">
          <div>
            <span className="eyebrow" style={{ color: "#8a8a8a" }}>For merchants</span>
            <h2 className="h2">Your acquisition budget, spent on <em>real</em> customers</h2>
            <p className="lead">Riya runs a delivery app in Lagos. Her NEW2000 code used to vanish into one farmer&apos;s forty accounts. Now each naira reaches a new person.</p>
            <ul className="checks">
              <li>Drop-in middleware for any x402 seller</li>
              <li>Budget in your own Altana wallet: cap, allowlist, expiry</li>
              <li>Revoke Nonce&apos;s access in one transaction</li>
              <li>Every claim and rejection on Celo, tagged and auditable</li>
            </ul>
            <Link href="/dashboard" className="btn" style={{ background: "var(--yellow)" }}>View Riya&apos;s dashboard</Link>
          </div>
          <pre className="code">{`// server.ts: add before your x402 paywall
import { noncePromo } from "@nonce/promo";

app.use(noncePromo({
  nonceUrl: process.env.NONCE_URL,
  apiKey: process.env.NONCE_KEY,
  network: "mainnet",
}));

app.use(paymentMiddleware(routes, x402));

app.post("/order", (req, res) => {
  // req.promo → { applied: true, agentId, ... }
  //          or { applied: false, reason: "AlreadyClaimed" }
  res.json(createOrder(req.body, req.promo));
});`}</pre>
        </div>
      </section>

      {/* Quote */}
      <section className="sec-yellow">
        <div className="wrap">
          <div className="quote">
            <div className="qmark" />
            <q>One farmer was redeeming our first-order code across dozens of accounts. With Nonce, every reward goes to a different real person, and they get naira they can actually use.</q>
            <div className="muted" style={{ fontSize: 14 }}>Riya, delivery app founder, Lagos (pilot persona)</div>
          </div>
        </div>
      </section>
    </main>
  );
}
