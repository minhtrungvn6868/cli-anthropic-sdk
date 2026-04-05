/**
 * Master test runner — runs all tests in sequence
 * Usage: npm test  OR  npx tsx test.ts
 */
import path from "path";
import { fileURLToPath } from "url";
import { config } from "dotenv";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(__dirname, ".env") });

import { execSync } from "child_process";
import path from "path";

const tests = [
  { file: "tests/01-basic.ts", name: "Basic Messages" },
  { file: "tests/02-streaming.ts", name: "Streaming" },
  { file: "tests/03-vision.ts", name: "Vision (Images)" },
  { file: "tests/04-tools.ts", name: "Tool Use" },
  { file: "tests/05-thinking.ts", name: "Extended Thinking" },
  { file: "tests/06-structured-outputs.ts", name: "Structured Outputs" },
  { file: "tests/07-multi-turn.ts", name: "Multi-Turn Conversations" },
  { file: "tests/08-batches.ts", name: "Message Batches" },
  { file: "tests/09-error-handling.ts", name: "Error Handling" },
  { file: "tests/11-agent-sdk.ts", name: "Claude Agent SDK" },
];

const args = process.argv.slice(2);
const startFrom = args[0] ? parseInt(args[0]) - 1 : 0; // e.g. "npm test 3" starts from test 03

const results: { name: string; passed: boolean; error?: string }[] = [];

async function run() {
  console.log("╔════════════════════════════════════════════╗");
  console.log("║     Anthropic SDK Full Test Suite          ║");
  console.log("╚════════════════════════════════════════════╝");
  console.log(`Running ${tests.length - startFrom} test suites...\n`);

  for (let i = startFrom; i < tests.length; i++) {
    const test = tests[i];
    console.log(`\n${"=".repeat(50)}`);
    console.log(`[${i + 1}/${tests.length}] ${test.name}`);
    console.log("=".repeat(50));

    try {
      execSync(`npx tsx ${path.join(__dirname, test.file)}`, {
        stdio: "inherit",
        env: process.env,
      });
      results.push({ name: test.name, passed: true });
    } catch (e) {
      const err = e as Error;
      results.push({ name: test.name, passed: false, error: err.message?.slice(0, 100) });
    }
  }

  // Summary
  console.log("\n" + "═".repeat(50));
  console.log("RESULTS SUMMARY");
  console.log("═".repeat(50));
  let passed = 0;
  let failed = 0;
  for (const r of results) {
    const icon = r.passed ? "✓" : "✗";
    const status = r.passed ? "PASS" : "FAIL";
    console.log(`  ${icon} ${r.name.padEnd(30)} ${status}`);
    if (!r.passed && r.error) console.log(`      └─ ${r.error}`);
    r.passed ? passed++ : failed++;
  }
  console.log("═".repeat(50));
  console.log(`  Total: ${passed + failed}  Passed: ${passed}  Failed: ${failed}`);
  console.log("═".repeat(50));

  if (failed > 0) process.exit(1);
}

run().catch((e) => { console.error("Runner error:", e); process.exit(1); });
