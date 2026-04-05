/**
 * Test 10: MCP (Model Context Protocol) via proxy
 * Uses mcp_servers param with local HTTP MCP server.
 * Proxy forwards mcp_servers to claude CLI via --mcp-config.
 */
import path from "path";
import { fileURLToPath } from "url";
import { config } from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(__dirname, "../.env") });

const BASE_URL = process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com";
const API_KEY = process.env.ANTHROPIC_API_KEY ?? "";
const MCP_URL = "http://27.0.15.113:8000/mcp";

async function apiCall(body: object): Promise<any> {
  const res = await fetch(`${BASE_URL}/v1/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });
  const json = await res.json() as any;
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(json)}`);
  return json;
}

async function testMcpToolListing() {
  console.log("\n[10-1] MCP server — list godot-docs tools...");

  const response = await apiCall({
    model: "claude-opus-4-6",
    max_tokens: 512,
    mcp_servers: [{ type: "http", name: "godot-docs", url: MCP_URL }],
    messages: [
      { role: "user", content: "What tools do you have from the godot-docs MCP server? List only those." },
    ],
  });

  const text = response.content?.find((b: any) => b.type === "text");
  if (!text) throw new Error("No text block in response");
  if (!text.text.toLowerCase().includes("godot")) throw new Error("godot-docs tools not found in response: " + text.text.slice(0, 100));
  console.log(`   response: "${text.text.trim().slice(0, 200)}"`);
  console.log("   PASS");
}

async function testMcpToolCall() {
  console.log("\n[10-2] MCP tool call — search godot docs...");

  const response = await apiCall({
    model: "claude-opus-4-6",
    max_tokens: 512,
    mcp_servers: [{ type: "http", name: "godot-docs", url: MCP_URL }],
    messages: [
      { role: "user", content: "Use the search_godot_docs tool to search for 'Node' and show me the first result." },
    ],
  });

  const text = response.content?.find((b: any) => b.type === "text");
  if (!text) throw new Error("No text block in response");
  console.log(`   response: "${text.text.trim().slice(0, 200)}"`);
  console.log("   PASS");
}

async function run() {
  console.log("=== 10: MCP Tests ===");
  await testMcpToolListing();
  await testMcpToolCall();
  console.log("\n=== ALL MCP TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
