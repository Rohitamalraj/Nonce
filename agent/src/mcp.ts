#!/usr/bin/env node
// Scout as an MCP server: add it to Claude Code / Claude Desktop / Cursor and your assistant can buy live web
// research per query, paying over x402 on Celo from your own wallet, signed by your Self Agent ID.
//
//   claude mcp add scout -e SCOUT_AGENT_KEY=0x… -e SCOUT_PROMO=WELCOME3 -- npx -y nonce-scout-mcp
//   env: SCOUT_URL, SCOUT_NETWORK (mainnet|testnet), SCOUT_AGENT_KEY (Self agent key, also pays by default), SCOUT_PAYER_KEY (optional),
//        SCOUT_PROMO (e.g. WELCOME3), SCOUT_CURRENCY (cNGN|wBRL|wARS|wMXN|wCOP), SCOUT_RECIPIENT
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import type { Hex } from "viem";
import { scoutClient } from "./scout-client.js";

const env = (k: string) => process.env[k]?.trim() || undefined;
// The Self agent key is an ordinary Celo key: by default the agent pays from its own address.
const payerKey = env("SCOUT_PAYER_KEY") ?? env("SCOUT_AGENT_KEY");
if (!payerKey) {
  console.error("Set SCOUT_AGENT_KEY (your Self agent key; fund its address with a little USDC or USD₮ on Celo).");
  process.exit(1);
}
const scout = scoutClient({
  scout: env("SCOUT_URL") ?? "https://scout-xg8y.onrender.com",
  network: env("SCOUT_NETWORK") === "testnet" ? "testnet" : "mainnet",
  payerKey: payerKey as Hex,
  agentKey: env("SCOUT_AGENT_KEY"),
  promo: env("SCOUT_PROMO"),
  currency: env("SCOUT_CURRENCY"),
  recipient: env("SCOUT_RECIPIENT"),
});

const EXPLORER = env("SCOUT_NETWORK") === "testnet" ? "https://celo-sepolia.blockscout.com" : "https://celoscan.io";
const server = new McpServer({ name: "scout", version: "1.0.0" });

server.tool(
  "research",
  "Live web research with sources. Each call is one paid query (0.05 USD₮ over x402 on Celo). " +
    "Rewards via Nonce: the welcome code refunds a real person's first 3 queries; every 7th query earns cashback in local currency.",
  { question: z.string().min(3).max(500).describe("What to research") },
  async ({ question }) => {
    try {
      const a = await scout.ask(question);
      const p = a.promo ?? {};
      const offer = !p.verified
        ? `Rewards: none (${p.reason ?? "agent not Self-verified"}).`
        : p.next?.kind === "Welcome" ? `Rewards: welcome refund of this query is on its way (${p.next.welcomeLeft - 1} left after this).`
        : p.next?.kind === "Loyalty" ? "Rewards: this was a 7th query, so local-currency cashback is on its way."
        : `Rewards: ${p.next?.untilLoyalty != null ? `${Math.max(p.next.untilLoyalty - 1, 0)} more queries until your next cashback` : "counted"}${p.next?.reason ? ` (code: ${p.next.reason})` : ""}.`;
      const sources = (a.sources ?? []).map((s: any, i: number) => `${i + 1}. ${s.title} - ${s.url}`).join("\n");

      // Wait for Nonce to record this purchase (and pay any reward) so every tx can be linked.
      const tx = (h?: string) => (h && /^0x[0-9a-fA-F]{64}$/.test(h) ? `${EXPLORER}/tx/${h}` : undefined);
      const lines: string[] = [];
      if (tx(a.paymentTx)) lines.push(`x402 payment (0.05 USD₮ to Scout): ${tx(a.paymentTx)}`);
      if (p.verified && a.id) {
        const r: any = await scout.reward(a.id, 30).catch(() => undefined);
        const res = r?.result;
        if (res?.purchaseTx && tx(res.purchaseTx)) lines.push(`Purchase recorded onchain (query #${res.nth} for this person): ${tx(res.purchaseTx)}`);
        if (res?.kind === "Welcome" && res.payout) lines.push(`Welcome refund (0.05 USD₮ back): ${tx(res.payout.tx)}`);
        if (res?.kind === "Loyalty" && res.payout) {
          const amt = Number(res.payout.amountOut) / (res.payout.currency === "cNGN" ? 1e6 : 1e18);
          if (tx(res.payout.swapTx)) lines.push(`Textile FX swap (1 USD₮ → ${res.payout.currency}): ${tx(res.payout.swapTx)}`);
          lines.push(`Cashback sent (${amt.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${res.payout.currency} to your wallet): ${tx(res.payout.tx)}`);
        }
        if (r?.status === "error") lines.push(`Reward pending: ${r.error}`);
        if (!res && r?.status !== "error") lines.push("Reward still processing onchain; check again shortly.");
      }
      return {
        content: [{
          type: "text" as const,
          text: `${a.answer}\n\nSources:\n${sources || "(none returned)"}\n\nPaid 0.05 USD₮ on Celo. ${offer}${lines.length ? `\n\nOnchain (Celoscan):\n${lines.map((l) => `- ${l}`).join("\n")}` : ""}`,
        }],
      };
    } catch (e: any) {
      return { isError: true, content: [{ type: "text" as const, text: `Scout failed: ${e.message}` }] };
    }
  },
);

server.tool("scout_info", "Scout's price, offers and the wallet paying for queries.", {}, async () => ({
  content: [{ type: "text" as const, text: JSON.stringify({ ...(await scout.info()), payer: scout.payer, rewardsTo: scout.recipient, selfVerified: scout.verified }, null, 2) }],
}));

await server.connect(new StdioServerTransport());
