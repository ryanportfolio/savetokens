// export-snapshot.mjs - write data/snapshot.json from Claude Code session logs.
// Output holds snapshotDate (local YYYY-MM-DD), the caveman estimate summed
// from ~/.claude/projects/**/*.jsonl, and the STK estimates from those same
// transcripts plus STK's own log. All are estimates, not measured savings: no
// before-and-after on the bill exists yet.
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
const SCAN_VERSION = 6;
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
  // STK read clamps (see "STK estimates" below): Read calls waiting for their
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
            if (typeof block.id !== "string" || !block.id || typeof block.input?.file_path !== "string") continue;
            const offset = Number(block.input?.offset);
            pendingReads.set(block.id, { file: normPath(block.input.file_path), start: offset > 0 ? offset : 1 });
            // A Read whose result never arrives (interrupt, crash) must not
            // stay pending forever: keep only the most recent calls.
            if (pendingReads.size > 32) pendingReads.delete(pendingReads.keys().next().value);
          } else if (block?.type === "tool_result" && pendingReads.has(block.tool_use_id)) {
            const { file, start } = pendingReads.get(block.tool_use_id);
            pendingReads.delete(block.tool_use_id);
            const body = blockText(block.content);
            // A clamp is the hook's denial of that Read: an error result that
            // carries the STK header. File content that merely quotes the
            // header is an ordinary read.
            const clamp = block.is_error ? STK_CLAMP.exec(body) : null;
            if (clamp) {
              const rec = { fileBytes: Number(clamp[1]) * 1024, lines: Number(clamp[2]), outline: Buffer.byteLength(body), ranges: [] };
              // The same file clamped again before any read of it is one
              // clamp, not two: drop the earlier, untouched record.
              const prev = openClamps.get(file);
              if (prev && prev.ranges.length === 0) {
                const at = clamps.indexOf(prev);
                if (at >= 0) clamps.splice(at, 1);
              }
              // A size STK reports as 0.0 KB cannot be turned into a share.
              if (rec.fileBytes > 0 && rec.lines > 0) clamps.push(rec);
              openClamps.set(file, rec);
            } else if (openClamps.has(file) && !block.is_error) {
              // Record which lines came back, so the same lines read twice
              // count once. One output line is one file line.
              const count = body.split("\n").length;
              openClamps.get(file).ranges.push([start, start + count]);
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
  // Per clamp: the share of the file's lines that later Read calls brought back
  // (overlapping ranges merged, capped at the file's line count), and the share
  // that stayed out after the outline and that read-back.
  let stkKept = 0;
  let stkMostBack = 0;
  for (const c of clamps) {
    let covered = 0;
    let reach = 0;
    for (const [from, to] of c.ranges.sort((a, b) => a[0] - b[0])) {
      const start = Math.max(from, reach, 1);
      const end = Math.min(to, c.lines + 1);
      if (end > start) covered += end - start;
      reach = Math.max(reach, end);
    }
    const back = Math.min(1, covered / c.lines);
    // Not floored at zero: a file read back whole after its outline put more
    // into the chat than a plain read, and that counts against the mean.
    stkKept += 1 - back - Math.min(1, c.outline / c.fileBytes);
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
const STK_CLAMP = /stk clamp: .*?, ([\d.]+) KB, (\d+) lines/;
// STK writes its log under STK_DATA_DIR when that is set.
const STK_STATS_FILE = join(
  process.env.STK_DATA_DIR || join(process.env.LOCALAPPDATA || join(homedir(), ".local", "share"), "stk"),
  "stats.jsonl"
);
const normPath = (p) => String(p ?? "").replace(/\\/g, "/").toLowerCase();
const blockText = (c) =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((b) => (typeof b?.text === "string" ? b.text : "")).join("\n") : "";

function stkOutlineReduction() {
  const reductions = [];
  for (const line of readFileSync(STK_STATS_FILE, "utf8").split("\n")) {
    if (!line.includes('"clamp"')) continue;
    try {
      const o = JSON.parse(line);
      const ok = (v) => typeof v === "number" && Number.isFinite(v);
      if (o.kind === "clamp" && ok(o.file_bytes) && o.file_bytes > 0 && ok(o.sent_bytes) && o.sent_bytes >= 0) {
        reductions.push(1 - Math.min(1, o.sent_bytes / o.file_bytes));
      }
    } catch {
      // Skip a cut-off line.
    }
  }
  reductions.sort((a, b) => a - b);
  const n = reductions.length;
  const median = n === 0 ? 0 : n % 2 ? reductions[(n - 1) / 2] : (reductions[n / 2 - 1] + reductions[n / 2]) / 2;
  return { clamps: n, median };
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

// Check the STK log before the long transcript scan, so a missing log fails
// at once with a clear message.
if (!existsSync(STK_STATS_FILE)) {
  throw new Error(`STK log not found at ${STK_STATS_FILE}; the STK figures cannot be computed`);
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
