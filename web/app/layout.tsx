import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const serif = Newsreader({ subsets: ["latin"], weight: ["300", "400"], style: ["normal", "italic"], variable: "--font-serif" });
const sans = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "Nonce: one reward per real person",
  description: "Promo codes and cashback for the agent economy. One reward per verified human, paid in local stablecoins on Celo.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <div className="announce">
          <span className="dot" /> Agents buy. Humans get rewarded, once. Live on Celo.
        </div>
        <header className="nav">
          <Link href="/" className="wordmark">nonce<span /></Link>
          <nav>
            <Link href="/#how">How it works</Link>
            <Link href="/#merchants">For merchants</Link>
            <Link href="/shop">Demo shop</Link>
            <Link href="/dashboard">Dashboard</Link>
          </nav>
          <Link href="/shop" className="pill">Try it</Link>
        </header>
        {children}
        <footer className="footer">
          <div className="wrap footer-grid">
            <div>
              <div className="wordmark">nonce<span /></div>
              <p className="muted">One code. One real person. Paid in local money.</p>
            </div>
            <div className="footer-links">
              <Link href="/shop">Demo shop</Link>
              <Link href="/dashboard">Dashboard</Link>
              <Link href="/#merchants">Integrate</Link>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
