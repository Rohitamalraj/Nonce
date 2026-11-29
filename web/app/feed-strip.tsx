import { LogoMark } from "./logo";

const CARDS = [
  { ok: true, m: "QuickChop", d: "quickchop.ng", t: "Amara's agent ordered jollof rice. First order: ₦2,000 back in cNGN." },
  { ok: false, m: "Rejected", d: "onchain · SybilLimit", t: "Same passport, third agent. The order went through; the cashback didn't." },
  { ok: true, m: "Ride app", d: "pilot merchant", t: "Kemi's agent booked an airport ride. New rider bonus paid in naira." },
  { ok: false, m: "Rejected", d: "onchain · NoHumanProof", t: "Bot #48 hammered NEW2000 from 40 wallets. Zero payouts." },
  { ok: true, m: "Grocer", d: "pilot merchant", t: "Tunde's agent restocked the pantry. Welcome cashback, once, verified." },
  { ok: false, m: "Rejected", d: "onchain · AlreadyClaimed", t: "Amara's second wallet tried again. One human, one reward." },
];

const MERCHANTS = ["Food", "Rides", "Grocery", "Travel", "Tickets", "Pharmacy", "Airtime", "Fashion"];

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
