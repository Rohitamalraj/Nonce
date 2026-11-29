import { createPublicClient, createWalletClient, http, type Address, type Hash, type Hex } from "viem";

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

async function sendNow(functionName: string, args: unknown[]): Promise<Hash> {
  const { request } = await publicClient.simulateContract({ ...base, account, functionName, args } as any);
  const hash = await wallet.writeContract(request as any);
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

/** Read-only eligibility check (no gas). */
export async function check(code: string, agentId: bigint) {
  const [reason, humanId] = (await publicClient.readContract({
    ...base, functionName: "check", args: [code, agentId],
  })) as [number, bigint];
  return { reason: REASONS[reason], humanId };
}

/** Records the claim or its rejection onchain. */
export async function claim(code: string, agentId: bigint, recipient: Address, orderRef: Hex = ZERO32) {
  return send("claim", [code, agentId, recipient, orderRef]);
}

/** Records a rejection detected offchain (bad signature / sybil limit). */
export async function reject(agentId: bigint, reason: Reason) {
  return send("reject", [agentId, REASONS.indexOf(reason)]);
}

export async function markPaid(humanId: bigint, fxTx: Hash, cngnAmount: bigint) {
  return send("markPaid", [humanId, fxTx, cngnAmount]);
}
