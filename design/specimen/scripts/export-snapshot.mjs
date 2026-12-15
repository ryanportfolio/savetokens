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

// ---------- Caveman estimate (deliberately lowballed) ----------
// Logged side: assistant output tokens summed from Claude Code session
// transcripts (~/.claude/projects/**/*.jsonl), counting only sessions where the
// caveman style was active. Estimated side: the baseline is assumed to be 2x
// the caveman output, i.e. ~50% prose reduction, so estimated tokens saved
// equals the tokens actually spent. No counterfactual exists; the figure
// stays [E].
const CAVEMAN_REDUCTION = 0.5;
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
      const id = line.match(/"id":\s*"(msg_[^"]+)"/);
      const key = id ? id[1] : `line-${seen.size}-${m[1]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out += Number(m[1]);
    }
  }
  return { caveman, out, replies: seen.size };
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
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) rec = hit;
    else {
      try {
        rec = { mtimeMs: st.mtimeMs, size: st.size, ...(await scanFile(file)) };
      } catch {
        continue;
      }
    }
    next[key] = rec;
    if (rec.caveman && rec.out > 0) {
      outputTokens += rec.out;
      replies += rec.replies;
      sessions++;
    }
  }
  try {
    writeFileSync(CACHE_FILE, JSON.stringify(next));
  } catch {
    // Cache is an optimization only; a failed write must not block the export.
  }
  const estSavedTokens = Math.round((outputTokens * CAVEMAN_REDUCTION) / (1 - CAVEMAN_REDUCTION));
  return { sessions, replies, outputTokens, assumedReduction: CAVEMAN_REDUCTION, estSavedTokens };
}

const caveman = await cavemanEstimate();
// An empty scan (missing or unreadable projects folder, or a changed log
// format) must not publish zeros: stop before the snapshot is written.
if (!(caveman.sessions > 0) || !(caveman.outputTokens > 0)) {
  throw new Error(`caveman scan found ${caveman.sessions} sessions and ${caveman.outputTokens} output tokens; refusing to write an empty snapshot`);
}

const snapshot = { snapshotDate, caveman };

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_FILE, JSON.stringify(snapshot, null, 2) + "\n");
console.log(
  `snapshot ${snapshotDate}: caveman est ~${caveman.estSavedTokens} tokens over ${caveman.sessions} sessions -> ${OUT_FILE}`
);
