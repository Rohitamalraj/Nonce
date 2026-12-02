// A shopping agent places an order: Self-signed requests + x402 payment + promo code.
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { getAddress, type Hex } from "viem";
import { SelfAgent } from "@selfxyz/agent-sdk";
import { NETWORK, RPC_URL } from "./config.js";
import { X402_ASSET, X402_NETWORK } from "./x402.js";
import { client as altanaClient, liveSession } from "./altana.js";

export type OrderInput = {
  shop: string; item: string; address?: string; promo?: string;
  agentKey?: string;         // Self agent key (omit = unsigned "farmer")
  payerKey: Hex;             // wallet paying x402
  cashbackTo: string;        // where the human wants the cNGN
};

/**
 * Hosted agent paying from the merchant-approved Altana wallet: the x402 payment is an ERC-1271
 * signature from the session key, so the Altana spend cap / expiry / revoke apply to every order.
 */
export async function orderViaAltana(o: Omit<OrderInput, "payerKey">) {
  const live = liveSession();
  if (!live) throw new Error("Altana session missing or revoked: the agent can no longer pay");
  const url = `${o.shop}/order`;
  const body = JSON.stringify({ item: o.item, address: o.address ?? "Lagos" });
  const headers: Record<string, string> = { "content-type": "application/json", "x-promo-recipient": o.cashbackTo };
  if (o.promo) headers["x-promo-code"] = o.promo;
  if (o.agentKey) Object.assign(headers, await new SelfAgent({ privateKey: o.agentKey, network: NETWORK }).signRequest("POST", url, body));
  const res = await altanaClient.fetchWithX402({ session: live.session, url, init: { method: "POST", headers, body }, preferRail: (process.env.CHAIN_ID === "42220" ? "permit2" : "eip3009") } as any);
  const order: any = await res.json().catch(() => null);
  const pr = res.headers.get("payment-response");
  const paymentTx: string | undefined = pr ? JSON.parse(Buffer.from(pr, "base64").toString()).transaction : undefined;
  return { status: res.status, order, paymentTx, paidFrom: live.wallet };
}

export async function orderAsAgent(o: OrderInput) {
  const payer = privateKeyToAccount(o.payerKey);
  const self = o.agentKey ? new SelfAgent({ privateKey: o.agentKey, network: NETWORK }) : undefined;

  // Fresh Self signature on every attempt (the x402 retry included).
  const signedFetch: typeof fetch = async (input, init) => {
    const req = new Request(input as any, init);
    const body = req.method === "GET" ? undefined : await req.clone().text();
    const headers = new Headers(req.headers);
    if (self) for (const [k, v] of Object.entries(await self.signRequest(req.method, req.url, body))) headers.set(k, v);
    if (o.promo) headers.set("x-promo-code", o.promo);
    headers.set("x-promo-recipient", o.cashbackTo);
    return fetch(req.url, { method: req.method, headers, body });
  };

  const client = new x402Client();
  client.setSpendControls({
    allowedAssets: [{ network: X402_NETWORK, asset: getAddress(X402_ASSET.address), maxAmountPerPayment: "500000" }],
    maxAmountPerPayment: "$1",
  } as any);
  client.register("eip155:*", new ExactEvmScheme(payer as any, { rpcUrl: RPC_URL } as any));
  const payFetch = wrapFetchWithPayment(signedFetch, client);

  const res = await payFetch(`${o.shop}/order`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ item: o.item, address: o.address ?? "Lagos" }),
  });
  const order: any = await res.json().catch(() => null);
  const pr = res.headers.get("payment-response");
  const paymentTx: string | undefined = pr ? JSON.parse(Buffer.from(pr, "base64").toString()).transaction : undefined;
  return { status: res.status, order, paymentTx };
}

/** Poll the shop until the order's cashback resolves. */
export async function followCashback(shop: string, orderId: string, tries = 60) {
  for (let i = 0; i < tries; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const o: any = await (await fetch(`${shop}/orders/${orderId}`)).json();
    if (o.cashback && o.cashback.status !== "processing") return o.cashback;
  }
  return undefined;
}
