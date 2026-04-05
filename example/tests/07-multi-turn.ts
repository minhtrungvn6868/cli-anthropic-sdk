/**
 * Test 07: Multi-turn Conversations
 * Tests: stateful conversation, context retention, message history
 */
import Anthropic from "@anthropic-ai/sdk";
import { client } from "./client";

async function testBasicMultiTurn() {
  console.log("\n[07-1] Basic multi-turn conversation...");
  const messages: Anthropic.MessageParam[] = [];

  // Turn 1
  messages.push({ role: "user", content: "My name is TestUser42." });
  const r1 = await client.messages.create({ model: "claude-opus-4-6", max_tokens: 128, messages });
  const t1 = r1.content.find((b) => b.type === "text");
  if (!t1 || t1.type !== "text") throw new Error("No response to turn 1");
  messages.push({ role: "assistant", content: r1.content });

  // Turn 2
  messages.push({ role: "user", content: "What is my name? Answer with just the name." });
  const r2 = await client.messages.create({ model: "claude-opus-4-6", max_tokens: 64, messages });
  const t2 = r2.content.find((b) => b.type === "text");
  if (!t2 || t2.type !== "text") throw new Error("No response to turn 2");
  if (!t2.text.includes("TestUser42")) throw new Error("Context lost! Got: " + t2.text);

  console.log(`   remembered name: "${t2.text.trim()}"`);
  console.log("   PASS");
}

async function testLongConversation() {
  console.log("\n[07-2] Multi-turn with incrementing counter...");
  const messages: Anthropic.MessageParam[] = [];

  // Establish counter
  messages.push({ role: "user", content: "Start a counter at 0. Just say 'Counter: 0'" });
  const r0 = await client.messages.create({ model: "claude-opus-4-6", max_tokens: 32, messages });
  messages.push({ role: "assistant", content: r0.content });

  for (let i = 1; i <= 3; i++) {
    messages.push({ role: "user", content: `Increment the counter by 1. Just say 'Counter: ${i}'` });
    const r = await client.messages.create({ model: "claude-opus-4-6", max_tokens: 32, messages });
    const t = r.content.find((b) => b.type === "text");
    if (!t || t.type !== "text") throw new Error(`No response at step ${i}`);
    if (!t.text.includes(`${i}`)) throw new Error(`Wrong counter at step ${i}: ${t.text}`);
    messages.push({ role: "assistant", content: r.content });
  }

  console.log(`   conversation turns: ${messages.length / 2}`);
  console.log("   PASS");
}

async function testContextRetention() {
  console.log("\n[07-3] Context retention across turns...");
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: "Remember these 3 words: ALPHA, BETA, GAMMA." },
  ];
  const r1 = await client.messages.create({ model: "claude-opus-4-6", max_tokens: 64, messages });
  messages.push({ role: "assistant", content: r1.content });

  messages.push({ role: "user", content: "What was the second word I asked you to remember? Just the word." });
  const r2 = await client.messages.create({ model: "claude-opus-4-6", max_tokens: 32, messages });
  const t2 = r2.content.find((b) => b.type === "text");
  if (!t2 || t2.type !== "text") throw new Error("No response");
  if (!t2.text.toUpperCase().includes("BETA")) throw new Error("Wrong word: " + t2.text);

  console.log(`   recalled: "${t2.text.trim()}"`);
  console.log("   PASS");
}

async function testConsecutiveSameRoleMessages() {
  console.log("\n[07-4] Consecutive same-role messages (allowed)...");
  // API combines consecutive same-role messages — should not error
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: "First question: what is 1+1?" },
    { role: "user", content: "Second question: what is 2+2?" },
  ];
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 128,
    messages,
  });
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No response");
  console.log(`   response: "${text.text.trim().slice(0, 80)}"`);
  console.log("   PASS");
}

async function run() {
  console.log("=== 07: Multi-Turn Tests ===");
  await testBasicMultiTurn();
  await testLongConversation();
  await testContextRetention();
  await testConsecutiveSameRoleMessages();
  console.log("\n=== ALL MULTI-TURN TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
