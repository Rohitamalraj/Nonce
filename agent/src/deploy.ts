// Deploy NonceCampaign with the ERC-8021 attribution tag on the deploy tx (forge script can't tag).
// Usage: DEPLOY_NETWORK=mainnet npx tsx src/deploy.ts   (needs MAINNET_MERCHANT_KEY, MAINNET_OPERATOR)
import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import { concat, createPublicClient, createWalletClient, encodeDeployData, http, keccak256, toBytes, type Hex } from "viem";
import { celo, celoSepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { toDataSuffix } from "@celo/attribution-tags";

loadEnv({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });
const MAIN = process.env.DEPLOY_NETWORK === "mainnet";
const chain = MAIN ? celo : celoSepolia;
const env = (k: string) => { const v = process.env[(MAIN ? "MAINNET_" : "") + k] ?? process.env[k]; if (!v) throw new Error(`missing ${k}`); return v.trim(); };

const art = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../../contracts/out/NonceCampaign.sol/NonceCampaign.json", import.meta.url)), "utf8"));
const account = privateKeyToAccount(env("MERCHANT_KEY") as Hex);
const registry = MAIN ? "0xaC3DF9ABf80d0F5c020C06B04Cced27763355944" : "0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379";
const endsAt = BigInt(Math.floor(Date.now() / 1000) + Number(process.env.DURATION_SECONDS ?? 30 * 86400));
const args = [
  registry, env("OPERATOR"), keccak256(toBytes(process.env.PROMO_CODE ?? "WELCOME3")),
  BigInt(process.env.WELCOME_REWARD ?? "50000"),    // refund = one query (0.05 USD₮)
  BigInt(process.env.WELCOME_MAX ?? "3"),           // first 3 queries per human
  BigInt(process.env.LOYALTY_REWARD ?? "1000000"),  // $1 in local currency (Textile minimum)
  BigInt(process.env.LOYALTY_EVERY ?? "7"),         // every 7th query
  BigInt(process.env.BUDGET_USDT ?? "6000000"), endsAt,
] as const;

const codes = (process.env.ATTRIBUTION_CODES ?? "nonce").split(",").map((s) => s.trim()).filter(Boolean);
const data = concat([encodeDeployData({ abi: art.abi, bytecode: art.bytecode.object, args }), toDataSuffix(codes) as Hex]);

const pub = createPublicClient({ chain, transport: http() });
const wallet = createWalletClient({ account, chain, transport: http() });
console.log("network", chain.name, "deployer", account.address, "operator", args[1]);
const hash = await wallet.sendTransaction({ data });
const r = await pub.waitForTransactionReceipt({ hash });
console.log("status", r.status, "tx", hash);
console.log("NonceCampaign", r.contractAddress, "gas", r.gasUsed, "cost CELO", Number(r.gasUsed * r.effectiveGasPrice) / 1e18);
