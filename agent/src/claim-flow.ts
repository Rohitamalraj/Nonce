// Web flow for people without their own agent: Nonce hosts one for them.
//   1. POST /api/order {item, wallet} → Self registration QR (wallet-free agent)
//   2. They scan with the Self app → the hosted agent orders from the shop over x402 with the promo code
//   3. Cashback (cNGN) goes to their wallet. GET /api/order/:id to follow.
// The hosted agent's x402 payment comes from HOSTED_AGENT_PAYER_KEY (Nonce's agent float).
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { isAddress, type Hex } from "viem";
import { requestRegistration } from "@selfxyz/agent-sdk";
import { NETWORK } from "./config.js";
import { orderAsAgent, orderViaAltana, followCashback } from "./agent-order.js";

type Job = {
  status: "scan" | "ordering" | "cashback" | "done" | "error";
  scanUrl?: string; deepLink?: string; agentId?: number;
  order?: unknown; paymentTx?: string; cashback?: unknown; error?: string;
};
const jobs = new Map<string, Job>();
const KEYS = fileURLToPath(new URL("../../.self/agents/", import.meta.url));
const SHOP = process.env.SHOP_URL ?? "http://localhost:8788";

export function mountClaimFlow(app: Express) {
  app.post("/api/order", async (req, res) => {
    const { item, wallet, promo = "NEW2000", address } = req.body ?? {};
    if (typeof item !== "string" || !isAddress(wallet)) return res.status(400).json({ error: "Pick a dish and enter a valid Celo wallet address." });
    const payerKey = (process.env.HOSTED_AGENT_PAYER_KEY || process.env.CUSTOMER_KEY) as Hex;
    if (!payerKey) return res.status(503).json({ error: "Hosted agent wallet not configured." });
    try {
      const session = await requestRegistration({ mode: "wallet-free", network: NETWORK });
      const id = randomUUID();
      const job: Job = { status: "scan", scanUrl: session.scanUrl, deepLink: session.deepLink };
      jobs.set(id, job);
      res.json({ id, ...job });

      (async () => {
        try {
          const { agentId, agentAddress } = await session.waitForCompletion({ timeoutMs: 15 * 60_000 });
          const key = await session.exportKey();
          fs.mkdirSync(KEYS, { recursive: true });
          fs.writeFileSync(`${KEYS}${agentAddress}.key`, key, { mode: 0o600 });
          Object.assign(job, { status: "ordering", agentId });
          // Pay from the Altana wallet (capped, revocable) when it is set up; otherwise the plain agent wallet.
          const r = process.env.AGENT_PAYS_VIA_ALTANA === "on"
            ? await orderViaAltana({ shop: SHOP, item, address, promo, agentKey: key, cashbackTo: wallet })
            : await orderAsAgent({ shop: SHOP, item, address, promo, agentKey: key, payerKey, cashbackTo: wallet });
          Object.assign(job, { order: r.order, paymentTx: r.paymentTx });
          if (r.status !== 200) throw new Error(r.order?.error ?? `order failed (${r.status})`);
          if (!(r.order as any)?.promo?.applied) return Object.assign(job, { status: "done" });
          job.status = "cashback";
          Object.assign(job, { status: "done", cashback: await followCashback(SHOP, (r.order as any).id) });
        } catch (e: any) {
          Object.assign(job, { status: "error", error: e.message ?? String(e) });
        }
      })();
    } catch (e: any) {
      res.status(502).json({ error: `Self registration unavailable: ${e.message ?? e}` });
    }
  });

  app.get("/api/order/:id", (req, res) => {
    const job = jobs.get(String(req.params.id));
    if (!job) return res.status(404).json({ error: "unknown order" });
    res.json(job);
  });

  // Shop menu passthrough for the web app.
  app.get("/api/menu", async (_req, res) => {
    try { res.json(await (await fetch(`${SHOP}/menu`)).json()); }
    catch { res.status(502).json({ error: "shop offline" }); }
  });
}
