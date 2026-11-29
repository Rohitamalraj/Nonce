// Shopping agent: orders from QuickChop on its human's behalf. Signs every request with its
// Self Agent ID, pays over x402, and applies the promo code so its human gets the cashback.
// usage: npx tsx src/shopper.ts <item> [promo] [shopUrl]
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { getAddress, type Hex } from "viem";
import { SelfAgent } from "@selfxyz/agent-sdk";
import { NETWORK, RPC_URL } from "./config.js";
import { X402_ASSET, X402_NETWORK } from "./x402.js";

const [item = "jollof", promo = "NEW2000", shop = "http://localhost:8788"] = process.argv.slice(2);
const payer = privateKeyToAccount((process.env.X402_BUYER_KEY || process.env.CUSTOMER_KEY) as Hex);
const self = process.env.AGENT_KEY ? new SelfAgent({ privateKey: process.env.AGENT_KEY, network: NETWORK }) : undefined;
const cashbackTo = process.env.CASHBACK_TO || payer.address;

// Fresh Self signature on every attempt (the x402 retry included).
const signedFetch: typeof fetch = async (input, init) => {
  const req = new Request(input as any, init);
  const body = req.method === "GET" ? undefined : await req.clone().text();
  const headers = new Headers(req.headers);
  if (self) for (const [k, v] of Object.entries(await self.signRequest(req.method, req.url, body))) headers.set(k, v);
  headers.set("x-promo-code", promo);
  headers.set("x-promo-recipient", cashbackTo);
  return fetch(req.url, { method: req.method, headers, body });
};

const client = new x402Client();
client.setSpendControls({
  allowedAssets: [{ network: X402_NETWORK, asset: getAddress(X402_ASSET.address), maxAmountPerPayment: "500000" }],
  maxAmountPerPayment: "$1",
} as any);
client.register("eip155:*", new ExactEvmScheme(payer as any, { rpcUrl: RPC_URL } as any));
const payFetch = wrapFetchWithPayment(signedFetch, client);

const res = await payFetch(`${shop}/order`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ item, address: "Yaba, Lagos" }),
});
const order: any = await res.json().catch(() => null);
console.log("order", res.status, order);
const pr = res.headers.get("payment-response");
if (pr) console.log("x402 settlement", JSON.parse(Buffer.from(pr, "base64").toString()).transaction);

// Follow the cashback.
if (order?.id && order.promo?.applied) {
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const o: any = await (await fetch(`${shop}/orders/${order.id}`)).json();
    if (o.cashback && o.cashback.status !== "processing") { console.log("cashback", o.cashback); break; }
  }
}
