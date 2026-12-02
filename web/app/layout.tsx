import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import Link from "next/link";
import { Wordmark } from "./logo";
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
        <header className="nav">
          <Link href="/" aria-label="Nonce home"><Wordmark /></Link>
          <nav>
            <Link href="/#how">How it works</Link>
            <Link href="/#merchants">Merchants</Link>
            <Link href="/start">Get started</Link>
            <Link href="/scout">Demo</Link>
            <Link href="/dashboard">Dashboard</Link>
          </nav>
          <div className="nav-right">
            <Link href="/dashboard" className="ghost">Sign in</Link>
            <Link href="/start" className="btn primary">Get started</Link>
          </div>
        </header>
        {children}
        <footer className="footer">
          <div className="wrap footer-grid">
            <div>
              <Wordmark />
              <p className="muted">One code. One real person. Paid in local money.</p>
            </div>
            <div className="footer-links">
              <Link href="/scout">Scout</Link>
              <Link href="/dashboard">Dashboard</Link>
              <Link href="/#merchants">Integrate</Link>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
