// x402: Nonce sells a "has this human already claimed?" check to other agents, settled through
// Celo's native x402 facilitator. Price: 0.01 (USD₮ on mainnet, USDC on Sepolia).
import type { Express } from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { HTTPFacilitatorClient, type RoutesConfig } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { CHAIN_ID } from "./config.js";

const MAINNET = CHAIN_ID === 42220;
export const X402_NETWORK = `eip155:${CHAIN_ID}` as const;
export const X402_ASSET = MAINNET
  ? { address: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", extra: { name: "Tether USD", version: "1" } }
  : { address: "0x01C5C0122039549AD1493B8220cABEdD739BC44E", extra: { name: "USDC", version: "2" } };
export const X402_PRICE = "10000"; // 0.01 (6 decimals)

export function mountX402(app: Express) {
  const key = process.env.X402_API_KEY;
  const payTo = process.env.X402_PAY_TO || process.env.OPERATOR;
  if (!key || !payTo) {
    console.warn("[x402] X402_API_KEY / X402_PAY_TO not set — paid routes disabled");
    return false;
  }
  const facilitator = new HTTPFacilitatorClient({
    url: MAINNET ? "https://api.x402.celo.org" : "https://api.x402.sepolia.celo.org",
    createAuthHeaders: async () => {
      const h = { "X-API-Key": key };
      return { verify: h, settle: h, supported: h };
    },
  });
  const server = new x402ResourceServer(facilitator);
  server.register("eip155:*", new ExactEvmScheme());
  const routes: RoutesConfig = {
    "GET /api/human-check/*": {
      accepts: [{
        scheme: "exact", network: X402_NETWORK, payTo,
        price: { amount: X402_PRICE, asset: X402_ASSET.address, extra: X402_ASSET.extra },
      }],
      description: "Nonce: is the human behind this Self agent verified, and have they already claimed?",
    },
  } as any;
  app.use(paymentMiddleware(routes, server));
  return true;
}
