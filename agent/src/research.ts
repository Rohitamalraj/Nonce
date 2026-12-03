// "Scout": a pay-per-query research agent that sells to other agents over x402 (Celo).
// Each query: live web search + a cited answer (Groq gpt-oss with browser search).
// Rewards run on Nonce with one middleware: WELCOME3 refunds a real person's first 3 queries,
// and every 7th query earns cashback in the customer's local stablecoin. Bots pay full price and earn nothing.
import express from "express";
import { randomUUID } from "node:crypto";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient, type RoutesConfig } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { NETWORK } from "./config.js";
import { X402_ASSET, X402_NETWORK } from "./x402.js";
import { noncePromo, getRedemption } from "./sdk/promo-middleware.js";

const PORT = Number(process.env.RESEARCH_PORT ?? process.env.PORT ?? 8789); // hosts set PORT
const NONCE = { nonceUrl: process.env.NONCE_URL ?? "http://localhost:8787", apiKey: process.env.RESEARCH_NONCE_KEY || process.env.SHOP_NONCE_KEY || "" };
export const PRICE = process.env.RESEARCH_PRICE ?? "50000"; // 0.05 USD₮ per query (6 dp)
const MODEL = process.env.RESEARCH_MODEL ?? "openai/gpt-oss-120b";
const FALLBACK = process.env.RESEARCH_FALLBACK_MODEL ?? "openai/gpt-oss-20b";
const USDC = "0xcebA9300f2b948710d2653dD7B07f33A8B32118C";
const PAY_TO = process.env.RESEARCH_PAY_TO || process.env.SHOP_PAY_TO || process.env.MERCHANT!;

type Answer = { id: string; question: string; answer: string; sources: { title: string; url: string }[]; promo?: any; rewardId?: string; paymentTx?: string; at: number };
const answers = new Map<string, Answer>();

async function complete(model: string, question: string) {
  return fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      tools: [{ type: "browser_search" }],
      messages: [
        { role: "system", content: "You are Scout, a research agent. Search the web, then answer in at most 180 words: a direct answer first, then the key facts as short bullets. Be precise with numbers and dates. Do not include citation markers, a Sources section, or links: sources are shown separately. Use **bold** sparingly and '- ' for bullets." },
        { role: "user", content: question },
      ],
    }),
    signal: AbortSignal.timeout(90_000),
  });
}

async function research(question: string): Promise<{ answer: string; sources: { title: string; url: string }[] }> {
  // Rate limits: wait as told (capped), then fall back to the smaller model.
  let j: any;
  for (const [i, model] of [MODEL, MODEL, MODEL, FALLBACK].entries()) {
    const res = await complete(model, question);
    j = await res.json().catch(() => ({}));
    if (res.ok) break;
    if (i === 3) throw new Error(`research engine ${res.status}: ${j.error?.message ?? "error"}`);
    if (res.status !== 429) { const r2 = await complete(FALLBACK, question); j = await r2.json().catch(() => ({})); if (r2.ok) break; throw new Error(`research engine ${r2.status}: ${j.error?.message ?? "error"}`); }
    const wait = Number(/try again in ([\d.]+)s/.exec(j.error?.message ?? "")?.[1] ?? 5);
    await new Promise((r) => setTimeout(r, Math.min(wait + 1, 20) * 1000));
  }
  const m = j.choices[0].message;
  const seen = new Set<string>();
  const sources = (m.executed_tools ?? [])
    .flatMap((t: any) => t.search_results?.results ?? [])
    .filter((r: any) => r.url && !seen.has(r.url) && seen.add(r.url))
    .slice(0, 5)
    .map((r: any) => ({ title: String(r.title ?? r.url), url: String(r.url) }));
  const answer = String(m.content ?? "")
    .replace(/【[^】]*】/g, "")
    .replace(/\n+\**\s*Sources?\s*:?\**\s*:?[\s\S]*$/i, "") // the model's own source list (we show real links)
    .trim();
  return { answer, sources };
}

const app = express();
app.use(express.json({ verify: (req, _res, buf) => ((req as any).rawBody = buf) }));

// 1) Nonce rewards: records each paid query against the human behind the agent, pays welcome/loyalty rewards.
app.use(noncePromo({
  ...NONCE, network: NETWORK,
  onRedeem: (req, r) => { const a = answers.get((req as any).answerId); if (a) Object.assign(a, { rewardId: r.id, paymentTx: r.orderRef }); },
}));

// 2) x402 paywall (Celo facilitator).
const facilitator = new HTTPFacilitatorClient({
  url: NETWORK === "mainnet" ? "https://api.x402.celo.org" : "https://api.x402.sepolia.celo.org",
  createAuthHeaders: async () => { const h = { "X-API-Key": process.env.X402_API_KEY! }; return { verify: h, settle: h, supported: h }; },
});
const server = new x402ResourceServer(facilitator);
server.register("eip155:*", new ExactEvmScheme());
const routes: RoutesConfig = {
  "POST /research": {
    accepts: [
      { scheme: "exact", network: X402_NETWORK, payTo: PAY_TO, price: { amount: PRICE, asset: X402_ASSET.address, extra: X402_ASSET.extra } },
      // USDC (EIP-3009, gasless for the buyer): the default token for agents on buy (usebuy.ai).
      ...(NETWORK === "mainnet" ? [{ scheme: "exact", network: X402_NETWORK, payTo: PAY_TO, price: { amount: PRICE, asset: USDC, extra: { name: "USDC", version: "2" } } }] : []),
    ],
    description: "Scout: live web research with sources, one query",
  },
} as any;
app.use(paymentMiddleware(routes, server));

app.get("/info", (_req, res) => res.json({
  name: "Scout", description: "Live web research with sources, pay per query over x402 on Celo.",
  price: PRICE, asset: NETWORK === "mainnet" ? "USD₮ or USDC" : "USDC", network: X402_NETWORK, payTo: PAY_TO,
  offers: [
    { code: process.env.PROMO_CODE ?? "WELCOME3", terms: "Your first 3 queries refunded in USD₮. Once per real person (Self Agent ID), across all your agents." },
    { code: null, terms: "Every 7th query earns $1 cashback in your local stablecoin (cNGN, wBRL, wARS, wMXN, wCOP). Automatic for Self-verified agents." },
  ],
  headers: { "x-promo-code": "optional promo code", "x-reward-currency": "cNGN | wBRL | wARS | wMXN | wCOP", "x-promo-recipient": "wallet for rewards (default: your agent wallet)" },
}));

app.post("/research", async (req, res) => {
  const question = String(req.body?.question ?? "").trim().slice(0, 500);
  if (!question) return res.status(400).json({ error: "{ question } required" });
  const id = randomUUID().slice(0, 8);
  (req as any).answerId = id;
  try {
    const r = await research(question);
    const a: Answer = { id, question, ...r, promo: (req as any).promo ?? { verified: false, reason: "BadSignature" }, at: Date.now() };
    answers.set(id, a);
    res.json(a);
  } catch (e: any) {
    res.status(502).json({ error: e.message });
  }
});

app.get("/research/:id", async (req, res) => {
  const a = answers.get(req.params.id);
  if (!a) return res.status(404).json({ error: "not found" });
  const reward = a.rewardId ? await getRedemption(NONCE, a.rewardId).catch(() => null) : null;
  res.json({ ...a, reward });
});

app.listen(PORT, () => console.log(`Scout research agent on :${PORT} (${NETWORK})`));
