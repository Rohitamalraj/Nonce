import Link from "next/link";
import LiveStats from "./live-stats";
import Hero from "./hero";
import FeedStrip from "./feed-strip";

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
      <Hero />
      <FeedStrip />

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
              <div><h3 className="h3">Humans, not wallets</h3><p>Offers are counted on a zero-knowledge passport proof. Ten wallets or a hundred agents from one person share one welcome offer and one loyalty card.</p></div>
            </div>
            <div className="card">
              <Pix on="1100110000110011" />
              <div><h3 className="h3">Paid in local money</h3><p>Loyalty cashback converts from USD₮ on Textile FX and lands as naira, reais, pesos: cNGN, wBRL, wARS, wMXN or wCOP. Not points nobody can spend.</p></div>
            </div>
            <div className="card">
              <Pix on="0011001111001100" />
              <div><h3 className="h3">Everything you can audit</h3><p>Every purchase, reward and refusal is recorded onchain per person, with the reason, for anyone to check.</p></div>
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
            <div className="step"><div className="n">1</div><h4>An agent buys</h4><p>Amara&apos;s assistant asks Scout a research question, pays 0.05 USD₮ over x402 and applies WELCOME3.</p></div>
            <div className="step"><div className="n">2</div><h4>Nonce finds the human</h4><p>Her agent carries a Self Agent ID. Nonce reads the person behind it from the registry, onchain.</p></div>
            <div className="step"><div className="n">3</div><h4>Rewards, per person</h4><p>Her first 3 queries are refunded. Every 7th earns $1 in her local currency via Textile FX.</p></div>
            <div className="step"><div className="n">4</div><h4>Farming refused</h4><p>A second agent or a new wallet shares her allowance. A bot pays full price and earns nothing.</p></div>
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
            <h2 className="h2">Your growth budget, spent on <em>real</em> customers</h2>
            <p className="lead">When your customers are agents, a free trial or a promo code gets farmed by one person running a hundred wallets. Nonce counts every offer per real person, and rewards the people who come back.</p>
            <ul className="checks">
              <li>Drop-in middleware for any x402 seller or MCP tool</li>
              <li>Welcome offers and loyalty cashback, counted per human</li>
              <li>Budget in your own Altana wallet: cap, allowlist, expiry</li>
              <li>Revoke Nonce&apos;s access in one transaction</li>
              <li>Every claim and rejection on Celo, tagged and auditable</li>
            </ul>
            <Link href="/dashboard" className="btn" style={{ background: "var(--yellow)" }}>View Scout&apos;s dashboard</Link>
          </div>
          <pre className="code">{`// server.ts: add before your x402 paywall
import { noncePromo } from "@nonce/promo";

app.use(noncePromo({
  nonceUrl: process.env.NONCE_URL,
  apiKey: process.env.NONCE_KEY,
  network: "mainnet",
}));

app.use(paymentMiddleware(routes, x402));

app.post("/research", async (req, res) => {
  // req.promo.next → { kind: "Welcome" | "Loyalty" | "None",
  //                    welcomeLeft, untilLoyalty }
  res.json(await answer(req.body.question, req.promo));
});`}</pre>
        </div>
      </section>

      {/* Quote */}
      <section className="sec-yellow">
        <div className="wrap">
          <div className="quote">
            <div className="qmark" />
            <q>Free trials for agents get farmed by whoever spins up the most wallets. With Nonce, each real person gets the welcome offer once, and our regulars get cashback in money they actually use.</q>
            <div className="muted" style={{ fontSize: 14 }}>Scout, pay-per-query research agent (our own pilot)</div>
          </div>
        </div>
      </section>
    </main>
  );
}
