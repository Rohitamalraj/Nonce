// Scout for web visitors: Nonce hosts a Self-verified agent per visitor.
//   POST /api/scout/session { wallet, currency }  -> { id, status: "scan", scanUrl, deepLink } (or "ready" if reused)
//   GET  /api/scout/session/:id                   -> { status, agentId, rewards }
//   POST /api/scout/ask { session, question }     -> answer + sources + what this query earns
//   GET  /api/scout/answer/:id                    -> answer with its reward status
// The visitor scans once with the Self app; every later question is signed by that agent. Queries are paid over
// x402 from the trial wallet (Altana session when set up) — MCP users pay from their own wallet instead.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { isAddress, type Hex } from "viem";
import { requestRegistration, SelfAgent } from "@selfxyz/agent-sdk";
import { NETWORK } from "./config.js";
import { client as altanaClient, liveSession } from "./altana.js";
import { scoutClient } from "./scout-client.js";
import { eligibility } from "./redemption.js";
import { publicClient } from "./campaign.js";
import { parseAbi, type Address } from "viem";

const SELF_REGISTRY = (process.env.SELF_REGISTRY ?? "0xaC3DF9ABf80d0F5c020C06B04Cced27763355944") as Address;
const REGISTRY_ABI = parseAbi(["function getAgentId(address agentKey) view returns (uint256)"]);

const SCOUT = process.env.SCOUT_URL ?? "http://localhost:8789";
const DIR = fileURLToPath(new URL("../../.self/", import.meta.url));
const STORE = `${DIR}scout-sessions.${NETWORK}.json`;
const PROMO = process.env.PROMO_CODE ?? "WELCOME3";

type Session = { id: string; wallet: string; currency: string; promo?: string; status: "scan" | "ready" | "error"; agentId?: string; agentAddress?: string; scanUrl?: string; deepLink?: string; error?: string; createdAt: number };
const sessions = new Map<string, Session>(
  fs.existsSync(STORE) ? (JSON.parse(fs.readFileSync(STORE, "utf8")) as Session[]).map((s) => [s.id, s]) : [],
);
const persist = () => {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(STORE, JSON.stringify([...sessions.values()].filter((s) => s.status === "ready"), null, 1));
};
const keyFile = (addr: string) => `${DIR}agents/${addr}.key`;

/** Pay one Scout query from the trial wallet, signed by the visitor's Self agent. */
async function ask(s: Session, question: string) {
  const agentKey = fs.readFileSync(keyFile(s.agentAddress!), "utf8").trim();
  const url = `${SCOUT}/research`;
  const body = JSON.stringify({ question });
  const live = process.env.AGENT_PAYS_VIA_ALTANA === "on" ? liveSession() : undefined;
  if (live) {
    const headers: Record<string, string> = {
      "content-type": "application/json", "x-promo-code": s.promo ?? "", "x-reward-currency": s.currency, "x-promo-recipient": s.wallet,
      ...(await new SelfAgent({ privateKey: agentKey, network: NETWORK }).signRequest("POST", url, body)),
    };
    const res = await altanaClient.fetchWithX402({ session: live.session, url, init: { method: "POST", headers, body }, preferRail: process.env.CHAIN_ID === "42220" ? "permit2" : "eip3009" } as any);
    const a: any = await res.json().catch(() => null);
    if (!res.ok) throw new Error(a?.error ?? `Scout returned ${res.status}`);
    const pr = res.headers.get("payment-response");
    return { ...a, paymentTx: pr ? JSON.parse(Buffer.from(pr, "base64").toString()).transaction : undefined, paidFrom: live.wallet };
  }
  const payerKey = (process.env.HOSTED_AGENT_PAYER_KEY || process.env.CUSTOMER_KEY) as Hex;
  if (!payerKey) throw new Error("trial wallet not configured");
  return scoutClient({ scout: SCOUT, network: NETWORK as any, payerKey, agentKey, promo: s.promo || undefined, currency: s.currency, recipient: s.wallet }).ask(question);
}

