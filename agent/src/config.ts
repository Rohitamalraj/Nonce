import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";
loadEnv({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });
// NONCE_NETWORK=mainnet: MAINNET_<NAME> values in .env override <NAME> (testnet values stay untouched).
if (process.env.NONCE_NETWORK === "mainnet") {
  // Never fall back to testnet keys/addresses on mainnet.
  for (const k of ["OPERATOR_KEY", "OPERATOR", "MERCHANT_KEY", "MERCHANT", "CUSTOMER_KEY", "CUSTOMER", "AGENT_KEY",
    "TREASURY_KEY", "HOSTED_AGENT_PAYER_KEY", "ALTANA_ADMIN_KEY", "ALTANA_SESSION_KEY", "CAMPAIGN_ADDRESS",
    "PAYOUT_TOKEN", "USDT", "BUDGET_TOKEN", "SHOP_PAY_TO"]) delete process.env[k];
  process.env.CHAIN_ID = "42220";
  process.env.RPC_URL = process.env.MAINNET_RPC_URL ?? "https://forno.celo.org";
  process.env.SELF_REGISTRY = "0xaC3DF9ABf80d0F5c020C06B04Cced27763355944";
  for (const [k, v] of Object.entries(process.env)) if (k.startsWith("MAINNET_") && v) process.env[k.slice(8)] = v.trim();
}
import { defineChain, type Address, type Hex } from "viem";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name} (see .env.example)`);
  return v;
}

// Where runtime state lives (.altana/, .self/): the repo root locally, a persistent volume when hosted (DATA_DIR=/data).
export const DATA_DIR = (process.env.DATA_DIR ?? fileURLToPath(new URL("../../", import.meta.url))).replace(/[\\/]?$/, "/");

export const CHAIN_ID = Number(process.env.CHAIN_ID ?? 11142220);
export const NETWORK = CHAIN_ID === 42220 ? "mainnet" : "testnet";
export const RPC_URL = need("RPC_URL");

// Mainnet spends real funds: refuse to start unless explicitly unlocked.
if (CHAIN_ID === 42220 && process.env.ALLOW_MAINNET !== "yes") {
  throw new Error("Mainnet is locked. Set ALLOW_MAINNET=yes in .env only when you mean to spend real funds.");
}

export const chain = defineChain({
  id: CHAIN_ID,
  name: CHAIN_ID === 42220 ? "Celo" : "Celo Sepolia",
  nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
});

export const config = {
  operatorKey: need("OPERATOR_KEY") as Hex,
  campaign: need("CAMPAIGN_ADDRESS") as Address,
  port: Number(process.env.PORT ?? 8787),
};
