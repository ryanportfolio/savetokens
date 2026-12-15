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
const SCAN_VERSION = 4;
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
  // STK read clamps (see stkEstimate below): Read calls waiting for their
  // result, and the latest clamp per file path in this transcript.
  const pendingReads = new Map();
  const openClamps = new Map();
  const clamps = [];
  const rl = createInterface({ input: createReadStream(path, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (
      line.includes('"name":"Read"') ||
      (pendingReads.size > 0 && line.includes('"tool_result"') && [...pendingReads.keys()].some((id) => line.includes(id)))
    ) {
      try {
        const blocks = JSON.parse(line)?.message?.content;
        for (const block of Array.isArray(blocks) ? blocks : []) {
          if (block?.type === "tool_use" && block.name === "Read") {
            pendingReads.set(block.id, normPath(block.input?.file_path));
          } else if (block?.type === "tool_result" && pendingReads.has(block.tool_use_id)) {
            const file = pendingReads.get(block.tool_use_id);
            pendingReads.delete(block.tool_use_id);
            const body = blockText(block.content);
            const clamp = STK_CLAMP.exec(body);
            if (clamp) {
              const rec = { fileBytes: Number(clamp[1]) * 1024, outline: body.length, back: 0 };
              clamps.push(rec);
              openClamps.set(file, rec);
            } else if (openClamps.has(file) && !block.is_error) {
              openClamps.get(file).back += body.length;
            }
          }
        }
      } catch {
        // A cut-off line carries no countable read.
      }
    }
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
  // Per clamp: the share of the file that later reads brought back (capped at
  // the whole file; Read output carries line-number prefixes, so this counts a
  // little high), and the share that stayed out after the outline and that
  // read-back.
  let stkKept = 0;
  let stkMostBack = 0;
  for (const c of clamps) {
    if (!(c.fileBytes > 0)) continue;
    const back = Math.min(1, c.back / c.fileBytes);
    stkKept += Math.max(0, 1 - back - Math.min(1, c.outline / c.fileBytes));
    if (back >= 0.6) stkMostBack++;
  }
  return { caveman, out, text, replies: seen.size, stkN: clamps.length, stkKept, stkMostBack };
}

// ---------- STK estimates: what a read clamp leaves out ----------
// STK replaces an oversized file read with a short outline. Two figures, both
// estimates with no before-and-after on the bill:
// 1. outline size: 1 - outline bytes / file bytes per clamp, median, from
//    STK's own log (%LOCALAPPDATA%\stk\stats.jsonl), all clients.
// 2. what stays out in the end: per clamp seen in a Claude Code transcript,
//    1 - outline share - share of the file that later Read calls on the same
//    file brought back; mean over clamps. Codex sessions are not covered.
// Neither counts the extra turn a clamp costs.
const STK_CLAMP = /stk clamp: .*?, ([\d.]+) KB, \d+ lines/;
const STK_STATS_FILE = join(process.env.LOCALAPPDATA || join(homedir(), ".local", "share"), "stk", "stats.jsonl");
const normPath = (p) => String(p ?? "").replace(/\\/g, "/").toLowerCase();
const blockText = (c) =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((b) => (typeof b?.text === "string" ? b.text : "")).join("\n") : "";

function stkOutlineReduction() {
  const reductions = [];
  for (const line of readFileSync(STK_STATS_FILE, "utf8").split("\n")) {
    if (!line.includes('"clamp"')) continue;
    try {
      const o = JSON.parse(line);
      if (o.kind === "clamp" && o.file_bytes > 0 && o.sent_bytes >= 0) reductions.push(1 - Math.min(1, o.sent_bytes / o.file_bytes));
    } catch {
      // Skip a cut-off line.
    }
  }
  reductions.sort((a, b) => a - b);
  return { clamps: reductions.length, median: reductions.length ? reductions[Math.floor((reductions.length - 1) / 2)] : 0 };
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
  const stk = { followedClamps: 0, kept: 0, mostBack: 0 };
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
    stk.followedClamps += rec.stkN;
    stk.kept += rec.stkKept;
    stk.mostBack += rec.stkMostBack;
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
  return {
    caveman: { sessions, replies, outputTokens, proseChars, charsPerToken: CHARS_PER_TOKEN, proseShare: Number(proseShare.toFixed(4)) },
    stk,
  };
}

const scanned = await cavemanEstimate();
const caveman = scanned.caveman;
// An empty scan (missing or unreadable projects folder, or a changed log
// format) must not publish zeros: stop before the snapshot is written.
if (!(caveman.sessions > 0) || !(caveman.outputTokens > 0) || !(caveman.proseChars > 0)) {
  throw new Error(`caveman scan found ${caveman.sessions} sessions, ${caveman.outputTokens} output tokens and ${caveman.proseChars} text characters; refusing to write an empty snapshot`);
}

// STK figures. A missing STK log or a scan with no clamps stops the export:
// the site must not print a percentage with nothing behind it.
const outline = stkOutlineReduction();
if (!(outline.clamps > 0) || !(scanned.stk.followedClamps > 0)) {
  throw new Error(`STK scan found ${outline.clamps} logged clamps and ${scanned.stk.followedClamps} clamps in transcripts; refusing to write the STK figures`);
}
const stk = {
  outlineClamps: outline.clamps,
  outlineReductionMedian: Number(outline.median.toFixed(4)),
  followedClamps: scanned.stk.followedClamps,
  keptOutMean: Number((scanned.stk.kept / scanned.stk.followedClamps).toFixed(4)),
  readMostBackShare: Number((scanned.stk.mostBack / scanned.stk.followedClamps).toFixed(4)),
};

const snapshot = { snapshotDate, caveman, stk };

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_FILE, JSON.stringify(snapshot, null, 2) + "\n");
console.log(
  `snapshot ${snapshotDate}: reply text ${(caveman.proseShare * 100).toFixed(1)}% of ${caveman.outputTokens} output tokens over ${caveman.sessions} sessions; STK outline ${(stk.outlineReductionMedian * 100).toFixed(1)}% smaller (${stk.outlineClamps} clamps), ${(stk.keptOutMean * 100).toFixed(1)}% kept out (${stk.followedClamps} clamps) -> ${OUT_FILE}`
);
