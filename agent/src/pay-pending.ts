// Pay any recorded reward whose payout failed (e.g. a Textile quote error), then markPaid. Safe to re-run:
// rewards with a payout already linked onchain are skipped.
// Usage: NONCE_NETWORK=mainnet npx tsx src/pay-pending.ts [currency=cNGN] [--dry]
import { parseAbiItem, type Address } from "viem";
import { config } from "./config.js";
import { publicClient, markPaid } from "./campaign.js";
import { payInLocal, refundUsdt } from "./payout.js";
import abi from "./NonceCampaign.abi.json" with { type: "json" };

const currency = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "cNGN";
const dry = process.argv.includes("--dry");
const latest = await publicClient.getBlockNumber();
const claimed = parseAbiItem("event Claimed(uint256 indexed claimId, uint256 indexed humanId, uint256 indexed agentId, uint8 kind, address recipient, uint256 reward, uint256 nth, bytes32 orderRef)");
const logs: any[] = [];
for (let b = latest - 200_000n; b <= latest; b += 5_000n) {
  logs.push(...(await publicClient.getLogs({ address: config.campaign, event: claimed, fromBlock: b, toBlock: b + 4_999n > latest ? latest : b + 4_999n })));
}
for (const l of logs) {
  const { claimId, kind, recipient, reward } = l.args;
  const paid = (await publicClient.readContract({ address: config.campaign, abi, functionName: "payoutTx", args: [claimId] })) as string;
  if (!/^0x0+$/.test(paid)) continue;
  const k = Number(kind) === 1 ? "Welcome" : "Loyalty";
  console.log(`unpaid claim #${claimId}: ${k} ${reward} USD₮ to ${recipient}`);
  if (dry) continue;
  const fx = k === "Welcome" ? await refundUsdt(recipient as Address, reward) : await payInLocal(recipient as Address, reward, currency);
  const paidTx = await markPaid(claimId, fx.tx, fx.amountOut);
  console.log("  paid", JSON.stringify({ ...fx, amountOut: fx.amountOut.toString(), paidTx }));
}
process.exit(0);
