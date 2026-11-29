// Buyer agent: pays 0.01 over x402 for a Nonce human-check.
// usage: npx tsx src/x402-buyer.ts <agentId> [http://localhost:8787]
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { getAddress, type Hex } from "viem";
import { RPC_URL } from "./config.js";
import { X402_ASSET, X402_NETWORK, X402_PRICE } from "./x402.js";

const [agentId = "104", base = "http://localhost:8787"] = process.argv.slice(2);
const account = privateKeyToAccount((process.env.X402_BUYER_KEY || process.env.CUSTOMER_KEY) as Hex);

const client = new x402Client();
client.setSpendControls({
  allowedAssets: [{ network: X402_NETWORK, asset: getAddress(X402_ASSET.address), maxAmountPerPayment: X402_PRICE }],
  maxAmountPerPayment: "$0.05",
} as any);
client.register("eip155:*", new ExactEvmScheme(account as any, { rpcUrl: RPC_URL } as any));
const payFetch = wrapFetchWithPayment(fetch, client);

const res = await payFetch(`${base}/api/human-check/${agentId}`);
console.log(res.status, await res.json().catch(() => null));
for (const h of ["payment-response", "x-payment-response"]) {
  const v = res.headers.get(h);
  if (v) console.log(h, JSON.parse(Buffer.from(v, "base64").toString()));
}
