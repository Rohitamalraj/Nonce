# Nonce

**Promo codes and cashback for the agent economy: one reward per real person, paid in local money.**

When agents shop for people, one person can run a hundred agents, so "first order ₦2,000 back" gets farmed until
the budget is gone. Nonce is a drop-in layer for x402 sellers: when a shopping agent pays and applies a promo code,
Nonce checks the **human** behind the agent (Self Agent ID), pays the first reward per human in **cNGN** via a
**Textile FX** USD₮→cNGN conversion, from the merchant's **Altana** wallet under a capped, revocable session key,
and records every refusal onchain.

Built for **Agents Open for Business** (Celo). Spec: [docs/PRD.md](docs/PRD.md) · Testnet rehearsal: [docs/TESTNET.md](docs/TESTNET.md)

> **Named user (pilot persona):** Riya runs *QuickChop*, a food delivery app in Lagos. Her `NEW2000` first-order
> cashback used to be drained by one farmer across dozens of accounts. With Nonce each naira reaches a different
> verified person, and they get money they can spend.

## How a purchase with a promo works

```
Shopping agent ──(Self-signed request + x402 payment + x-promo-code)──▶ Merchant (QuickChop)
                                                                          │ noncePromo() middleware
                                                                          ▼
                        SelfAgentVerifier: signature + human proof ──▶ Nonce promo API
                                                                          │
     NonceCampaign.claim(): reads the human nullifier from the Self registry ONCHAIN,
     one claim per human (all of a person's agents share it) ── else ClaimRejected(reason)
                                                                          │
     Altana session (cap / allowlist / expiry) pulls the reward from the merchant's wallet
                                                                          │
     Textile FX RFQ: USD₮ → exactly ₦2,000 cNGN ──▶ sent to the customer's wallet, markPaid()
```

Every transaction carries the event's ERC-8021 attribution tag (`ATTRIBUTION_CODES`).

## Where each integration lives

| Integration | What it does | Code |
|---|---|---|
| **Self Agent ID** | Verifies each agent request (raw body) and the human behind it; contract re-derives the human nullifier from the registry and limits claims per human | [`agent/src/redemption.ts`](agent/src/redemption.ts) (`verifyAgent`), [`agent/src/sdk/promo-middleware.ts`](agent/src/sdk/promo-middleware.ts), [`contracts/src/NonceCampaign.sol`](contracts/src/NonceCampaign.sol) (`check`, `claim`) |
| **x402** (Celo facilitator) | QuickChop sells orders over x402; Nonce sells a paid `human-check`; the hosted agent pays from its Altana wallet | [`agent/src/shop.ts`](agent/src/shop.ts), [`agent/src/x402.ts`](agent/src/x402.ts), [`agent/src/agent-order.ts`](agent/src/agent-order.ts) |
| **Textile FX** | Keyless RFQ, exact-output ₦2,000, approve + swap + forward, all tagged | [`agent/src/payout.ts`](agent/src/payout.ts) |
| **Altana** | Merchant budget wallet; session key: transfer-only allowlist, spend cap = budget, expiry = campaign end, x402 approvals; one-tx revoke | [`agent/src/altana.ts`](agent/src/altana.ts) |
| **ERC-8021 tags** | Hackathon tag on every operator, Textile and Altana tx | [`agent/src/campaign.ts`](agent/src/campaign.ts), [`agent/src/payout.ts`](agent/src/payout.ts) |

## Repo layout

- `contracts/`: Foundry. `NonceCampaign.sol` + tests (`forge test`), `script/Deploy.s.sol`.
- `agent/`: Node/TS. Nonce service (`npm start`, port 8787), demo merchant QuickChop (`npm run shop`, 8788),
  CLI shopping agent (`npm run shopper`), Altana treasury CLI (`npm run altana create|grant|status|pull|revoke`).
- `web/`: Next.js app: landing, QuickChop storefront (`/shop`), live onchain dashboard (`/dashboard`).

## Run it (Celo Sepolia rehearsal)

Prereqs: Node 22+, Foundry, the Self app (mock passport on testnet), Sepolia CELO + Circle USDC.

```bash
cp .env.example .env                 # fill keys; ATTRIBUTION_CODES must hold the event tag first
cd contracts && forge test           # 12 tests
source ../.env && forge script script/Deploy.s.sol --rpc-url $RPC_URL --private-key $MERCHANT_KEY --broadcast
# put the printed address in CAMPAIGN_ADDRESS

cd ../agent && npm i
npm run altana create                # fresh admin key → Altana wallet (fund it: budget token + CELO)
npm run altana grant                 # session key: cap, allowlist, expiry, x402 approvals → set ALTANA=on
npm start                            # Nonce service :8787
npm run shop                         # QuickChop :8788
npm run shopper -- jollof NEW2000    # agent orders over x402 with the promo (AGENT_KEY = your Self agent)

cd ../web && npm i && npm run dev    # http://localhost:3000
```

Mainnet: set `CHAIN_ID=42220`, `RPC_URL=https://forno.celo.org`, the mainnet Self registry, and `ALLOW_MAINNET=yes`
(the service refuses to start on mainnet without it).

## Demo: the three onchain moments

1. **Verified human orders** → x402 payment settles → `Claimed` → Altana pull → Textile swap → ₦2,000 cNGN arrives.
2. **Same person, second agent** (or an unverified bot) → order succeeds, cashback refused → `ClaimRejected(AlreadyClaimed | NoHumanProof | BadSignature)`.
3. **Merchant revokes** the Altana session in one tx → the agent's next payout is refused by the relay.

## Mainnet deployment

| Item | Value |
|---|---|
| NonceCampaign | [`0x7e86609cfa5d95faa7220e41303310eb0a1702db`](https://celoscan.io/address/0x7e86609cfa5d95faa7220e41303310eb0a1702db) (deploy tx [0xe789…e527](https://celoscan.io/tx/0xe789f6db59c0f5dd3095f92cd9ba334dabcd5196195f13e9bdc4194423b7e527), tagged). WELCOME3: first 3 queries refunded; every 7th: $1 in local currency |
| Agent wallet (operator) | `0x61cdaCdF6fBd45d41B4A8A80652bd5ce23b5506B` |
| Self Agent ID (agentId) | _tbd_ |
| ERC-8004 agent ID | **10217**, owned by the operator (register tx [0x9ba6…4561](https://celoscan.io/tx/0x9ba69cb934fb0cbbbae242db4ce35607ec49f212e08941f8fb681c9505f04561), tagged) |
| Altana wallet | [`0x3D50bB3F1622567765246857339757D6D119D42b`](https://celoscan.io/address/0x3D50bB3F1622567765246857339757D6D119D42b), session key granted (tx [0xb4c6…d3d0](https://celoscan.io/tx/0xb4c6783607bb2af8202e497db7c7ff0d65b76b81df75e8600a5eb52850b7d3d0)): USD₮ transfer only, cap 6 USD₮, 30-day expiry |
| x402 PayTo | _tbd_ |
| Tx: claim / x402 / Textile FX / revoke | _tbd_ |
