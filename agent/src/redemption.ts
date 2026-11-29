// Core Nonce engine: one promo reward per verified human, paid in cNGN.
import type { Address, Hex } from "viem";
import { SelfAgentVerifier } from "@selfxyz/agent-sdk";
import { NETWORK, config } from "./config.js";
import { check, claim, reject, markPaid, publicClient, ZERO32, type Reason } from "./campaign.js";
import { payInCngn } from "./payout.js";
import abi from "./NonceCampaign.abi.json" with { type: "json" };

// All of a person's agents are accepted (Self allows up to 10 per human on mainnet); the LIMIT is shared:
// NonceCampaign keys claims on the human nullifier, so a second agent of the same person gets AlreadyClaimed.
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

export type Redemption =
  | { status: "rejected"; reason: Reason; detail?: string; tx?: string }
  | { status: "paid"; claimTx: string; treasuryTx?: string; swapTx: string; payoutTx: string; cngn: string; paidTx: string };

/** Eligibility only (no gas). */
export async function eligibility(code: string, agentId: bigint) {
  const r = await check(code, agentId);
  return { eligible: r.reason === "None", reason: r.reason };
}

/** Claim onchain for the human behind `agentId` and pay the reward in cNGN. */
export async function redeem(p: { code: string; agentId: bigint; recipient: Address; orderRef?: Hex }): Promise<Redemption> {
  // Contract re-derives the human from the Self registry and enforces one claim per human.
  const pre = await check(p.code, p.agentId);

  // Claimed earlier but the payout failed → retry the payout, no second claim.
  let claimTx: string | undefined;
  if (pre.reason === "AlreadyClaimed") {
    const paid = (await publicClient.readContract({ address: config.campaign, abi, functionName: "payoutTx", args: [pre.humanId] })) as string;
    if (/^0x0+$/.test(paid)) claimTx = "retry-unpaid-claim";
  }
  if (!claimTx) {
    claimTx = await claim(p.code, p.agentId, p.recipient, p.orderRef ?? ZERO32);
    if (pre.reason !== "None") return { status: "rejected", reason: pre.reason, tx: claimTx };
  }

  const ceiling = (await publicClient.readContract({ address: config.campaign, abi, functionName: "rewardAmount" })) as bigint;
  const fx = await payInCngn(p.recipient, ceiling);
  const paidTx = await markPaid(pre.humanId, fx.tx, fx.cngn);
  return { status: "paid", claimTx, treasuryTx: fx.treasuryTx, swapTx: fx.swapTx, payoutTx: fx.tx, cngn: fx.cngn.toString(), paidTx };
}
