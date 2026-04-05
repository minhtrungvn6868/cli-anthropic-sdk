/**
 * Test 06: Structured Outputs
 * Tests: JSON output with Zod, strict tool use, messages.parse()
 */
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { client } from "./client";

async function testZodStructuredOutput() {
  console.log("\n[06-1] Zod structured output with messages.parse()...");

  const PersonSchema = z.object({
    name: z.string(),
    age: z.number(),
    city: z.string(),
  });

  const response = await client.messages.parse({
    model: "claude-opus-4-6",
    max_tokens: 256,
    messages: [
      {
        role: "user",
        content: "Extract info: Alice is 30 years old and lives in NYC.",
      },
    ],
    output_config: { format: zodOutputFormat(PersonSchema) },
  });

  const parsed = response.parsed_output;
  if (!parsed) throw new Error("parsed_output is null");
  if (parsed.name !== "Alice") throw new Error("Wrong name: " + parsed.name);
  if (parsed.age !== 30) throw new Error("Wrong age: " + parsed.age);
  if (!parsed.city.includes("NYC") && !parsed.city.includes("New York")) throw new Error("Wrong city: " + parsed.city);

  console.log(`   parsed: ${JSON.stringify(parsed)}`);
  console.log("   PASS");
}

async function testNestedSchema() {
  console.log("\n[06-2] Nested Zod schema...");

  const AddressSchema = z.object({
    street: z.string(),
    city: z.string(),
    country: z.string(),
  });

  const CompanySchema = z.object({
    name: z.string(),
    founded: z.number(),
    address: AddressSchema,
    employees: z.number(),
  });

  const response = await client.messages.parse({
    model: "claude-opus-4-6",
    max_tokens: 512,
    messages: [
      {
        role: "user",
        content: "Extract: Acme Corp was founded in 1990, has 500 employees, located at 123 Main St, Springfield, USA.",
      },
    ],
    output_config: { format: zodOutputFormat(CompanySchema) },
  });

  const parsed = response.parsed_output;
  if (!parsed) throw new Error("parsed_output is null");
  if (!parsed.name.toLowerCase().includes("acme")) throw new Error("Wrong company name: " + parsed.name);
  if (parsed.founded !== 1990) throw new Error("Wrong founded year: " + parsed.founded);
  if (!parsed.address || !parsed.address.city) throw new Error("Missing address");

  console.log(`   parsed: ${JSON.stringify(parsed)}`);
  console.log("   PASS");
}

async function testArraySchema() {
  console.log("\n[06-3] Array in Zod schema...");

  const RecipeSchema = z.object({
    name: z.string(),
    ingredients: z.array(z.string()),
    steps: z.array(z.string()),
  });

  const response = await client.messages.parse({
    model: "claude-opus-4-6",
    max_tokens: 512,
    messages: [
      {
        role: "user",
        content: "Give me a simple 2-ingredient recipe for buttered toast with 2 steps.",
      },
    ],
    output_config: { format: zodOutputFormat(RecipeSchema) },
  });

  const parsed = response.parsed_output;
  if (!parsed) throw new Error("parsed_output is null");
  if (!Array.isArray(parsed.ingredients)) throw new Error("ingredients not array");
  if (!Array.isArray(parsed.steps)) throw new Error("steps not array");
  if (parsed.ingredients.length < 1) throw new Error("No ingredients");

  console.log(`   recipe: ${parsed.name}, ${parsed.ingredients.length} ingredients, ${parsed.steps.length} steps`);
  console.log("   PASS");
}

async function testStrictToolUse() {
  console.log("\n[06-4] Strict tool use — claude handles booking via MCP...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 256,
    tools: [
      {
        name: "book_flight",
        description: "Book a flight",
        strict: true,
        input_schema: {
          type: "object",
          properties: {
            destination: { type: "string" },
            passengers: { type: "integer" },
          },
          required: ["destination", "passengers"],
          additionalProperties: false,
        },
      },
    ] as any,
    tool_choice: { type: "tool", name: "book_flight" } as any,
    messages: [{ role: "user", content: "Book 2 tickets to Rome." }],
  });

  if (response.stop_reason !== "end_turn") throw new Error("Expected end_turn, got: " + response.stop_reason);
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text response");
  console.log(`   response: "${text.text.trim().slice(0, 80)}"`);
  console.log("   PASS");
}

async function testOutputConfigFormat() {
  console.log("\n[06-5] output_config.format (raw JSON schema)...");
  const response = await client.messages.create({
    model: "claude-opus-4-6",
    max_tokens: 256,
    messages: [{ role: "user", content: "Return a JSON object with key 'status' set to 'ok' and key 'code' set to 200." }],
    output_config: {
      format: {
        type: "json_schema",
        json_schema: {
          name: "status_response",
          schema: {
            type: "object",
            properties: {
              status: { type: "string" },
              code: { type: "integer" },
            },
            required: ["status", "code"],
            additionalProperties: false,
          },
        },
      },
    },
  });

  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("No text block");
  const parsed = JSON.parse(text.text);
  if (parsed.status !== "ok") throw new Error("Wrong status: " + parsed.status);
  if (parsed.code !== 200) throw new Error("Wrong code: " + parsed.code);
  console.log(`   parsed: ${JSON.stringify(parsed)}`);
  console.log("   PASS");
}

async function run() {
  console.log("=== 06: Structured Output Tests ===");
  await testZodStructuredOutput();
  await testNestedSchema();
  await testArraySchema();
  await testStrictToolUse();
  await testOutputConfigFormat();
  console.log("\n=== ALL STRUCTURED OUTPUT TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