export function mountScoutWeb(app: Express) {
  app.get("/api/scout/info", async (_req, res) => {
    try { res.json(await (await fetch(`${SCOUT}/info`)).json()); }
    catch { res.status(502).json({ error: "Scout is offline" }); }
  });

  // Free: an agent owner checks their rewards (Self agent id or agent address).
  app.get("/api/rewards/:agent", async (req, res) => {
    try {
      let id = String(req.params.agent);
      if (/^0x[0-9a-fA-F]{40}$/.test(id)) {
        id = String(await publicClient.readContract({ address: SELF_REGISTRY, abi: REGISTRY_ABI, functionName: "getAgentId", args: [id as `0x${string}`] }).catch(() => 0n));
      }
      if (!/^\d+$/.test(id) || id === "0") return res.status(404).json({ error: "No Self agent found for that id or address." });
      res.json({ agentId: id, ...(await eligibility("WELCOME3", BigInt(id))) });
    } catch (e: any) { res.status(400).json({ error: e.shortMessage ?? e.message }); }
  });

  app.post("/api/scout/session", async (req, res) => {
    const { wallet, currency = "cNGN", reuse } = req.body ?? {};
    const promo = String(req.body?.promo ?? "").trim().toUpperCase().slice(0, 32);
    if (!isAddress(wallet ?? "")) return res.status(400).json({ error: "Enter a valid wallet address (0x…) for your rewards." });
    const old = reuse ? sessions.get(String(reuse)) : undefined;
    if (old?.status === "ready") {
      Object.assign(old, { wallet, currency, promo });
      persist();
      return res.json(old);
    }
    try {
      const reg = await requestRegistration({ mode: "wallet-free", network: NETWORK });
      const s: Session = { id: randomUUID(), wallet, currency, promo, status: "scan", scanUrl: reg.scanUrl, deepLink: reg.deepLink, createdAt: Date.now() };
      sessions.set(s.id, s);
      res.json(s);
      (async () => {
        try {
          const { agentId, agentAddress } = await reg.waitForCompletion({ timeoutMs: 15 * 60_000 });
          fs.mkdirSync(`${DIR}agents`, { recursive: true });
          fs.writeFileSync(keyFile(agentAddress), await reg.exportKey(), { mode: 0o600 });
          Object.assign(s, { status: "ready", agentId: String(agentId), agentAddress, scanUrl: undefined, deepLink: undefined });
          persist();
        } catch (e: any) {
          Object.assign(s, { status: "error", error: e.message ?? String(e) });
        }
      })();
    } catch (e: any) {
      res.status(502).json({ error: `Self registration unavailable: ${e.message ?? e}` });
    }
  });

  app.get("/api/scout/session/:id", async (req, res) => {
    const s = sessions.get(String(req.params.id));
    if (!s) return res.status(404).json({ error: "unknown session" });
    const rewards = s.agentId ? await eligibility(s.promo ?? "", BigInt(s.agentId)).catch(() => undefined) : undefined;
    res.json({ ...s, rewards });
  });

  app.post("/api/scout/ask", async (req, res) => {
    const s = sessions.get(String(req.body?.session ?? ""));
    const question = String(req.body?.question ?? "").trim();
    if (!s || s.status !== "ready") return res.status(400).json({ error: "Verify with the Self app first." });
    if (question.length < 3) return res.status(400).json({ error: "Ask a question." });
    try { res.json(await ask(s, question.slice(0, 500))); }
    catch (e: any) { res.status(502).json({ error: e.message }); }
  });

  app.get("/api/scout/answer/:id", async (req, res) => {
    try { res.json(await (await fetch(`${SCOUT}/research/${encodeURIComponent(req.params.id)}`)).json()); }
    catch { res.status(502).json({ error: "Scout is offline" }); }
  });
}
