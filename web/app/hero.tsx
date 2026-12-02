"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { N_PATH } from "./logo";

// Orbit: the money people get paid in. Real token logos (from Trust Wallet assets, served locally from /public/tokens) where they exist;
// local-currency coins drawn in-house where no official logo is published.
type Coin = { label: string; tone: "ink" | "yellow" | "white"; img?: string; sym?: string; square?: boolean };
const AGENTS: Coin[] = [
  { label: "Paid in cNGN", tone: "white", img: "/tokens/cngn.png", square: true },
  { label: "Funded in USD₮", tone: "white", img: "/tokens/usdt.png" },
  { label: "Settled on Celo", tone: "white", img: "/tokens/celo.png" },
  { label: "Next: wARS", tone: "white", img: "/tokens/wars.svg" },
  { label: "Accepts USDC", tone: "white", img: "/tokens/usdc.png" },
  { label: "Next: wBRL", tone: "white", img: "/tokens/wbrl.svg" },
];

const TOASTS = [
  { ok: true, who: "Scout", body: "Amara's agent bought research with WELCOME3. Query refunded, 2 left.", tag: "↺" },
  { ok: true, who: "Scout", body: "Tunde's 7th query. $1 cashback sent in wBRL to his wallet.", tag: "$1" },
  { ok: false, who: "Refused onchain", body: "A second agent from the same person tried WELCOME3 again. No refund.", tag: "×" },
  { ok: false, who: "Refused onchain", body: "Unsigned bot paid for a query. Served, but earns nothing.", tag: "×" },
];

const PILL = "Rewards for agent customers · One person, one allowance · Try Scout, the research agent";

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

      <Link href="/scout" className="launch">
        <span className="launch-tag">Live demo</span>
        <span className="launch-track"><span>{PILL} · {PILL} · </span></span>
        <span aria-hidden>→</span>
      </Link>

      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1 className="display">One code.<br />One <em>real</em> person.</h1>
          <p className="lead">Welcome offers and loyalty cashback for businesses that sell to AI agents. Every reward is counted per real, verified person, and paid in local money they can spend.</p>
          <div className="actions">
            <Link href="/start" className="btn primary">Give your agent Scout</Link>
            <Link href="/scout" className="link-arrow">Watch a demo agent →</Link>
            <Link href="/#merchants" className="link-arrow">For sellers →</Link>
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
                    ? <img className={`coin-img ${a.square ? "square" : ""}`} src={a.img} alt="" width={38} height={38} />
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
            <span className={`toast-icon ${tst.ok ? "ok" : "no"}`}>{tst.tag}</span>
            <span className="toast-body"><b>{tst.who}</b><span>{tst.body}</span></span>
            <span className="toast-time">now</span>
          </div>
        </div>
      </div>
    </section>
  );
}
