// @nonce/promo — drop-in Express middleware for x402 sellers.
// Put it BEFORE the x402 paymentMiddleware. On every paid request from a Self-signed agent, Nonce records the
// purchase against the HUMAN behind the agent (all of their agents count as one customer), then pays any reward
// it earns from the merchant's budget:
//   - Welcome: with the promo code (`x-promo-code`), the human's first N purchases are refunded in USD₮.
//   - Loyalty: every n-th purchase earns a reward in the customer's local stablecoin (`x-reward-currency`).
// Unsigned bots and unverified agents still get served if they pay, but earn nothing, and the refusal is onchain.
import type { NextFunction, Request, Response } from "express";
import { SelfAgentVerifier } from "@selfxyz/agent-sdk";

export type PromoInfo =
  | { verified: false; reason: string }
  | {
      verified: true; agentId: string; code: string; recipient: string; currency?: string;
      next: { kind: "None" | "Welcome" | "Loyalty"; reason?: string; welcomeLeft?: number; purchases?: number; untilLoyalty?: number };
      redemptionId?: string;
    };

export type NoncePromoOptions = {
  nonceUrl: string;                 // e.g. https://api.nonce.xyz
  apiKey: string;                   // merchant key
  network?: "mainnet" | "testnet";
  /** Agents one person may use (they still share one reward allowance). Default 10 = Self's max. */
  agentsPerHuman?: number;
  /** Called once the purchase is queued with Nonce (store the id against your order). */
  onRedeem?: (req: Request, redemption: { id: string; orderRef: string }) => void;
};

const PAYMENT_HEADERS = ["payment-signature", "x-payment"];

export function noncePromo(opts: NoncePromoOptions) {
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
    // Only act on the paid attempt (the unpaid one just gets a 402 quote).
    if (!PAYMENT_HEADERS.some((h) => req.header(h))) return next();
    const setPromo = (p: PromoInfo) => ((req as any).promo = p);
    const code = req.header("x-promo-code") ?? "";
    const currency = req.header("x-reward-currency") ?? undefined;
    try {
      // Refusals are recorded onchain only for purchases that actually completed.
      const refuseAfterPayment = (agentId: string, reason: string, detail: string) =>
        res.on("finish", () => { if (res.statusCode < 400) call("/v1/promo/reject", { agentId, reason, detail }).catch(() => {}); });
      if (!req.header("x-self-agent-signature")) {
        refuseAfterPayment("0", "BadSignature", "unsigned request");
        setPromo({ verified: false, reason: "BadSignature" });
        return next();
      }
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
        refuseAfterPayment(v.agentId.toString(), reason, err);
        setPromo({ verified: false, reason });
        return next();
      }
      const agentId = v.agentId.toString();
      const recipient = req.header("x-promo-recipient") ?? v.agentAddress;
      const elig = await call("/v1/promo/check", { code, agentId });
      const promo: PromoInfo = {
        verified: true, agentId, code, recipient, currency,
        next: { kind: elig.kind ?? "None", reason: elig.reason !== "None" ? elig.reason : undefined, welcomeLeft: elig.welcomeLeft, purchases: elig.purchases, untilLoyalty: elig.untilLoyalty },
      };
      setPromo(promo);
      // After x402 settles: record the purchase (linked to the settlement tx) and pay any reward.
      res.on("finish", async () => {
        if (res.statusCode >= 400) return;
        const header = (res.getHeader("payment-response") ?? res.getHeader("x-payment-response")) as string | undefined;
        let orderRef: string | undefined;
        try { orderRef = header ? JSON.parse(Buffer.from(header, "base64").toString()).transaction : undefined; } catch {}
        const r = await call("/v1/promo/redeem", { code, agentId, recipient, orderRef, currency }).catch(() => undefined);
        if (r?.id) { promo.redemptionId = r.id; opts.onRedeem?.(req, { id: r.id, orderRef: orderRef ?? "" }); }
      });
    } catch (e: any) {
      setPromo({ verified: false, reason: `nonce-unavailable: ${e.message}` });
    }
    next();
  };
}

/** Look up a queued purchase/reward (for the merchant's order page). */
export async function getRedemption(opts: Pick<NoncePromoOptions, "nonceUrl" | "apiKey">, id: string) {
  const r = await fetch(`${opts.nonceUrl}/v1/promo/redemptions/${id}`, { headers: { authorization: `Bearer ${opts.apiKey}` } });
  return r.json();
}
