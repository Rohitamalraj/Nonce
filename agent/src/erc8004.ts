// Register Nonce's ERC-8004 identity from the operator (agent) wallet, ERC-8021 tagged.
// Usage: npx tsx src/erc8004.ts   (mainnet; needs MAINNET_OPERATOR_KEY)
import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";
import { concat, createPublicClient, createWalletClient, encodeFunctionData, http, parseAbi, decodeEventLog, type Hex } from "viem";
import { celo } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { toDataSuffix } from "@celo/attribution-tags";

loadEnv({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });
const REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
const URI = process.env.ERC8004_URI ?? "https://raw.githubusercontent.com/Rohitamalraj/Nonce/main/agent/erc8004.json";
const abi = parseAbi([
  "function register(string agentURI) returns (uint256)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
]);

const account = privateKeyToAccount(process.env.MAINNET_OPERATOR_KEY!.trim() as Hex);
const codes = (process.env.ATTRIBUTION_CODES ?? "nonce").split(",").map((s) => s.trim()).filter(Boolean);
const pub = createPublicClient({ chain: celo, transport: http() });
const wallet = createWalletClient({ account, chain: celo, transport: http() });

const data = concat([encodeFunctionData({ abi, functionName: "register", args: [URI] }), toDataSuffix(codes) as Hex]);
const hash = await wallet.sendTransaction({ to: REGISTRY, data });
const r = await pub.waitForTransactionReceipt({ hash });
console.log("status", r.status, "tx", hash, "cost CELO", Number(r.gasUsed * r.effectiveGasPrice) / 1e18);
for (const log of r.logs) {
  try {
    const e = decodeEventLog({ abi, data: log.data, topics: log.topics });
    if (e.eventName === "Transfer") console.log("ERC-8004 agentId", e.args.tokenId.toString(), "owner", e.args.to);
  } catch {}
}
