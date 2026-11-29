// Conversational shopping agent (Groq, OpenAI-compatible tool calling).
// It reads the menu, picks the dish, finds and applies the best promo, and places the order through the
// hosted Self agent (x402 payment), under a per-order spend limit. Then it reports the cashback outcome.
//   POST /api/chat { messages: [{role, content}], wallet? } -> { messages, order? }
import type { Express } from "express";
import { isAddress } from "viem";
import { startOrder, getJob, SHOP_URL } from "./claim-flow.js";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = process.env.GROQ_MODEL ?? "openai/gpt-oss-120b";
const MAX_ORDER_USDT = Number(process.env.AGENT_MAX_ORDER_USDT ?? "1"); // spend rule per order
const MAX_STEPS = 6;

const SYSTEM = `You are the customer's personal shopping agent, ordering food from QuickChop (Lagos) on their behalf.
You pay merchants over x402 in USD stablecoins on Celo, and you carry a Self Agent ID that proves a real, unique person is behind you.
How to work:
- Call get_menu before choosing. Pick the dish that best fits what the person asked for; if it's unclear, ask one short question.
- Always call list_promos and apply the best valid code; never invent codes.
- You need the person's Celo wallet address (0x...) for the cashback. If you don't have it, ask for it.
- Never spend more than the spend limit you are given. If the dish costs more, say so and don't order.
- Call place_order once per request. After it, tell the person to scan the QR with the Self app (once, no personal data shared) and that you'll handle the rest.
- When asked about an order, call check_order and explain: x402 payment, whether the cashback was paid (one per real person) or refused, and why.
Be brief and warm. Prices are in USD₮; cashback is ₦2,000 in cNGN.`;

const tools = [
  { type: "function", function: { name: "get_menu", description: "Get QuickChop's menu and price per dish.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "list_promos", description: "List promo codes currently offered by QuickChop and their terms.", parameters: { type: "object", properties: {} } } },
  {
    type: "function", function: {
      name: "place_order", description: "Order a dish for the person, paying over x402 and applying a promo code. Returns an order id and a Self QR to scan.",
      parameters: {
        type: "object", required: ["item", "wallet"],
        properties: {
          item: { type: "string", description: "Menu key, e.g. jollof" },
          promo: { type: "string", description: "Promo code to apply" },
          wallet: { type: "string", description: "Person's Celo wallet (0x...) for the cashback" },
        },
      },
    },
  },
  {
    type: "function", function: {
      name: "check_order", description: "Check an order's status: payment, and whether cashback was paid or refused.",
      parameters: { type: "object", required: ["orderId"], properties: { orderId: { type: "string" } } },
    },
  },
];

type Msg = { role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: any[]; tool_call_id?: string; name?: string };

async function menu() {
  const m = await (await fetch(`${SHOP_URL}/menu`)).json() as { price: string; items: Record<string, string>; promo: string };
  return { ...m, promo: m.promo.split(":")[0].trim() }; // shop sends "CODE: description"
}

async function runTool(name: string, args: any, ctx: { wallet?: string; order?: any }) {
  switch (name) {
    case "get_menu": {
      const m = await menu();
      const usd = Number(m.price) / 1e6;
      return { currency: "USD₮", spendLimit: MAX_ORDER_USDT, dishes: Object.entries(m.items).map(([key, name]) => ({ key, name, price: usd })) };
    }
    case "list_promos": {
      const m = await menu();
      return [{ code: m.promo, terms: "First order per real person (Self-verified): ₦2,000 cashback in cNGN, paid to your wallet. Repeats and bots get no cashback." }];
    }
    case "place_order": {
      const m = await menu();
      if (!m.items[args.item]) return { error: `Unknown dish '${args.item}'. Valid: ${Object.keys(m.items).join(", ")}` };
      const price = Number(m.price) / 1e6;
      if (price > MAX_ORDER_USDT) return { error: `Costs ${price} USD₮, above the spend limit of ${MAX_ORDER_USDT}.` };
      const wallet = isAddress(args.wallet ?? "") ? args.wallet : ctx.wallet;
      if (!wallet || !isAddress(wallet)) return { error: "Need the person's Celo wallet address (0x...)." };
      if (args.promo && args.promo.trim().toUpperCase() !== m.promo.toUpperCase()) return { error: `Promo '${args.promo}' is not valid. Use list_promos.` };
      const { id, job } = await startOrder({ item: args.item, wallet, promo: m.promo });
      ctx.order = { id, scanUrl: job.scanUrl, deepLink: job.deepLink };
      return { orderId: id, status: "waiting_for_self_scan", item: m.items[args.item], price, promo: m.promo };
    }
    case "check_order": {
      const j = getJob(String(args.orderId));
      if (!j) return { error: "unknown order" };
      const promo = (j.order as any)?.promo;
      const cb = (j.cashback as any)?.result;
      return {
        status: j.status, agentId: j.agentId, x402PaymentTx: j.paymentTx, error: j.error,
        cashback: cb?.status === "paid" ? { paid: true, cngn: Number(cb.cngn) / 1e6 } : promo && !promo.applied ? { paid: false, reason: promo.reason } : j.status === "done" ? (j.cashback as any) : "pending",
      };
    }
  }
  return { error: `unknown tool ${name}` };
}

async function groq(messages: Msg[]) {
  const res = await fetch(GROQ_URL, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({ model: MODEL, messages, tools, tool_choice: "auto", temperature: 0.2 }),
    signal: AbortSignal.timeout(60_000),
  });
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Groq ${res.status}: ${j.error?.message ?? "error"}`);
  return j.choices[0].message as Msg;
}

export function mountShoppingAgent(app: Express) {
  app.post("/api/chat", async (req, res) => {
    if (!process.env.GROQ_API_KEY) return res.status(503).json({ error: "Shopping agent not configured (GROQ_API_KEY)." });
    const history: Msg[] = (Array.isArray(req.body?.messages) ? req.body.messages : [])
      .filter((m: any) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .slice(-20).map((m: any) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    const wallet = isAddress(req.body?.wallet ?? "") ? req.body.wallet : undefined;
    const ctx: { wallet?: string; order?: any } = { wallet };
    const sys = `${SYSTEM}\nSpend limit per order: ${MAX_ORDER_USDT} USD₮.${wallet ? `\nThe person's wallet: ${wallet}` : ""}`;
    const messages: Msg[] = [{ role: "system", content: sys }, ...history];
    const steps: { tool: string; args: any; result: any }[] = [];
    try {
      for (let i = 0; i < MAX_STEPS; i++) {
        const msg = await groq(messages);
        messages.push(msg);
        if (!msg.tool_calls?.length) break;
        for (const call of msg.tool_calls) {
          let args: any = {};
          try { args = JSON.parse(call.function.arguments || "{}"); } catch {}
          const result = await runTool(call.function.name, args, ctx).catch((e) => ({ error: e.message }));
          steps.push({ tool: call.function.name, args, result });
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
        }
      }
      const reply = [...messages].reverse().find((m) => m.role === "assistant" && m.content)?.content ?? "Done.";
      res.json({ reply, steps, order: ctx.order });
    } catch (e: any) {
      res.status(502).json({ error: e.message });
    }
  });
}
