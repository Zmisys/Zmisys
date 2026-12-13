// Smoke test: starts a fake superbot API on localhost, runs the MCP server against it,
// and checks the handshake, tool list, both tools, and the missing-key error.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const serverPath = fileURLToPath(new URL("../server/index.mjs", import.meta.url));
const seen = [];
const fake = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    seen.push({ url: req.url, auth: req.headers.authorization, body });
    res.setHeader("Content-Type", "application/json");
    if (req.headers.authorization !== "Bearer sbc_test") {
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: { message: "unauthorized" } }));
    }
    if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "superbot" }, { id: "superbot-omni" }] }));
    if (req.url === "/v1/chat/completions") {
      const b = JSON.parse(body);
      return res.end(JSON.stringify({ choices: [{ message: { content: `echo:${b.model}:${b.messages.at(-1).content}` } }] }));
    }
    res.statusCode = 404; res.end(JSON.stringify({ error: { message: "not found" } }));
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${fake.address().port}/v1`;

async function session(env, requests) {
  const child = spawn(process.execPath, [serverPath], { env: { PATH: process.env.PATH, ...env }, stdio: ["pipe", "pipe", "inherit"] });
  let out = "";
  child.stdout.on("data", (c) => (out += c));
  for (const r of requests) child.stdin.write(JSON.stringify(r) + "\n");
  child.stdin.end();
  await new Promise((r) => child.on("close", r));
  const byId = {};
  for (const line of out.trim().split("\n")) { const m = JSON.parse(line); byId[m.id] = m; }
  return byId;
}

const reqs = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
  { jsonrpc: "2.0", id: 2, method: "tools/list" },
  { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "superbot_models", arguments: {} } },
  { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "superbot_chat", arguments: { prompt: "hi" } } },
];

const ok = await session({ SUPERBOT_API_KEY: "sbc_test", SUPERBOT_BASE_URL: base, OPENAI_API_KEY: "must-not-be-used" }, reqs);
assert.equal(ok[1].result.serverInfo.name, "superbot-api");
assert.deepEqual(ok[2].result.tools.map((t) => t.name), ["superbot_models", "superbot_chat"]);
assert.equal(ok[3].result.content[0].text, "superbot\nsuperbot-omni");
assert.equal(ok[4].result.content[0].text, "echo:superbot:hi");
assert.ok(seen.every((s) => s.auth === "Bearer sbc_test"), "only SUPERBOT_API_KEY is sent");

const noKey = await session({ SUPERBOT_BASE_URL: base }, reqs);
assert.equal(noKey[3].result.isError, true);
assert.match(noKey[3].result.content[0].text, /SUPERBOT_API_KEY is not set/);

const badKey = await session({ SUPERBOT_API_KEY: "sbc_wrong", SUPERBOT_BASE_URL: base }, reqs);
assert.equal(badKey[4].result.isError, true);
assert.match(badKey[4].result.content[0].text, /401: unauthorized/);

fake.close();
console.log("smoke test passed: handshake, tool list, both tools, missing key, bad key");
