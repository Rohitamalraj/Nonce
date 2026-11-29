// CLI shopping agent. usage: npx tsx src/shopper.ts <item> [promo] [shopUrl]
import type { Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { orderAsAgent, followCashback } from "./agent-order.js";

const [item = "jollof", promo = "NEW2000", shop = "http://localhost:8788"] = process.argv.slice(2);
const payerKey = (process.env.X402_BUYER_KEY || process.env.CUSTOMER_KEY) as Hex;
const r = await orderAsAgent({
  shop, item, promo, payerKey, agentKey: process.env.AGENT_KEY || undefined,
  cashbackTo: process.env.CASHBACK_TO || privateKeyToAccount(payerKey).address,
});
console.log("order", r.status, r.order, "\nx402 settlement", r.paymentTx);
if (r.order?.id && r.order.promo?.applied) console.log("cashback", await followCashback(shop, r.order.id));
