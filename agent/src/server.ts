import express from "express";
import { fileURLToPath } from "node:url";
import { isAddress, type Address } from "viem";
import { NETWORK, config } from "./config.js";
import { check, publicClient } from "./campaign.js";
import abi from "./NonceCampaign.abi.json" with { type: "json" };
import { mountX402 } from "./x402.js";
import { mountClaimFlow } from "./claim-flow.js";
import { mountShoppingAgent } from "./shopping-agent.js";
import { mountScoutWeb } from "./scout-web.js";
import { mountPromoApi } from "./promo-api.js";
import { mountActivity } from "./activity.js";
import { eligibility } from "./redemption.js";

const app = express();
app.use(express.json({ verify: (req, _res, buf) => ((req as any).rawBody = buf) }));

const paid = mountX402(app);
mountPromoApi(app);
mountActivity(app);
mountClaimFlow(app);
mountShoppingAgent(app);
mountScoutWeb(app);
app.use(express.static(fileURLToPath(new URL("../public/", import.meta.url))));

app.get("/health", (_req, res) => res.json({ ok: true, network: NETWORK, campaign: config.campaign, x402: paid }));

app.get("/api/campaign", async (_req, res) => {
  try {
    const read = (functionName: string) => publicClient.readContract({ address: config.campaign, abi, functionName }) as Promise<bigint>;
    const [budget, welcomeReward, welcomeMax, loyaltyReward, loyaltyEvery, claims, purchases] = await Promise.all(
      ["budgetRemaining", "welcomeReward", "welcomeMax", "loyaltyReward", "loyaltyEvery", "claimCount", "purchaseCount"].map(read),
    );
    res.json({
      campaign: config.campaign, network: NETWORK, code: process.env.PROMO_CODE ?? "WELCOME3",
      budgetRemaining: budget.toString(), claims: claims.toString(), purchases: purchases.toString(),
      welcome: { reward: welcomeReward.toString(), perHuman: Number(welcomeMax) },
      loyalty: { reward: loyaltyReward.toString(), every: Number(loyaltyEvery) },
    });
  } catch (e: any) { res.status(502).json({ error: e.shortMessage ?? e.message }); }
});

/** Paid (x402): what does the human behind this Self agent get on their next purchase? */
app.get("/api/human-check/:agentId", async (req, res) => {
  try {
    res.json({ agentId: req.params.agentId, ...(await eligibility(process.env.PROMO_CODE ?? "", BigInt(req.params.agentId))) });
  } catch (e: any) { res.status(400).json({ error: e.shortMessage ?? e.message }); }
});

app.listen(config.port, () => console.log(`Nonce agent on :${config.port} (${NETWORK})`));
