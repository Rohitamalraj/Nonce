// Reward payouts, from the merchant's Altana budget:
//   - Welcome refund: USD₮ straight to the customer (Altana session key transfer, no swap).
//   - Loyalty reward: USD₮ -> the customer's local stablecoin on Textile FX (RFQ), then forwarded.
// Every tx the operator sends carries the ERC-8021 attribution tag.
import {
  concat, createWalletClient, keccak256, erc20Abi, encodeFunctionData, http, toHex,
  type Address, type Hash, type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { toDataSuffix } from "@celo/attribution-tags";
import { chain, CHAIN_ID } from "./config.js";
import { publicClient } from "./campaign.js";
import { altanaEnabled, pullFromTreasury } from "./altana.js";

const API = "https://api.textilecredit.com/v2";
const USDT = (process.env.USDT ?? "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e") as Address;

/** Local stablecoins Textile FX converts USD₮ into on Celo mainnet. */
export const CURRENCIES: Record<string, { address: Address; decimals: number; label: string }> = {
  cNGN: { address: "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f", decimals: 6, label: "Nigerian naira" },
  wBRL: { address: "0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0", decimals: 18, label: "Brazilian real" },
  wARS: { address: "0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D", decimals: 18, label: "Argentine peso" },
  wMXN: { address: "0x337E7456B420bD3481e7FA61fA9850343d610d34", decimals: 18, label: "Mexican peso" },
  wCOP: { address: "0x8a1D45e102e886510e891d2Ec656a708991e2D76", decimals: 18, label: "Colombian peso" },
};
export const DEFAULT_CURRENCY = process.env.DEFAULT_REWARD_CURRENCY ?? "cNGN";

// Treasury = the wallet that takes the RFQ. Defaults to the operator; it receives the reward from Altana first.
const treasury = privateKeyToAccount((process.env.TREASURY_KEY || process.env.OPERATOR_KEY) as Hex);
const wallet = createWalletClient({ account: treasury, chain, transport: http() });
const codes = (process.env.ATTRIBUTION_CODES ?? "nonce").split(",").map((s) => s.trim()).filter(Boolean);
const TAG = toDataSuffix(codes) as Hex;

// Textile has no Celo testnet: off mainnet the swap is mocked (the real path is rehearsed on BSC testnet).
const MOCK = process.env.PAYOUT_MODE === "mock" || CHAIN_ID !== 42220;
const fake = (s: string) => keccak256(toHex(`mock:${s}:${Date.now()}`));

let proof: { nonce: Hex; issuedAt: number; signature: Hex } | undefined;

/** Keyless "proof of control" for firm quotes; valid ~12h per wallet+chain. */
async function takerProof() {
  if (proof && Date.now() - proof.issuedAt < 11 * 3600_000) return proof;
  const nonce = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const issuedAt = Date.now();
  const signature = await treasury.signTypedData({
    domain: { name: "Textile Taker Control", version: "1", chainId: CHAIN_ID },
    types: {
      TakerControl: [
        { name: "taker", type: "address" },
        { name: "chainId", type: "uint256" },
        { name: "nonce", type: "bytes32" },
        { name: "issuedAt", type: "uint256" },
      ],
    },
    primaryType: "TakerControl",
    message: { taker: treasury.address, chainId: BigInt(CHAIN_ID), nonce, issuedAt: BigInt(issuedAt) },
  });
  return (proof = { nonce, issuedAt, signature });
}

async function api(path: string, body: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env.TEXTILE_LIVE_KEY) headers.authorization = `Bearer ${process.env.TEXTILE_LIVE_KEY}`;
  const res = await fetch(`${API}${path}`, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(75_000) });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Textile ${path} ${res.status}: ${JSON.stringify(json)}`);
  return json.data ?? json;
}

/** expiresAt may be unix seconds, unix ms or ISO; normalise to ms. */
function toMs(v: unknown): number {
  const n = Number(v);
  if (Number.isFinite(n)) return n > 1e12 ? n : n * 1000;
  return Date.parse(String(v));
}

type Tx = { to: Address; data: Hex; value: string };
async function sendTagged(tx: Tx): Promise<Hash> {
  const hash = await wallet.sendTransaction({ to: tx.to, data: concat([tx.data, TAG]), value: BigInt(tx.value || 0) });
  const r = await publicClient.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`tx reverted: ${hash}`);
  return hash;
}
const balanceOf = (token: Address, who: Address) =>
  publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [who] }) as Promise<bigint>;

/** Indicative USD₮ -> local price (no reservation). */
export async function preview(sellAmount: bigint, currency = DEFAULT_CURRENCY) {
  const to = CURRENCIES[currency] ?? CURRENCIES[DEFAULT_CURRENCY];
  return api("/rfq/preview", { chainId: CHAIN_ID, sellToken: USDT, buyToken: to.address, sellAmount: sellAmount.toString() });
}

export type Payout = { tx: Hash; amountOut: bigint; currency: string; treasuryTx?: Hash; swapTx?: Hash };

/** Welcome refund: USD₮ from the merchant's Altana budget straight to the customer. */
export async function refundUsdt(recipient: Address, amount: bigint): Promise<Payout> {
  if (!altanaEnabled()) throw new Error("Altana budget not set up");
  const tx = await pullFromTreasury(recipient, amount);
  return { tx, amountOut: amount, currency: "USD₮", treasuryTx: tx };
}

/**
 * Loyalty reward: sell exactly `usdt` from the merchant's budget for the customer's local stablecoin on Textile
 * (firm RFQ taken by the treasury), then forward it (the RFQ has no recipient field).
 */
export async function payInLocal(recipient: Address, usdt: bigint, currency = DEFAULT_CURRENCY): Promise<Payout> {
  const cur = CURRENCIES[currency] ? currency : DEFAULT_CURRENCY;
  const to = CURRENCIES[cur];
  if (MOCK) {
    const treasuryTx = altanaEnabled() ? await pullFromTreasury(treasury.address, usdt) : undefined;
    console.warn(`[mock payout] ${usdt} USD₮ -> ${cur} to ${recipient}`);
    return { tx: fake(recipient), swapTx: fake("swap"), amountOut: 0n, currency: cur, treasuryTx };
  }

  // Textile only quotes a taker that already holds the sell amount: pull the reward from the Altana budget
  // first (only the shortfall, so a retry never pulls twice).
  const held = await balanceOf(USDT, treasury.address);
  const treasuryTx = altanaEnabled() && held < usdt ? await pullFromTreasury(treasury.address, usdt - held) : undefined;

  const q = await api("/rfq/request", {
    chainId: CHAIN_ID, sellToken: USDT, buyToken: to.address, sellAmount: usdt.toString(),
    taker: treasury.address, takerProof: await takerProof(),
  });
  if (q.status !== "quoted") throw new Error(`no ${cur} quote: ${q.reason ?? q.status}`);
  const { quote, transactions } = q;
  const takerPays = BigInt(quote.takerPays);
  const reactor = quote.reactor as Address;
  if (takerPays > usdt) {
    api(`/rfq/${q.rfqId}/cancel`, { claimToken: q.claimToken }).catch(() => {});
    throw new Error(`quote costs ${takerPays}, above the reward ${usdt}`);
  }

  const allowance = (await publicClient.readContract({
    address: USDT, abi: erc20Abi, functionName: "allowance", args: [treasury.address, reactor],
  })) as bigint;
  if (allowance < takerPays) {
    const approve = (amt: bigint): Tx => ({ to: USDT, value: "0", data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [reactor, amt] }) });
    if (allowance > 0n) await sendTagged(approve(0n)); // USD₮-style: reset first
    await sendTagged(approve(takerPays));
  }
  if (Date.now() > toMs(quote.expiresAt)) throw new Error("quote expired before swap; retry");

  const before = await balanceOf(to.address, treasury.address);
  const swapTx = await sendTagged(transactions.swap);
  api(`/rfq/${q.rfqId}/submit`, { txHash: swapTx }).catch(() => {}); // reporting only
  // The RPC can lag a block behind the receipt: wait until the swap output shows up.
  let amountOut = 0n;
  for (let i = 0; i < 10 && amountOut <= 0n; i++) {
    amountOut = (await balanceOf(to.address, treasury.address)) - before;
    if (amountOut <= 0n) await new Promise((r) => setTimeout(r, 1500));
  }
  if (amountOut <= 0n) throw new Error(`swap ${swapTx} delivered no ${cur}`);

  const tx = await sendTagged({ to: to.address, value: "0", data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, amountOut] }) });
  return { tx, swapTx, amountOut, currency: cur, treasuryTx };
}
