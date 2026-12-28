#!/usr/bin/env node
// Zero-dependency MCP server (stdio, newline-delimited JSON-RPC) for the superbot.gg API.
// Reads SUPERBOT_API_KEY and SUPERBOT_BASE_URL only; it never touches OPENAI_* or ANTHROPIC_*.
import { createInterface } from "node:readline";

const BASE = (process.env.SUPERBOT_BASE_URL || "https://api.superbot.gg/v1").replace(/\/+$/, "");
const KEY = process.env.SUPERBOT_API_KEY || "";
const TIMEOUT_MS = Number(process.env.SUPERBOT_TIMEOUT_MS || 120000);

const TOOLS = [
  {
    name: "superbot_models",
    description: "List the model ids this superbot.gg key can call.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "superbot_chat",
    description:
      "Send a prompt to a model on the superbot.gg API and return its reply. Use when the user asks for an answer from superbot or from another model through superbot.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "The user message to send." },
        model: { type: "string", description: "Model id. Default: superbot." },
        system: { type: "string", description: "Optional system instruction." },
        max_tokens: { type: "integer", minimum: 1, description: "Optional cap on reply length." },
      },
      required: ["prompt"],
      additionalProperties: false,
    },
  },
];

async function api(path, body) {
  if (!KEY || KEY === "sbc_YOUR_KEY") {
    throw new Error("SUPERBOT_API_KEY is not set. Export your sbc_ key in your shell profile and restart Claude Code.");
  }
  const res = await fetch(BASE + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!res.ok) {
    const msg = data?.error?.message || text.slice(0, 500) || res.statusText;
    throw new Error(`superbot API ${res.status}: ${msg}`);
  }
  if (data === null) throw new Error("superbot API returned a non-JSON reply.");
  return data;
}

async function callTool(name, args = {}) {
  if (name === "superbot_models") {
    const data = await api("/models");
    const ids = (data.data || []).map((m) => m.id).filter(Boolean);
    return ids.length ? ids.join("\n") : JSON.stringify(data);
  }
  if (name === "superbot_chat") {
    if (typeof args.prompt !== "string" || !args.prompt.trim()) throw new Error("prompt is required.");
    const messages = [];
    if (args.system) messages.push({ role: "system", content: String(args.system) });
    messages.push({ role: "user", content: args.prompt });
    const body = { model: args.model || "superbot", messages };
    if (Number.isInteger(args.max_tokens)) body.max_tokens = args.max_tokens;
    const data = await api("/chat/completions", body);
    const content = data.choices?.[0]?.message?.content;
    return typeof content === "string" && content ? content : JSON.stringify(data);
  }
  throw new Error(`Unknown tool: ${name}`);
}

const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");

async function handle(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  try {
    if (method === "initialize") {
      return send({
        jsonrpc: "2.0", id,
        result: {
          protocolVersion: params?.protocolVersion || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "superbot-api", version: "0.1.0" },
        },
      });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    if (method === "tools/call") {
      try {
        const text = await callTool(params?.name, params?.arguments);
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } });
      } catch (err) {
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: String(err.message || err) }], isError: true } });
      }
    }
    if (isRequest) send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (err) {
    if (isRequest) send({ jsonrpc: "2.0", id, error: { code: -32603, message: String(err.message || err) } });
  }
}

const pending = new Set();
const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch {
    return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  const p = handle(msg).finally(() => pending.delete(p));
  pending.add(p);
});
rl.on("close", async () => { await Promise.allSettled([...pending]); process.exit(0); });
