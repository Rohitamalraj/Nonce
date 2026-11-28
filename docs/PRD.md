# Nonce — Product Requirements Document

Nov 28, 2026 · @Rohit

## Overview

Nonce is an agent that runs promo-code and cashback campaigns and pays each reward only to a verified, unique human — settled in the recipient's own local stablecoin. A merchant funds a campaign; a customer redeems a code; the agent confirms a real, unique person is behind the request via Self Agent ID, converts the reward from USD₮ to a local stablecoin on Textile FX, and pays them. Farmers and duplicate claims are rejected onchain before any money moves.

Built for the **Agents Open for Business** hackathon (Celo mainnet · Loops House · submissions close 7 Dec 2026). Main track: **Self Agent ID**. Equal-weight second: **Stablecoin Corridors (Textile FX)**. Bonus: **Altana**.

**One-liner:** Promo codes that each real person can redeem exactly once — paid in naira, not a token they can't spend.

## Problem

Promo codes and cashback are the cheapest way for merchants and apps in emerging markets to win customers — and they get farmed relentlessly. Two failures stack:

1. **No proof a redeemer is a real, unique human.** Wallet- and account-based limits are beaten by making more wallets or accounts. In the agent era this gets worse: one person can run hundreds of agents hammering the same code, so "one per wallet" is meaningless.
2. **Rewards are often paid in points or a token the person can't spend**, so the incentive is weak and uptake suffers.

The result: budgets meant for real customer acquisition are drained by a handful of farmers, and the honest customers who do redeem get something they can't use.

## Solution

An agent runs the campaign and pays out only to verified, unique humans, in their own currency.

1. A customer enters the promo code and presents their Self Agent ID (their agent signs the request).
2. The agent checks Self: is a real, unique person behind this, and have they already claimed this campaign? Two agents or wallets from the same human collapse to one claim.
3. On pass, the agent gets a Textile FX quote, converts USD₮ → cNGN, and pays the customer in naira; the transaction is tagged. On fail — farmer, duplicate, or no proof — the claim is rejected onchain.

Real customers get real naira; farmers get nothing; the merchant's budget reaches actual people. The same engine extends to referral bounties and airdrops with no change to the core.

## Goals and non-goals

**Goals (hackathon MVP)**

- One working promo campaign on Celo mainnet, end to end, reproducible from the README.
- Self Agent ID gates every payout: verified unique human paid, farmer or duplicate rejected onchain.
- Reward paid in a local stablecoin (cNGN) via a tagged Textile FX conversion to a real recipient outside the team.
- Campaign budget held in a capped Altana session-key wallet, with a revoke shown in the demo.
- At least 2–3 real redemptions from independent verified humans during the hackathon window.

**Non-goals (out of scope for now)**

- Referral / two-sided graph logic (kept as the "what's next" extension).
- Multiple corridors or currencies — cNGN only for the MVP.
- A polished merchant dashboard; a minimal campaign-setup path is enough.
- Yield on the idle budget, fiat on/off-ramps, dispute handling.

## Users and personas

**Riya — the merchant (primary customer).** Runs a small delivery app in Lagos. Spends a fixed monthly budget on a "NEW2000" cashback code. Today it's drained by one person redeeming across dozens of accounts. She wants her budget to reach real new customers and is happy to pay rewards in cNGN.

**Amara — the real customer (recipient).** A genuine new user. Scans her passport once in the Self app, redeems the code once, and receives ₦2,000 of cNGN she can actually spend.

**The farmer (adversary).** One person running many wallets or agents to redeem the same code repeatedly. FairDrop must reject every attempt beyond the first per human — and the rejection is visible onchain.

## Core flows

**1. Campaign creation.** Merchant defines {code, reward, budget, currency}, funds the treasury (Altana wallet), and the agent registers its ERC-8004 identity. The campaign is live.

**2. Redemption — happy path.** Customer enters the code → presents Self Agent ID → agent verifies unique human and unused claim → Textile FX quote (USD₮→cNGN) → swap and pay recipient → record the claim against the human nullifier → tag the transaction and record the x402 payment.

**3. Redemption — rejection path.** No valid Self proof, or this human already claimed (even from a different wallet/agent) → claim rejected onchain, no payout. The demo's hero moment.

**4. Revoke.** Merchant (or the agent at campaign end) revokes the Altana session key in one transaction; the agent can no longer spend. Shown live.

## Functional requirements

**Campaign**

1. Create a campaign with a code (stored as a hash), reward amount, total budget, and payout currency.
2. Track remaining budget; stop paying when exhausted.

**Identity and eligibility (Self Agent ID)**

