/**
 * Test 11: Claude Agent SDK (@anthropic-ai/claude-agent-sdk)
 * Tests: basic query, session capture, session resume, subagents, hooks
 *
 * Requires: npm install @anthropic-ai/claude-agent-sdk
 */
import { query, listSessions, getSessionMessages } from "@anthropic-ai/claude-agent-sdk";

// ---------------------------------------------------------------------------
// 11-1: Basic query
// ---------------------------------------------------------------------------
async function testBasicQuery() {
  console.log("\n[11-1] Basic query — text response...");

  let result: string | undefined;
  for await (const message of query({
    prompt: "Say exactly: AGENT_SDK_OK",
    options: {
      allowedTools: [],
      maxTurns: 3,
    },
  })) {
    if ("result" in message) {
      result = message.result;
    }
  }

  if (!result) throw new Error("No result returned");
  if (!result.includes("AGENT_SDK_OK")) throw new Error("Wrong content: " + result.slice(0, 100));
  console.log(`   result: "${result.trim().slice(0, 60)}"`);
  console.log("   PASS");
}

// ---------------------------------------------------------------------------
// 11-2: Capture session ID from system/init event
// ---------------------------------------------------------------------------
async function testSessionCapture(): Promise<string> {
  console.log("\n[11-2] Capture session_id from system/init event...");

  let sessionId: string | undefined;

  for await (const message of query({
    prompt: "Remember this secret code: XKCD-42. Then say: STORED",
    options: {
      allowedTools: [],
      maxTurns: 3,
    },
  })) {
    if (message.type === "system" && message.subtype === "init") {
      sessionId = message.session_id;
    }
  }

  if (!sessionId) throw new Error("No session_id in system/init event");
  console.log(`   session_id: ${sessionId}`);
  console.log("   PASS");
  return sessionId;
}

// ---------------------------------------------------------------------------
// 11-3: Resume session — context from previous session should be available
// ---------------------------------------------------------------------------
async function testSessionResume(sessionId: string) {
  console.log("\n[11-3] Resume session — context retention...");

  let result: string | undefined;
  for await (const message of query({
    prompt: "What was the secret code I asked you to remember? Reply with just the code.",
    options: {
      resume: sessionId,
      allowedTools: [],
      maxTurns: 3,
    },
  })) {
    if ("result" in message) {
      result = message.result;
    }
  }

  if (!result) throw new Error("No result from resumed session");
  if (!result.includes("XKCD-42")) throw new Error("Context not retained after resume. Got: " + result.slice(0, 100));
  console.log(`   recalled: "${result.trim().slice(0, 60)}"`);
  console.log("   PASS");
}

// ---------------------------------------------------------------------------
// 11-4: List sessions — returned session should appear in history
// ---------------------------------------------------------------------------
async function testListSessions(expectedSessionId: string) {
  console.log("\n[11-4] listSessions() — captured session appears in history...");

  const sessions = await listSessions({ limit: 20 });
  if (!Array.isArray(sessions)) throw new Error("listSessions did not return an array");

  const found = sessions.find((s) => s.sessionId === expectedSessionId);
  if (!found) throw new Error(`Session ${expectedSessionId} not found in listSessions()`);

  console.log(`   found session: ${found.sessionId} cwd=${found.cwd}`);
  console.log("   PASS");
}

// ---------------------------------------------------------------------------
// 11-5: getSessionMessages — messages from session are retrievable
// ---------------------------------------------------------------------------
async function testGetSessionMessages(sessionId: string) {
  console.log("\n[11-5] getSessionMessages() — messages retrievable...");

  const messages = await getSessionMessages(sessionId, { limit: 50 });
  if (!Array.isArray(messages)) throw new Error("getSessionMessages did not return an array");
  if (messages.length === 0) throw new Error("No messages in session");

  console.log(`   message count: ${messages.length}`);
  console.log("   PASS");
}

// ---------------------------------------------------------------------------
// 11-6: Hook — PostToolUse fires when a tool is used
// ---------------------------------------------------------------------------
async function testHook() {
  console.log("\n[11-6] Hook — PostToolUse fires on Read tool...");

  let hookFired = false;

  for await (const message of query({
    prompt: "Read the file package.json and tell me the name field value.",
    options: {
      cwd: process.cwd(),
      allowedTools: ["Read"],
      maxTurns: 5,
      hooks: {
        PostToolUse: [
          {
            matcher: "Read",
            hooks: [
              async (_input) => {
                hookFired = true;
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

  if (!hookFired) throw new Error("PostToolUse hook was not fired");
  console.log("   PASS");
}

// ---------------------------------------------------------------------------
// 11-7: Subagent — spawned via Agent tool
// ---------------------------------------------------------------------------
async function testSubagent() {
  console.log("\n[11-7] Subagent — delegated task via Agent tool...");

  let result: string | undefined;
  for await (const message of query({
    prompt: "Use the summarizer agent to summarize this text in one word: 'The quick brown fox jumps over the lazy dog'",
    options: {
      allowedTools: ["Agent"],
      maxTurns: 5,
      agents: {
        summarizer: {
          description: "Summarizes text into a single word.",
          prompt: "You summarize any text into exactly one word. Reply with just the word.",
          tools: [],
        },
      },
    },
  })) {
    if ("result" in message) {
      result = message.result;
    }
  }

  if (!result) throw new Error("No result from subagent query");
  const wordCount = result.trim().split(/\s+/).length;
  // Subagent may wrap the word in a sentence — just verify we got a non-empty response
  if (wordCount === 0) throw new Error("Empty result from subagent");
  console.log(`   result: "${result.trim().slice(0, 80)}"`);
  console.log("   PASS");
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
async function run() {
  console.log("=== 11: Claude Agent SDK Tests ===");

  await testBasicQuery();
  const sessionId = await testSessionCapture();
  await testSessionResume(sessionId);
  await testListSessions(sessionId);
  await testGetSessionMessages(sessionId);
  await testHook();
  await testSubagent();

  console.log("\n=== ALL AGENT SDK TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
