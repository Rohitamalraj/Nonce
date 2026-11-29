import express from "express";
import { isAddress, type Address } from "viem";
import { SelfAgentVerifier } from "@selfxyz/agent-sdk";
import { NETWORK, config } from "./config.js";
import { check, claim, reject, markPaid } from "./campaign.js";
import { payInCngn } from "./payout.js";
import { publicClient } from "./campaign.js";
import abi from "./NonceCampaign.abi.json" with { type: "json" };
import { mountX402 } from "./x402.js";
import { mountClaimFlow } from "./claim-flow.js";
import { fileURLToPath } from "node:url";

// Default sybil limit (1 agent per human) — do not ship sybilLimit(0).
const verifier = SelfAgentVerifier.create().network(NETWORK).build();

const app = express();
app.use(express.json({ verify: (req, _res, buf) => ((req as any).rawBody = buf) }));

const paid = mountX402(app);
mountClaimFlow(app);
app.use(express.static(fileURLToPath(new URL("../public/", import.meta.url))));
app.get("/api/campaign", async (_req, res) => {
  const read = (functionName: string) => publicClient.readContract({ address: config.campaign, abi, functionName }) as Promise<bigint>;
  const [budget, reward, claims] = await Promise.all([read("budgetRemaining"), read("rewardAmount"), read("claimCount")]);
  res.json({ campaign: config.campaign, network: NETWORK, claims: claims.toString(), budgetRemaining: budget.toString(), rewardCeiling: reward.toString(), rewardNgn: process.env.REWARD_CNGN ? Number(process.env.REWARD_CNGN) / 1e6 : null });
});

/** Paid (x402): eligibility of the human behind a Self agent for this campaign. */
app.get("/api/human-check/:agentId", async (req, res) => {
  try {
    const r = await check(process.env.PROMO_CODE ?? "", BigInt(req.params.agentId));
    res.json({ agentId: req.params.agentId, eligible: r.reason === "None", reason: r.reason });
  } catch (e: any) {
    res.status(400).json({ error: e.shortMessage ?? e.message });
  }
});

app.get("/health", (_req, res) => res.json({ ok: true, network: NETWORK, campaign: config.campaign, x402: paid }));

/** POST /redeem  body: { code, recipient }  — must be signed by a Self agent. */
app.post("/redeem", async (req, res) => {
  const { code, recipient } = req.body ?? {};
  if (typeof code !== "string" || !isAddress(recipient)) {
    return res.status(400).json({ error: "body must be { code, recipient }" });
  }
  try {
    const v = await verifier.verify({
      signature: req.header("x-self-agent-signature") ?? "",
      timestamp: req.header("x-self-agent-timestamp") ?? "",
      method: req.method,
      url: req.originalUrl,
      body: (req as any).rawBody?.toString("utf8"),
    } as any);

    if (!v.valid) {
      // Record every refused attempt onchain.
      const err = v.error ?? "";
      const reason = /agents \(max/i.test(err) ? "SybilLimit"
        : v.agentId > 0n || /not verified|proof/i.test(err) ? "NoHumanProof"
        : "BadSignature";
      const tx = await reject(v.agentId, reason);
      return res.status(403).json({ status: "rejected", reason, detail: v.error, tx });
    }

    // Contract re-derives the human from the Self registry and enforces one claim per human.
    const pre = await check(code, v.agentId);

    // Claimed earlier but the payout failed → retry the payout, no second claim.
    let tx: string | undefined;
    if (pre.reason === "AlreadyClaimed") {
      const paid = (await publicClient.readContract({
        address: config.campaign, abi, functionName: "payoutTx", args: [pre.humanId],
      })) as string;
      if (/^0x0+$/.test(paid)) tx = "retry-unpaid-claim";
    }
    if (!tx) {
      tx = await claim(code, v.agentId, recipient as Address);
      if (pre.reason !== "None") {
        return res.status(403).json({ status: "rejected", reason: pre.reason, tx });
      }
    }

    const reward = (await publicClient.readContract({
      address: config.campaign, abi, functionName: "rewardAmount",
    })) as bigint;
    const fx = await payInCngn(recipient as Address, reward);
    const paidTx = await markPaid(pre.humanId, fx.tx, fx.cngn);
    return res.json({
      status: "paid", claimTx: tx, treasuryTx: fx.treasuryTx, swapTx: fx.swapTx, payoutTx: fx.tx, cngn: fx.cngn.toString(), paidTx,
    });
  } catch (e: any) {
    console.error(e);
    return res.status(500).json({ error: e.shortMessage ?? e.message });
  }
});

app.listen(config.port, () => console.log(`Nonce agent on :${config.port} (${NETWORK})`));
