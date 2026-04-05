/**
 * Test 04: Tool Use
 * Note: proxy uses TerminalClaudeAdapter — claude handles tools internally via MCP.
 * Client sends tools definitions; claude calls them and returns final text answer.
 * No tool_use/tool_result round-trip exposed to client.
 */
import { client } from "./client";

const weatherTool = {
  name: "get_weather",
  description: "Get current weather for a city",
  input_schema: {
    type: "object",
    properties: {
      city: { type: "string", description: "City name" },
      unit: { type: "string", enum: ["celsius", "fahrenheit"] },
    },
    required: ["city"],
  },
};

const calcTool = {
  name: "calculate",
  description: "Perform basic arithmetic",
  input_schema: {
    type: "object",
    properties: {
      expression: { type: "string", description: "Math expression like '2+3'" },
    },
    required: ["expression"],
  },
};

async function testToolCall() {
  console.log("\n[04-1] Tool call — claude answers about weather...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 256,
    tools: [weatherTool] as any,
    messages: [{ role: "user", content: "What's the weather in Tokyo?" }],
  });

  if (response.stop_reason !== "end_turn") throw new Error("Expected end_turn, got: " + response.stop_reason);
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text response");
  console.log(`   response: "${text.text.trim().slice(0, 80)}"`);
  console.log("   PASS");
}

async function testCalcTool() {
  console.log("\n[04-2] Calc tool — claude answers math question...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 256,
    tools: [calcTool] as any,
    messages: [{ role: "user", content: "What is 42 * 7?" }],
  });

  if (response.stop_reason !== "end_turn") throw new Error("Expected end_turn, got: " + response.stop_reason);
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text response");
  console.log(`   response: "${text.text.trim().slice(0, 80)}"`);
  console.log("   PASS");
}

async function testMultipleTools() {
  console.log("\n[04-3] Multiple tools available — claude answers...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 256,
    tools: [weatherTool, calcTool] as any,
    messages: [{ role: "user", content: "What's the weather in Paris?" }],
  });

  if (response.stop_reason !== "end_turn") throw new Error("Expected end_turn, got: " + response.stop_reason);
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text response");
  console.log(`   response: "${text.text.trim().slice(0, 80)}"`);
  console.log("   PASS");
}

async function run() {
  console.log("=== 04: Tool Use Tests ===");
  await testToolCall();
  await testCalcTool();
  await testMultipleTools();
  console.log("\n=== ALL TOOL TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
