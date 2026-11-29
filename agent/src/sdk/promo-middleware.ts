// @nonce/promo — drop-in Express middleware for x402 sellers.
// Put it BEFORE the x402 paymentMiddleware. When a Self-signed agent pays with `x-promo-code`,
// Nonce checks the human behind the agent; after the x402 payment settles, the first purchase per
// human earns the campaign's cashback in local stablecoin (cNGN). Farmers and repeat humans get none.
import type { NextFunction, Request, Response } from "express";
import { SelfAgentVerifier } from "@selfxyz/agent-sdk";

export type PromoInfo =
  | { applied: false; reason: string }
  | { applied: true; agentId: string; code: string; recipient: string; redemptionId?: string };

export type NoncePromoOptions = {
  nonceUrl: string;                 // e.g. https://api.nonce.xyz
  apiKey: string;                   // merchant key
  network?: "mainnet" | "testnet";
  /** Agents one person may use (they still share one reward). Default 10 = Self's mainnet max. */
  agentsPerHuman?: number;
  /** Called once the cashback redemption is queued (store it against your order). */
  onRedeem?: (req: Request, redemption: { id: string; orderRef: string }) => void;
};

const PAYMENT_HEADERS = ["payment-signature", "x-payment"];

export function noncePromo(opts: NoncePromoOptions) {
  // Accept every agent a person runs; Nonce's per-human claim limit is what they share.
  const verifier = SelfAgentVerifier.create().network(opts.network ?? "mainnet").sybilLimit(opts.agentsPerHuman ?? 10).build();
  const call = async (path: string, body?: unknown) => {
    const r = await fetch(`${opts.nonceUrl}${path}`, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    return r.json() as Promise<any>;
  };

  return async (req: Request, res: Response, next: NextFunction) => {
    const code = req.header("x-promo-code");
    // Only act on the paid attempt (the unpaid one just gets a 402 quote).
    if (!code || !PAYMENT_HEADERS.some((h) => req.header(h))) return next();
    const setPromo = (p: PromoInfo) => ((req as any).promo = p);
    try {
      const v = await verifier.verify({
        signature: req.header("x-self-agent-signature") ?? "",
        timestamp: req.header("x-self-agent-timestamp") ?? "",
        method: req.method,
        url: req.originalUrl,
        body: (req as any).rawBody?.toString("utf8") ?? "",
      } as any);
      if (!v.valid) {
        const err = v.error ?? "";
        const reason = /agents \(max/i.test(err) ? "SybilLimit" : v.agentId > 0n || /not verified|proof/i.test(err) ? "NoHumanProof" : "BadSignature";
        call("/v1/promo/reject", { agentId: v.agentId.toString(), reason, detail: err }).catch(() => {});
        setPromo({ applied: false, reason });
        return next();
      }
      const elig = await call("/v1/promo/check", { code, agentId: v.agentId.toString() });
      if (!elig.eligible) {
        // Record the refused attempt onchain too (repeat human, bad code, budget gone…).
        if (elig.reason === "AlreadyClaimed" || elig.reason === "BadCode") {
          call("/v1/promo/redeem", { code, agentId: v.agentId.toString(), recipient: req.header("x-promo-recipient") ?? v.agentAddress }).catch(() => {});
        }
        setPromo({ applied: false, reason: elig.reason });
        return next();
      }
      const recipient = req.header("x-promo-recipient") ?? v.agentAddress;
      const promo: PromoInfo = { applied: true, agentId: v.agentId.toString(), code, recipient };
      setPromo(promo);
      // After x402 settles, link the cashback to the settlement tx.
      res.on("finish", async () => {
        if (res.statusCode >= 400) return;
        const header = (res.getHeader("payment-response") ?? res.getHeader("x-payment-response")) as string | undefined;
        let orderRef: string | undefined;
        try { orderRef = header ? JSON.parse(Buffer.from(header, "base64").toString()).transaction : undefined; } catch {}
        const r = await call("/v1/promo/redeem", { code, agentId: promo.agentId, recipient, orderRef }).catch(() => undefined);
        if (r?.id) { promo.redemptionId = r.id; opts.onRedeem?.(req, { id: r.id, orderRef: orderRef ?? "" }); }
      });
    } catch (e: any) {
      setPromo({ applied: false, reason: `nonce-unavailable: ${e.message}` });
    }
    next();
  };
}

/** Look up a queued cashback (for the merchant's order page). */
export async function getRedemption(opts: Pick<NoncePromoOptions, "nonceUrl" | "apiKey">, id: string) {
  const r = await fetch(`${opts.nonceUrl}/v1/promo/redemptions/${id}`, { headers: { authorization: `Bearer ${opts.apiKey}` } });
  return r.json();
}
