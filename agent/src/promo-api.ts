// Merchant-facing Nonce API. Merchants (x402 sellers, apps) call it from their checkout:
//   POST /v1/promo/check    { code?, agentId }                                -> { kind, reason, welcomeLeft, purchases, untilLoyalty }
//   POST /v1/promo/redeem   { code?, agentId, recipient, orderRef, currency? } -> 202 { id }   (record purchase + pay reward)
//   POST /v1/promo/reject   { agentId, reason, detail }             -> recorded onchain
//   GET  /v1/promo/redemptions/:id                                  -> job status / result
// Auth: `Authorization: Bearer <merchant key>` (NONCE_MERCHANT_KEYS="name:key,name2:key2").
import { randomUUID, timingSafeEqual } from "node:crypto";
import type { Express, NextFunction, Request, Response } from "express";
import { isAddress, isHex, type Address, type Hex } from "viem";
import { eligibility, redeem, recordRejection, type Redemption } from "./redemption.js";
import { REASONS, type Reason } from "./campaign.js";

const merchants = new Map(
  (process.env.NONCE_MERCHANT_KEYS ?? "").split(",").filter(Boolean).map((kv) => {
    const [name, key] = kv.split(":");
    return [name, key] as const;
  }),
);

function auth(req: Request, res: Response, next: NextFunction) {
  const token = (req.header("authorization") ?? "").replace(/^Bearer\s+/i, "");
  for (const [name, key] of merchants) {
    if (key && token.length === key.length && timingSafeEqual(Buffer.from(token), Buffer.from(key))) {
      (req as any).merchant = name;
      return next();
    }
  }
  res.status(401).json({ error: "invalid merchant API key" });
}

type Job = { id: string; merchant: string; status: "processing" | "done" | "error"; result?: Redemption; error?: string; createdAt: number };
const jobs = new Map<string, Job>();

const agentIdOf = (v: unknown) => {
  try { const n = BigInt(v as any); return n >= 0n ? n : undefined; } catch { return undefined; }
};

export function mountPromoApi(app: Express) {
  if (merchants.size === 0) console.warn("[promo-api] NONCE_MERCHANT_KEYS empty — merchant API disabled");

  app.post("/v1/promo/check", auth, async (req, res) => {
    const agentId = agentIdOf(req.body?.agentId);
    if (agentId === undefined) return res.status(400).json({ error: "{ code?, agentId } required" });
    try { res.json(await eligibility(typeof req.body?.code === "string" ? req.body.code : "", agentId)); }
    catch (e: any) { res.status(502).json({ error: e.shortMessage ?? e.message }); }
  });

  app.post("/v1/promo/reject", auth, async (req, res) => {
    const agentId = agentIdOf(req.body?.agentId ?? 0);
    const reason = req.body?.reason as Reason;
    if (agentId === undefined || !["BadSignature", "SybilLimit", "NoHumanProof"].includes(reason)) {
      return res.status(400).json({ error: "{ agentId, reason: BadSignature|SybilLimit|NoHumanProof } required" });
    }
    try { res.json(await recordRejection(agentId, reason, req.body?.detail)); }
    catch (e: any) { res.status(502).json({ error: e.shortMessage ?? e.message }); }
  });

  app.post("/v1/promo/redeem", auth, (req, res) => {
    const { recipient, orderRef, currency } = req.body ?? {};
    const code = typeof req.body?.code === "string" ? req.body.code : "";
    const agentId = agentIdOf(req.body?.agentId);
    if (agentId === undefined || !isAddress(recipient)) {
      return res.status(400).json({ error: "{ code?, agentId, recipient, orderRef?, currency? } required" });
    }
    if (orderRef !== undefined && !(isHex(orderRef) && orderRef.length === 66)) {
      return res.status(400).json({ error: "orderRef must be a 32-byte hex (e.g. the x402 settlement tx hash)" });
    }
    const job: Job = { id: randomUUID(), merchant: (req as any).merchant, status: "processing", createdAt: Date.now() };
    jobs.set(job.id, job);
    redeem({ code, agentId, recipient: recipient as Address, orderRef: orderRef as Hex | undefined, currency: typeof currency === "string" ? currency : undefined })
      .then((r) => Object.assign(job, { status: "done", result: r }))
      .catch((e) => { console.error(e); Object.assign(job, { status: "error", error: e.shortMessage ?? e.message }); });
    res.status(202).json({ id: job.id, status: job.status });
  });

  app.get("/v1/promo/redemptions/:id", auth, (req, res) => {
    const job = jobs.get(String(req.params.id));
    if (!job || job.merchant !== (req as any).merchant) return res.status(404).json({ error: "not found" });
    res.json(job);
  });
}

export { REASONS };
