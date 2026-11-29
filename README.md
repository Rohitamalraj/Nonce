# Nonce

Promo codes that each real person can redeem exactly once — paid in naira (cNGN), not a token they can't spend.
Built for **Agents Open for Business** (Celo · Self Agent ID · Textile FX · Altana). Spec: [docs/PRD.md](docs/PRD.md).

## How a redemption works
1. The customer's **Self agent** signs `POST /redeem {code, recipient}`.
2. The Nonce agent verifies the signature with `SelfAgentVerifier` (default sybil limit: 1 agent per human).
3. `NonceCampaign.claim()` re-derives the **human nullifier from the Self registry onchain** and allows one claim per human.
   Every refusal (bad signature, sybil limit, duplicate human, bad code, no proof) is emitted as `ClaimRejected` — visible on Celoscan.
4. On success the treasury pays the reward via a **Textile FX USD₮→cNGN** fill straight to the recipient; `markPaid` links the fill.

## Layout
- `contracts/` — Foundry. `NonceCampaign.sol` + tests (`forge test`), `script/Deploy.s.sol`.
- `agent/` — Node/TS service (`npm start`) and a signed redeem client (`npm run redeem -- NEW2000 0xRecipient`).

## Run (Celo Sepolia rehearsal)
```bash
cp .env.example .env            # fill keys; agent/ reads the root .env
cd contracts && forge test
source ../.env && forge script script/Deploy.s.sol --rpc-url $RPC_URL --private-key $MERCHANT_KEY --broadcast
cd ../agent && npm i && npm start
```

## Status
- [x] Claim contract, one claim per Self nullifier, onchain rejections (12 tests)
- [x] Agent service: Self verification → onchain claim/reject
- [x] Textile FX payout: keyless RFQ USD₮→cNGN, forward to recipient, ERC-8021 tagged (mock off-mainnet)
- [x] Unpaid-claim retry
- [x] x402 paid human-check (Celo facilitator) · Altana session-key treasury + revoke (see docs/TESTNET.md)
- [ ] ERC-8004: Self agent + Altana auto-registration on mainnet
- [x] Claim page (agent/public): Self QR → server-signed redeem → result with tx links
- [ ] Mainnet run
