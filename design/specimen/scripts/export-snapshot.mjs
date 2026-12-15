// export-snapshot.mjs - write data/snapshot.json from Claude Code session logs.
// Output holds two things: snapshotDate (local YYYY-MM-DD) and the caveman
// estimate, summed from ~/.claude/projects/**/*.jsonl. Both are estimates, not
// measured savings: no before-and-after on the bill exists yet.
// RTK `rtk gain` readings were withdrawn on 2026-12-15 and are no longer read.
// No dependencies beyond Node built-ins.

import { writeFileSync, mkdirSync, readFileSync, existsSync, readdirSync, statSync, createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(HERE, "..", "data");
const OUT_FILE = join(OUT_DIR, "snapshot.json");

// Local date, YYYY-MM-DD. The snapshot is stamped with the day it was taken.
const now = new Date();
const snapshotDate = [
  now.getFullYear(),
  String(now.getMonth() + 1).padStart(2, "0"),
  String(now.getDate()).padStart(2, "0"),
].join("-");

// ---------- Caveman estimate: how much of the output is chat prose ----------
// A reply style can only shorten chat prose. This measures how big that part
// is: characters in assistant text blocks, converted at an assumed
// CHARS_PER_TOKEN, as a share of all assistant output tokens (which also cover
// tool-call arguments and thinking). Summed from Claude Code session
// transcripts (~/.claude/projects/**/*.jsonl), counting only sessions where the
// caveman style was active. The conversion rate is assumed and no
// before-and-after exists, so the figure stays [E].
// The earlier "~50% saved" estimate was withdrawn on 2026-12-15: it treated
// every output token as prose and assumed a 2x baseline.
const CHARS_PER_TOKEN = 3.5;
const SCAN_VERSION = 3;
const PROJECTS_DIR = process.env.CLAUDE_PROJECTS_DIR || join(homedir(), ".claude", "projects");
const CACHE_FILE = join(
  process.env.LOCALAPPDATA || join(homedir(), ".local", "share"),
  "savetokens-refresh-cache.json"
);

function listJsonl(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) listJsonl(p, out);
    else if (e.isFile() && e.name.endsWith(".jsonl")) out.push(p);
  }
  return out;
}

async function scanFile(path) {
  // One pass. Caveman counts as active only on an explicit activation record
  // (session-start hook default or a Skill invocation), not a mere mention:
  // the skill's name appears in every session's available-skills listing.
  // Assistant usage lines repeat per content block, so tokens are deduped by
  // message id before summing.
  let caveman = false;
  let out = 0;
  let text = 0;
  const seen = new Set();
  const rl = createInterface({ input: createReadStream(path, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!caveman) {
      const lower = line.toLowerCase();
      if (lower.includes("active session default: caveman") || lower.includes("launching skill: caveman")) {
        caveman = true;
      }
    }
    if (line.includes('"type":"assistant"')) {
      const m = line.match(/"output_tokens":\s*(\d+)/);
      if (!m) continue;
      // Notices the app writes itself ("No response requested.") are not model output.
      if (line.includes('"model":"<synthetic>"')) continue;
      // Text blocks: a message's blocks arrive on separate lines, so count
      // them on every line, before the per-message token dedupe below.
      if (line.includes('"type":"text"')) {
        try {
          const record = JSON.parse(line);
          // A user or tool-result line can quote transcript text that looks
          // like an assistant record; only real assistant records count.
          if (record?.type !== "assistant") continue;
          const content = record?.message?.content;
          if (Array.isArray(content)) {
            for (const block of content) {
              if (block?.type === "text" && typeof block.text === "string") text += block.text.length;
            }
          }
        } catch {
          // A cut-off line carries no countable text.
        }
      }
      const id = line.match(/"id":\s*"(msg_[^"]+)"/);
      const key = id ? id[1] : `line-${seen.size}-${m[1]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out += Number(m[1]);
    }
  }
  return { caveman, out, text, replies: seen.size };
}

async function cavemanEstimate() {
  let cache = {};
  try {
    if (existsSync(CACHE_FILE)) cache = JSON.parse(readFileSync(CACHE_FILE, "utf8"));
  } catch {
    cache = {};
  }
  const next = {};
  let outputTokens = 0;
  let proseChars = 0;
  let replies = 0;
  let sessions = 0;
  for (const file of listJsonl(PROJECTS_DIR)) {
    let st;
    try {
      st = statSync(file);
    } catch {
      continue;
    }
    const key = file;
    const hit = cache[key];
    let rec;
    // SCAN_VERSION changes whenever scanFile counts differently, so records
    // cached by older logic are rescanned.
    if (hit && hit.v === SCAN_VERSION && hit.mtimeMs === st.mtimeMs && hit.size === st.size) rec = hit;
    else {
      try {
        rec = { v: SCAN_VERSION, mtimeMs: st.mtimeMs, size: st.size, ...(await scanFile(file)) };
      } catch {
        continue;
      }
    }
    next[key] = rec;
    if (rec.caveman && rec.out > 0) {
      outputTokens += rec.out;
      proseChars += rec.text;
      replies += rec.replies;
      sessions++;
    }
  }
  try {
    writeFileSync(CACHE_FILE, JSON.stringify(next));
  } catch {
    // Cache is an optimization only; a failed write must not block the export.
  }
  const proseShare = outputTokens > 0 ? proseChars / CHARS_PER_TOKEN / outputTokens : 0;
  return { sessions, replies, outputTokens, proseChars, charsPerToken: CHARS_PER_TOKEN, proseShare: Number(proseShare.toFixed(4)) };
}

const caveman = await cavemanEstimate();
// An empty scan (missing or unreadable projects folder, or a changed log
// format) must not publish zeros: stop before the snapshot is written.
if (!(caveman.sessions > 0) || !(caveman.outputTokens > 0) || !(caveman.proseChars > 0)) {
  throw new Error(`caveman scan found ${caveman.sessions} sessions, ${caveman.outputTokens} output tokens and ${caveman.proseChars} text characters; refusing to write an empty snapshot`);
}

const snapshot = { snapshotDate, caveman };

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_FILE, JSON.stringify(snapshot, null, 2) + "\n");
console.log(
  `snapshot ${snapshotDate}: reply text ${(caveman.proseShare * 100).toFixed(1)}% of ${caveman.outputTokens} output tokens over ${caveman.sessions} sessions -> ${OUT_FILE}`
);
