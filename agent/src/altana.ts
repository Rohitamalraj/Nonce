// Altana treasury: the campaign budget sits in an Altana smart wallet (admin = merchant).
// The Nonce agent holds a session key that can ONLY call `transfer` on the budget token,
// capped at the campaign budget and expiring at campaign end. Revoke = one admin tx.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeFunctionData, erc20Abi, type Address, type Hash, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  CELO, CELO_SEPOLIA, NATIVE_TOKEN, createClient, signerFromPrivateKey,
  serializeSession, deserializeSession,
} from "@altananetwork/sdk";
import { CHAIN_ID, DATA_DIR } from "./config.js";
import { X402_ASSET } from "./x402.js";

const MAINNET = CHAIN_ID === 42220;
const STATE = `${DATA_DIR}.altana/${MAINNET ? "state.mainnet.json" : "state.json"}`;
// Hosted: seed the Altana state (wallet + serialized session) from ALTANA_STATE_B64 on first start.
if (!fs.existsSync(STATE) && process.env.ALTANA_STATE_B64) {
  fs.mkdirSync(`${DATA_DIR}.altana`, { recursive: true });
  fs.writeFileSync(STATE, Buffer.from(process.env.ALTANA_STATE_B64, "base64").toString("utf8"));
}

/** Budget token: USD₮ on mainnet; Circle USDC on Sepolia (no USD₮ there). */
export const BUDGET_TOKEN = (process.env.BUDGET_TOKEN ||
  (MAINNET ? "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e" : "0x01C5C0122039549AD1493B8220cABEdD739BC44E")) as Address;

const codes = (process.env.ATTRIBUTION_CODES ?? "nonce").split(",").map((s) => s.trim()).filter(Boolean);
export const client = createClient({
  chains: [MAINNET ? CELO : CELO_SEPOLIA],
  appCode: codes,
  agentIdentity: { name: "Nonce", description: "Sybil-proof promo payouts in local stablecoins (Self Agent ID + Textile FX)" },
} as any);

type State = { wallet: Address; session?: unknown; grantTx?: Hash; revokeTx?: Hash; expiry?: number };
const load = (): State | undefined => (fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : undefined);
const save = (s: State) => {
  fs.mkdirSync(`${DATA_DIR}.altana`, { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify(s, null, 2));
};

export const altanaEnabled = () => process.env.ALTANA === "on" && !!load()?.session && !load()?.revokeTx;

// The Altana admin must be a FRESH key (EOA nonce 0): the relay's EIP-7702 upgrade
// is signed at nonce 0, so never send a plain tx from it before `create`.
function admin() {
  const k = process.env.ALTANA_ADMIN_KEY as Hex;
  if (!k) throw new Error("ALTANA_ADMIN_KEY missing (run `npm run altana create`)");
  return signerFromPrivateKey(k);
}

function ensureKey(name: string): Hex {
  if (process.env[name]) return process.env[name] as Hex;
  const k = generatePrivateKey();
  fs.appendFileSync(`${DATA_DIR}.env`, `
${MAINNET ? "MAINNET_" : ""}${name}=${k}
`);
  process.env[name] = k;
  console.log(`Generated ${name}`, privateKeyToAccount(k).address, "(saved to .env)");
  return k;
}

function sessionSigner() {
  const k = process.env.ALTANA_SESSION_KEY as Hex;
  if (!k) throw new Error("ALTANA_SESSION_KEY missing (run `npm run altana setup`)");
  return signerFromPrivateKey(k);
}

/** Token the hosted shopping agent pays x402 with (same asset the shop prices in). */
export const X402_TOKEN = X402_ASSET.address as Address;

/** The live (non-revoked) session, for paying x402 from the Altana wallet. */
export function liveSession() {
  const st = load();
  if (!st?.session || st.revokeTx) return undefined;
  return { wallet: st.wallet, session: deserializeSession(st.session as any, sessionSigner()) };
}

/** Agent side: pull exactly `amount` of the budget token from the Altana wallet to `to`. */
export async function pullFromTreasury(to: Address, amount: bigint): Promise<Hash> {
  const st = load();
  if (!st?.session) throw new Error("Altana treasury not set up");
  if (st.revokeTx && process.env.ALTANA_FORCE !== "1") throw new Error("Altana session revoked — agent can no longer spend");
  const session = deserializeSession(st.session as any, sessionSigner());
  const r = await client.execute({
    session,
    calls: [{ to: BUDGET_TOKEN, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] }) }],
  } as any);
  if (r.status !== "CONFIRMED" || !r.transactionHash) {
    throw new Error(`Altana treasury refused payout (status ${r.status}, code ${(r as any).statusCode ?? "?"}) — revoked, capped or expired`);
  }
  return r.transactionHash;
}

