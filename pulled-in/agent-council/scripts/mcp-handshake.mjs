// Throwaway MCP stdio handshake: proves a server starts and answers initialize.
// Usage: node pulled-in/agent-council/scripts/mcp-handshake.mjs <command> [args...]
import { spawn } from "node:child_process";

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.error("usage: node mcp-handshake.mjs <command> [args...]");
  process.exit(2);
}

const child = spawn(cmd, args, {
  stdio: ["pipe", "pipe", "pipe"],
  shell: process.platform === "win32",
  windowsHide: true,
});

let buf = "";
let stderr = "";
const seen = [];

child.stderr.on("data", (d) => {
  stderr += d.toString();
});

child.stdout.on("data", (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line.startsWith("{")) continue;
    try {
      seen.push(JSON.parse(line));
    } catch {
      /* ignore non-JSON */
    }
  }
});

function send(msg) {
  child.stdin.write(`${JSON.stringify(msg)}\n`);
}

send({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "autoclaw-probe", version: "1.0.0" },
  },
});

setTimeout(() => {
  send({ jsonrpc: "2.0", method: "notifications/initialized", params: {} });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
}, 4000);

const deadline = setTimeout(() => {
  console.log(JSON.stringify({ ok: false, reason: "timeout", messages: seen.length, stderrTail: stderr.slice(-1500) }, null, 2));
  try { child.kill(); } catch {}
  process.exit(0);
}, 240000);

const poll = setInterval(() => {
  const init = seen.find((m) => m.id === 1);
  const tools = seen.find((m) => m.id === 2);
  if (init && tools) {
    clearInterval(poll);
    clearTimeout(deadline);
    const names = (tools.result?.tools ?? []).map((t) => t.name);
    console.log(
      JSON.stringify(
        {
          ok: true,
          serverInfo: init.result?.serverInfo ?? null,
          protocolVersion: init.result?.protocolVersion ?? null,
          toolCount: names.length,
          tools: names,
          stderrTail: stderr.trim() ? stderr.slice(-600) : "",
        },
        null,
        2,
      ),
    );
    try { child.kill(); } catch {}
    process.exit(0);
  }
  if (init && init.error) {
    clearInterval(poll);
    clearTimeout(deadline);
    console.log(JSON.stringify({ ok: false, reason: "initialize_error", error: init.error, stderrTail: stderr.slice(-1500) }, null, 2));
    try { child.kill(); } catch {}
    process.exit(0);
  }
}, 1000);