import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";
loadEnv({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });
import { defineChain, type Address, type Hex } from "viem";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name} (see .env.example)`);
  return v;
}

export const CHAIN_ID = Number(process.env.CHAIN_ID ?? 11142220);
export const NETWORK = CHAIN_ID === 42220 ? "mainnet" : "testnet";
export const RPC_URL = need("RPC_URL");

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
