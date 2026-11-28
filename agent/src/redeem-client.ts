// Customer side: a Self agent signs and sends a redeem request.
// usage: AGENT_KEY=0x.. npx tsx src/redeem-client.ts NEW2000 0xRecipient [http://localhost:8787]
import "dotenv/config";
import { SelfAgent } from "@selfxyz/agent-sdk";
import { NETWORK } from "./config.js";

const [code, recipient, base = "http://localhost:8787"] = process.argv.slice(2);
const key = process.env.AGENT_KEY;
const body = JSON.stringify({ code, recipient });

const res = key
  ? await new SelfAgent({ privateKey: key, network: NETWORK }).fetch(`${base}/redeem`, {
      method: "POST", headers: { "content-type": "application/json" }, body,
    })
  : await fetch(`${base}/redeem`, { method: "POST", headers: { "content-type": "application/json" }, body }); // unsigned "farmer"
console.log(res.status, await res.json());
