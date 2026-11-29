// Claim page backend: Nonce registers a Self agent for the customer (wallet-free), they scan the QR
// with the Self app, then Nonce's server signs the redeem request with that agent's key.
// A returning human who registers a second agent trips the 1-agent-per-human limit → rejected onchain.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { isAddress } from "viem";
import { SelfAgent, requestRegistration } from "@selfxyz/agent-sdk";
import { NETWORK, config } from "./config.js";

type Job = { status: "scan" | "redeeming" | "done" | "error"; scanUrl?: string; deepLink?: string; agentId?: number; result?: unknown; error?: string };
const jobs = new Map<string, Job>();
const KEYS = fileURLToPath(new URL("../../.self/agents/", import.meta.url));

export function mountClaimFlow(app: Express) {
  app.post("/api/claim", async (req, res) => {
    const { code, recipient } = req.body ?? {};
    if (typeof code !== "string" || !code || !isAddress(recipient)) {
      return res.status(400).json({ error: "Enter the promo code and a valid Celo wallet address." });
    }
    try {
      const session = await requestRegistration({ mode: "wallet-free", network: NETWORK });
      const id = randomUUID();
      jobs.set(id, { status: "scan", scanUrl: session.scanUrl, deepLink: session.deepLink });
      res.json({ id, scanUrl: session.scanUrl, deepLink: session.deepLink, expiresAt: session.expiresAt });

      (async () => {
        const job = jobs.get(id)!;
        try {
          const { agentId, agentAddress } = await session.waitForCompletion({ timeoutMs: 15 * 60_000 });
          const key = await session.exportKey();
          fs.mkdirSync(KEYS, { recursive: true });
          fs.writeFileSync(`${KEYS}${agentAddress}.key`, key, { mode: 0o600 });
          Object.assign(job, { status: "redeeming", agentId });
          const agent = new SelfAgent({ privateKey: key, network: NETWORK });
          const r = await agent.fetch(`http://localhost:${config.port}/redeem`, {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ code, recipient }),
          });
          Object.assign(job, { status: "done", result: await r.json() });
        } catch (e: any) {
          Object.assign(job, { status: "error", error: e.message ?? String(e) });
        }
      })();
    } catch (e: any) {
      res.status(502).json({ error: `Self registration unavailable: ${e.message ?? e}` });
    }
  });

  app.get("/api/claim/:id", (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).json({ error: "unknown claim" });
    res.json(job);
  });
}
