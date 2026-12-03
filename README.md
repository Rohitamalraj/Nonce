# Nonce

**Welcome offers and loyalty cashback for businesses that sell to AI agents, counted per real person and paid in local money.**

When your customers are agents, a free trial or a promo code gets farmed: one person spins up a hundred wallets and
claims "first 3 free" a hundred times. Nonce is a drop-in layer for x402 sellers. On every paid request it finds the
**human** behind the agent (Self Agent ID, read onchain), so all of a person's agents and wallets count as one customer:

- **Welcome offer:** a promo code (`WELCOME3`) refunds a real person's first 3 purchases, once.
- **Loyalty:** every 7th purchase earns **$1 cashback in the customer's local stablecoin** (cNGN, wBRL, wARS, wMXN,
  wCOP) via **Textile FX**.
- Rewards come from the merchant's **Altana** wallet under a capped, revocable session key.
- Every purchase, reward and refusal is recorded on Celo, tagged.

Built for **Agents Open for Business** (Celo). Testnet rehearsals: [docs/TESTNET.md](docs/TESTNET.md)

## The pilot: Scout, a research agent that sells to agents

**Scout** is a pay-per-query research agent: live web search, a short answer with sources, **0.05 USD₮ per query over
x402**. People reach it from the web page or from **Claude / Cursor via MCP**, paying from their own wallet. Scout runs
its customer rewards on Nonce with one middleware. Without Nonce, "first 3 queries free" is a faucet for anyone with
a wallet generator; with Nonce, it's once per real person.

```
Customer's agent (Claude/Cursor via MCP, or the web page)
   │  POST /research  + Self Agent ID signature + x402 payment (USD₮) + x-promo-code: WELCOME3
   ▼
Scout (x402 seller)  ── noncePromo() middleware ──▶ Nonce
                                                    │ verify Self signature, find the human onchain
                                                    ▼
                   NonceCampaign.purchase(): count this human's purchase (all their agents share it)
                        ├─ code + < 3 welcome used  → Welcome: refund 0.05 USD₮ (Altana session key)
                        ├─ 7th, 14th, … purchase    → Loyalty: $1 USD₮ → local stablecoin (Textile FX RFQ)
                        └─ bot / unverified / used  → ClaimRejected(reason), served but no reward
```

## Where each integration lives

| Integration | What it does | Code |
|---|---|---|
| **Self Agent ID** | Verifies each request (raw body) and the human behind it; the contract re-derives the human nullifier from the registry and keys every count on it | [`agent/src/redemption.ts`](agent/src/redemption.ts), [`agent/src/sdk/promo-middleware.ts`](agent/src/sdk/promo-middleware.ts), [`contracts/src/NonceCampaign.sol`](contracts/src/NonceCampaign.sol) |
| **x402** (Celo facilitator) | Scout sells queries over x402; the MCP client and web agent pay over x402; Nonce also sells a paid `human-check` | [`agent/src/research.ts`](agent/src/research.ts), [`agent/src/scout-client.ts`](agent/src/scout-client.ts), [`agent/src/x402.ts`](agent/src/x402.ts) |
| **Textile FX** | Loyalty cashback: firm RFQ USD₮ → local stablecoin, approve + swap + forward, all tagged | [`agent/src/payout.ts`](agent/src/payout.ts) (`payInLocal`) |
| **Altana** | Merchant reward budget; session key: USD₮ `transfer` only, cap = budget, 30-day expiry, x402 approvals; one-tx revoke | [`agent/src/altana.ts`](agent/src/altana.ts) |
| **MCP** | Scout as a tool in Claude Desktop / Cursor, paying from the user's own wallet | [`agent/src/mcp.ts`](agent/src/mcp.ts) |
| **ERC-8004 / ERC-8021** | Nonce's agent identity; hackathon tag on every operator tx | [`agent/erc8004.json`](agent/erc8004.json), [`agent/src/campaign.ts`](agent/src/campaign.ts) |

## Use Scout from Claude (MCP)

You need a Celo wallet with a little USD₮ and a Self agent key (`npx @selfxyz/agent-sdk register`, scan once with the
Self app).

```bash
git clone https://github.com/Rohitamalraj/Nonce && cd Nonce/agent && npm i
claude mcp add scout \
  -e SCOUT_URL=<scout url> -e SCOUT_NETWORK=mainnet \
  -e SCOUT_PAYER_KEY=0x<your wallet key> -e SCOUT_AGENT_KEY=0x<your Self agent key> \
  -e SCOUT_PROMO=WELCOME3 -e SCOUT_CURRENCY=cNGN \
  -- npx tsx "$PWD/src/mcp.ts"
```

Then ask Claude anything that needs fresh facts; it calls `research`, pays 0.05 USD₮, and tells you what you earned.

## Run it yourself

```bash
cp .env.example .env                 # fill keys; ATTRIBUTION_CODES must hold the event tag first
cd contracts && forge test           # 12 tests: welcome per human, loyalty every 7th, farmers, budget, expiry…
cd ../agent && npm i
npx tsx src/deploy.ts                # tagged deploy (DEPLOY_NETWORK=mainnet for mainnet); set CAMPAIGN_ADDRESS
npm run altana create && npm run altana grant   # merchant budget wallet + session key
npm start                            # Nonce :8787
npm run research                     # Scout :8789
npx tsx src/scout-e2e.ts 7           # a verified agent buys 7 queries with WELCOME3, then a bot buys one
cd ../web && npm i && npm run dev    # http://localhost:3000/scout
```

