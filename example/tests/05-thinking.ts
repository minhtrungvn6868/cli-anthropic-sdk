/**
 * Test 05: Extended Thinking / Adaptive Thinking
 * Tests: adaptive thinking on Opus 4.6, thinking blocks in response, thinking with streaming
 */
import Anthropic from "@anthropic-ai/sdk";
import { client } from "./client";

async function testAdaptiveThinking() {
  console.log("\n[05-1] Adaptive thinking (Opus 4.6)...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 8000,
    thinking: { type: "adaptive" },
    messages: [{ role: "user", content: "What is the sum of angles in a triangle? Brief answer." }],
  });

  // May or may not have thinking blocks — adaptive decides
  const thinkingBlocks = response.content.filter((b) => b.type === "thinking");
  const textBlocks = response.content.filter((b) => b.type === "text");
  if (textBlocks.length === 0) throw new Error("No text block in response");

  console.log(`   thinking blocks: ${thinkingBlocks.length}, text blocks: ${textBlocks.length}`);
  const text = textBlocks[0];
  if (text.type === "text") console.log(`   answer: "${text.text.trim().slice(0, 80)}"`);
  console.log("   PASS");
}

async function testAdaptiveThinkingHardProblem() {
  console.log("\n[05-2] Adaptive thinking on hard problem...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    messages: [
      {
        role: "user",
        content: "A bat and ball cost $1.10 total. The bat costs $1.00 more than the ball. How much does the ball cost? Show your reasoning.",
      },
    ],
  });

  const textBlocks = response.content.filter((b) => b.type === "text");
  if (textBlocks.length === 0) throw new Error("No text block");
  const text = textBlocks[0];
  if (text.type !== "text") throw new Error("Not text type");
  if (!text.text.includes("5") && !text.text.toLowerCase().includes("five")) {
    throw new Error("Wrong answer (expected $0.05): " + text.text.slice(0, 100));
  }
  console.log(`   reasoning found: ${response.content.some((b) => b.type === "thinking")}`);
  console.log("   PASS");
}

async function testAdaptiveThinkingWithEffort() {
  console.log("\n[05-3] Adaptive thinking + effort parameter...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 8000,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium" },
    messages: [{ role: "user", content: "What is 15% of 80?" }],
  });

  const textBlocks = response.content.filter((b) => b.type === "text");
  if (textBlocks.length === 0) throw new Error("No text block");
  const text = textBlocks[0];
  if (text.type !== "text" || !text.text.includes("12")) {
    throw new Error("Wrong answer: " + (text as any).text?.slice(0, 80));
  }
  console.log("   PASS");
}

async function testAdaptiveThinkingStreaming() {
  console.log("\n[05-4] Adaptive thinking with streaming...");
  const stream = client.messages.stream({
    model: "claude-opus-4-6",
    max_tokens: 8000,
    thinking: { type: "adaptive" },
    messages: [{ role: "user", content: "Is 17 a prime number? Yes or no." }],
  });

  let hasThinkingDelta = false;
  let hasTextDelta = false;

  for await (const event of stream) {
    if (event.type === "content_block_delta") {
      if (event.delta.type === "thinking_delta") hasThinkingDelta = true;
      if (event.delta.type === "text_delta") hasTextDelta = true;
    }
  }

  const final = await stream.finalMessage();
  const textBlocks = final.content.filter((b) => b.type === "text");
  if (textBlocks.length === 0) throw new Error("No text in final message");

  console.log(`   thinking_delta seen: ${hasThinkingDelta}, text_delta seen: ${hasTextDelta}`);
  console.log("   PASS");
}

async function run() {
  console.log("=== 05: Thinking Tests ===");
  await testAdaptiveThinking();
  await testAdaptiveThinkingHardProblem();
  await testAdaptiveThinkingWithEffort();
  await testAdaptiveThinkingStreaming();
  console.log("\n=== ALL THINKING TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
