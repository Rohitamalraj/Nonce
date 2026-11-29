// Demo merchant: "QuickChop" — Riya's Lagos delivery app, selling to shopping agents over x402.
// Integrates Nonce with ~10 lines: noncePromo() before the x402 paywall.
import express from "express";
import { randomUUID } from "node:crypto";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient, type RoutesConfig } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { NETWORK } from "./config.js";
import { X402_ASSET, X402_NETWORK } from "./x402.js";
import { noncePromo, getRedemption } from "./sdk/promo-middleware.js";

const PORT = Number(process.env.SHOP_PORT ?? 8788);
const NONCE = { nonceUrl: process.env.NONCE_URL ?? "http://localhost:8787", apiKey: process.env.SHOP_NONCE_KEY ?? "" };
const PRICE = process.env.SHOP_PRICE ?? "100000"; // 0.10 per order (6 dp)
const MENU: Record<string, string> = { jollof: "Jollof rice & chicken", suya: "Suya platter", puffpuff: "Puff-puff (12)" };

const orders = new Map<string, any>();
const app = express();
app.use(express.json({ verify: (req, _res, buf) => ((req as any).rawBody = buf) }));

// 1) Nonce: one first-order cashback per verified human.
app.use(noncePromo({
  ...NONCE, network: NETWORK,
  onRedeem: (req, r) => { const o = orders.get((req as any).orderId); if (o) Object.assign(o, { cashbackId: r.id, paymentTx: r.orderRef }); },
}));

// 2) x402 paywall (Celo facilitator).
const facilitator = new HTTPFacilitatorClient({
  url: NETWORK === "mainnet" ? "https://api.x402.celo.org" : "https://api.x402.sepolia.celo.org",
  createAuthHeaders: async () => { const h = { "X-API-Key": process.env.X402_API_KEY! }; return { verify: h, settle: h, supported: h }; },
});
const server = new x402ResourceServer(facilitator);
server.register("eip155:*", new ExactEvmScheme());
const routes: RoutesConfig = {
  "POST /order": {
    accepts: [{ scheme: "exact", network: X402_NETWORK, payTo: process.env.SHOP_PAY_TO || process.env.MERCHANT!, price: { amount: PRICE, asset: X402_ASSET.address, extra: X402_ASSET.extra } }],
    description: "QuickChop delivery order",
  },
} as any;
app.use(paymentMiddleware(routes, server));

app.get("/menu", (_req, res) => res.json({ price: PRICE, items: MENU, promo: "NEW2000: ₦2,000 cashback on your first order (one per verified human)" }));

app.post("/order", (req, res) => {
  const item = req.body?.item;
  if (!MENU[item]) return res.status(400).json({ error: "unknown item", menu: Object.keys(MENU) });
  const id = randomUUID().slice(0, 8);
  (req as any).orderId = id;
  const order = { id, item: MENU[item], address: req.body?.address ?? "Lagos", status: "confirmed", promo: (req as any).promo ?? { applied: false, reason: "no code" } };
  orders.set(id, order);
  res.json(order);
});

app.get("/orders/:id", async (req, res) => {
  const o = orders.get(req.params.id);
  if (!o) return res.status(404).json({ error: "not found" });
  const cashback = o.cashbackId ? await getRedemption(NONCE, o.cashbackId).catch(() => null) : null;
  res.json({ ...o, cashback });
});

app.listen(PORT, () => console.log(`QuickChop shop on :${PORT} (${NETWORK})`));
