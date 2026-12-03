# Nonce — Farm-proof cashback and loyalty for the agent economy, one human at a time.

**Welcome offers and loyalty cashback for businesses that sell to AI agents — counted per real person, paid in local money.**

Built for **Agents Open for Business** (Celo, Nov–Dec 2026). Everything below runs on **Celo mainnet**; every
transaction our code sends carries the event's ERC-8021 attribution tag **`celo_7984a43413af`**.

| | |
|---|---|
| **Demo video** | https://youtu.be/ZdJ6x73NI24 (pitch + live mainnet demo, 4 min) |
| Repo | https://github.com/Rohitamalraj/Nonce |
| Live | **Website https://nonce-ten.vercel.app** (`/start`, `/scout`, `/dashboard`) · Nonce API https://nonce-0e32.onrender.com · Scout https://scout-xg8y.onrender.com (free hosting: first request after idle takes ~50 s) |
| npm | [`nonce-scout-mcp`](https://www.npmjs.com/package/nonce-scout-mcp) (Scout MCP server) · [`nonce-promo`](https://www.npmjs.com/package/nonce-promo) (seller middleware) |
| Pilot | **Scout**, a pay-per-query research agent that sells to other agents over x402 |
| Agent wallet (operator) | `0x61cdaCdF6fBd45d41B4A8A80652bd5ce23b5506B` |
| ERC-8004 agent ID | **10217** |
| NonceCampaign (mainnet) | [`0x7e86609cfa5d95faa7220e41303310eb0a1702db`](https://celoscan.io/address/0x7e86609cfa5d95faa7220e41303310eb0a1702db) |
| Scout x402 PayTo | `0xa829C88Bb1bf4171378b85193a5C03e09536997C` |
| Attribution tag | `celo_7984a43413af` (plus `nonce`) |
| Tracks | Self Agent ID · Stablecoin Corridors (Textile FX) · Altana Smart Agentic Wallets |

---

## Contents

1. [The problem](#1-the-problem)
2. [What Nonce does](#2-what-nonce-does)
3. [The pilot: Scout](#3-the-pilot-scout)
4. [How a paid request flows](#4-how-a-paid-request-flows)
5. [Track fit](#5-track-fit)
6. [How each sponsor technology is used](#6-how-each-sponsor-technology-is-used)
7. [Mainnet deployment](#7-mainnet-deployment)
8. [Mainnet transactions (proof)](#8-mainnet-transactions-proof)
9. [Attribution tagging](#9-attribution-tagging)
10. [Smart contract](#10-smart-contract)
11. [Repository layout](#11-repository-layout)
12. [Use Scout from Claude / Cursor (MCP)](#12-use-scout-from-claude--cursor-mcp)
13. [Run it yourself](#13-run-it-yourself)
14. [APIs](#14-apis)
15. [Security and spending limits](#15-security-and-spending-limits)
16. [Costs observed on mainnet](#16-costs-observed-on-mainnet)
17. [Testnet rehearsals](#17-testnet-rehearsals)
18. [Known limitations and what's next](#18-known-limitations-and-whats-next)

---

## 1. The problem

Businesses grow with offers: "first 3 free", "₦2,000 off your first order", "every 10th coffee free". When the
customer is an **AI agent**, those offers break. Wallets are free, so one person can run a hundred agents with a
hundred wallets and claim "first 3 free" a hundred times. A per-wallet limit is a faucet for whoever owns the best
wallet generator, so sellers to agents either give no offers at all or pay farmers instead of customers.

The same gap hurts loyalty: a real customer who uses three different agents (Claude at work, Cursor at home, a phone
assistant) looks like three strangers, and never earns the reward for coming back.

## 2. What Nonce does

Nonce is a drop-in rewards layer for x402 sellers. On every **paid** request it finds the **human** behind the agent
(Self Agent ID, read from the registry onchain), so **all of one person's agents and wallets count as one customer**.

- **Welcome offer** — a promo code (`WELCOME3`) refunds a real person's first **3** purchases, once per person, no
  matter how many agents or wallets they use.
- **Loyalty** — every **7th** purchase by the same person earns **$1 cashback in their local stablecoin** (cNGN, wBRL,
  wARS, wMXN or wCOP), converted on **Textile FX**. Counted across all their agents, no code needed.
- **Refusals are public** — unsigned bots, agents with no verified human, and repeat claimers are still served if
  they pay, but earn nothing, and the refusal is written onchain with its reason.
- **The merchant keeps custody** — rewards are paid from the merchant's own **Altana** wallet through a session key
  that can only `transfer` USD₮, is capped, expires, and can be revoked in one transaction.

For the merchant it is one middleware line before their x402 paywall:

```ts
import { noncePromo } from "./sdk/promo-middleware";

app.use(noncePromo({ nonceUrl: process.env.NONCE_URL, apiKey: process.env.NONCE_KEY, network: "mainnet" }));
app.use(paymentMiddleware(routes, x402Server));

app.post("/research", async (req, res) => {
  // req.promo.next → { kind: "Welcome" | "Loyalty" | "None", welcomeLeft, untilLoyalty }
  res.json(await answer(req.body.question, req.promo));
});
```

## 3. The pilot: Scout

**Scout** is our own pilot merchant and the first business running on Nonce: a research agent that sells to other
agents.

- **Job:** live web search and a short, cited answer — the "fresh facts" an assistant can't get from its training data.
- **Price:** **0.05 per query over x402 on Celo**, in **USD₮ or USDC** (USDC is gasless for the buyer; it is also the
  default token on buy / usebuy.ai).
- **Engine:** Groq `openai/gpt-oss-120b` with built-in browser search, falling back to `gpt-oss-20b` on rate limits.
- **Customers:** any agent. In practice: Claude Code / Claude Desktop / Cursor via the Scout **MCP server**, any agent
  over plain HTTP + x402, and a hosted demo agent on the website.
- **Offer:** `WELCOME3` (first 3 queries refunded) + $1 local-currency cashback on every 7th query.

**Why Scout needs Nonce:** without it, "first 3 queries free" can be farmed indefinitely with new wallets, so a
research agent can't afford a free trial. With Nonce, the trial costs Scout 3 × 0.05 per real person, and its best
customers are rewarded in money they actually spend.

**Named user / real job:** Scout is the business; the job Nonce does for it is running its customer-acquisition and
loyalty budget so that each reward reaches a distinct real person. The owner of Self agent **#244** (a real passport)
used Scout from both the website and **Claude Code via MCP**, paying from their agent's own wallet, and received
3 refunds and **₦1,441.13 cNGN** of loyalty cashback on mainnet (section 8).

## 4. How a paid request flows

```
Customer's agent (Claude/Cursor via MCP · any HTTP agent · hosted web agent)
  │  POST /research
  │    + x-self-agent-signature / -timestamp   (Self Agent ID signs method, URL, body)
  │    + x402 payment (USD₮ via Permit2, or USDC via EIP-3009)
  │    + x-promo-code: WELCOME3   x-reward-currency: cNGN   x-promo-recipient: 0x…
  ▼
Scout (x402 seller)
  ├─ noncePromo() middleware ── verify Self signature (raw body) ── POST /v1/promo/check → Nonce
  ├─ x402 paymentMiddleware ── Celo facilitator verifies + settles the payment
  └─ answer (Groq + web search)          after settlement: POST /v1/promo/redeem {orderRef = x402 tx}
                                                              │
Nonce (operator = agent wallet, every tx tagged)              ▼
  NonceCampaign.purchase(code, agentId, recipient, orderRef)
     reads hasHumanProof / isProofFresh / getHumanNullifier from the Self registry ONCHAIN
     ├─ no human proof            → ClaimRejected(NoHumanProof | StaleProof)
     ├─ code + welcome left       → Purchased + Claimed(Welcome)  → Altana session key: refund 0.05 USD₮
     ├─ 7th, 14th, … purchase     → Purchased + Claimed(Loyalty)  → Altana pull $1 → Textile RFQ USD₮→cNGN
     │                                                               → forward to customer
     └─ code already used / bad   → Purchased + ClaimRejected(AlreadyClaimed | BadCode)
  markPaid(claimId, payoutTx, amountOut)
Unsigned / forged requests: served (they paid) → reject(agentId, BadSignature) onchain after settlement.
```

## 5. Track fit

### Track 3 — Self Agent ID: Verified Agent Payments

> "An agent or service where Self Agent ID decides who gets served, paid or limited, with x402 payments on Celo mainnet."

| Judging criterion | How Nonce meets it |
|---|---|
| **Quality of the integration (30%)** — Self is central, changes who gets served/paid/limited | Self is the core of the product, not an add-on. The human nullifier read from the Self registry **is** the customer identity: it decides who gets a welcome refund, who earns loyalty, and who is limited. It is read **onchain by the contract** (`getHumanNullifier`, `hasHumanProof`, `isProofFresh`), not trusted from an API. Every request's Self signature is verified over the **raw body** (`SelfAgentVerifier`). Works end to end on mainnet with a real passport (agents #244 and #249). |
| **Innovation and value proposition (30%)** | Makes per-person offers possible for agent commerce, where wallets are free. Two things that were hard before: (1) a free trial that can't be farmed with new wallets, and (2) loyalty that follows a person across all their agents and channels (website + Claude MCP counted as one customer, shown onchain). |
| **Named user and real job (25%)** | Scout (research agent) runs its acquisition and loyalty budget on Nonce; a real passport holder used it via Claude Code and received refunds and cNGN cashback (section 8). |
| **Real use (15%)** | x402 payments on mainnet, from the customer agent's **own wallet** via MCP (queries 2–7), plus the paid `human-check` endpoint Nonce itself sells over x402. |

### Track 1 — Stablecoin Corridors (Textile FX)

> "An agent that pays, gets paid, or pays out in a local stablecoin for a named person or business, converting on Textile FX between USD₮ and cNGN, IDRX, or Ripio's wFIAT."

| Judging criterion | How Nonce meets it |
|---|---|
| **Quality of execution (25%)** | Real firm RFQs on Textile (keyless `takerProof`), approve + swap + forward, all tagged. Mainnet payout of **1 USD₮ → ₦1,441.13 cNGN** to a customer (section 8). Rehearsed for real on BSC testnet first. Two real-world bugs found on mainnet and fixed (fund before quote; RPC lag after swap) plus a `pay-pending` recovery tool. |
| **Clear value proposition (25%)** | Cashback in money people actually spend, not points: a Nigerian customer gets naira, a Brazilian gets reais — the customer picks `x-reward-currency`. |
| **Traction with tagged activity (25%)** | Every operator and Textile transaction is tagged; x402 payments go to the registered PayTo. Repeat use is the product's core loop (loyalty every 7th query). |
| **Named user and real job (25%)** | Scout pays out loyalty cashback in local stablecoins to its repeat customers. |

Supported payout currencies (Celo mainnet): **cNGN, wBRL, wARS, wMXN, wCOP** (`agent/src/payout.ts`, `CURRENCIES`).

### Track 4 — Altana Smart Agentic Wallets

> "Agents that act from a non-custodial wallet, under limits the chain enforces."

| Judging criterion | How Nonce meets it |
|---|---|
| **Quality of execution (25%)** | The merchant's reward budget lives in an Altana smart wallet on mainnet. Nonce holds only a **session key**: allowlist = `transfer(address,uint256)` on USD₮ only, spend cap = 6 USD₮, expiry = 30 days, plus x402 approvals. Every refund and every Textile funding pull goes through `execute` with that key. Revocable in one admin transaction. |
| **Clear value proposition (25%)** | A merchant can hand a rewards agent a budget without handing over the money: the chain enforces what it can spend, on what, and until when. |
| **Traction with tagged activity (25%)** | Session-key transfers (refunds, loyalty funding) are tagged via the SDK `appCode`. |
| **Named user and real job (25%)** | Scout's customer-rewards budget. |

### Track 2 — Agent Vault (not targeted)

We did not build on Agent Vault, so we don't claim this track. (Scout does accept USDC, the default token for agents
paying through buy / Agent Vault.)

## 6. How each sponsor technology is used

| Technology | Where | What exactly we use |
|---|---|---|
| **Self Agent ID** | `contracts/src/NonceCampaign.sol`, `agent/src/redemption.ts`, `agent/src/sdk/promo-middleware.ts`, `agent/src/scout-web.ts`, `agent/src/scout-client.ts` | `@selfxyz/agent-sdk` 0.3.1: `SelfAgent.signRequest` (client), `SelfAgentVerifier…sybilLimit(10).verify` over the raw body (server), `requestRegistration({mode:"wallet-free"})` + `waitForCompletion` + `exportKey` (hosted onboarding), CLI `self-agent register` (self-serve onboarding). Contract reads registry `0xaC3DF9AB…5944`: `hasHumanProof`, `isProofFresh`, `getHumanNullifier`. |
| **x402 on Celo** | `agent/src/research.ts`, `agent/src/x402.ts`, `agent/src/scout-client.ts`, `agent/src/scout-web.ts` | `@x402/express`, `@x402/core`, `@x402/evm`, `@x402/fetch` 2.32. Celo facilitator `https://api.x402.celo.org`, network `eip155:42220`. Scout accepts USD₮ (Permit2) and USDC (EIP-3009). Clients enforce a per-payment spend cap. The settlement tx hash becomes the `orderRef` recorded onchain. |
| **Textile FX** | `agent/src/payout.ts` (`payInLocal`), `agent/src/bsc-fx.ts` | RFQ v2 `https://api.textilecredit.com/v2`: `/rfq/preview`, `/rfq/request` (keyless, EIP-712 `TakerControl` proof), approve to the reactor (USD₮-style reset), swap tx from the quote, `/rfq/{id}/submit`, forward to the customer. Sell-exact $1 per loyalty reward. |
| **Altana** | `agent/src/altana.ts`, `agent/src/payout.ts`, `agent/src/scout-web.ts` | `@altananetwork/sdk` 1.2.0: `createWallet` (EIP-7702, fresh admin), `quoteGrantSession` / `grantSession` (calls allowlist, spend cap, expiry, `x402Tokens`), `execute` (refunds and Textile funding), `fetchWithX402` (hosted demo agent), `revokeSession`. |
| **ERC-8004** | `agent/src/erc8004.ts`, `agent/erc8004.json` | Nonce's agent identity **#10217**, registered from the operator wallet in a tagged tx, pointing at the agent card in this repo. |
| **ERC-8021** | `agent/src/campaign.ts`, `payout.ts`, `deploy.ts`, `erc8004.ts` | `@celo/attribution-tags` 0.7.0: `withAttribution` (wallet client extension) and `toDataSuffix` (raw txs). Codes `celo_7984a43413af,nonce`. |
| **MCP** | `agent/src/mcp.ts` | `@modelcontextprotocol/sdk` 1.32.2: tools `research` and `scout_info`, stdio transport. |

## 7. Mainnet deployment

| Item | Value |
|---|---|
| **NonceCampaign** (current) | [`0x7e86609cfa5d95faa7220e41303310eb0a1702db`](https://celoscan.io/address/0x7e86609cfa5d95faa7220e41303310eb0a1702db) — deploy tx [`0xe789…e527`](https://celoscan.io/tx/0xe789f6db59c0f5dd3095f92cd9ba334dabcd5196195f13e9bdc4194423b7e527) (tagged) |
| Campaign settings (read from chain) | code `WELCOME3` · welcome reward 0.05 USD₮ × 3 per person · loyalty $1 every 7th · budget 6 USD₮ · 30 days |
| Merchant (deployer, campaign owner, Scout PayTo) | `0xa829C88Bb1bf4171378b85193a5C03e09536997C` |
| Operator / agent wallet | `0x61cdaCdF6fBd45d41B4A8A80652bd5ce23b5506B` |
| **ERC-8004 agent ID** | **10217**, owner = operator — register tx [`0x9ba6…4561`](https://celoscan.io/tx/0x9ba69cb934fb0cbbbae242db4ce35607ec49f212e08941f8fb681c9505f04561) (tagged) · registry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |
| **Altana wallet** (merchant reward budget) | [`0x3D50bB3F1622567765246857339757D6D119D42b`](https://celoscan.io/address/0x3D50bB3F1622567765246857339757D6D119D42b) |
| Altana session grant | [`0xb4c6…d3d0`](https://celoscan.io/tx/0xb4c6783607bb2af8202e497db7c7ff0d65b76b81df75e8600a5eb52850b7d3d0) — USD₮ `transfer` only, cap 6 USD₮, 30-day expiry, x402 approvals |
| Self Agent ID registry | `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944` |
| USD₮ / USDC / cNGN | `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e` / `0xcebA9300f2b948710d2653dD7B07f33A8B32118C` / `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f` |
| x402 facilitator | `https://api.x402.celo.org` (network `eip155:42220`) |
| Superseded campaign (v1, one-claim-per-human design, holds no funds) | [`0xe7a57b1fcc7bdcb0543b0e94ab788cf6ef610f1b`](https://celoscan.io/address/0xe7a57b1fcc7bdcb0543b0e94ab788cf6ef610f1b) |

## 8. Mainnet transactions (proof)

One real person (passport) as **Self agent #244**, then **#249**. Query 1 on the website, 2–7 from **Claude Code
via the Scout MCP server**, paid from the agent's own wallet.

| # | What | Transactions |
|---|---|---|
| 1 | Query 1 (website): x402 payment → purchase + **Welcome** → refund → markPaid | x402 [`0x4f50…e639`](https://celoscan.io/tx/0x4f502f02b207611fa80c074540e63710b74baeb0dcd2b5085723023385bee639) · purchase [`0xdac1…22e8`](https://celoscan.io/tx/0xdac18322ddf4ecefd2055b8411b13f0840024ebf9a741ccbf4085fa635f622e8) · refund 0.05 USD₮ via Altana [`0xa904…d8d6`](https://celoscan.io/tx/0xa904a1414e6240d88ab0e3679ddbfd110dee769f28e884247409faf8ba1ad8d6) · markPaid [`0x2c21…7ef0`](https://celoscan.io/tx/0x2c2152a40618138c86c6373bc29f31343c7ac803bd87d04e39ffbd05ae767ef0) |
| 2 | Query 2 (Claude MCP, same human, agent pays from its own wallet) | purchase + Welcome [`0x8746…1f2f`](https://celoscan.io/tx/0x8746b926123a526f8dc2d80aba1625ec8eab5ae662cf2186fa39b26a37f81f2f) · markPaid [`0x3f94…00a4`](https://celoscan.io/tx/0x3f9447ead3fcde8ea0444096bfffc7ad299be985e0b247f004e54ad878e900a4) |
| 3 | Queries 3–6 (MCP) | query 3: last welcome refund; queries 4–6: counted, no reward (welcome used) — see the campaign's event log |
| 4 | **Query 7: loyalty cashback in cNGN via Textile FX** | swap 1 USD₮ → **₦1,441.13 cNGN** [`0x0cd7…f2f6`](https://celoscan.io/tx/0x0cd77d09008c5b20b6ba3f0d35aa713ba13c7106262189bcc0679dd8c58f2bf6) · forward to customer [`0x8a4d…b9ba`](https://celoscan.io/tx/0x8a4defe3b6e068ee44fa772211aa2a3c45f5c85941ee34dfa67458b3f9eeb9ba) · markPaid [`0x2be3…a422`](https://celoscan.io/tx/0x2be3556a366d7e9a43248de49a5b3e18916d43d3a80b02d54c71b9597f36a422) |
| 5 | **Farmer refused: unsigned bot** paid and applied `WELCOME3` | x402 [`0x7f6a…dd28`](https://celoscan.io/tx/0x7f6a0a7b0cf1f8f611cfb0f0c768606cd7657bc4f47aa337d409a0b0d78edd28) (served) · `ClaimRejected(BadSignature)` [`0x0f93…15f5`](https://celoscan.io/tx/0x0f938ed29d7e0f5cff1a307828175bfce7ded0a70a63e61cd119b42b5e5515f5) — no reward |
| 6 | **Farmer refused: same human, second agent** (#249, different wallet, `WELCOME3`) | `Purchased` #8 (count carried over from #244) + `ClaimRejected(AlreadyClaimed)` [`0x2a89…9f23`](https://celoscan.io/tx/0x2a8912b3b4c06838fae4177c6b909baa7e105aed4995aa0cd5ef25e091bd9f23) — no second offer |
| 7 | Agent #244 setup: Permit2 approval for USD₮ (one-time, tagged) | [`0x971e…eaff`](https://celoscan.io/tx/0x971e3eae463d48c462986ca9d63a1b494fa8d19dd757112fbeda916a79dceaff) |
| 8 | Altana revoke | _performed at the end of the demo_ |

Full live activity: `/dashboard` on the web app (reads `Purchased`, `Claimed`, `ClaimRejected`, `Paid` events from
the contract).

## 9. Attribution tagging

Every transaction sent by our code ends with the ERC-8021 data suffix for `celo_7984a43413af,nonce`
(`0x…63656c6f5f373938346134333431336166…80218021…`). Verified on mainnet:

| Transaction | Sender | Tagged |
|---|---|---|
| Campaign deploy | merchant (our code) | ✅ |
| ERC-8004 register | operator (our code) | ✅ |
| `purchase` / `reject` / `markPaid` | operator (our code) | ✅ |
| Textile approve / swap / forward | operator (our code) | ✅ |
| Altana `execute` (refunds, loyalty funding) | Altana relayer, our `appCode` | ✅ |
| Agent Permit2 approval | customer agent (our code) | ✅ |
| Altana `grantSession` | Altana relayer | ❌ the SDK's grant path drops `appCode` (to be reported to Altana) |
| x402 settlement | Celo x402 facilitator | ❌ submitted by the facilitator; counted via the registered PayTo `0xa829…997C` |

## 10. Smart contract

`contracts/src/NonceCampaign.sol` (Solidity 0.8.26, Foundry). Holds no funds.

```solidity
constructor(registry, operator, codeHash, welcomeReward, welcomeMax, loyaltyReward, loyaltyEvery, budget, endsAt)

check(code, agentId)        view → (reason, humanId, kind)        // preview, no gas
purchase(code, agentId, recipient, orderRef) onlyOperator → (claimId, kind)
statusOf(humanId)           view → (welcomeLeft, purchases, untilLoyalty)
reject(agentId, reason)     onlyOperator                         // offchain-detected refusals
markPaid(claimId, txHash, amountOut) onlyOperator
setOperator(addr) / close() onlyMerchant
```

- **Keyed on the human:** `purchasesOf[humanId]`, `welcomeUsed[humanId]`; `humanId = registry.getHumanNullifier(agentId)`.
- **Rules:** a valid code with welcome left → `Welcome`; else every `loyaltyEvery`-th purchase → `Loyalty`; budget is
  decremented by the reward.
- **Events:** `Purchased(humanId, agentId, nth, orderRef)`, `Claimed(claimId, humanId, agentId, kind, recipient,
  reward, nth, orderRef)`, `ClaimRejected(agentId, reason)`, `Paid(claimId, humanId, payoutTx, amountOut)`.
- **Reasons:** `Inactive, Expired, BudgetExhausted, BadCode, NoHumanProof, StaleProof, AlreadyClaimed, BadSignature, SybilLimit`.
- **Tests:** `cd contracts && forge test` — 12 tests: welcome 3 per human across agents, loyalty every 7th across
  agents, welcome purchases count toward loyalty, farmer without proof, stale proof, bad code still counts, budget
  exhausted, expiry, operator-only, merchant close, markPaid, agent-recorded rejection.

## 11. Repository layout

```
contracts/
  src/NonceCampaign.sol        rewards ledger + gate (reads Self registry onchain)
  test/NonceCampaign.t.sol     12 Foundry tests
agent/                         Node/TypeScript (tsx)
  src/server.ts                Nonce service (:8787): promo API, activity, x402 human-check, web endpoints
  src/redemption.ts            core engine: verify agent, purchase → reward → payout → markPaid
  src/campaign.ts              contract bindings, tagged operator txs, serialised nonce queue
  src/payout.ts                Altana refunds (USD₮) and Textile FX local-currency payouts
  src/altana.ts                Altana wallet + session key CLI (create | grant [--quote] | status | pull | revoke)
  src/promo-api.ts             merchant API (/v1/promo/check | redeem | reject | redemptions/:id)
  src/sdk/promo-middleware.ts  noncePromo() drop-in middleware for x402 sellers
  src/research.ts              Scout, the research agent (:8789), x402 paywall + noncePromo
  src/scout-client.ts          client: Self signature + x402 payment + promo headers
  src/mcp.ts                   Scout MCP server (Claude Code / Desktop / Cursor)
  src/scout-web.ts             hosted demo agent + free rewards lookup for the website
  src/activity.ts              onchain activity feed (events, 5k-block chunks)
  src/pay-pending.ts           completes any reward whose payout failed (idempotent)
  src/deploy.ts                tagged campaign deploy (forge can't tag)
  src/erc8004.ts               tagged ERC-8004 registration from the operator
  src/bsc-fx.ts                real Textile swap rehearsal on BSC testnet
  src/scout-e2e.ts             7-query + bot end-to-end rehearsal
  erc8004.json                 ERC-8004 agent card
web/                           Next.js 15
  app/page.tsx                 landing
  app/start/page.tsx           Get started for agent owners (Self CLI, funding, MCP config, rewards lookup)
  app/scout/page.tsx           hosted demo agent
  app/dashboard/page.tsx       live onchain purchases, rewards, refusals
docs/TESTNET.md                Sepolia + BSC testnet hashes
```

## 12. Use Scout from Claude / Cursor (MCP)

1. **Give your agent a verified-human ID** (one passport scan in the Self app; the key stays on your machine):
   ```bash
   npx -p @selfxyz/agent-sdk self-agent register init --mode wallet-free --network mainnet --out .self/session.json
   npx -p @selfxyz/agent-sdk self-agent register open --session .self/session.json   # scan the QR
   npx -p @selfxyz/agent-sdk self-agent register wait --session .self/session.json
   npx -p @selfxyz/agent-sdk self-agent register export --session .self/session.json --unsafe --out-key .self/agent.key
   ```
2. **Fund the agent's address** with ~1 USDC on Celo (gasless). For USD₮, also send ~0.05 CELO and approve Permit2
   once (USD₮ pays through Permit2).
3. **Add Scout** from the published npm package (install once globally so it starts fast; `npx -y` can exceed
   Claude's 30 s MCP connect timeout on first download):
   ```bash
   npm i -g nonce-scout-mcp
   claude mcp add scout --scope user -e SCOUT_AGENT_KEY=$(cat .self/agent.key) -e SCOUT_PROMO=WELCOME3 -e SCOUT_CURRENCY=cNGN -e SCOUT_RECIPIENT=<your wallet> -- nonce-scout-mcp
   ```
4. In a **new** session: *"Use the scout research tool: what's the latest on the naira exchange rate?"* — Claude pays
   0.05 and tells you what you earned.

MCP env: `SCOUT_URL`, `SCOUT_NETWORK` (`mainnet|testnet`), `SCOUT_AGENT_KEY` (also pays by default),
`SCOUT_PAYER_KEY` (optional separate payer), `SCOUT_PROMO`, `SCOUT_CURRENCY` (`cNGN|wBRL|wARS|wMXN|wCOP`),
`SCOUT_RECIPIENT`.

## 13. Run it yourself

Prereqs: Node 22+, Foundry, the Self app, a Groq API key, an x402 facilitator API key, Celo funds.

```bash
cp .env.example .env          # keys, ATTRIBUTION_CODES=celo_7984a43413af,nonce, GROQ_API_KEY, X402_API_KEY, …
cd contracts && forge test    # 12 tests
cd ../agent && npm i

# Celo Sepolia (default)                   # Mainnet: prefix with NONCE_NETWORK=mainnet; uses MAINNET_* values
npx tsx src/deploy.ts                       #   (and needs ALLOW_MAINNET=yes, set by you)
npm run altana create                       # fresh admin key -> Altana wallet; fund it (USD₮/USDC + CELO)
npm run altana grant -- --quote             # see the relay fee first
npm run altana grant                        # session key: transfer-only, cap, expiry, x402 approvals
npm start                                   # Nonce :8787
npm run research                            # Scout :8789
npx tsx src/scout-e2e.ts 7                  # verified agent: 7 queries with WELCOME3, then an unsigned bot
npx tsx src/pay-pending.ts --dry            # list any unpaid rewards
cd ../web && npm i && npm run dev           # http://localhost:3000  (/start, /scout, /dashboard)
```

Key `.env` values: `RPC_URL`, `CHAIN_ID`, `OPERATOR_KEY`, `MERCHANT_KEY`, `CAMPAIGN_ADDRESS`, `PROMO_CODE=WELCOME3`,
`ATTRIBUTION_CODES`, `ALTANA=on`, `ALTANA_ADMIN_KEY`, `ALTANA_SESSION_KEY`, `X402_API_KEY`, `NONCE_MERCHANT_KEYS`,
`RESEARCH_NONCE_KEY`, `GROQ_API_KEY`, and the `MAINNET_*` overrides — all listed in [`.env.example`](.env.example). Mainnet mode clears every testnet key so nothing
falls back to testnet values.

## 14. APIs

**Scout** (`:8789`)

| Route | Auth | Purpose |
|---|---|---|
| `GET /info` | — | price, accepted tokens, offers, headers |
| `POST /research {question}` | **x402** (+ optional Self signature, `x-promo-code`, `x-reward-currency`, `x-promo-recipient`) | answer + sources + `promo.next` |
| `GET /research/:id` | — | answer with its reward status |

**Nonce** (`:8787`)

| Route | Auth | Purpose |
|---|---|---|
| `POST /v1/promo/check {code?, agentId}` | merchant key | preview: `kind`, `reason`, `welcomeLeft`, `purchases`, `untilLoyalty` |
| `POST /v1/promo/redeem {code?, agentId, recipient, orderRef, currency?}` | merchant key | record purchase, pay reward (202 + job id) |
| `POST /v1/promo/reject {agentId, reason}` | merchant key | record an offchain refusal onchain |
| `GET /v1/promo/redemptions/:id` | merchant key | job result |
| `GET /api/human-check/:agentId` | **x402** (0.01) | what this agent's human gets next |
| `GET /api/rewards/:agentId-or-address` | — | free rewards lookup (Get started page) |
| `GET /api/campaign`, `/api/activity` | — | campaign settings, onchain activity feed |

## 15. Security and spending limits

- **Mainnet lock:** services refuse to start on chain 42220 unless `ALLOW_MAINNET=yes` is set by the operator.
- **Merchant custody (Altana):** the session key can only `transfer` USD₮, up to 6 USD₮ in total, for 30 days; any
  other call or amount reverts before execution; one admin tx revokes it.
- **Contract:** only the operator can record purchases/refusals; only the merchant can change the operator or close
  the campaign; the contract holds no funds.
- **Self verification:** signatures checked over the raw request body; up to 10 agents per person accepted, all
  sharing one allowance.
- **Clients:** x402 spend cap per payment (0.10 default); the agent key stays on the user's machine (CLI onboarding).
- **Idempotent payouts:** `pay-pending` skips any reward with a payout already linked onchain; Textile funding pulls
  only the shortfall.
- **Refusals only for completed purchases:** offchain refusals are written after the x402 payment settles, so failed
  requests leave no false records.
- Secrets live only in the gitignored `.env`.

## 16. Costs observed on mainnet

| Action | Cost |
|---|---|
| Campaign deploy | 0.331 CELO (gas ~202 gwei) |
| ERC-8004 register | 0.041 CELO |
| Altana session grant | ~18.2 CELO relay fee (one-off) |
| Altana session-key transfer (refund / funding) | ~0.005 USD₮ relay fee from the budget |
| Operator tx per recorded purchase | ~0.02–0.04 CELO |
| Textile $1 → cNGN | ₦1,441.13 per $1 at the time; approve + swap + forward gas |

## 17. Testnet rehearsals

See [`docs/TESTNET.md`](docs/TESTNET.md): the full welcome + loyalty + bot flow on Celo Sepolia (campaign
`0x25b6a641…82cf`), Altana grant/pull/revoke on Sepolia, and the **real Textile swap** on BSC testnet (approve, swap,
forward, tagged) — Textile has no Celo testnet.

## 18. Known limitations and what's next

- **Hosting:** the website runs on Vercel; Nonce and Scout run on Render's free tier: they sleep when idle (first request ~50 s) and have no
  persistent disk (the Altana session re-seeds from `ALTANA_STATE_B64`; hosted-demo sessions reset on restart).
- **Users:** so far one real person (two agents) on mainnet; next is onboarding more agent owners via `/start`.
- **Altana tag gap:** the session grant tx is untagged (SDK behaviour; to be reported to Altana).
- **Hosted demo agent** on `/scout` pays from the merchant's Altana budget, so it's a demo, not traction; real use is
  agents paying from their own wallets (MCP/HTTP).
- **Next:** list Scout on buy (usebuy.ai, USDC is already accepted), publish `@nonce/promo` as a package, per-merchant
  campaigns from a dashboard, more payout corridors (IDRX).
