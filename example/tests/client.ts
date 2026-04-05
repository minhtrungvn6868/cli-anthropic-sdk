/**
 * Shared Anthropic client — loads .env from example/ root
 */
import path from "path";
import { fileURLToPath } from "url";
import { config } from "dotenv";

// ESM-safe __dirname
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load .env from example/ directory (one level up from tests/)
config({ path: path.resolve(__dirname, "../.env") });

import Anthropic from "@anthropic-ai/sdk";

export const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
  baseURL: process.env.ANTHROPIC_BASE_URL,
});
