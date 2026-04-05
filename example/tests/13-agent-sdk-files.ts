/**
 * Test 13: Agent SDK — File Operations (@anthropic-ai/claude-agent-sdk)
 * Tests: agent reads a local file, agent writes a file, agent processes file content,
 *        agent reads multiple files, hook fires on file Read
 *
 * The Agent SDK doesn't call Files API directly — it uses its built-in
 * Read/Write/Edit tools to work with files on the local filesystem.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { query } from "@anthropic-ai/claude-agent-sdk";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function tmpPath(name: string) {
  return path.join(__dirname, name);
}

function writeTmp(name: string, content: string): string {
  const p = tmpPath(name);
  fs.writeFileSync(p, content, "utf8");
  return p;
}

function readTmp(name: string): string {
  return fs.readFileSync(tmpPath(name), "utf8");
}

function deleteTmp(name: string) {
  try { fs.unlinkSync(tmpPath(name)); } catch {}
}

// ---------------------------------------------------------------------------
// 13-1: Agent reads a local file and returns its content
// ---------------------------------------------------------------------------
async function testAgentReadsFile() {
  console.log("\n[13-1] Agent reads local file...");

  const fileName = "_tmp_agent13_read.txt";
  writeTmp(fileName, "MAGIC_VALUE: CHEETAH_99\n");

  let result: string | undefined;
  try {
    for await (const message of query({
      prompt: `Read the file ${tmpPath(fileName)} and tell me the MAGIC_VALUE. Reply with just the value.`,
      options: {
        cwd: __dirname,
        allowedTools: ["Read"],
        maxTurns: 5,
      },
    })) {
      if ("result" in message) result = message.result;
    }

    if (!result) throw new Error("No result");
    if (!result.includes("CHEETAH_99"))
      throw new Error("Expected CHEETAH_99, got: " + result.slice(0, 100));

    console.log(`   result: "${result.trim().slice(0, 80)}"`);
    console.log("   PASS");
  } finally {
    deleteTmp(fileName);
  }
}

// ---------------------------------------------------------------------------
// 13-2: Agent writes a new file
// ---------------------------------------------------------------------------
async function testAgentWritesFile() {
  console.log("\n[13-2] Agent writes a new file...");

  const fileName = "_tmp_agent13_write.txt";
  const filePath = tmpPath(fileName);
  deleteTmp(fileName); // ensure clean start

  try {
    for await (const message of query({
      prompt: `Create a new file at ${filePath} with exactly this content (no extra text): WRITTEN_BY_AGENT`,
      options: {
        cwd: __dirname,
        allowedTools: ["Write"],
        maxTurns: 5,
      },
    })) {
      // consume stream
    }

    if (!fs.existsSync(filePath)) throw new Error("File was not created");
    const content = readTmp(fileName);
    if (!content.includes("WRITTEN_BY_AGENT"))
      throw new Error("File content wrong: " + content.slice(0, 100));

    console.log(`   file content: "${content.trim().slice(0, 60)}"`);
    console.log("   PASS");
  } finally {
    deleteTmp(fileName);
  }
}

// ---------------------------------------------------------------------------
// 13-3: Agent edits an existing file
// ---------------------------------------------------------------------------
async function testAgentEditsFile() {
  console.log("\n[13-3] Agent edits existing file (find-and-replace)...");

  const fileName = "_tmp_agent13_edit.txt";
  writeTmp(fileName, "status: PENDING\nversion: 1\n");
  const filePath = tmpPath(fileName);

  try {
    for await (const message of query({
      prompt: `In the file ${filePath}, replace "PENDING" with "COMPLETED". Use the Edit tool.`,
      options: {
        cwd: __dirname,
        allowedTools: ["Read", "Edit"],
        maxTurns: 5,
      },
    })) {
      // consume stream
    }

    const content = readTmp(fileName);
    if (!content.includes("COMPLETED"))
      throw new Error("Edit did not apply. Content: " + content.slice(0, 100));
    if (content.includes("PENDING"))
      throw new Error("Old value still present. Content: " + content.slice(0, 100));

    console.log(`   file content after edit: "${content.trim().slice(0, 80)}"`);
    console.log("   PASS");
  } finally {
    deleteTmp(fileName);
  }
}

// ---------------------------------------------------------------------------
// 13-4: Agent reads multiple files and compares their contents
// ---------------------------------------------------------------------------
async function testAgentReadsMultipleFiles() {
  console.log("\n[13-4] Agent reads multiple files...");

  const fileA = "_tmp_agent13_a.txt";
  const fileB = "_tmp_agent13_b.txt";
  writeTmp(fileA, "score: 42\n");
  writeTmp(fileB, "score: 87\n");

  let result: string | undefined;
  try {
    for await (const message of query({
      prompt: `Read both files:
- ${tmpPath(fileA)}
- ${tmpPath(fileB)}

Which file has the higher score? Reply with just "A" or "B".`,
      options: {
        cwd: __dirname,
        allowedTools: ["Read"],
        maxTurns: 8,
      },
    })) {
      if ("result" in message) result = message.result;
    }

    if (!result) throw new Error("No result");
    if (!result.includes("B"))
      throw new Error("Expected B (score 87 > 42), got: " + result.slice(0, 80));

    console.log(`   result: "${result.trim().slice(0, 60)}"`);
    console.log("   PASS");
  } finally {
    deleteTmp(fileA);
    deleteTmp(fileB);
  }
}

// ---------------------------------------------------------------------------
// 13-5: Hook fires on file Read — track which files agent accessed
// ---------------------------------------------------------------------------
async function testHookTracksFileReads() {
  console.log("\n[13-5] Hook — track files read by agent...");

  const fileName = "_tmp_agent13_hook.txt";
  writeTmp(fileName, "hook test content: HOOK_FIRED_OK\n");
  const filePath = tmpPath(fileName);

  const readPaths: string[] = [];

  try {
    for await (const message of query({
      prompt: `Read the file ${filePath} and tell me what it says.`,
      options: {
        cwd: __dirname,
        allowedTools: ["Read"],
        maxTurns: 5,
        hooks: {
          PostToolUse: [
            {
              matcher: "Read",
              hooks: [
                async (input: any) => {
                  const fp = input?.tool_input?.file_path ?? input?.tool_input?.path ?? "unknown";
                  readPaths.push(fp);
                  return {};
                },
              ],
            },
          ],
        },
      },
    })) {
      // consume stream
    }

    if (readPaths.length === 0) throw new Error("PostToolUse hook never fired");
    console.log(`   files read by agent: ${readPaths.join(", ")}`);
    console.log("   PASS");
  } finally {
    deleteTmp(fileName);
  }
}

// ---------------------------------------------------------------------------
// 13-6: Agent processes a JSON file and extracts a value
// ---------------------------------------------------------------------------
async function testAgentProcessesJsonFile() {
  console.log("\n[13-6] Agent reads and processes JSON file...");

  const fileName = "_tmp_agent13_data.json";
  writeTmp(fileName, JSON.stringify({
    project: "test-suite",
    config: { target: "ELEPHANT_42", enabled: true },
  }, null, 2));
  const filePath = tmpPath(fileName);

  let result: string | undefined;
  try {
    for await (const message of query({
      prompt: `Read the JSON file at ${filePath}. What is the value of config.target? Reply with just the value.`,
      options: {
        cwd: __dirname,
        allowedTools: ["Read"],
        maxTurns: 5,
      },
    })) {
      if ("result" in message) result = message.result;
    }

    if (!result) throw new Error("No result");
    if (!result.includes("ELEPHANT_42"))
      throw new Error("Expected ELEPHANT_42, got: " + result.slice(0, 100));

    console.log(`   result: "${result.trim().slice(0, 80)}"`);
    console.log("   PASS");
  } finally {
    deleteTmp(fileName);
  }
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
async function run() {
  console.log("=== 13: Agent SDK File Operations Tests ===");

  await testAgentReadsFile();
  await testAgentWritesFile();
  await testAgentEditsFile();
  await testAgentReadsMultipleFiles();
  await testHookTracksFileReads();
  await testAgentProcessesJsonFile();

  console.log("\n=== ALL AGENT SDK FILE TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
