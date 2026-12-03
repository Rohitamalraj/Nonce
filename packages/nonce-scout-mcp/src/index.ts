#!/usr/bin/env node
// Scout as an MCP server: add it to Claude Code / Claude Desktop / Cursor and your assistant can buy live web
// research per query, paying over x402 on Celo from your own wallet, signed by your Self Agent ID.
//
//   claude mcp add scout -e SCOUT_URL=… -e SCOUT_AGENT_KEY=0x… -e SCOUT_PROMO=WELCOME3 -- npx -y nonce-scout-mcp
//   env: SCOUT_URL, SCOUT_NETWORK (mainnet|testnet), SCOUT_AGENT_KEY (Self agent key, also pays by default), SCOUT_PAYER_KEY (optional),
//        SCOUT_PROMO (e.g. WELCOME3), SCOUT_CURRENCY (cNGN|wBRL|wARS|wMXN|wCOP), SCOUT_RECIPIENT
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import type { Hex } from "viem";
import { scoutClient } from "./client.js";

const env = (k: string) => process.env[k]?.trim() || undefined;
// The Self agent key is an ordinary Celo key: by default the agent pays from its own address.
const payerKey = env("SCOUT_PAYER_KEY") ?? env("SCOUT_AGENT_KEY");
if (!payerKey) {
  console.error("Set SCOUT_AGENT_KEY (your Self agent key; fund its address with a little USDC or USD₮ on Celo).");
  process.exit(1);
}
const scout = scoutClient({
  scout: env("SCOUT_URL") ?? "http://localhost:8789",
  network: env("SCOUT_NETWORK") === "testnet" ? "testnet" : "mainnet",
  payerKey: payerKey as Hex,
  agentKey: env("SCOUT_AGENT_KEY"),
  promo: env("SCOUT_PROMO"),
  currency: env("SCOUT_CURRENCY"),
  recipient: env("SCOUT_RECIPIENT"),
});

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
      return {
        content: [{
          type: "text" as const,
          text: `${a.answer}\n\nSources:\n${sources || "(none returned)"}\n\nPaid 0.05 USD₮ on Celo${a.paymentTx ? ` (tx ${a.paymentTx})` : ""}. ${offer}`,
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
