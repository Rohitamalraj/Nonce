# nonce-promo

Drop-in Express middleware for **x402 sellers**: welcome offers and loyalty cashback counted **per real person**, not
per wallet. On every paid request it verifies the agent's **Self Agent ID** signature and, after the x402 payment
settles, asks [Nonce](https://github.com/Rohitamalraj/Nonce) to record the purchase against the human behind the agent
and pay any reward (USD₮ refund, or local-stablecoin cashback via Textile FX). Bots and repeat claimers are served but
earn nothing, and the refusal is recorded onchain.

```ts
import { noncePromo } from "nonce-promo";

app.use(express.json({ verify: (req, _res, buf) => ((req as any).rawBody = buf) })); // raw body for Self
app.use(noncePromo({ nonceUrl: process.env.NONCE_URL!, apiKey: process.env.NONCE_KEY!, network: "mainnet" }));
app.use(paymentMiddleware(routes, x402Server)); // after noncePromo

app.post("/research", (req, res) => {
  // (req as any).promo → { verified, agentId, next: { kind: "Welcome" | "Loyalty" | "None", welcomeLeft, untilLoyalty } }
});
```

Request headers from buyers: `x-self-agent-signature` / `-timestamp` (Self Agent ID), `x-promo-code`,
`x-reward-currency` (`cNGN | wBRL | wARS | wMXN | wCOP`), `x-promo-recipient`.

Options: `nonceUrl`, `apiKey`, `network` (`mainnet | testnet`), `agentsPerHuman` (default 10), `onRedeem(req, { id, orderRef })`.
`getRedemption({ nonceUrl, apiKey }, id)` returns a queued reward's status.
