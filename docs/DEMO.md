# Nonce demo video script (about 2:45)

Audience: hackathon judges. Goal: show, on Celo mainnet, that offers for agent customers are counted per real person,
paid in local money, from a budget the merchant controls — and that farming fails.

## Before you record

- Live: website https://nonce-ten.vercel.app · Nonce https://nonce-0e32.onrender.com · Scout https://scout-xg8y.onrender.com
- **Wake the Render services 2 minutes before recording** (free tier sleeps): open `/health` on Nonce and `/info` on Scout.
- Browser tabs, in order:
  1. https://nonce-ten.vercel.app (landing)
  2. https://nonce-ten.vercel.app/start
  3. https://nonce-ten.vercel.app/dashboard
  4. Celoscan, cNGN payout swap: https://celoscan.io/tx/0x0cd77d09008c5b20b6ba3f0d35aa713ba13c7106262189bcc0679dd8c58f2bf6
  5. Celoscan, same-human refusal: https://celoscan.io/tx/0x2a8912b3b4c06838fae4177c6b909baa7e105aed4995aa0cd5ef25e091bd9f23
  6. Celoscan, contract: https://celoscan.io/address/0x7e86609cfa5d95faa7220e41303310eb0a1702db
- A terminal with Claude Code open (Scout MCP connected), font size up.
- MetaMask or MiniPay showing your wallet with **₦1,441 cNGN**.
- If Scout is slow live, use your saved Claude session from queries 2–7 instead of asking fresh; say it's a replay.
- Record at 1080p, mic close, no notifications.

---

## Scene 1 — The problem (0:00–0:20)

**Show:** landing page, intro animation, then the hero.

**Say:**
> "When AI agents shop for people, a free trial or a promo code gets farmed. Wallets are free, so one person can run
> a hundred agents and claim 'first 3 free' a hundred times. So sellers to agents either give no offers, or they pay
> farmers. Nonce fixes that."

## Scene 2 — What Nonce is (0:20–0:40)

**Show:** scroll to "How Nonce is different" and the merchant code sample.

**Say:**
> "Nonce is a rewards layer for x402 sellers. On every paid request it finds the human behind the agent with Self
> Agent ID, read onchain. So all of one person's agents count as one customer. They get a welcome offer once, and
> loyalty cashback in their own local stablecoin through Textile FX, paid from the merchant's Altana wallet under
> limits the chain enforces. For the merchant it's one line of middleware."

## Scene 3 — The pilot: Scout, used from Claude (0:40–1:15)

**Show:** `/start` page briefly (the 4 steps), then the Claude Code terminal.

**Say:**
> "Our pilot is Scout, a research agent that sells live web research to other agents for 5 cents a query over x402.
> An agent owner verifies once with their passport in the Self app, funds their agent, and adds Scout to Claude."

**Do:** in Claude Code, type:
> Use the scout research tool: what's the latest on the naira exchange rate?

**Say while it runs / when it returns:**
> "Claude calls Scout. My agent pays 5 cents in USD₮ from its own wallet, with its Self signature attached. Scout
> answers with sources. And because I used the code WELCOME3, Nonce refunds this query: my first three are free —
> once, for me as a person."

**Point at:** the line "Paid 0.05 USD₮ on Celo (tx …)" and the rewards line.

## Scene 4 — Loyalty, paid in naira (1:15–1:45)

**Show:** the 7th answer in Claude ("this was your 7th paid query… cashback on its way"), then the Celoscan swap tab,
then your wallet.

**Say:**
> "Every seventh query earns a dollar of cashback in the customer's local currency. On my seventh, Nonce pulled one
> dollar from the merchant's Altana budget, swapped it on Textile FX for 1,441 naira in cNGN, and sent it to my
> wallet. Real money I can spend — on Celo mainnet, tagged."

**Point at:** on Celoscan, the USD₮ in and cNGN out; in the wallet, the ₦1,441 cNGN.

## Scene 5 — Farming fails (1:45–2:15)

**Show:** `/dashboard`, filter "Refusals", then the Celoscan refusal tab.

**Say:**
> "Now the farmer. First, a bot with no Self ID pays for a query: Scout still answers — it paid — but Nonce refuses
> the reward onchain: BadSignature. Second, the clever farmer: same person, a brand-new agent and a different wallet.
> The contract reads the human behind the new agent from the Self registry, sees it's me, and refuses the welcome
> offer: AlreadyClaimed. And my purchase count simply carried on. New wallet, new agent, same human — no second
> offer."

**Point at:** the `ClaimRejected` rows and reasons; on Celoscan, `Purchased #8` + `ClaimRejected(AlreadyClaimed)`.

## Scene 6 — The merchant stays in control (2:15–2:35)

**Show:** dashboard stats, then the Altana wallet on Celoscan. If you do the revoke in the video, show the revoke tx.

**Say:**
> "The merchant never hands over its money. The reward budget sits in the merchant's own Altana wallet. Nonce only
> holds a session key that can transfer USD₮, up to six dollars, for thirty days — and the merchant can revoke it in
> one transaction."

## Scene 7 — Close (2:35–2:45)

**Show:** README on GitHub (track table), then the landing hero.

**Say:**
> "Nonce: farm-proof cashback and loyalty for the agent economy, one human at a time. Self Agent ID decides who gets
> rewarded, Textile pays them in local money, Altana keeps the budget safe. Live on Celo mainnet. Thanks."

---

## Cut list (if you need to be under 2:00)

Drop Scene 2's code sample, shorten Scene 6 to one sentence, and show only the same-human refusal in Scene 5.

## Facts used in the script (so nothing is overstated)

| Claim | Proof |
|---|---|
| Query paid 0.05 USD₮ from the agent's own wallet | queries 2–7 via MCP; agent balance went 0.40 → 0.10 |
| First 3 refunded, once per person | Welcome claims #1–3 for human of agents #244/#249 |
| ₦1,441.13 cNGN loyalty payout | swap `0x0cd7…f2f6`, forward `0x8a4d…b9ba` |
| Bot refused | `ClaimRejected(BadSignature)` `0x0f93…15f5` |
| Same human, new agent refused | `Purchased #8` + `ClaimRejected(AlreadyClaimed)` `0x2a89…9f23` |
| Altana session key limits | grant `0xb4c6…d3d0`: USD₮ transfer only, cap 6 USD₮, 30 days |
