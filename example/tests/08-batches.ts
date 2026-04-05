/**
 * Test 08: Message Batches API
 * Tests: create batch, retrieve status, poll for completion, retrieve results
 */
import Anthropic from "@anthropic-ai/sdk";
import { client } from "./client";

async function testCreateBatch() {
  console.log("\n[08-1] Create a batch...");
  const batch = await client.messages.batches.create({
    requests: [
      {
        custom_id: "q1",
        params: {
          model: "claude-opus-4-6",
          max_tokens: 64,
          messages: [{ role: "user", content: "What is 1+1? Just the number." }],
        },
      },
      {
        custom_id: "q2",
        params: {
          model: "claude-opus-4-6",
          max_tokens: 64,
          messages: [{ role: "user", content: "What is 2+2? Just the number." }],
        },
      },
    ],
  });

  if (!batch.id) throw new Error("No batch ID");
  if (!["in_progress", "validating"].includes(batch.processing_status)) {
    throw new Error("Unexpected status: " + batch.processing_status);
  }
  console.log(`   batch_id: ${batch.id}`);
  console.log(`   status: ${batch.processing_status}`);
  console.log(`   requests: ${batch.request_counts.processing + batch.request_counts.succeeded + batch.request_counts.errored + batch.request_counts.expired}`);
  return batch.id;
}

async function testPollAndRetrieve(batchId: string) {
  console.log("\n[08-2] Poll batch until ended...");
  const MAX_WAIT = 120_000; // 2 minutes
  const POLL_INTERVAL = 5_000;
  const start = Date.now();

  let batch;
  while (true) {
    batch = await client.messages.batches.retrieve(batchId);
    console.log(`   status: ${batch.processing_status} (${Math.round((Date.now() - start) / 1000)}s)`);
    if (batch.processing_status === "ended") break;
    if (Date.now() - start > MAX_WAIT) throw new Error("Batch timed out after 2 min");
    await new Promise((r) => setTimeout(r, POLL_INTERVAL));
  }

  console.log(`   final counts: succeeded=${batch.request_counts.succeeded}, errored=${batch.request_counts.errored}`);
  if (batch.request_counts.errored > 0) throw new Error("Some requests errored");
  if (batch.request_counts.succeeded !== 2) throw new Error("Expected 2 succeeded, got: " + batch.request_counts.succeeded);
  console.log("   PASS");
}

async function testRetrieveResults(batchId: string) {
  console.log("\n[08-3] Retrieve batch results...");
  const results: Record<string, string> = {};

  for await (const result of await client.messages.batches.results(batchId)) {
    if (result.result.type === "succeeded") {
      const text = result.result.message.content.find((b) => b.type === "text");
      if (text && text.type === "text") {
        results[result.custom_id] = text.text.trim();
      }
    } else if (result.result.type === "errored") {
      throw new Error(`Request ${result.custom_id} errored: ${result.result.error.type}`);
    }
  }

  if (!results["q1"]) throw new Error("Missing q1 result");
  if (!results["q2"]) throw new Error("Missing q2 result");
  if (!results["q1"].includes("2")) throw new Error("Wrong q1 answer: " + results["q1"]);
  if (!results["q2"].includes("4")) throw new Error("Wrong q2 answer: " + results["q2"]);

  console.log(`   q1: "${results["q1"]}", q2: "${results["q2"]}"`);
  console.log("   PASS");
}

async function testListBatches() {
  console.log("\n[08-4] List batches...");
  const page = await client.messages.batches.list({ limit: 5 });
  if (!Array.isArray(page.data)) throw new Error("Expected data array");
  console.log(`   found ${page.data.length} recent batches`);
  console.log("   PASS");
}

async function run() {
  console.log("=== 08: Batch Tests ===");
  const batchId = await testCreateBatch();
  await testPollAndRetrieve(batchId);
  await testRetrieveResults(batchId);
  await testListBatches();
  console.log("\n=== ALL BATCH TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
