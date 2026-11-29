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
const CNGN = (process.env.PAYOUT_TOKEN ?? "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f") as Address;
// Treasury = the wallet that holds USDT and takes the RFQ (Altana wallet later). Defaults to the operator.
const treasury = privateKeyToAccount((process.env.TREASURY_KEY || process.env.OPERATOR_KEY) as Hex);
const wallet = createWalletClient({ account: treasury, chain, transport: http() });

// ERC-8021 attribution suffix: hackathon-assigned code(s) first, comma-separated in ATTRIBUTION_CODES.
const codes = (process.env.ATTRIBUTION_CODES ?? "nonce").split(",").map((s) => s.trim()).filter(Boolean);
const TAG = toDataSuffix(codes) as Hex;

// Textile has no Celo testnet: on Sepolia we skip the swap and return a mock result.
const MOCK = process.env.PAYOUT_MODE === "mock" || CHAIN_ID !== 42220;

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
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(75_000),
  });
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

/** Indicative USDT->cNGN price (no reservation). */
export async function preview(sellAmount: bigint) {
  return api("/rfq/preview", { chainId: CHAIN_ID, sellToken: USDT, buyToken: CNGN, sellAmount: sellAmount.toString() });
}

// Exact naira reward (6 decimals), e.g. 2000000000 = NGN 2,000. Unset = sell exactly the USDT reward.
const REWARD_CNGN = process.env.REWARD_CNGN ? BigInt(process.env.REWARD_CNGN) : undefined;

/**
 * Pay the reward to `recipient` in cNGN. With REWARD_CNGN set, the quote is exact-output (recipient gets
 * exactly that many naira) and the USDT spent must stay within `rewardUsdt` (the onchain per-claim ceiling).
 * Without it, exactly `rewardUsdt` is sold.
 * Flow: firm Textile RFQ (USDT->cNGN) taken by the treasury,
 * then cNGN forwarded to the recipient (Textile RFQ has no recipient field). Both txs are ERC-8021 tagged.
 */
export async function payInCngn(recipient: Address, rewardUsdt: bigint): Promise<{ tx: Hash; swapTx: Hash; cngn: bigint; treasuryTx?: Hash }> {
  if (MOCK) {
    // Budget lives in the Altana wallet: the session key pulls the reward (onchain cap/allowlist/expiry).
    const treasuryTx = altanaEnabled() ? await pullFromTreasury(treasury.address, rewardUsdt) : undefined;
    console.warn(`[mock payout] ${REWARD_CNGN ?? rewardUsdt} -> cNGN to ${recipient}`);
    const fake = keccak256(toHex(`mock:${recipient}:${Date.now()}`));
    return { tx: fake, swapTx: fake, cngn: REWARD_CNGN ?? 0n, treasuryTx };
  }

  const amount = REWARD_CNGN ? { buyAmount: REWARD_CNGN.toString() } : { sellAmount: rewardUsdt.toString() };
  const q = await api("/rfq/request", {
    chainId: CHAIN_ID, sellToken: USDT, buyToken: CNGN, ...amount,
    taker: treasury.address, takerProof: await takerProof(),
  });
  if (q.status !== "quoted") throw new Error(`no quote: ${q.reason ?? q.status}`);
  const { quote, transactions } = q;
  const takerPays = BigInt(quote.takerPays);
  const reactor = quote.reactor as Address;
  if (takerPays > rewardUsdt) {
    api(`/rfq/${q.rfqId}/cancel`, { claimToken: q.claimToken }).catch(() => {});
    throw new Error(`NGN reward costs ${takerPays} USDT units, above the per-claim ceiling ${rewardUsdt}; retry later`);
  }

  // Pull exactly what the swap costs from the Altana treasury (session key, onchain cap).
  // Only the shortfall, so a retried payout never pulls twice.
  const held = await publicClient.readContract({ address: USDT, abi: erc20Abi, functionName: "balanceOf", args: [treasury.address] });
  const treasuryTx = altanaEnabled() && held < takerPays ? await pullFromTreasury(treasury.address, takerPays - held) : undefined;

  // Approve the reactor (USDT-style: reset to 0 first if a stale allowance exists).
  const allowance = await publicClient.readContract({
    address: USDT, abi: erc20Abi, functionName: "allowance", args: [treasury.address, reactor],
  });
  if (allowance < takerPays) {
    const approve = (amt: bigint): Tx => ({
      to: USDT, value: "0",
      data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [reactor, amt] }),
    });
    if (allowance > 0n) await sendTagged(approve(0n));
    await sendTagged(approve(takerPays));
  }
  if (Date.now() > toMs(quote.expiresAt)) throw new Error("quote expired before swap; retry");

  const before = await publicClient.readContract({ address: CNGN, abi: erc20Abi, functionName: "balanceOf", args: [treasury.address] });
  const swapTx = await sendTagged(transactions.swap);
  api(`/rfq/${q.rfqId}/submit`, { txHash: swapTx }).catch(() => {}); // reporting only
  const after = await publicClient.readContract({ address: CNGN, abi: erc20Abi, functionName: "balanceOf", args: [treasury.address] });
  const cngn = after - before;
  if (cngn <= 0n) throw new Error(`swap ${swapTx} delivered no cNGN`);

  const tx = await sendTagged({
    to: CNGN, value: "0",
    data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, cngn] }),
  });
  return { tx, swapTx, cngn, treasuryTx };
}
