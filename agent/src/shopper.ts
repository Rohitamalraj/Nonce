// CLI shopping agent. usage: npx tsx src/shopper.ts <item> [promo] [shopUrl]
import type { Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { orderAsAgent, orderViaAltana, followCashback } from "./agent-order.js";

const [item = "jollof", promo = "NEW2000", shop = "http://localhost:8788"] = process.argv.slice(2);
const payerKey = (process.env.X402_BUYER_KEY || process.env.CUSTOMER_KEY) as Hex;
const common = { shop, item, promo, agentKey: process.env.AGENT_KEY || undefined, cashbackTo: process.env.CASHBACK_TO || privateKeyToAccount(payerKey).address };
const r = process.env.AGENT_PAYS_VIA_ALTANA === "on" ? await orderViaAltana(common) : await orderAsAgent({ ...common, payerKey });
console.log("order", r.status, r.order, "\nx402 settlement", r.paymentTx);
if (r.order?.id && r.order.promo?.applied) console.log("cashback", await followCashback(shop, r.order.id));