1. Verify the requesting agent carries a valid Self Agent ID on Celo mainnet before any payout.
2. Enforce one claim per human: two agents/wallets from the same person share one claim (keyed on the human nullifier, not the wallet).
3. Reject and record attempts that fail verification or duplicate a prior claim.

**Payout (Textile FX)**

1. Request a Textile FX quote for USD₮ → cNGN for the reward amount.
2. Execute the conversion and pay the recipient in cNGN, in one flow.
3. Tag every counted transaction with the campaign attribution tag (ERC-8021).

**Wallet (Altana)**

1. Hold the campaign budget in an Altana session-key wallet: spend cap = budget, allowlist = claim contract, expiry = campaign end.
2. Support a one-transaction revoke, demonstrated.

**Payments and identity plumbing**

1. Make at least one x402 payment through Celo's native facilitator; record the hash.
2. Register the agent's ERC-8004 identity; expose its agentId for judges.

## System architecture

&#91;embedded content: Nonce architecture · claim flow\]

A redemption passes the Self human-proof check before any money moves; a farmer or duplicate claim is rejected before the Textile FX swap. The campaign budget sits in an Altana session-key wallet the agent spends from under an onchain cap.

## Integrations and tech stack

Celo is EVM, so contracts are Solidity; the agent is a Node/TypeScript service using viem.

