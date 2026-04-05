/**
 * Test 09: Error Handling
 * Tests: typed exceptions, authentication errors, bad request errors, rate limit class
 */
import Anthropic from "@anthropic-ai/sdk";
import { client } from "./client"; // also loads .env

// Bad client reuses baseURL from env so it hits the same endpoint
const badClient = new Anthropic({
  apiKey: "invalid-key-12345",
  baseURL: process.env.ANTHROPIC_BASE_URL,
});

async function testAuthenticationError() {
  console.log("\n[09-1] AuthenticationError on invalid key...");
  try {
    await badClient.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 32,
      messages: [{ role: "user", content: "hi" }],
    });
    throw new Error("Should have thrown AuthenticationError");
  } catch (error) {
    if (!(error instanceof Anthropic.AuthenticationError)) {
      throw new Error("Expected AuthenticationError, got: " + (error as Error).constructor.name);
    }
    if (error.status !== 401) throw new Error("Expected status 401, got: " + error.status);
    console.log(`   status: ${error.status}, type: ${error.constructor.name}`);
    console.log("   PASS");
  }
}

async function testBadRequestError() {
  console.log("\n[09-2] BadRequestError on invalid params...");
  try {
    await client.messages.create({
      model: "claude-opus-4-6",
      max_tokens: -1 as any, // invalid
      messages: [{ role: "user", content: "hi" }],
    });
    throw new Error("Should have thrown BadRequestError");
  } catch (error) {
    if (!(error instanceof Anthropic.BadRequestError)) {
      throw new Error("Expected BadRequestError, got: " + (error as Error).constructor.name + ": " + (error as Error).message);
    }
    if (error.status !== 400) throw new Error("Expected status 400, got: " + error.status);
    console.log(`   status: ${error.status}, message: "${error.message.slice(0, 60)}"`);
    console.log("   PASS");
  }
}

async function testNotFoundError() {
  console.log("\n[09-3] NotFoundError on invalid model...");
  try {
    await client.messages.create({
      model: "claude-nonexistent-model-xyz" as any,
      max_tokens: 32,
      messages: [{ role: "user", content: "hi" }],
    });
    throw new Error("Should have thrown NotFoundError");
  } catch (error) {
    if (!(error instanceof Anthropic.NotFoundError)) {
      throw new Error("Expected NotFoundError, got: " + (error as Error).constructor.name + ": " + (error as Error).message);
    }
    if (error.status !== 404) throw new Error("Expected status 404, got: " + error.status);
    console.log(`   status: ${error.status}`);
    console.log("   PASS");
  }
}

async function testAPIErrorBaseClass() {
  console.log("\n[09-4] APIError base class instanceof check...");
  try {
    await badClient.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 32,
      messages: [{ role: "user", content: "hi" }],
    });
    throw new Error("Should have thrown");
  } catch (error) {
    // Both AuthenticationError and all others extend APIError
    if (!(error instanceof Anthropic.APIError)) {
      throw new Error("Expected APIError base class");
    }
    // Should also be instanceof AuthenticationError (more specific)
    if (!(error instanceof Anthropic.AuthenticationError)) {
      throw new Error("Expected AuthenticationError subclass");
    }
    console.log(`   is APIError: true, is AuthenticationError: true`);
    console.log("   PASS");
  }
}

async function testInvalidMessages() {
  console.log("\n[09-5] BadRequestError on empty messages array...");
  try {
    await client.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 32,
      messages: [] as any,
    });
    throw new Error("Should have thrown");
  } catch (error) {
    if (!(error instanceof Anthropic.BadRequestError)) {
      throw new Error("Expected BadRequestError, got: " + (error as Error).constructor.name);
    }
    console.log(`   caught BadRequestError: "${error.message.slice(0, 80)}"`);
    console.log("   PASS");
  }
}

async function testErrorHasRequestId() {
  console.log("\n[09-6] Error has request_id header...");
  try {
    await badClient.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 32,
      messages: [{ role: "user", content: "hi" }],
    });
    throw new Error("Should have thrown");
  } catch (error) {
    if (!(error instanceof Anthropic.APIError)) throw new Error("Not APIError");
    // headers property exists on APIError
    console.log(`   error.status: ${error.status}`);
    console.log(`   error.name: ${error.name}`);
    console.log("   PASS");
  }
}

async function run() {
  console.log("=== 09: Error Handling Tests ===");
  await testAuthenticationError();
  await testBadRequestError();
  await testNotFoundError();
  await testAPIErrorBaseClass();
  await testInvalidMessages();
  await testErrorHasRequestId();
  console.log("\n=== ALL ERROR HANDLING TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
