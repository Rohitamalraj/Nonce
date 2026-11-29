// Campaign activity feed straight from chain events (Claimed / ClaimRejected / Paid).
import type { Express } from "express";
import type { AbiEvent } from "viem";
import { config } from "./config.js";
import { publicClient, REASONS } from "./campaign.js";
import abi from "./NonceCampaign.abi.json" with { type: "json" };

let fromBlock: bigint | undefined;
/** Binary-search the campaign's deployment block (cached). */
async function deployBlock(): Promise<bigint> {
  if (fromBlock !== undefined) return fromBlock;
  let lo = 0n, hi = await publicClient.getBlockNumber();
  while (lo < hi) {
    const mid = (lo + hi) / 2n;
    const code = await publicClient.getCode({ address: config.campaign, blockNumber: mid }).catch(() => undefined);
    if (code && code !== "0x") hi = mid; else lo = mid + 1n;
  }
  return (fromBlock = lo);
}

const events = (abi as any[]).filter((x) => x.type === "event") as AbiEvent[];
let cache: { at: number; data: unknown } | undefined;

async function activity() {
  if (cache && Date.now() - cache.at < 4000) return cache.data;
  const start = await deployBlock();
  const latest = await publicClient.getBlockNumber();
  const logs: any[] = [];
  for (let b = start; b <= latest; b += 50_000n) {
    const to = b + 49_999n > latest ? latest : b + 49_999n;
    logs.push(...(await publicClient.getLogs({ address: config.campaign, events, fromBlock: b, toBlock: to })));
  }
  const blocks = new Map<bigint, number>();
  for (const bn of [...new Set(logs.map((l) => l.blockNumber as bigint))].slice(-60)) {
    blocks.set(bn, Number((await publicClient.getBlock({ blockNumber: bn })).timestamp) * 1000);
  }
  const items = logs.map((l) => {
    const a = l.args ?? {};
    const base = { tx: l.transactionHash, block: Number(l.blockNumber), time: blocks.get(l.blockNumber) ?? null };
    if (l.eventName === "Claimed") return { ...base, type: "claimed", agentId: String(a.agentId), human: String(a.humanId).slice(0, 10), recipient: a.recipient, orderRef: a.orderRef };
    if (l.eventName === "ClaimRejected") return { ...base, type: "rejected", agentId: String(a.agentId), reason: REASONS[Number(a.reason)] };
    if (l.eventName === "Paid") return { ...base, type: "paid", human: String(a.humanId).slice(0, 10), cngn: String(a.cngnAmount), fxTx: a.fxTxHash };
    return { ...base, type: String(l.eventName).toLowerCase() };
  }).reverse();
  const data = {
    campaign: config.campaign,
    counts: {
      paid: items.filter((i) => i.type === "paid").length,
      rejected: items.filter((i) => i.type === "rejected").length,
      claimed: items.filter((i) => i.type === "claimed").length,
    },
    items,
  };
  cache = { at: Date.now(), data };
  return data;
}

export function mountActivity(app: Express) {
  app.get("/api/activity", async (_req, res) => {
    try { res.json(await activity()); }
    catch (e: any) { res.status(502).json({ error: e.shortMessage ?? e.message }); }
  });
}
