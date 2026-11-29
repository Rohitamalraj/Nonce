// Real Textile FX rehearsal on BNB Smart Chain testnet (97): USDT -> exactly NGN 2,000 cNGN, then forward.
// Same flow as payout.ts (firm RFQ, approve, swap, forward, all ERC-8021 tagged), test API key auth.
// Usage: npx tsx src/bsc-fx.ts [recipient]
import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";
import {
  concat, createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, http, toHex,
  type Address, type Hash, type Hex,
} from "viem";
import { bscTestnet } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { toDataSuffix } from "@celo/attribution-tags";

loadEnv({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

const API = "https://api.textilecredit.com/v2";
const CHAIN_ID = 97;
const RPC = process.env.BSC_RPC_URL ?? "https://data-seed-prebsc-1-s1.bnbchain.org:8545";
const USDT = "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd" as Address; // 18 decimals
const CNGN = "0x8a078b182bA9649c03982c2a80CDcc81cdc99dA8" as Address; // 6 decimals
const BUY_CNGN = BigInt(process.env.REWARD_CNGN ?? "2000000000");    // NGN 2,000
const CEILING = BigInt(process.env.BSC_USDT_CEILING ?? "5000000000000000000"); // 5 USDT max

const KEY = process.env.TEXTILE_API_KEY;
if (!KEY) throw new Error("TEXTILE_API_KEY missing in .env");
const account = privateKeyToAccount((process.env.TREASURY_KEY || process.env.OPERATOR_KEY) as Hex);
const recipient = (process.argv[2] ?? process.env.CUSTOMER ?? account.address) as Address;

const pub = createPublicClient({ chain: bscTestnet, transport: http(RPC) });
const wallet = createWalletClient({ account, chain: bscTestnet, transport: http(RPC) });
const codes = (process.env.ATTRIBUTION_CODES ?? "nonce").split(",").map((s) => s.trim()).filter(Boolean);
const TAG = toDataSuffix(codes) as Hex;

async function api(path: string, body: unknown) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(75_000),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Textile ${path} ${res.status}: ${JSON.stringify(json)}`);
  return json.data ?? json;
}

async function send(to: Address, data: Hex, value = 0n): Promise<Hash> {
  const hash = await wallet.sendTransaction({ to, data: concat([data, TAG]), value });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`reverted: ${hash}`);
  console.log("  tx", `https://testnet.bscscan.com/tx/${hash}`);
  return hash;
}
const bal = (t: Address, a: Address) => pub.readContract({ address: t, abi: erc20Abi, functionName: "balanceOf", args: [a] });

console.log("taker", account.address, "-> recipient", recipient);
console.log("USDT", await bal(USDT, account.address), "cNGN", await bal(CNGN, account.address));

const q = await api("/rfq/request", {
  chainId: CHAIN_ID, sellToken: USDT, buyToken: CNGN, buyAmount: BUY_CNGN.toString(), taker: account.address,
});
if (q.status !== "quoted") throw new Error(`no quote: ${JSON.stringify(q)}`);
const takerPays = BigInt(q.quote.takerPays);
const reactor = q.quote.reactor as Address;
console.log("quote", q.rfqId, "pays", takerPays, "USDT units for", q.quote.takerReceives ?? BUY_CNGN, "cNGN");
if (takerPays > CEILING) {
  await api(`/rfq/${q.rfqId}/cancel`, { claimToken: q.claimToken }).catch(() => {});
  throw new Error("above ceiling, cancelled");
}

const allowance = await pub.readContract({ address: USDT, abi: erc20Abi, functionName: "allowance", args: [account.address, reactor] });
if (allowance < takerPays) {
  const approve = (n: bigint) => encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [reactor, n] });
  console.log("approve");
  if (allowance > 0n) await send(USDT, approve(0n));
  await send(USDT, approve(takerPays));
}

const before = await bal(CNGN, account.address);
console.log("swap");
const swapTx = await send(q.transactions.swap.to, q.transactions.swap.data, BigInt(q.transactions.swap.value || 0));
await api(`/rfq/${q.rfqId}/submit`, { txHash: swapTx }).catch(() => {});
const got = (await bal(CNGN, account.address)) - before;
console.log("received", got, "cNGN units");
if (got <= 0n) throw new Error("no cNGN delivered");

if (recipient.toLowerCase() !== account.address.toLowerCase()) {
  console.log("forward");
  await send(CNGN, encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, got] }));
}
console.log("done");
