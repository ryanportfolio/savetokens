// apply-snapshot.mjs - inject data/snapshot.json into the site files.
// Rewrites the estimate figures on index.html, guide.html, llms.txt, and the
// repo-root README.md from the snapshot, using <!-- LIVE:key --> ... <!-- END:key --> region markers for
// HTML blocks and JSON parsing for the JSON-LD graphs. It also writes the STK
// card (two percentages from the snapshot's stk block) and regenerates
// sitemap.xml with git-history lastmod dates. Idempotent: running twice produces identical
// output for unchanged inputs. verify.mjs remains the release gate and must
// pass after this script runs.
//
// The site carries no measured figure at present. The RTK counter readings it
// used to inject were withdrawn on 2026-12-15: the counter measures output
// size, not the bill. Only estimates (caveman, STK) are generated here.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const snap = JSON.parse(readFileSync(join(ROOT, "data", "snapshot.json"), "utf8"));

const DATE = snap.snapshotDate;
const cave = snap.caveman;

// ---------- formatting ----------
const cnt = (x) => x.toLocaleString("en-US");
const tokProse = (x) =>
  x >= 1e6 ? (x / 1e6).toFixed(1) + " million" : x >= 1e3 ? (x / 1e3).toFixed(1) + " thousand" : String(x);
// A snapshot from before the reply-text share existed must not be rendered:
// stop before any file is written and ask for a fresh export.
for (const field of ["sessions", "outputTokens", "proseChars", "charsPerToken", "proseShare"]) {
  if (typeof cave?.[field] !== "number" || !Number.isFinite(cave[field])) {
    throw new Error(`snapshot.json lacks caveman.${field}; run export-snapshot.mjs again before applying`);
  }
}
// Share of output tokens that is reply text (text blocks, which include any
// code shown in a reply) in sessions with the caveman style on. It says how
// big the part a reply style touches is, not how much the style saves.
// Printed coarse, as a whole percent with a tilde (0.049 -> "~5").
const prosePct = Math.round(cave.proseShare * 100);
const proseSrc = `text-block length / ${cave.charsPerToken} over ${tokProse(cave.outputTokens)} output tokens, ${cnt(cave.sessions)} sessions with caveman on`;

// ---------- shared copy ----------
const caveFaqLead = `Not measured here. With caveman mode on, reply text is roughly ${prosePct} percent of the tokens the agent writes in my sessions (${tokProse(cave.outputTokens)} output tokens across ${cnt(cave.sessions)} sessions, estimated from text length). Tool calls and thinking make up the rest, and a reply style does not shorten those. How long the replies would be without it is not logged, so the saving is unknown: there is no before-and-after log behind it.`;
const caveFaqStyle = `It is still worth using for replies that are quicker to read: caveats, code, and error strings are preserved exactly. An earlier version of this guide estimated about 50 percent saved. That figure assumed a baseline and is withdrawn.`;
// Joined form feeds the FAQPage JSON-LD; the visible FAQ renders it as two paragraphs.
const caveFaq = `${caveFaqLead} ${caveFaqStyle}`;

// Written files are normalized to LF so repeated runs are byte-identical
// regardless of the checkout's autocrlf state.
const lf = (s) => s.replace(/\r\n/g, "\n");

// ---------- region replacement ----------
function replaceBlock(html, key, inner, file) {
  const re = new RegExp(`(<!-- LIVE:${key} -->)[\\s\\S]*?(<!-- END:${key} -->)`);
  if (!re.test(html)) throw new Error(`Marker LIVE:${key} not found in ${file}`);
  return html.replace(re, `$1\n${inner}\n$2`);
}

