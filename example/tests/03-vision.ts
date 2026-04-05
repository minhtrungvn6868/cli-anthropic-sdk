/**
 * Test 03: Vision (Images)
 * Tests: base64 image, URL image, multi-content messages
 * Note: proxy may not forward binary image data — tests verify API accepts the format
 */
import Anthropic from "@anthropic-ai/sdk";
import { client } from "./client";

// 10x10 red PNG (valid, large enough for Anthropic API)
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP4z8CAB+GTG8HSALfKY52fTcuYAAAAAElFTkSuQmCC";

async function testBase64ImageAccepted() {
  console.log("\n[03-1] Base64 image — API accepts multi-content message...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 64,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: "image/png", data: TINY_PNG_BASE64 },
          },
          { type: "text", text: "Describe this image in 5 words or less." },
        ],
      },
    ],
  });

  if (response.stop_reason !== "end_turn") throw new Error("stop_reason: " + response.stop_reason);
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text response");
  console.log(`   response: "${text.text.trim().slice(0, 80)}"`);
  console.log("   PASS");
}

async function testUrlImageAccepted() {
  console.log("\n[03-2] URL image — API accepts image URL format...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 64,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "url",
              url: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/47/PNG_transparency_demonstration_1.png/280px-PNG_transparency_demonstration_1.png",
            },
          },
          { type: "text", text: "What do you see? One sentence." },
        ],
      },
    ],
  });

  if (response.stop_reason !== "end_turn") throw new Error("stop_reason: " + response.stop_reason);
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text response");
  console.log(`   response: "${text.text.trim().slice(0, 80)}"`);
  console.log("   PASS");
}

async function testMixedContentMessage() {
  console.log("\n[03-3] Mixed content (text + image) — message structure accepted...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 64,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "Context: I'm sharing an image." },
          { type: "image", source: { type: "base64", media_type: "image/png", data: TINY_PNG_BASE64 } },
          { type: "text", text: "What can you tell me?" },
        ],
      },
    ],
  });

  if (response.stop_reason !== "end_turn") throw new Error("stop_reason: " + response.stop_reason);
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text response");
  console.log(`   response: "${text.text.trim().slice(0, 80)}"`);
  console.log("   PASS");
}

async function run() {
  console.log("=== 03: Vision Tests ===");
  await testBase64ImageAccepted();
  await testUrlImageAccepted();
  await testMixedContentMessage();
  console.log("\n=== ALL VISION TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