// ---------------- CLI: npm run altana <create|grant|status|revoke|pull> ----------------
async function main(cmd = "status") {
  if (cmd === "create") {
    if (load()) throw new Error(`.altana/state.json exists (wallet ${load()!.wallet}); refusing to overwrite`);
    ensureKey("ALTANA_ADMIN_KEY");
    const w = await client.createWallet({ signer: admin() } as any);
    save({ wallet: w.address });
    console.log("Altana wallet:", w.address, `\nFund it with the budget token (${BUDGET_TOKEN}) + a little CELO for relay fees, then run: npm run altana grant`);
  } else if (cmd === "grant") {
    const st = load();
    if (!st) throw new Error("run create first");
    ensureKey("ALTANA_SESSION_KEY");
    const budget = BigInt(process.env.BUDGET_USDT ?? "5200000");
    const days = Number(process.env.DURATION_SECONDS ?? 864000) / 86400;
    const expiry = Math.floor(Date.now() / 1000) + Number(process.env.DURATION_SECONDS ?? 864000);
    const opts = {
      wallet: { address: st.wallet },
      signer: admin(),
      sessionSigner: sessionSigner(),
      permissions: {
        // Allowlist: only `transfer` on the budget token.
        calls: [{ to: BUDGET_TOKEN, signature: "transfer(address,uint256)" }],
        // Cap: the whole campaign budget, once (period longer than the campaign).
        spend: [
          { token: BUDGET_TOKEN, limit: budget, period: days > 28 ? "year" : "month" },
          // Shopping-agent spend over x402, capped per day (skipped when it is the same token as the budget).
          ...(X402_TOKEN.toLowerCase() === BUDGET_TOKEN.toLowerCase() ? [] : [{ token: X402_TOKEN, limit: BigInt(process.env.AGENT_DAILY_CAP ?? "2000000"), period: "day" }]),
        ],
      },
      expiry,
      feeToken: NATIVE_TOKEN,
      // Lets the session pay x402 (ERC-1271 signatures): token→Permit2 approval + signature checkers, same intent.
      x402Tokens: [X402_TOKEN],
    } as any;
    if (process.argv.includes("--quote")) {
      const q: any = await client.quoteGrantSession(opts);
      console.log("Grant quote:", JSON.stringify(q, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
      return;
    }
    const g = await client.grantSession(opts);
    save({ ...st, session: serializeSession(g as any), grantTx: (g as any).transactionHash, expiry, revokeTx: undefined });
    console.log("Session granted:", (g as any).status, "tx", (g as any).transactionHash, "\nSet ALTANA=on in .env to route payouts through it.");
  } else if (cmd === "revoke") {
    const st = load();
    if (!st?.session) throw new Error("no session");
    const session = deserializeSession(st.session as any, sessionSigner());
    const r = await client.revokeSession({ wallet: { address: st.wallet }, signer: admin(), session } as any);
    save({ ...st, revokeTx: (r as any).transactionHash });
    console.log("Revoked:", (r as any).status, "tx", (r as any).transactionHash);
  } else if (cmd === "pull") {
    // Manual test: pull 0.01 token to the operator.
    const op = process.env.OPERATOR as Address;
    console.log("pull tx", await pullFromTreasury(op, 10_000n));
  } else {
    console.log(load() ?? "no Altana wallet yet (npm run altana create)");
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv[2]).catch((e) => { console.error(e.message ?? e); process.exit(1); });
}
