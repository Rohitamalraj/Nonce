// Core Nonce engine: every paid purchase by a Self-verified agent is recorded against the HUMAN behind it.
//   - Welcome (promo code): the human's first N purchases are refunded in USD₮.
//   - Loyalty: every n-th purchase earns a reward in the human's local stablecoin (Textile FX).
// All of a person's agents count as one customer; bots and unverified agents are refused onchain.
import type { Address, Hex } from "viem";
import { SelfAgentVerifier } from "@selfxyz/agent-sdk";
import { NETWORK } from "./config.js";
import { check, purchase, reject, markPaid, statusOf, ZERO32, type Reason, type Kind } from "./campaign.js";
import { payInLocal, refundUsdt } from "./payout.js";
import { publicClient } from "./campaign.js";
import { config } from "./config.js";
import abi from "./NonceCampaign.abi.json" with { type: "json" };

const LOYALTY_EVERY = await publicClient.readContract({ address: config.campaign, abi, functionName: "loyaltyEvery" }).catch(() => 7n) as bigint;

// All of a person's agents are accepted (Self allows up to 10 per human); they share one reward allowance.
export const AGENTS_PER_HUMAN = Number(process.env.AGENTS_PER_HUMAN ?? 10);
export const verifier = SelfAgentVerifier.create().network(NETWORK).sybilLimit(AGENTS_PER_HUMAN).build();

export type VerifyInput = { signature: string; timestamp: string; method: string; url: string; body?: string };

/** Verify a Self-signed request. Returns the agentId, or the rejection reason. */
export async function verifyAgent(input: VerifyInput): Promise<{ ok: true; agentId: bigint } | { ok: false; agentId: bigint; reason: Reason; detail?: string }> {
  const v = await verifier.verify(input as any);
  if (v.valid) return { ok: true, agentId: v.agentId };
  const err = v.error ?? "";
  const reason: Reason = /agents \(max/i.test(err) ? "SybilLimit"
    : v.agentId > 0n || /not verified|proof/i.test(err) ? "NoHumanProof"
    : "BadSignature";
  return { ok: false, agentId: v.agentId, reason, detail: err };
}

/** Record an offchain-detected rejection onchain. */
export async function recordRejection(agentId: bigint, reason: Reason, detail?: string) {
  const tx = await reject(agentId, reason);
  return { status: "rejected" as const, reason, detail, tx };
}

export type Redemption = {
  status: "rewarded" | "counted" | "rejected";
  purchaseTx?: string;
  nth?: number;                       // this human's purchase count
  kind?: Kind;                        // reward earned by this purchase
  reason?: Reason;                    // why the promo code didn't apply (if one was given)
  payout?: { tx: string; amountOut: string; currency: string; treasuryTx?: string; swapTx?: string; paidTx: string };
  status_after?: { welcomeLeft: number; purchases: number; untilLoyalty: number };
};

/** Preview (no gas): what the next purchase by this agent's human earns. */
export async function eligibility(code: string, agentId: bigint) {
  const r = await check(code, agentId);
  const status = r.humanId > 0n ? await statusOf(r.humanId) : undefined;
  return { eligible: r.kind !== "None", kind: r.kind, reason: r.reason, ...status };
}

/** Record a paid purchase for the human behind `agentId`, and pay the reward it earns (if any). */
export async function redeem(p: { code: string; agentId: bigint; recipient: Address; orderRef?: Hex; currency?: string }): Promise<Redemption> {
  const pre = await check(p.code, p.agentId);
  const r = await purchase(p.code, p.agentId, p.recipient, p.orderRef ?? ZERO32);
  if (pre.humanId === 0n) return { status: "rejected", reason: pre.reason, purchaseTx: r.tx };

  const base = { purchaseTx: r.tx, nth: Number(r.nth), reason: pre.reason !== "None" ? pre.reason : undefined };
  // Computed from this purchase's own event (an RPC read right after the tx can lag a block).
  const st = await statusOf(pre.humanId);
  const every = Number(LOYALTY_EVERY);
  const after = { welcomeLeft: Math.max(0, st.welcomeLeft - (r.kind === "Welcome" && st.purchases < Number(r.nth) ? 1 : 0)), purchases: Number(r.nth), untilLoyalty: every - (Number(r.nth) % every) };
  if (r.claimId === 0n) return { status: "counted", kind: "None", ...base, status_after: after };

  const fx = r.kind === "Welcome" ? await refundUsdt(p.recipient, r.reward) : await payInLocal(p.recipient, r.reward, p.currency);
  const paidTx = await markPaid(r.claimId, fx.tx, fx.amountOut);
  return {
    status: "rewarded", kind: r.kind, ...base,
    payout: { tx: fx.tx, amountOut: fx.amountOut.toString(), currency: fx.currency, treasuryTx: fx.treasuryTx, swapTx: fx.swapTx, paidTx },
    status_after: after,
  };
}