Mainnet: `NONCE_NETWORK=mainnet` (uses the `MAINNET_*` values in `.env`) and `ALLOW_MAINNET=yes`.

## Demo: what to watch onchain

1. **Queries 1–3 with `WELCOME3`:** x402 payment → `Purchased` + `Claimed(Welcome)` → Altana refund → `Paid`.
2. **Same person, another agent:** counted toward loyalty, but `ClaimRejected(AlreadyClaimed)`: no 4th refund.
3. **Query 7:** `Claimed(Loyalty)` → Altana pull → Textile swap → local stablecoin in the customer's wallet → `Paid`.
4. **Unsigned bot:** gets its answer (it paid), `ClaimRejected(BadSignature)`, no reward.
5. **Merchant revokes** the Altana session in one tx → no more payouts.

## Mainnet deployment (Celo)

| Item | Value |
|---|---|
| NonceCampaign | [`0x7e86609cfa5d95faa7220e41303310eb0a1702db`](https://celoscan.io/address/0x7e86609cfa5d95faa7220e41303310eb0a1702db) (deploy tx [0xe789…e527](https://celoscan.io/tx/0xe789f6db59c0f5dd3095f92cd9ba334dabcd5196195f13e9bdc4194423b7e527), tagged) |
| Agent wallet (operator) | `0x61cdaCdF6fBd45d41B4A8A80652bd5ce23b5506B` |
| ERC-8004 agent ID | **10217**, owned by the operator (register tx [0x9ba6…4561](https://celoscan.io/tx/0x9ba69cb934fb0cbbbae242db4ce35607ec49f212e08941f8fb681c9505f04561), tagged) |
| Altana wallet | [`0x3D50bB3F1622567765246857339757D6D119D42b`](https://celoscan.io/address/0x3D50bB3F1622567765246857339757D6D119D42b), session key granted (tx [0xb4c6…d3d0](https://celoscan.io/tx/0xb4c6783607bb2af8202e497db7c7ff0d65b76b81df75e8600a5eb52850b7d3d0)): USD₮ transfer only, cap 6 USD₮, 30-day expiry |
| Scout x402 PayTo (merchant) | `0xa829C88Bb1bf4171378b85193a5C03e09536997C` |
| First real query (Self agent #244, real passport) | x402 payment [0x4f50…e639](https://celoscan.io/tx/0x4f502f02b207611fa80c074540e63710b74baeb0dcd2b5085723023385bee639) · purchase + Welcome claim [0xdac1…22e8](https://celoscan.io/tx/0xdac18322ddf4ecefd2055b8411b13f0840024ebf9a741ccbf4085fa635f622e8) · refund 0.05 USD₮ via Altana [0xa904…d8d6](https://celoscan.io/tx/0xa904a1414e6240d88ab0e3679ddbfd110dee769f28e884247409faf8ba1ad8d6) · markPaid [0x2c21…7ef0](https://celoscan.io/tx/0x2c2152a40618138c86c6373bc29f31343c7ac803bd87d04e39ffbd05ae767ef0) |
| Queries 2–7 via **MCP in Claude Code** (same human, agent pays from its own wallet) | Query 2 purchase [0x8746…1f2f](https://celoscan.io/tx/0x8746b926123a526f8dc2d80aba1625ec8eab5ae662cf2186fa39b26a37f81f2f) · refund markPaid [0x3f94…00a4](https://celoscan.io/tx/0x3f9447ead3fcde8ea0444096bfffc7ad299be985e0b247f004e54ad878e900a4) · queries 4–6 counted, no reward |
| **7th query: loyalty cashback in cNGN (Textile FX)** | Swap 1 USD₮ → **₦1,441.13 cNGN** [0x0cd7…f2f6](https://celoscan.io/tx/0x0cd77d09008c5b20b6ba3f0d35aa713ba13c7106262189bcc0679dd8c58f2bf6) · forwarded to the customer [0x8a4d…b9ba](https://celoscan.io/tx/0x8a4defe3b6e068ee44fa772211aa2a3c45f5c85941ee34dfa67458b3f9eeb9ba) · markPaid [0x2be3…a422](https://celoscan.io/tx/0x2be3556a366d7e9a43248de49a5b3e18916d43d3a80b02d54c71b9597f36a422) |
| **Farmer refused**: unsigned bot paid and applied WELCOME3 | Paid 0.05 [0x7f6a…dd28](https://celoscan.io/tx/0x7f6a0a7b0cf1f8f611cfb0f0c768606cd7657bc4f47aa337d409a0b0d78edd28), got its answer · `ClaimRejected(BadSignature)` [0x0f93…15f5](https://celoscan.io/tx/0x0f938ed29d7e0f5cff1a307828175bfce7ded0a70a63e61cd119b42b5e5515f5), no reward |
| **Same human, second agent** (new Self agent #249, same passport, WELCOME3) | `Purchased` #8 (count carried over from agent #244) + `ClaimRejected(AlreadyClaimed)` [0x2a89…9f23](https://celoscan.io/tx/0x2a8912b3b4c06838fae4177c6b909baa7e105aed4995aa0cd5ef25e091bd9f23), no second welcome offer |
| Revoke | _at the end of the demo_ |

Costs seen on mainnet: Altana's relay charges ~0.005 USD₮ per session-key transfer (from the merchant budget);
operator gas is ~0.02–0.04 CELO per recorded purchase at ~200 gwei.
