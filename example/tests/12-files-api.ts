/**
 * Test 12: Files API (@anthropic-ai/sdk)
 * Tests: upload file, use file in message (document), list files, delete file
 * Also tests: upload image file, use via file_id in vision message
 *
 * SDK auto-adds "files-api-2025-04-14" beta header when using client.beta.files.*
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import Anthropic, { toFile } from "@anthropic-ai/sdk";
import { client } from "./client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function writeTempFile(name: string, content: string): string {
  const filePath = path.join(__dirname, name);
  fs.writeFileSync(filePath, content, "utf8");
  return filePath;
}

function deleteTempFile(filePath: string) {
  try { fs.unlinkSync(filePath); } catch {}
}

// Minimal valid PNG (10x10 red square)
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP4z8CAB+GTG8HSALfKY52fTcuYAAAAAElFTkSuQmCC";

async function uploadFile(filePath: string, filename: string, mimeType: string): Promise<string> {
  const uploaded = await client.beta.files.upload({
    file: await toFile(fs.createReadStream(filePath), filename, { type: mimeType }),
  });
  return uploaded.id;
}

async function deleteFile(fileId: string) {
  try { await client.beta.files.delete(fileId); } catch {}
}

// ---------------------------------------------------------------------------
// 12-1: Upload a plain text file and reference it in a message
// ---------------------------------------------------------------------------
async function testUploadTextFile() {
  console.log("\n[12-1] Upload text file → use as document in message...");

  const tmpPath = writeTempFile("_tmp_test12.txt", "SECRET_KEYWORD: BANANA_SPLIT\n");
  let fileId: string | undefined;

  try {
    fileId = await uploadFile(tmpPath, "test-doc.txt", "text/plain");
    if (!fileId || !fileId.startsWith("file_")) throw new Error("Bad file id: " + fileId);
    console.log(`   uploaded file_id: ${fileId}`);

    const response = await client.beta.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 64,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "document",
              source: { type: "file", file_id: fileId },
            } as any,
            { type: "text", text: "What is the SECRET_KEYWORD value in this document? Reply with just the value." },
          ],
        },
      ],
      betas: ["files-api-2025-04-14"],
    });

    const text = response.content.find((b) => b.type === "text") as any;
    if (!text) throw new Error("No text block in response");
    if (!text.text.includes("BANANA_SPLIT"))
      throw new Error("Expected BANANA_SPLIT, got: " + text.text.slice(0, 100));

    console.log(`   response: "${text.text.trim().slice(0, 80)}"`);
    console.log("   PASS");
  } finally {
    deleteTempFile(tmpPath);
    if (fileId) await deleteFile(fileId);
  }
}

// ---------------------------------------------------------------------------
// 12-2: Upload a PNG image and reference via file_id in vision message
// ---------------------------------------------------------------------------
async function testUploadImageFile() {
  console.log("\n[12-2] Upload PNG image → use via file_id in vision message...");

  const tmpPath = path.join(__dirname, "_tmp_test12.png");
  fs.writeFileSync(tmpPath, Buffer.from(TINY_PNG_BASE64, "base64"));
  let fileId: string | undefined;

  try {
    fileId = await uploadFile(tmpPath, "test-image.png", "image/png");
    if (!fileId || !fileId.startsWith("file_")) throw new Error("Bad file id: " + fileId);
    console.log(`   uploaded file_id: ${fileId}`);

    const response = await client.beta.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 64,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "file", file_id: fileId },
            } as any,
            { type: "text", text: "Describe this image in 5 words or less." },
          ],
        },
      ],
      betas: ["files-api-2025-04-14"],
    });

    const text = response.content.find((b) => b.type === "text") as any;
    if (!text) throw new Error("No text block in response");
    console.log(`   response: "${text.text.trim().slice(0, 80)}"`);
    console.log("   PASS");
  } finally {
    deleteTempFile(tmpPath);
    if (fileId) await deleteFile(fileId);
  }
}

// ---------------------------------------------------------------------------
// 12-3: List files — uploaded file appears in listing
// ---------------------------------------------------------------------------
async function testListFiles() {
  console.log("\n[12-3] List files — verify file appears after upload...");

  const tmpPath = writeTempFile("_tmp_test12_list.txt", "List test content\n");
  let fileId: string | undefined;

  try {
    fileId = await uploadFile(tmpPath, "list-test.txt", "text/plain");
    console.log(`   uploaded file_id: ${fileId}`);

    const listing = await client.beta.files.list();
    if (!listing.data || !Array.isArray(listing.data))
      throw new Error("Expected listing.data array");

    const found = listing.data.find((f) => f.id === fileId);
    if (!found) throw new Error(`Uploaded file ${fileId} not found in listing`);

    console.log(`   found in listing: ${found.id}`);
    console.log("   PASS");
  } finally {
    deleteTempFile(tmpPath);
    if (fileId) await deleteFile(fileId);
  }
}

// ---------------------------------------------------------------------------
// 12-4: Delete file — returns success
// ---------------------------------------------------------------------------
async function testDeleteFile() {
  console.log("\n[12-4] Delete file — file removed from storage...");

  const tmpPath = writeTempFile("_tmp_test12_del.txt", "Delete me\n");
  let fileId: string | undefined;

  try {
    fileId = await uploadFile(tmpPath, "delete-test.txt", "text/plain");
    console.log(`   uploaded file_id: ${fileId}`);

    await client.beta.files.delete(fileId);
    console.log(`   deleted: ${fileId}`);
    fileId = undefined; // already deleted

    console.log("   PASS");
  } finally {
    deleteTempFile(tmpPath);
    if (fileId) await deleteFile(fileId);
  }
}

// ---------------------------------------------------------------------------
// 12-5: Multiple files — upload two, reference both in one message
// ---------------------------------------------------------------------------
async function testMultipleFilesInMessage() {
  console.log("\n[12-5] Multiple files — two documents in one message...");

  const tmp1 = writeTempFile("_tmp_test12_a.txt", "File A contains: ALPHA_VALUE\n");
  const tmp2 = writeTempFile("_tmp_test12_b.txt", "File B contains: BETA_VALUE\n");
  const fileIds: string[] = [];

  try {
    fileIds.push(await uploadFile(tmp1, "file-a.txt", "text/plain"));
    fileIds.push(await uploadFile(tmp2, "file-b.txt", "text/plain"));
    console.log(`   uploaded: ${fileIds.join(", ")}`);

    const response = await client.beta.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 128,
      messages: [
        {
          role: "user",
          content: [
            { type: "document", source: { type: "file", file_id: fileIds[0] } } as any,
            { type: "document", source: { type: "file", file_id: fileIds[1] } } as any,
            { type: "text", text: "List the values from File A and File B. Format: A=<value>, B=<value>" },
          ],
        },
      ],
      betas: ["files-api-2025-04-14"],
    });

    const text = response.content.find((b) => b.type === "text") as any;
    if (!text) throw new Error("No text block");
    if (!text.text.includes("ALPHA_VALUE") || !text.text.includes("BETA_VALUE"))
      throw new Error("Expected both values. Got: " + text.text.slice(0, 150));

    console.log(`   response: "${text.text.trim().slice(0, 100)}"`);
    console.log("   PASS");
  } finally {
    deleteTempFile(tmp1);
    deleteTempFile(tmp2);
    for (const id of fileIds) await deleteFile(id);
  }
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
async function run() {
  console.log("=== 12: Files API Tests (@anthropic-ai/sdk) ===");

  await testUploadTextFile();
  await testUploadImageFile();
  await testListFiles();
  await testDeleteFile();
  await testMultipleFilesInMessage();

  console.log("\n=== ALL FILES API TESTS PASSED ===\n");
}

run().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