**Self Agent ID (main)** — `@selfxyz/agent-sdk`. Verify with `SelfAgentVerifier` or a registry read before serving or paying. Mainnet registry `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944`; Sepolia `0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379`. Verify the raw request body, not re-serialised JSON. Keep the default one-agent-per-person limit in the final run (don't ship `.sybilLimit(0)` — testing only).

**Textile FX (Stablecoin Corridors)** — RFQ API v2; quotes work with just a wallet (API key optional). LimitOrderReactor `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3`. Tokens: USD₮ `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e`, cNGN `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f`.

**Altana** — `@altananetwork/sdk`. KeyStore `0x83b30935f36d6ccf9B1ec3b5E47F2866b97cd27c`, KeyStoreController `0x47bA5fc2A5b0CcB24BA3fAC9D4B59400eE9fd1D6`, Relay `https://relay.altana.network`. Set up the wallet + session key on Celo mainnet; post a product review (with tx hash) for bonus XP.

**x402** — Celo native facilitator for the paid call(s); record hashes.

**ERC-8004** — register via 8004scan.io (no code) or SDK; judges check `GET https://agent-api.self.xyz/api/agent/info/42220/<agentId>`.

**Chain:** Celo mainnet (42220). Rehearse on Celo Sepolia (11142220) with mock passports; real passports only work on mainnet.

## Smart contract and data model

A single claim contract on Celo mainnet.

**Campaign state**

- `codeHash` — keccak of the promo code
- `rewardAmount` — in USD₮ terms
- `budgetRemaining`
- `payoutToken` — cNGN
- `active`

**Claim tracking**

- `mapping(bytes32 humanId => bool claimed)` — the human nullifier from Self is the uniqueness key, so multiple wallets or agents from one person collapse to one claim.

**claim(code, selfProof, recipient) flow**

1. Check `active` and `budgetRemaining >= rewardAmount`.
2. Verify `selfProof` via SelfAgentVerifier; derive `humanId`.
3. Require `!claimed[humanId]`; else revert — this is the rejection.
4. Get the Textile FX quote, convert USD₮→cNGN, transfer cNGN to `recipient`.
5. Set `claimed[humanId] = true`, decrement the budget, emit a tagged event.

Keep it minimal: fixed reward, one code, one currency, no upgradeability, no auctions.

## Track and requirement mapping

Three tracks, one codebase. Self Agent ID is the main focus; Stablecoin Corridors carries equal weight; Altana is a bonus.

**Self Agent ID ($700)**

| Requirement | How Nonce meets it |
| --- | --- |
| Identity changes what the product does | No valid Self proof → no payout; the human check gates every claim |
| Verified paid, unverified rejected | The rejection is the demo |
| Two agents from one person share one limit | One claim per human nullifier |
| Registered on Celo mainnet (submit agentId) | Yes; judges query the info endpoint |
| At least one x402 payment (submit hash) | Claim / settlement over x402 |
| ERC-8004 identity | Yes |
| Public X post tagging @selfxyz @Celo | Yes |

**Stablecoin Corridors ($1,000)**

| Requirement | How Nonce meets it |
| --- | --- |
| At least one tagged Textile FX conversion, used in the flow | The payout is a USD₮→cNGN RFQ swap |
| Payment reaches a recipient outside the team | Real customers redeem |
| No arbitrage / self-trading | One-way reward payout |
| ERC-8004 identity | Yes |

**Altana ($750 + XP)**

| Requirement | How Nonce meets it |
| --- | --- |
| Agent acts from an Altana wallet on Celo mainnet | Campaign treasury |
| Session key with cap / allowlist / expiry | Cap = budget, allowlist = claim contract, expiry = campaign end |
| Demo shows revoke and agent stopped | Yes |
| ERC-8004 identity | Yes |

**Judging weights:** the Self and Agent-Vault-style tracks weight integration 30%, innovation/value 30%, named user + real job 25%, real use 15%. Nonce's value line — Sybil-proof and paid in usable local money — is the differentiator; the named user (Riya) and real redemptions cover the remaining 40%.

## Demo script

Target: three onchain "yes/no" moments in under a minute.

1. **Setup.** Riya's campaign is live; budget sits in the Altana wallet; the agent's ERC-8004 id is shown.
2. **Real redemption.** Amara scans her passport in the Self app, redeems "NEW2000" → agent verifies → Textile FX swap → she receives cNGN. Show the Celoscan tx and her balance.
3. **The rejection (hero moment).** Amara (or her second agent/wallet) tries again → rejected onchain. Then a farmer agent with no Self proof → rejected. "Show the rejection" is Self's own demo tip.
4. **Second real human.** A different verified person redeems once → paid. Proves per-human fairness, not per-wallet.
5. **Revoke.** Revoke the Altana session key in one tx; show the agent can no longer spend.

Deliverables: demo clip, repo link, agentId, tx hashes (claim, x402, FX, revoke), Altana wallet address, X post tagging @selfxyz and @Celo.

## Build plan to 7 Dec

Starting 28 Nov, solo. Critical path: Self verification first, mainnet run by 5 Dec.

| Day | Focus |
| --- | --- |
| Sat 28 Nov | Run loops CLI; add Self/Altana MCP; fresh repo; register ERC-8004; add Celo wallet; claim faucet; confirm passport country supported |
| Sun 29 | Self on Sepolia (mock passport): register, verify, extract nullifier; prove the gate |
| Mon 30 | Claim contract: campaign + one-claim-per-nullifier + budget; deploy Sepolia; tests |
| Tue 1 Dec | Textile FX RFQ → USD₮→cNGN on sandbox; attend Corridors livestream |
| Wed 2 | Wire end to end on testnet: code → verify → FX → payout → x402 |
| Thu 3 | Altana: budget wallet, session key, revoke demo; add attribution tags |
| Fri 4 | Claim page + README; polish rejection; repo clean for AskBots round 2 |
| Sat 5 | Mainnet: deploy, real-passport registration, fund treasury, real campaign; 2–3 real redemptions |
| Sun 6 | Buffer; demo clip; X post; self-evaluate via Co-Pilot; write submission |
| Mon 7 | Final checks; submit early (14:30 IST cutoff; faucet also closes) |

**Cutlines if time is short:** drop Altana first (Self + Corridors still stand), then the frontend (a CLI demo is fine). Never cut the Self gate or the mainnet run.

## Risks and mitigations

- **Passport not supported by Self** — confirm your country first; it's a blocker if unsupported. Line up a second verified human early.
- **Mainnet-only scoring** — testnet activity doesn't count; budget a full day (5 Dec) for the real-passport mainnet run; don't leave it to the 6th.
- **Scope creep on Textile FX** — one corridor (cNGN) only; use RFQ v2 with just a wallet.
- **Self integration bug** (common) — verify the raw request body, not re-serialised JSON; keep the default sybil limit in the final run.
- **Thin traction** (half the score across both tracks) — recruit 2–3 real passport-holders now; repeat redemptions weigh more than one-off volume.
- **Faucet closes 7 Dec** — claim funds early; keep \~$15 of real USD₮ as insurance so a demo tx never stalls.
- **Solo bandwidth** — the cutline order protects the two tracks you can actually win.

## Success metrics and future work

**Success for the submission**

- End-to-end flow reproducible on Celo mainnet from the README.
- At least 3 real redemptions from independent verified humans; at least 1 farmer rejection shown onchain.
- Tagged Textile FX conversion(s) to recipients outside the team; a recorded x402 hash; a live revoke.
- A clean Self self-evaluation score before submitting.

**Future work (the "what's next")**

- Referral bounties: same per-human engine, two-sided (referrer + referee, anti-self-referral).
- More corridors (IDRX, wARS, wBRL) and auto-currency by recipient.
- Age / jurisdiction gating for restricted campaigns, reusing Self's age and OFAC flags.
- Merchant dashboard; campaign analytics; optional yield on the idle budget.
