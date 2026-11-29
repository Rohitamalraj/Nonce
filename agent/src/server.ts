import express from "express";
import { fileURLToPath } from "node:url";
import { isAddress, type Address } from "viem";
import { NETWORK, config } from "./config.js";
import { check, publicClient } from "./campaign.js";
import abi from "./NonceCampaign.abi.json" with { type: "json" };
import { mountX402 } from "./x402.js";
import { mountClaimFlow } from "./claim-flow.js";
import { mountShoppingAgent } from "./shopping-agent.js";
import { mountPromoApi } from "./promo-api.js";
import { mountActivity } from "./activity.js";
import { redeem, recordRejection, verifyAgent } from "./redemption.js";

const app = express();
app.use(express.json({ verify: (req, _res, buf) => ((req as any).rawBody = buf) }));

const paid = mountX402(app);
mountPromoApi(app);
mountActivity(app);
mountClaimFlow(app);
mountShoppingAgent(app);
app.use(express.static(fileURLToPath(new URL("../public/", import.meta.url))));

app.get("/health", (_req, res) => res.json({ ok: true, network: NETWORK, campaign: config.campaign, x402: paid }));

app.get("/api/campaign", async (_req, res) => {
  try {
    const read = (functionName: string) => publicClient.readContract({ address: config.campaign, abi, functionName }) as Promise<bigint>;
    const [budget, reward, claims] = await Promise.all([read("budgetRemaining"), read("rewardAmount"), read("claimCount")]);
    res.json({
      campaign: config.campaign, network: NETWORK, claims: claims.toString(), budgetRemaining: budget.toString(),
      rewardCeiling: reward.toString(), rewardNgn: process.env.REWARD_CNGN ? Number(process.env.REWARD_CNGN) / 1e6 : null,
    });
  } catch (e: any) { res.status(502).json({ error: e.shortMessage ?? e.message }); }
});

/** Paid (x402): is the human behind this Self agent eligible for this campaign? */
app.get("/api/human-check/:agentId", async (req, res) => {
  try {
    const r = await check(process.env.PROMO_CODE ?? "", BigInt(req.params.agentId));
    res.json({ agentId: req.params.agentId, eligible: r.reason === "None", reason: r.reason });
  } catch (e: any) { res.status(400).json({ error: e.shortMessage ?? e.message }); }
});

/** Direct redeem (no purchase): POST /redeem { code, recipient }, signed by a Self agent. */
app.post("/redeem", async (req, res) => {
  const { code, recipient } = req.body ?? {};
  if (typeof code !== "string" || !isAddress(recipient)) return res.status(400).json({ error: "body must be { code, recipient }" });
  try {
    const v = await verifyAgent({
      signature: req.header("x-self-agent-signature") ?? "", timestamp: req.header("x-self-agent-timestamp") ?? "",
      method: req.method, url: req.originalUrl, body: (req as any).rawBody?.toString("utf8"),
    });
    if (!v.ok) return res.status(403).json(await recordRejection(v.agentId, v.reason, v.detail));
    const r = await redeem({ code, agentId: v.agentId, recipient: recipient as Address });
    res.status(r.status === "paid" ? 200 : 403).json(r);
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: e.shortMessage ?? e.message });
  }
});

app.listen(config.port, () => console.log(`Nonce agent on :${config.port} (${NETWORK})`));
