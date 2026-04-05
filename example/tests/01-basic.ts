/**
 * Test 01: Basic Message Request
 * Tests: text messages, system prompts, stop reasons, usage tracking
 */
import Anthropic from "@anthropic-ai/sdk";
import { client } from "./client";

async function testSimpleMessage() {
  console.log("\n[01-1] Simple text message...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 256,
    messages: [{ role: "user", content: "Say: HELLO_WORLD" }],
  });

  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text block");
  if (!text.text.includes("HELLO_WORLD")) throw new Error("Wrong content: " + text.text);

  console.log(`   stop_reason: ${response.stop_reason}`);
  console.log(`   input_tokens: ${response.usage.input_tokens}`);
  console.log(`   output_tokens: ${response.usage.output_tokens}`);
  console.log("   PASS");
}

async function testSystemPrompt() {
  console.log("\n[01-2] System prompt...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 64,
    system: "You are a helpful assistant that always speaks like a pirate.",
    messages: [{ role: "user", content: "Say hello." }],
  });

  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text block");
  if (response.stop_reason !== "end_turn") throw new Error("Expected end_turn");
  console.log(`   response: "${text.text.trim().slice(0, 60)}"`);
  console.log("   PASS");
}

async function testStopReason() {
  console.log("\n[01-3] Stop reason end_turn...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 128,
    messages: [{ role: "user", content: "What is 2+2?" }],
  });
  if (response.stop_reason !== "end_turn") throw new Error("Expected end_turn, got: " + response.stop_reason);
  console.log("   PASS");
}

async function testUsageTracking() {
  console.log("\n[01-4] Usage token tracking...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 128,
    messages: [{ role: "user", content: "What is 1+1?" }],
  });
  if (!response.usage) throw new Error("No usage object");
  if (typeof response.usage.input_tokens !== "number" || response.usage.input_tokens <= 0)
    throw new Error("Invalid input_tokens: " + response.usage.input_tokens);
  if (typeof response.usage.output_tokens !== "number" || response.usage.output_tokens <= 0)
    throw new Error("Invalid output_tokens: " + response.usage.output_tokens);
  console.log(`   input_tokens: ${response.usage.input_tokens}, output_tokens: ${response.usage.output_tokens}`);
  console.log("   PASS");
}

async function testResponseMetadata() {
  console.log("\n[01-5] Response metadata (id, model, type)...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 32,
    messages: [{ role: "user", content: "hi" }],
  });
  if (!response.id || !response.id.startsWith("msg_")) throw new Error("Invalid id: " + response.id);
  if (response.type !== "message") throw new Error("Expected type=message, got: " + response.type);
  if (!response.model) throw new Error("No model in response");
  console.log(`   id: ${response.id.slice(0, 20)}..., model: ${response.model}`);
  console.log("   PASS");
}

async function testTemperature() {
  console.log("\n[01-6] Temperature parameter...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 32,
    temperature: 0,
    messages: [{ role: "user", content: "What is 1+1? Answer with just the number." }],
  });
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text block");
  if (!text.text.includes("2")) throw new Error("Wrong answer: " + text.text);
  console.log("   PASS");
}

async function run() {
  console.log("=== 01: Basic Message Tests ===");
  await testSimpleMessage();
  await testSystemPrompt();
  await testStopReason();
  await testUsageTracking();
  await testResponseMetadata();
  await testTemperature();
  console.log("\n=== ALL BASIC TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
