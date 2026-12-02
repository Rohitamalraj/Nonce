import { LogoMark } from "./logo";

const CARDS = [
  { ok: true, m: "Scout", d: "research agent", t: "Amara's assistant bought a market brief with WELCOME3. Query refunded in USD₮." },
  { ok: false, m: "Refused", d: "onchain · AlreadyClaimed", t: "Same passport, a fourth agent. The answer was served; the refund wasn't." },
  { ok: true, m: "Scout", d: "loyalty", t: "Tunde's 7th query this week. $1 cashback landed in wBRL." },
  { ok: false, m: "Refused", d: "onchain · BadSignature", t: "A bot farm paid for 40 queries from 40 wallets. Zero rewards." },
  { ok: true, m: "Data API", d: "pilot merchant", t: "Kemi's agent pulled FX rates. Welcome credit, once per verified human." },
  { ok: false, m: "Refused", d: "onchain · NoHumanProof", t: "Agent with no verified human behind it. Served, not rewarded." },
];

const MERCHANTS = ["Research", "Data APIs", "Compute", "Inference", "Search", "Maps", "Scraping", "Bookings"];

export default function FeedStrip() {
  const row = [...CARDS, ...CARDS];
  return (
    <section className="feed">
      <div className="feed-track">
        {row.map((c, i) => (
          <article key={i} className={`fcard ${c.ok ? "" : "no"}`}>
            <header>
              <span className={`fbadge ${c.ok ? "ok" : "no"}`}>{c.ok ? "₦" : "×"}</span>
              <span><b>{c.m}</b><small>{c.d}</small></span>
              <time>now</time>
            </header>
            <p>{c.t}</p>
          </article>
        ))}
      </div>
      <div className="wrap">
        <div className="mrow">
          {MERCHANTS.slice(0, 4).map((m) => <span key={m} className="mcell">{m}</span>)}
          <span className="mcell mid"><span className="mlogo"><LogoMark size={30} /></span></span>
          {MERCHANTS.slice(4).map((m) => <span key={m} className="mcell">{m}</span>)}
        </div>
      </div>
    </section>
  );
}
