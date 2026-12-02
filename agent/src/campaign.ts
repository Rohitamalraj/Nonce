import { createPublicClient, createWalletClient, decodeEventLog, http, type Address, type Hash, type Hex } from "viem";

export const ZERO32 = `0x${"0".repeat(64)}` as Hex;
import { privateKeyToAccount } from "viem/accounts";
import { withAttribution } from "@celo/attribution-tags";
import abi from "./NonceCampaign.abi.json" with { type: "json" };
import { chain, config } from "./config.js";

export const REASONS = [
  "None", "Inactive", "Expired", "BudgetExhausted", "BadCode",
  "NoHumanProof", "StaleProof", "AlreadyClaimed", "BadSignature", "SybilLimit",
] as const;
export type Reason = (typeof REASONS)[number];
export const KINDS = ["None", "Welcome", "Loyalty"] as const;
export type Kind = (typeof KINDS)[number];

const account = privateKeyToAccount(config.operatorKey);
export const publicClient = createPublicClient({ chain, transport: http() });
// Every operator tx carries the ERC-8021 attribution tag (hackathon tag first). Untagged mainnet txs are never credited.
export const ATTRIBUTION = (process.env.ATTRIBUTION_CODES ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const wallet: any = (createWalletClient({ account, chain, transport: http() }) as any).extend(withAttribution(ATTRIBUTION));
const base = { address: config.campaign, abi } as const;

// Operator txs are serialised so concurrent redemptions never collide on the nonce.
let queue: Promise<unknown> = Promise.resolve();
function send(functionName: string, args: unknown[]): Promise<Hash> {
  const run = queue.then(() => sendNow(functionName, args));
  queue = run.catch(() => {});
  return run;
}

let lastReceipt: any;
async function sendNow(functionName: string, args: unknown[]): Promise<Hash> {
  const { request } = await publicClient.simulateContract({ ...base, account, functionName, args } as any);
  const hash = await wallet.writeContract(request as any);
  lastReceipt = await publicClient.waitForTransactionReceipt({ hash });
  if (lastReceipt.status !== "success") throw new Error(`${functionName} reverted: ${hash}`);
  return hash;
}

/** Read-only preview of what this agent's human gets for their next purchase (no gas). */
export async function check(code: string, agentId: bigint) {
  const [reason, humanId, kind] = (await publicClient.readContract({
    ...base, functionName: "check", args: [code, agentId],
  })) as [number, bigint, number];
  return { reason: REASONS[reason], humanId, kind: KINDS[kind] };
}

/** Welcome rewards left, purchases so far, and purchases until the next loyalty reward. */
export async function statusOf(humanId: bigint) {
  const [welcomeLeft, purchases, untilLoyalty] = (await publicClient.readContract({
    ...base, functionName: "statusOf", args: [humanId],
  })) as [bigint, bigint, bigint];
  return { welcomeLeft: Number(welcomeLeft), purchases: Number(purchases), untilLoyalty: Number(untilLoyalty) };
}

/** Records a paid purchase (and any reward it earns, or the refusal) onchain. */
export async function purchase(code: string, agentId: bigint, recipient: Address, orderRef: Hex = ZERO32) {
  const run = queue.then(async () => {
    const tx = await sendNow("purchase", [code, agentId, recipient, orderRef]);
    let claimId = 0n, kind: Kind = "None", reward = 0n, nth = 0n;
    for (const log of lastReceipt.logs) {
      try {
        const e: any = decodeEventLog({ abi, data: log.data, topics: log.topics });
        if (e.eventName === "Purchased") nth = e.args.nth;
        if (e.eventName === "Claimed") { claimId = e.args.claimId; kind = KINDS[Number(e.args.kind)]; reward = e.args.reward; nth = e.args.nth; }
      } catch {}
    }
    return { tx, claimId, kind, reward, nth };
  });
  queue = run.catch(() => {});
  return run;
}

/** Records a rejection detected offchain (bad signature / sybil limit). */
export async function reject(agentId: bigint, reason: Reason) {
  return send("reject", [agentId, REASONS.indexOf(reason)]);
}

export async function markPaid(claimId: bigint, payoutTx: Hash, amountOut: bigint) {
  return send("markPaid", [claimId, payoutTx, amountOut]);
}
