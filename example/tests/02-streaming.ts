/**
 * Test 02: Streaming
 * Tests: text streaming, event types, finalMessage()
 */
import Anthropic from "@anthropic-ai/sdk";
import { client } from "./client";

async function testBasicStreaming() {
  console.log("\n[02-1] Basic streaming...");
  const stream = client.messages.stream({
    model: "claude-opus-4-6",
    max_tokens: 128,
    messages: [{ role: "user", content: "Count from 1 to 5, comma separated." }],
  });

  let text = "";
  let eventCount = 0;
  for await (const event of stream) {
    eventCount++;
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      text += event.delta.text;
    }
  }

  if (!text) throw new Error("No streamed text");
  if (eventCount < 3) throw new Error("Too few events: " + eventCount);
  console.log(`   events: ${eventCount}, text: "${text.trim().slice(0, 50)}..."`);
  console.log("   PASS");
}

async function testFinalMessage() {
  console.log("\n[02-2] finalMessage() helper...");
  const stream = client.messages.stream({
    model: "claude-opus-4-6",
    max_tokens: 64,
    messages: [{ role: "user", content: "Say: FINAL_MSG_OK" }],
  });

  // Consume stream
  for await (const _ of stream) {}
  const final = await stream.finalMessage();

  if (final.stop_reason !== "end_turn") throw new Error("stop_reason: " + final.stop_reason);
  if (!final.usage || !final.usage.output_tokens) throw new Error("No usage");
  const text = final.content.find((b) => b.type === "text");
  if (!text || text.type !== "text" || !text.text.includes("FINAL_MSG_OK"))
    throw new Error("Wrong final text: " + (text as any)?.text);
  console.log(`   usage.output_tokens: ${final.usage.output_tokens}`);
  console.log("   PASS");
}

async function testStreamEvents() {
  console.log("\n[02-3] Stream event lifecycle...");
  const stream = client.messages.stream({
    model: "claude-opus-4-6",
    max_tokens: 64,
    messages: [{ role: "user", content: "Say: EVENT_TEST" }],
  });

  const seenEvents = new Set<string>();
  for await (const event of stream) {
    seenEvents.add(event.type);
  }

  const required = ["message_start", "content_block_start", "content_block_delta", "content_block_stop", "message_delta", "message_stop"];
  for (const e of required) {
    if (!seenEvents.has(e)) throw new Error(`Missing event: ${e}`);
  }
  console.log(`   events seen: ${[...seenEvents].join(", ")}`);
  console.log("   PASS");
}

async function testStreamOnText() {
  console.log("\n[02-4] stream.on('text') callback...");
  const stream = client.messages.stream({
    model: "claude-opus-4-6",
    max_tokens: 64,
    messages: [{ role: "user", content: "Say: ON_TEXT_OK" }],
  });

  let accumulated = "";
  stream.on("text", (delta) => { accumulated += delta; });

  for await (const _ of stream) {}

  if (!accumulated.includes("ON_TEXT_OK")) throw new Error("on(text) got: " + accumulated);
  console.log("   PASS");
}

async function run() {
  console.log("=== 02: Streaming Tests ===");
  await testBasicStreaming();
  await testFinalMessage();
  await testStreamEvents();
  await testStreamOnText();
  console.log("\n=== ALL STREAMING TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