// JSON-LD graph: parse, mutate, re-serialize.
function patchJsonLd(html, mutate) {
  return html.replace(
    /(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/,
    (_, open, body, close) => {
      const data = JSON.parse(body);
      for (const node of data["@graph"]) mutate(node, String(node["@type"]).toLowerCase());
      return open + "\n" + JSON.stringify(data, null, 2) + "\n" + close;
    }
  );
}

// ---------- index.html ----------
let index = readFileSync(join(ROOT, "index.html"), "utf8");

index = patchJsonLd(index, (node, type) => {
  if (type === "techarticle") node.dateModified = DATE;
});

// STK card: two percentages from the snapshot, not a token count (a raw count
// says nothing about another person's sessions). Outline size is how much
// smaller the outline is than the file it replaces. "Stays out" is what is left
// of that once the agent's follow-up reads of the same file are counted. Both
// are estimates under the site's rules: no before-and-after on the bill.
const stkSnap = snap.stk;
for (const field of ["outlineClamps", "outlineReductionMedian", "followedClamps", "keptOutMean", "readMostBackShare"]) {
  if (typeof stkSnap?.[field] !== "number" || !Number.isFinite(stkSnap[field])) {
    throw new Error(`snapshot.json lacks stk.${field}; run export-snapshot.mjs again before applying`);
  }
}
const stk = {
  outlinePct: Math.round(stkSnap.outlineReductionMedian * 100),
  keptPct: Math.round(stkSnap.keptOutMean * 100),
  backOfTen: Math.round(stkSnap.readMostBackShare * 10),
};

// Hero stats: the caveman estimate and the STK card (estimates, see above).
index = replaceBlock(
  index,
  "hero-stats",
  // Markup: three small figures in one ruled row (2026-12-15 lift). Each number
  // sits in a drum window and stays an estimate: gray, tilde, word tag.
  `      <a class="figcell" href="/guide#caveman">
        <span class="label figname">Caveman</span>
        <span class="fig fig-e" data-figure data-kind="estimated"><span class="tag">estimate</span><span class="val num">~${prosePct}</span><span class="unit">%</span></span>
        <p class="what">of what the agent writes is reply text, with caveman mode on. Tool calls and thinking are the rest. The saving from the style is not measured.</p>
      </a>
      <a class="figlink" href="/stk/">
        <div class="figcell">
          <span class="label figname">STK</span>
          <span class="fig fig-e" data-figure data-kind="estimated" id="stk-outline"><span class="tag">estimate</span><span class="val num">~${stk.outlinePct}</span><span class="unit">%</span></span>
          <p class="what">smaller: the outline STK sends in place of an oversized file read.</p>
        </div>
        <div class="figcell">
          <span class="label figname">STK</span>
          <span class="fig fig-e" data-figure data-kind="estimated" id="stk-kept"><span class="tag">estimate</span><span class="val num">~${stk.keptPct}</span><span class="unit">%</span></span>
          <p class="what">of the file stays out of the chat in the end. In about ${stk.backOfTen} of 10 clamps the agent reads most of the file back.</p>
        </div>
        <p class="src label"><strong>STK &middot; Session Token Killer <svg class="arr" viewBox="0 0 14 10" aria-hidden="true" focusable="false"><path d="M1 5h11.5M8 1l4.5 4-4.5 4"/></svg></strong></p>
      </a>`,
  "index.html"
);

// Footer (carries the dated snapshot label).
index = replaceBlock(
  index,
  "footer-note",
  `    <p>Updated ${DATE}. The caveman and STK estimates are dated samples: snapshot ${DATE} from local session logs and the STK log (${cnt(cave.sessions)} sessions with caveman on, ${cnt(stkSnap.outlineClamps)} STK clamps). Each is labeled, printed with a tilde, and has no before-and-after log behind it. <a href="/about">How they are computed</a>. Test figures from other parties link to their source. This page carries no measured figure of its own at present. No number here is invented.</p>`,
  "index.html"
);

writeFileSync(join(ROOT, "index.html"), lf(index));

// ---------- guide.html ----------
let guide = readFileSync(join(ROOT, "guide.html"), "utf8");

// JSON-LD: caveman answer and dateModified.
guide = patchJsonLd(guide, (node, type) => {
  if (type === "techarticle") node.dateModified = DATE;
  if (type === "faqpage") {
    for (const q of node.mainEntity) {
      if (q.name.startsWith("How much does caveman")) q.acceptedAnswer.text = caveFaq;
    }
  }
});

// Hero stat: lowballed caveman estimate.
guide = replaceBlock(
  guide,
  "guide-hero-caveman",
  `      <div class="figcell">
        <span class="label figname">Estimate</span>
        <span class="fig fig-e" data-figure data-kind="estimated"><span class="tag">estimate</span><span class="val num">~${prosePct}</span><span class="unit">%</span></span>
        <p class="what">of what the agent writes is reply text, with caveman mode on. The saving from the style is not measured.</p>
      </div>`,
  "guide.html"
);

// Caveman section: target figure plus the derivation.
guide = replaceBlock(
  guide,
  "guide-caveman-target",
  `      <p>How much it saves on the bill is not measured here. With it on, reply text is <span class="fig fig-e" data-figure data-kind="estimated"><span class="tag">estimate</span><span class="val num">~${prosePct}</span></span>% of what the agent writes in my sessions. Tool calls and thinking are the rest, and a reply style does not shorten those. Use it because short replies are quicker to read.</p>`,
  "guide.html"
);

// FAQ, visible copy.
guide = replaceBlock(
  guide,
  "guide-faq-caveman",
  `      <p>${caveFaqLead}</p>\n      <p>${caveFaqStyle}</p>`,
  "guide.html"
);

// Footer (carries the dated snapshot label).
guide = replaceBlock(
  guide,
  "guide-footer-note",
  `    <p>Updated ${DATE}. The caveman estimate comes from local session logs, snapshot ${DATE}, and is printed with a tilde. This guide carries no measured figure at present.</p>`,
  "guide.html"
);

writeFileSync(join(ROOT, "guide.html"), lf(guide));

// ---------- llms.txt ----------
let llms = readFileSync(join(ROOT, "llms.txt"), "utf8");
llms = llms.replace(
  /^> .*$/m,
  `> Token-saving techniques for AI coding agents (Claude Code, Codex): session habits, cache timing and terse replies. The site carries no measured figure at present. RTK counter readings once shown as measured savings were withdrawn on 2026-12-15 after independent tests found no saving they could tell apart from noise. Estimates carry no before-and-after log and are marked with a tilde, snapshot ${DATE}.`
);
writeFileSync(join(ROOT, "llms.txt"), lf(llms));

// ---------- README.md (repo root) ----------
const readmePath = join(ROOT, "..", "..", "README.md");
let readme = readFileSync(readmePath, "utf8");
readme = replaceBlock(
  readme,
  "readme-figures",
  `> **Current figures** (snapshot ${DATE})
>
> | | |
> |---|---|
> | **[M] none** | no measured figure at present. RTK counter readings were withdrawn on 2026-12-15: the counter measures output size, not the bill |
> | **[E] ~${prosePct}%** | of what the agent writes is reply text, with caveman mode on. The saving from the style is not measured. ${proseSrc}, no before-and-after log |`,
  "README.md"
);
writeFileSync(readmePath, lf(readme));

// ---------- sitemap.xml ----------
// lastmod comes from git history: the file's last commit date, or today when
// the file has uncommitted changes (this run just rewrote its figures, so the
// commit about to be made carries today's date). /stk/ is the proxied STK
// Pages site, so its date is the last commit under docs/ in the STK repo; if
// the GitHub API is unreachable the previous sitemap's date for it stands.
const git = (...args) => execFileSync("git", ["-C", ROOT, ...args], { encoding: "utf8" }).trim();
const localToday = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
};
// git diff, not git status: this script writes LF, so under core.autocrlf
// status flags every rewritten file even when its content is unchanged.
const changed = (file) => {
  try {
    git("diff", "--quiet", "HEAD", "--", file);
    return false;
  } catch (err) {
    if (err.status === 1) return true;
    throw err;
  }
};
const fileLastmod = (file) => (changed(file) ? localToday() : git("log", "-1", "--format=%cs", "--", file));
const sitemapPath = join(ROOT, "sitemap.xml");
const prevSitemap = existsSync(sitemapPath) ? readFileSync(sitemapPath, "utf8") : "";
async function stkLastmod() {
  try {
    const res = await fetch("https://api.github.com/repos/ryanportfolio/STK/commits?sha=main&path=docs&per_page=1", {
      headers: { "User-Agent": "savetokens-apply-snapshot", Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const date = (await res.json())?.[0]?.commit?.committer?.date;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(date)) throw new Error("unexpected commits shape");
    return date.slice(0, 10);
  } catch (err) {
    const prev = prevSitemap.match(/<loc>https:\/\/savetokens\.tips\/stk\/<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/)?.[1];
    if (!prev) throw new Error(`STK commit date lookup failed (${err.message}) and sitemap.xml has no prior /stk/ date`);
    console.warn(`warning: STK commit date lookup failed (${err.message}); keeping ${prev}`);
    return prev;
  }
}
const pages = [
  ["https://savetokens.tips/", fileLastmod("index.html")],
  ["https://savetokens.tips/guide", fileLastmod("guide.html")],
  ["https://savetokens.tips/about", fileLastmod("about.html")],
  ["https://savetokens.tips/stk/", await stkLastmod()],
];
writeFileSync(
  sitemapPath,
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(([loc, lastmod]) => `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`).join("\n")}
</urlset>
`
);

console.log(`applied snapshot ${DATE}: reply text ~${prosePct}% of output, STK outline ~${stk.outlinePct}% smaller and ~${stk.keptPct}% kept out, no measured figures`);
