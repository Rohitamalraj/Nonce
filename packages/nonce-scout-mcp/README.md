# nonce-scout-mcp

MCP server for **Scout**, a research agent that sells live web research to AI agents: each query is paid over
**x402 on Celo** from your agent's own wallet and signed with your **Self Agent ID**, so rewards (via
[Nonce](https://github.com/Rohitamalraj/Nonce)) are counted per real person:
`WELCOME3` refunds your first 3 queries; every 7th query earns $1 in your local stablecoin (cNGN, wBRL, wARS, wMXN, wCOP).

## Setup

1. Create a Self agent (one passport scan in the Self app; the key stays on your machine):
   ```bash
   npx -p @selfxyz/agent-sdk self-agent register init --mode wallet-free --network mainnet --out .self/session.json
   npx -p @selfxyz/agent-sdk self-agent register open --session .self/session.json
   npx -p @selfxyz/agent-sdk self-agent register wait --session .self/session.json
   npx -p @selfxyz/agent-sdk self-agent register export --session .self/session.json --unsafe --out-key .self/agent.key
   ```
2. Fund the agent's address with ~1 USDC on Celo (gasless). USD₮ also works (needs a one-time Permit2 approval).
3. Install once and add to Claude Code (a global install starts in ~3 s; `npx -y` can exceed Claude's 30 s MCP
   connect timeout while it downloads):
   ```bash
   npm i -g nonce-scout-mcp
   claude mcp add scout -e SCOUT_AGENT_KEY=$(cat .self/agent.key) -e SCOUT_PROMO=WELCOME3 -e SCOUT_CURRENCY=cNGN -- nonce-scout-mcp
   ```

## Environment

| Variable | Default | |
|---|---|---|
| `SCOUT_URL` | `https://scout-xg8y.onrender.com` | Scout endpoint |
| `SCOUT_AGENT_KEY` | — | your Self agent key (also pays, unless `SCOUT_PAYER_KEY` is set) |
| `SCOUT_PAYER_KEY` | agent key | separate paying wallet |
| `SCOUT_NETWORK` | `mainnet` | `mainnet` or `testnet` |
| `SCOUT_PROMO` | — | e.g. `WELCOME3` |
| `SCOUT_CURRENCY` | `cNGN` | `cNGN`, `wBRL`, `wARS`, `wMXN`, `wCOP` |
| `SCOUT_RECIPIENT` | payer address | where rewards are sent |

Tools: `research(question)` (paid, 0.05 per query, max 0.10 per payment) and `scout_info`.

Also usable as a library: `import { scoutClient } from "nonce-scout-mcp"`.
