import type { Address, Hash } from "viem";

/**
 * Pay `rewardUsdt` to `recipient` in cNGN via a Textile FX RFQ (USDT -> cNGN),
 * with the output sent straight to the recipient and the tx ERC-8021 tagged.
 * TODO(1 Dec): implement against Textile RFQ v2 + LimitOrderReactor.
 */
export async function payInCngn(recipient: Address, rewardUsdt: bigint): Promise<{ tx: Hash; cngn: bigint }> {
  throw new Error(`Textile FX payout not implemented yet (recipient ${recipient}, ${rewardUsdt} USDT units)`);
}
