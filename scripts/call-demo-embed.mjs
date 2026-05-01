#!/usr/bin/env node
/**
 * Calls POST /api/demo/embed-citation-trees (main pipeline trees + DB write).
 * Requires: npm run dev, CICADUS_DEMO_EMBED_SECRET in .env.local
 *
 * Usage:
 *   node scripts/call-demo-embed.mjs [conversationId]
 *   node scripts/call-demo-embed.mjs --fresh
 *
 * If a run fails, the server returns `papers` with citation_tree on completed items.
 * This script saves that to scripts/demo-embed-partial.json and automatically sends it
 * on the next run so only missing trees are built. Use --fresh to ignore that file.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import axios from "axios";
import { PUBLIC_DEMO_CONVERSATION_ID } from "../lib/demo/publicDemoConfig.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PARTIAL_PATH = path.join(__dirname, "demo-embed-partial.json");

function loadEnvLocal() {
  const p = path.join(__dirname, "..", ".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    const key = t.slice(0, eq).trim();
    let val = t.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnvLocal();

const base = (process.env.DEMO_SCRIPT_BASE_URL || "http://127.0.0.1:3000").replace(
  /\/$/,
  ""
);
const secret = process.env.CICADUS_DEMO_EMBED_SECRET;
if (!secret) {
  console.error("Set CICADUS_DEMO_EMBED_SECRET in .env.local (same value in server env).");
  process.exit(1);
}

const args = process.argv.slice(2);
const fresh = args.includes("--fresh");
const cidArg = args.find((a) => a !== "--fresh" && !a.startsWith("--"));
const cid = cidArg || PUBLIC_DEMO_CONVERSATION_ID;

if (fresh && fs.existsSync(PARTIAL_PATH)) {
  fs.unlinkSync(PARTIAL_PATH);
  console.error("Removed demo-embed-partial.json (--fresh).");
}

let papersPayload = undefined;
if (!fresh && fs.existsSync(PARTIAL_PATH)) {
  try {
    const raw = JSON.parse(fs.readFileSync(PARTIAL_PATH, "utf8"));
    if (Array.isArray(raw) && raw.length > 0) {
      papersPayload = raw;
      console.error(
        `Resuming from ${PARTIAL_PATH} (${papersPayload.length} papers; trees already present are skipped).`
      );
    }
  } catch (e) {
    console.error("Could not read demo-embed-partial.json:", e.message);
  }
}

const postBody = {
  conversationId: cid,
  replaceMessages: true,
  ...(papersPayload ? { papers: papersPayload } : {}),
};

let res;
try {
  res = await axios.post(
    `${base}/api/demo/embed-citation-trees`,
    postBody,
    {
      headers: {
        "Content-Type": "application/json",
        "x-cicadus-demo-secret": secret,
      },
      timeout: 900_000,
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      validateStatus: () => true,
    }
  );
} catch (e) {
  console.error("Request failed:", e.message);
  process.exit(1);
}

const ct = res.headers["content-type"] || "";
if (!ct.includes("application/json")) {
  console.error(
    "Expected JSON from /api/demo/embed-citation-trees; got",
    ct,
    "— check middleware allows /api/demo/ without session.\n",
    String(res.data).slice(0, 500)
  );
  process.exit(1);
}

const json = res.data;
console.log(JSON.stringify({ status: res.status, body: json }, null, 2));

if (res.status >= 200 && res.status < 300) {
  if (fs.existsSync(PARTIAL_PATH)) {
    fs.unlinkSync(PARTIAL_PATH);
    console.error("Removed demo-embed-partial.json (run succeeded).");
  }
  process.exit(0);
}

if (res.status === 500 && Array.isArray(json.papers) && json.papers.length > 0) {
  fs.writeFileSync(PARTIAL_PATH, JSON.stringify(json.papers), "utf8");
  console.error(
    `Saved partial state to ${PARTIAL_PATH}. Re-run the same command to continue (or --fresh to start over).`
  );
}
process.exit(1);
