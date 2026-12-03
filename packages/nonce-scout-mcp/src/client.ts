// Client for Scout: a customer's agent asks a research question, paying over x402 from its own wallet,
// with a Self Agent ID signature on every request so Nonce can count the purchase against the human behind it.
// Standalone (no Nonce server config), so it can run inside anyone's MCP client.
import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { getAddress, type Hex } from "viem";
import { SelfAgent } from "@selfxyz/agent-sdk";

export type ScoutOptions = {
  scout: string;                      // e.g. https://scout.nonce.app
  network: "mainnet" | "testnet";
  payerKey: Hex;                      // wallet that pays x402 (USDC or USD₮; can be the Self agent key itself)
  agentKey?: string;                  // Self Agent ID key; omit = unverified agent (pays, earns no rewards)
  promo?: string;                     // e.g. WELCOME3
  currency?: string;                  // reward currency: cNGN | wBRL | wARS | wMXN | wCOP
  recipient?: string;                 // where rewards go (default: the payer wallet)
  maxPerQuery?: string;               // spend limit per query in token units (default 0.10)
};

const ASSET = {
  mainnet: { network: "eip155:42220", asset: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", usdc: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C", rpc: "https://forno.celo.org" },
  testnet: { network: "eip155:11142220", asset: "0x01C5C0122039549AD1493B8220cABEdD739BC44E", usdc: "0x01C5C0122039549AD1493B8220cABEdD739BC44E", rpc: "https://forno.celo-sepolia.celo-testnet.org" },
} as const;

export function scoutClient(o: ScoutOptions) {
  const net = ASSET[o.network];
  const payer = privateKeyToAccount(o.payerKey);
  const self = o.agentKey ? new SelfAgent({ privateKey: o.agentKey, network: o.network }) : undefined;
  const recipient = o.recipient ?? payer.address;

  // Fresh Self signature on every attempt (the x402 retry included).
  const signedFetch: typeof fetch = async (input, init) => {
    const req = new Request(input as any, init);
    const body = req.method === "GET" ? undefined : await req.clone().text();
    const headers = new Headers(req.headers);
    if (self) for (const [k, v] of Object.entries(await self.signRequest(req.method, req.url, body))) headers.set(k, v);
    if (o.promo) headers.set("x-promo-code", o.promo);
    if (o.currency) headers.set("x-reward-currency", o.currency);
    headers.set("x-promo-recipient", recipient);
    return fetch(req.url, { method: req.method, headers, body });
  };

  const client = new x402Client();
  client.setSpendControls({
    allowedAssets: [...new Set([net.usdc, net.asset])].map((asset) => ({ network: net.network, asset: getAddress(asset), maxAmountPerPayment: o.maxPerQuery ?? "100000" })),
  } as any);
  client.register("eip155:*", new ExactEvmScheme(payer as any, { rpcUrl: net.rpc } as any));
  const payFetch = wrapFetchWithPayment(signedFetch, client);

  return {
    payer: payer.address,
    recipient,
    verified: !!self,
    info: async () => (await fetch(`${o.scout}/info`)).json(),
    /** Ask one question (one paid x402 call). */
    async ask(question: string) {
      const res = await payFetch(`${o.scout}/research`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }),
      });
      const answer: any = await res.json().catch(() => null);
      const pr = res.headers.get("payment-response");
      const paymentTx: string | undefined = pr ? JSON.parse(Buffer.from(pr, "base64").toString()).transaction : undefined;
      if (!res.ok) throw new Error(answer?.error ?? `Scout returned ${res.status}`);
      return { ...answer, paymentTx };
    },
    /** Poll until the reward for a query is settled (or nothing was earned). */
    async reward(id: string, tries = 40) {
      for (let i = 0; i < tries; i++) {
        const a: any = await (await fetch(`${o.scout}/research/${id}`)).json();
        if (a.reward && a.reward.status !== "processing") return a.reward;
        await new Promise((r) => setTimeout(r, 3000));
      }
      return undefined;
    },
  };
}
