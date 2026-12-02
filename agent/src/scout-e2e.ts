// End-to-end rehearsal: a Self-verified agent buys N Scout queries with WELCOME3, then an unsigned bot buys one.
// Usage: npx tsx src/scout-e2e.ts [queries=7]
import "./config.js";
import type { Hex } from "viem";
import { NETWORK } from "./config.js";
import { scoutClient } from "./scout-client.js";

const N = Number(process.argv[2] ?? 7);
const common = { scout: process.env.SCOUT_URL ?? "http://localhost:8789", network: NETWORK as "mainnet" | "testnet", payerKey: process.env.CUSTOMER_KEY as Hex, currency: "cNGN" };
const human = scoutClient({ ...common, agentKey: process.env.AGENT_KEY, promo: "WELCOME3" });
const bot = scoutClient({ ...common, promo: "WELCOME3" });

const QS = [
  "What is the Celo blockchain's current block time?",
  "What is cNGN and who issues it?",
  "What is the x402 payment protocol?",
  "What is Self Protocol's Agent ID?",
  "What is ERC-8004?",
  "What is the population of Lagos?",
  "What is the naira to US dollar exchange rate today?",
  "What is Textile FX on Celo?",
];

for (let i = 0; i < N; i++) {
  const a = await human.ask(QS[i % QS.length]);
  console.log(`\n#${i + 1} paid ${a.paymentTx} next=${JSON.stringify(a.promo?.next)}`);
  console.log("   answer:", String(a.answer).slice(0, 90).replace(/\n/g, " "), "| sources:", a.sources?.length);
  const r = await human.reward(a.id);
  console.log("   nonce:", JSON.stringify(r?.result ?? r?.error ?? r));
}

const b = await bot.ask("What is the capital of Brazil?");
console.log(`\nbot paid ${b.paymentTx} promo=${JSON.stringify(b.promo)}`);
process.exit(0);
