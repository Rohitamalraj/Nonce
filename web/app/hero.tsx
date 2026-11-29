"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { N_PATH } from "./logo";

// Orbit: the money people get paid in. Real token logos (Trust Wallet assets) where they exist;
// local-currency coins drawn in-house where no official logo is published.
const TW = "https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/celo";
type Coin = { label: string; tone: "ink" | "yellow" | "white"; img?: string; sym?: string };
const AGENTS: Coin[] = [
  { label: "Paid in cNGN", tone: "yellow", sym: "₦" },
  { label: "Funded in USD₮", tone: "white", img: `${TW}/assets/0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e/logo.png` },
  { label: "Settled on Celo", tone: "white", img: `${TW}/info/logo.png` },
  { label: "Next: IDRX", tone: "ink", sym: "Rp" },
  { label: "Accepts USDC", tone: "white", img: `${TW}/assets/0xcebA9300f2b948710d2653dD7B07f33A8B32118C/logo.png` },
  { label: "Next: wBRL", tone: "ink", sym: "R$" },
];

const TOASTS = [
  { ok: true, who: "QuickChop", body: "Amara's agent ordered jollof. ₦2,000 cashback sent in cNGN.", tag: "₦2,000" },
  { ok: false, who: "Rejected onchain", body: "A second agent from the same human tried NEW2000. No cashback.", tag: "×" },
  { ok: true, who: "QuickChop", body: "Tunde's agent ordered suya. First order, verified human, paid.", tag: "₦2,000" },
  { ok: false, who: "Rejected onchain", body: "Unsigned bot #48 tried the code. Not a verified human.", tag: "×" },
];

const PILL = "One person, one reward · Paid in naira on Celo · Try the QuickChop demo";

export default function Hero() {
  const stage = useRef<HTMLDivElement>(null);
  const tile = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"draw" | "move" | "live">("draw");
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [rot, setRot] = useState(0);
  const [toast, setToast] = useState(0);

  // Where the intro logo starts: the centre of the hero, relative to the orbit's centre tile.
  useLayoutEffect(() => {
    const measure = () => {
      if (!stage.current || !tile.current) return;
      const s = stage.current.getBoundingClientRect();
      const t = tile.current.getBoundingClientRect();
      setOffset({ x: s.left + s.width / 2 - (t.left + t.width / 2), y: s.top + s.height / 2 - (t.top + t.height / 2) });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setPhase("live"); return; }
    const a = setTimeout(() => setPhase("move"), 1700);
    const b = setTimeout(() => setPhase("live"), 2600);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);

  useEffect(() => {
    if (phase !== "live") return;
    const r = setInterval(() => setRot((x) => x + 1), 2800);
    const t = setInterval(() => setToast((x) => (x + 1) % TOASTS.length), 3600);
    return () => { clearInterval(r); clearInterval(t); };
  }, [phase]);

  const n = AGENTS.length;
  const top = ((-rot % n) + n) % n; // index of the tile currently at the top
  const tst = TOASTS[toast];

  return (
    <section className={`hero hero-${phase}`} ref={stage}>
      <div className="guides" aria-hidden><i /><i /><i /></div>

      <Link href="/shop" className="launch">
        <span className="launch-tag">Live demo</span>
        <span className="launch-track"><span>{PILL} · {PILL} · </span></span>
        <span aria-hidden>→</span>
      </Link>

      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1 className="display">One code.<br />One <em>real</em> person.</h1>
          <p className="lead">Promo codes and cashback for the agent economy. Every reward goes to a verified, unique human, paid in local money they can spend.</p>
          <div className="actions">
            <Link href="/shop" className="btn primary">Try the demo shop</Link>
            <Link href="/#merchants" className="link-arrow">For merchants →</Link>
          </div>
        </div>

        <div className="orbit-wrap">
          <div className="dots" aria-hidden />
          <div className="orbit" aria-hidden>
            {AGENTS.map((a, i) => {
              const angle = ((i + rot) / n) * 360 - 90;
              const isTop = i === top;
              return (
                <div key={a.label} className={`otile ${a.tone} ${isTop ? "top" : ""}`}
                  style={{ transform: `rotate(${angle}deg) translate(var(--r)) rotate(${-angle}deg)` }}>
                  {isTop && <span className="ochip">{a.label} <b>✓</b></span>}
                  {a.img
                    ? <img className="coin-img" src={a.img} alt="" width={38} height={38} />
                    : <span className="coin-sym">{a.sym}</span>}
                </div>
              );
            })}
            <span key={rot} className="beam" />
          </div>

          <div className="center-tile" ref={tile} style={{ ["--dx" as any]: `${offset.x}px`, ["--dy" as any]: `${offset.y}px` }}>
            <svg viewBox="0 0 64 64" className="center-logo">
              <path className="n-draw" d={N_PATH} pathLength={1} fill="none" stroke="currentColor" strokeWidth={11} strokeLinecap="square" />
              <rect className="n-dot" x={44} y={2} width={14} height={14} />
            </svg>
          </div>

          <div className="toast" key={toast}>
            <span className={`toast-icon ${tst.ok ? "ok" : "no"}`}>{tst.ok ? "₦" : "×"}</span>
            <span className="toast-body"><b>{tst.who}</b><span>{tst.body}</span></span>
            <span className="toast-time">now</span>
          </div>
        </div>
      </div>
    </section>
  );
}
