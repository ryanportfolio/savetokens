// verify.mjs - release-gate checks for the savetokens.tips design specimen.
// No dependencies. Reads index.html next to this file and fails loudly (exit 1)
// on any contract violation it can check statically. Prints PASS details on success.

import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const FILE = join(HERE, "index.html");
const GUIDE_FILE = join(HERE, "guide.html");
const ABOUT_FILE = join(HERE, "about.html");
const DEPLOY_IGNORE_FILE = join(HERE, ".vercelignore");
const OG_IMAGE_FILE = join(HERE, "renders", "desktop-1440.png");

// ---- Expected counts, encoded as constants (contract-derived) ----
const EXPECTED_TIP_ENTRIES = 1; // one complete how-it-works entry
const EXPECTED_FIG_SLOTS = 3; // hero 3: caveman estimate + two STK estimates (outline size, share that stays out)
const EXPECTED_DATA_FIGURES = 3; // every figure slot declares data-figure + data-kind
// No figure qualifies as measured at present. The RTK counter readings were
// withdrawn on 2026-12-15 (the counter measures output size, not the bill), so
// any fig-m slot is an error until a source with a real before-and-after on the
// bill exists. Raise this, and the slot counts, together with that source.
const EXPECTED_MEASURED_SLOTS = 0;
// The dated label is bound to the committed snapshot, so a stale apply run
// (HTML not regenerated after a new export) fails this gate.
const SNAPSHOT_LABEL =
  "snapshot " + JSON.parse(readFileSync(join(HERE, "data", "snapshot.json"), "utf8")).snapshotDate;

const EM_DASH = "—";

const errors = [];
const notes = [];

const html = readFileSync(FILE, "utf8");

// ---------- 1. Visible text: no em dash ----------
const visible = html
  .replace(/<style[\s\S]*?<\/style>/gi, "")
  .replace(/<script[\s\S]*?<\/script>/gi, "")
  .replace(/<[^>]+>/g, " ");
if (visible.includes(EM_DASH)) {
  const idx = visible.indexOf(EM_DASH);
  errors.push(
    `Em dash (U+2014) found in visible text near: "...${visible.slice(Math.max(0, idx - 40), idx + 40).replace(/\s+/g, " ")}..."`
  );
} else {
  notes.push("No em dash in visible text.");
}

// ---------- 2. Snapshot label present ----------
// Check visible text (tags stripped, whitespace collapsed) so inline markup
// like a no-break span around the date does not defeat the check.
const visibleFlat = visible.replace(/\s+/g, " ");
if (!visibleFlat.includes(SNAPSHOT_LABEL)) {
  errors.push(`Snapshot label "${SNAPSHOT_LABEL}" not found. Sample numbers must carry the dated snapshot label.`);
} else {
  notes.push(`Snapshot label "${SNAPSHOT_LABEL}" present.`);
}

// ---------- 3. Tip entry count ----------
const tipEntries = (html.match(/data-tip-entry/g) || []).length;
if (tipEntries !== EXPECTED_TIP_ENTRIES) {
  errors.push(`Expected ${EXPECTED_TIP_ENTRIES} tip entry (data-tip-entry), found ${tipEntries}.`);
} else {
  notes.push(`Tip entries: ${tipEntries} (expected ${EXPECTED_TIP_ENTRIES}).`);
}

// ---------- 4. Number-slot components carry a kind marker ----------
// A number slot is <span class="fig fig-m|fig-e|fig-s" ...> holding a tag span
// (a plain word naming the kind, the screen-reader and grayscale channel) and a
// val span. The tag word must agree with the class, and the tilde rule holds:
// forbidden on measured, mandatory on estimate and spec.
const TAG_FOR = { "fig-m": "measured", "fig-e": "estimate", "fig-s": "spec" };
const slotOpen = [
  ...html.matchAll(
    /<span class="fig (fig-m|fig-e|fig-s)"[^>]*><span class="tag">([a-z ]+)<\/span><span class="val num">([^<]*)<\/span>/g
  ),
];
let slotCount = 0;
for (const m of slotOpen) {
  slotCount++;
  const [, kindClass, tagWord, val] = m;
  if (TAG_FOR[kindClass] !== tagWord) {
    errors.push(`Slot #${slotCount}: class ${kindClass} carries tag "${tagWord}", expected "${TAG_FOR[kindClass]}".`);
  }
  if (kindClass === "fig-m" && val.includes("~")) {
    errors.push(`Measured slot #${slotCount} carries a tilde. Tilde is forbidden on measured figures (contract 6.3).`);
  }
  if ((kindClass === "fig-e" || kindClass === "fig-s") && !val.trim().startsWith("~")) {
    errors.push(`Slot #${slotCount} (${kindClass}) lacks the mandatory leading tilde (contract 6.3). Value: ${val}`);
  }
}
// Any element carrying the fig-m class token counts, whatever else is in its
// class list: the stylesheet colors it as measured either way.
const measuredClassCount = (source) =>
  [...source.matchAll(/\bclass\s*=\s*(["'])([^"']*)\1/g)].filter((m) => m[2].split(/\s+/).includes("fig-m")).length;
const measuredSlots = measuredClassCount(html);
if (measuredSlots !== EXPECTED_MEASURED_SLOTS) {
  errors.push(`Expected ${EXPECTED_MEASURED_SLOTS} measured elements (class fig-m), found ${measuredSlots}. No source qualifies as measured at present.`);
}
if (slotCount !== EXPECTED_FIG_SLOTS) {
  errors.push(`Expected ${EXPECTED_FIG_SLOTS} number slots (class "fig"), found ${slotCount}.`);
} else {
  notes.push(`Number slots: ${slotCount} (expected ${EXPECTED_FIG_SLOTS}), each tag agrees with its class and tilde rule.`);
}

// ---------- 5. Every data-figure element declares a kind ----------
const dataFigOpen = [...html.matchAll(/data-figure(?:\s+data-kind="(measured|estimated|spec)")?/g)];
let dataFigCount = 0;
let missingKind = 0;
for (const m of dataFigOpen) {
  dataFigCount++;
  if (!m[1]) missingKind++;
}
if (missingKind > 0) {
  errors.push(`${missingKind} data-figure element(s) lack a data-kind of measured or estimated.`);
}
if (dataFigCount !== EXPECTED_DATA_FIGURES) {
  errors.push(`Expected ${EXPECTED_DATA_FIGURES} data-figure elements, found ${dataFigCount}.`);
} else {
  notes.push(`data-figure elements: ${dataFigCount} (expected ${EXPECTED_DATA_FIGURES}), all declare a kind.`);
}

// ---------- 6. Provenance statements present (plain-language successors of the
// reserved footnote resolutions: measured, estimate, vendor spec) ----------
// The vendor-spec provenance ("not measured here") retired with the spec
// figure when the STK showpiece replaced the vendor-spec hero card; if a
// fig-s slot returns, restore that check with it.
// The "measured in production" statement retired with the RTK figures on
// 2026-12-15; restore that check when a measured slot returns. Until then the
// page must say the old readings are withdrawn.
if (!html.includes("no before-and-after log")) errors.push('Provenance statement "no before-and-after log" missing.');
if (!/\bwithdrawn\b/.test(visibleFlat)) errors.push('Provenance statement: the withdrawal notice ("withdrawn") is missing.');
if (!errors.some((e) => e.includes("Provenance statement"))) notes.push("Estimate provenance and withdrawal notice present.");

// ---------- 7. Deterministic GEO 100/100 release contract ----------
// These thresholds mirror geo-audit v1.3.0, the engine behind willaicite.com.
const tagText = (value) => value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const attr = (tag, name) => {
  const match = tag.match(new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? (match[1] ?? match[2] ?? match[3] ?? "").trim() : null;
};
const meta = (key) => {
  const lowerKey = key.toLowerCase();
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const tagKey = (attr(tag, "name") ?? attr(tag, "property") ?? "").toLowerCase();
    if (tagKey === lowerKey) return attr(tag, "content");
  }
  return null;
};

const title = tagText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
if (title.length < 15 || title.length > 70) {
  errors.push(`GEO topical focus: title must be 15-70 characters, found ${title.length}.`);
} else {
  notes.push(`GEO title length: ${title.length} characters.`);
}

const description = meta("description") ?? "";
if (description.length < 50 || description.length > 170) {
  errors.push(`GEO topical focus: meta description must be 50-170 characters, found ${description.length}.`);
} else {
  notes.push(`GEO meta description length: ${description.length} characters.`);
}

const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((match) => tagText(match[1]));
if (h1s.length !== 1) {
  errors.push(`GEO answer readiness: expected exactly one H1, found ${h1s.length}.`);
} else {
  const titleTopic = title.split("|")[0].trim();
  if (h1s[0].toLowerCase() !== titleTopic.toLowerCase()) {
    errors.push(`GEO topical focus: H1 "${h1s[0]}" must match title topic "${titleTopic}".`);
  } else {
    notes.push("GEO title and H1 topic agree.");
  }
}

if (!/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i.test(html)) {
  errors.push("GEO topical focus: canonical link missing.");
}
for (const key of ["og:title", "og:description", "og:image"]) {
  if (!meta(key)) errors.push(`GEO entity metadata: ${key} missing.`);
}

const jsonLdNodes = [];
for (const match of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
  try {
    const parsed = JSON.parse(match[1]);
    for (const node of Array.isArray(parsed) ? parsed : [parsed]) {
      if (Array.isArray(node?.["@graph"])) jsonLdNodes.push(...node["@graph"]);
      else if (node && typeof node === "object") jsonLdNodes.push(node);
    }
  } catch {
    errors.push("GEO structured data: invalid JSON-LD block.");
  }
}
const jsonLdTypes = new Set(jsonLdNodes.flatMap((node) => {
  const type = node?.["@type"];
  return (Array.isArray(type) ? type : [type]).filter(Boolean).map((value) => String(value).toLowerCase());
}));
for (const type of ["organization", "techarticle", "faqpage", "person", "breadcrumblist"]) {
  if (!jsonLdTypes.has(type)) errors.push(`GEO structured data: top-level ${type} node missing.`);
}
const articleNode = jsonLdNodes.find((node) => String(node?.["@type"] ?? "").toLowerCase() === "techarticle");
if (!articleNode?.author) errors.push("GEO structured data: TechArticle author missing.");
if (!articleNode?.datePublished || !articleNode?.dateModified) {
  errors.push("GEO structured data: TechArticle must include datePublished and dateModified.");
}
if (["organization", "techarticle", "faqpage", "person", "breadcrumblist"].every((type) => jsonLdTypes.has(type))) {
  notes.push("GEO JSON-LD types satisfy the 100-point threshold.");
}

const mainHtml = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
const mainText = tagText(mainHtml.replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " "));
const opening = mainText.split(/\s+/).slice(0, 200).join(" ");
if (!/\bToken-saving techniques for AI coding agents are\b/i.test(opening)) {
  errors.push('GEO answer readiness: opening must contain the direct answer "Token-saving techniques for AI coding agents are ...".');
}
const questionHeadings = [...mainHtml.matchAll(/<h[2-6]\b[^>]*>([\s\S]*?)<\/h[2-6]>/gi)]
  .map((match) => tagText(match[1]))
  .filter((text) => /^(who|what|why|how|when|where|which|can|does|do|is|are|should|will)\b/i.test(text) || text.endsWith("?"));
if (questionHeadings.length < 3) {
  errors.push(`GEO answer readiness: need at least 3 question headings, found ${questionHeadings.length}.`);
}
if (!/\bFAQ\b|Frequently Asked/i.test(mainText)) errors.push("GEO answer readiness: FAQ section missing.");
if (!/<(?:ul|ol)\b/i.test(mainHtml)) errors.push("GEO answer readiness: main-content list missing.");
if (!/<table\b/i.test(mainHtml)) errors.push("GEO answer readiness: main-content table missing.");

const stats = mainText.match(/(?:[$€£]\s?\d[\d,.]*)|(?:\b\d[\d,.]*\s?(?:%|percent|million|billion|thousand|tokens?|commands?|runs?|years?)\b)/gi) ?? [];
if (stats.length < 6) errors.push(`GEO evidence density: need at least 6 statistics, found ${stats.length}.`);
const outbound = [...mainHtml.matchAll(/<a\b[^>]*href\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*>/gi)]
  .map((match) => match[1])
  .filter((href) => {
    try { return new URL(href).hostname.replace(/^www\./, "") !== "savetokens.tips"; }
    catch { return false; }
  });
if (outbound.length < 5) errors.push(`GEO evidence density: need at least 5 outbound citations, found ${outbound.length}.`);
if (!outbound.some((href) => /\.(gov|edu)(\/|$)|arxiv\.org|acm\.org|ieee\.org/i.test(href))) {
  errors.push("GEO evidence density: authoritative-domain citation missing.");
}
if (stats.length >= 6 && outbound.length >= 5) {
  notes.push(`GEO evidence density: ${stats.length} statistics, ${outbound.length} outbound citations.`);
}

if (!meta("author")) errors.push("GEO entity trust: meta author missing.");
if (!/<a\b[^>]*href\s*=\s*["']\/about["']/i.test(mainHtml)) errors.push("GEO entity trust: /about link missing.");
// The footer's contact route is the owner's site fullbuild.ai (owner decision,
// replacing the GitHub contact link); accept it alongside mailto/tel//contact.
if (!/<a\b[^>]*>[^<]*contact[^<]*<\/a>/i.test(mainHtml) && !/href\s*=\s*["'](?:mailto:|tel:|\/contact|https:\/\/fullbuild\.ai)/i.test(mainHtml)) {
  errors.push("GEO entity trust: reachable contact route missing.");
}
if (!/<link\b[^>]*rel\s*=\s*["'][^"']*icon/i.test(html)) errors.push("GEO entity trust: favicon declaration missing.");
if (!existsSync(ABOUT_FILE)) errors.push("GEO entity trust: about.html missing.");
if (!existsSync(OG_IMAGE_FILE)) errors.push("GEO entity metadata: local og:image asset missing.");
const deployIgnore = readFileSync(DEPLOY_IGNORE_FILE, "utf8");
if (/^renders\/$/m.test(deployIgnore)) errors.push("GEO entity metadata: renders/ is excluded from the deployment package.");

// ---------- 8. Guide page (plain-language guide at /guide) ----------
// The guide drops the datasheet costume but keeps the honesty core: measured
// versus estimated stays impossible to confuse. Checks: no em dash in visible
// text (copy blocks included, they are user-visible strings), snapshot label on
// cited figures, word tags agreeing with slot classes, and the tilde rule.
const EXPECTED_GUIDE_FIG_SLOTS = 3; // hero stat: 1 estimate (caveman); inline: 1 estimate (caveman) + 1 spec (AXI vendor figure)
if (!existsSync(GUIDE_FILE)) {
  errors.push("guide.html missing. Application note AN-0001 is linked from the datasheet.");
} else {
  const guideHtml = readFileSync(GUIDE_FILE, "utf8");
  const guideVisible = guideHtml
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ");
  if (guideVisible.includes(EM_DASH)) {
    const idx = guideVisible.indexOf(EM_DASH);
    errors.push(
      `guide.html: em dash (U+2014) found in visible text near: "...${guideVisible.slice(Math.max(0, idx - 40), idx + 40).replace(/\s+/g, " ")}..."`
    );
  } else {
    notes.push("guide.html: no em dash in visible text.");
  }
  if (!guideVisible.replace(/\s+/g, " ").includes(SNAPSHOT_LABEL)) {
    errors.push(`guide.html: snapshot label "${SNAPSHOT_LABEL}" not found. Cited figures must carry the dated snapshot label.`);
  } else {
    notes.push(`guide.html: snapshot label "${SNAPSHOT_LABEL}" present.`);
  }
  // Guide slots use plain-word tags instead of bracket letters: the tag span
  // still names the kind for screen readers and grayscale, the class still
  // gates the color, and the tilde rule still splits estimate from measured.
  const GUIDE_TAG_FOR = { "fig-m": "measured", "fig-e": "estimate", "fig-s": "spec" };
  const guideSlots = [
    ...guideHtml.matchAll(
      /<span class="fig (fig-m|fig-e|fig-s)"[^>]*><span class="tag">([a-z ]+)<\/span><span class="val num">([^<]*)<\/span>/g
    ),
  ];
  let guideSlotCount = 0;
  for (const m of guideSlots) {
    guideSlotCount++;
    const [, kindClass, tagWord, val] = m;
    if (GUIDE_TAG_FOR[kindClass] !== tagWord) {
      errors.push(`guide.html slot #${guideSlotCount}: class ${kindClass} carries tag "${tagWord}", expected "${GUIDE_TAG_FOR[kindClass]}".`);
    }
    if (kindClass === "fig-m" && val.includes("~")) {
      errors.push(`guide.html measured slot #${guideSlotCount} carries a tilde. Tilde is forbidden on measured figures (contract 6.3).`);
    }
    if ((kindClass === "fig-e" || kindClass === "fig-s") && !val.trim().startsWith("~")) {
      errors.push(`guide.html slot #${guideSlotCount} (${kindClass}) lacks the mandatory leading tilde (contract 6.3). Value: ${val}`);
    }
  }
  const guideMeasured = measuredClassCount(guideHtml);
  if (guideMeasured !== EXPECTED_MEASURED_SLOTS) {
    errors.push(`guide.html: expected ${EXPECTED_MEASURED_SLOTS} measured elements (class fig-m), found ${guideMeasured}. No source qualifies as measured at present.`);
  }
  if (guideSlotCount !== EXPECTED_GUIDE_FIG_SLOTS) {
    errors.push(`guide.html: expected ${EXPECTED_GUIDE_FIG_SLOTS} number slots, found ${guideSlotCount}.`);
  } else {
    notes.push(`guide.html: number slots: ${guideSlotCount} (expected ${EXPECTED_GUIDE_FIG_SLOTS}), each tag agrees with its class and tilde rule.`);
  }
}

// ---------- 9. STK figures are percentages in the served HTML ----------
// apply-snapshot.mjs writes both from the snapshot: how much smaller the outline
// is than the file, and the share of the file that stays out once follow-up
// reads are counted. Neither has a before-and-after on the bill, so each must
// carry the estimate kind, tag, and tilde. A token count is not allowed here:
// it does not carry over to another person's sessions.
const stkSnapshot = JSON.parse(readFileSync(join(HERE, "data", "snapshot.json"), "utf8")).stk ?? {};
for (const [id, field] of [["stk-outline", "outlineReductionMedian"], ["stk-kept", "keptOutMean"]]) {
  const stkSlot = html.match(
    new RegExp(`<span class="fig (fig-[mes])" data-figure data-kind="([a-z]+)" id="${id}"[^>]*><span class="tag">([a-z ]+)</span><span class="val num">([^<]*)</span><span class="unit">%</span>`)
  );
  if (!stkSlot) {
    errors.push(`STK figure: #${id} slot not found in index.html.`);
    continue;
  }
  const [, kindClass, dataKind, tagWord, val] = stkSlot;
  if (kindClass !== "fig-e" || dataKind !== "estimated" || tagWord !== "estimate") {
    errors.push(`STK figure #${id}: must be an estimate (fig-e, data-kind="estimated", tag "estimate"), found ${kindClass}/${dataKind}/${tagWord}.`);
  }
  const pct = /^~(\d{1,3})$/.exec(val);
  const expected = Math.round(stkSnapshot[field] * 100);
  if (!pct || Number(pct[1]) > 100) {
    errors.push(`STK figure #${id}: expected a whole percentage like "~35", found "${val}". Run apply-snapshot.mjs.`);
  } else if (Number(pct[1]) !== expected) {
    errors.push(`STK figure #${id}: page shows ${val}% but snapshot.json gives ~${expected}%. Run apply-snapshot.mjs.`);
  } else {
    notes.push(`STK figure #${id} server-rendered as estimate: ${val}%.`);
  }
}

// ---------- 10. robots.txt and sitemap.xml ----------
// Both deploy from this folder; check content, that no vercel.json rule
// captures them, and that sitemap lastmod is not older than git history.
const SITE = "https://savetokens.tips";
const ROBOTS_FILE = join(HERE, "robots.txt");
const SITEMAP_FILE = join(HERE, "sitemap.xml");
const SITEMAP_PAGES = [
  [`${SITE}/`, "index.html"],
  [`${SITE}/guide`, "guide.html"],
  [`${SITE}/about`, "about.html"],
  [`${SITE}/stk/`, null], // proxied STK Pages site
];
if (!existsSync(ROBOTS_FILE)) {
  errors.push("robots.txt missing.");
} else {
  const robots = readFileSync(ROBOTS_FILE, "utf8").replace(/\r\n/g, "\n");
  if (!/^User-agent:\s*\*\s*$/m.test(robots) || !/^Allow:\s*\/\s*$/m.test(robots)) {
    errors.push('robots.txt: must allow all crawlers ("User-agent: *" with "Allow: /").');
  }
  if (/^Disallow:\s*\/\s*$/m.test(robots)) errors.push("robots.txt: blanket Disallow found.");
  if (!robots.includes(`Sitemap: ${SITE}/sitemap.xml`)) errors.push("robots.txt: Sitemap line missing.");
  if (!errors.some((e) => e.startsWith("robots.txt"))) notes.push("robots.txt allows all crawlers and points at the sitemap.");
}
if (!existsSync(SITEMAP_FILE)) {
  errors.push("sitemap.xml missing. Run apply-snapshot.mjs.");
} else {
  const sitemap = readFileSync(SITEMAP_FILE, "utf8");
  if (!sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>') || !sitemap.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')) {
    errors.push("sitemap.xml: missing XML declaration or sitemaps.org urlset.");
  }
  const entries = new Map(
    [...sitemap.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>\s*<\/url>/g)].map((m) => [m[1], m[2]])
  );
  const today = new Date(Date.now() + 864e5).toISOString().slice(0, 10); // one day of slack for time zones
  const gitDate = (file) => {
    try {
      return execFileSync("git", ["-C", HERE, "log", "-1", "--format=%cs", "--", file], { encoding: "utf8" }).trim();
    } catch {
      return "";
    }
  };
  for (const [loc, file] of SITEMAP_PAGES) {
    const lastmod = entries.get(loc);
    if (!lastmod) {
      errors.push(`sitemap.xml: ${loc} missing or lacks lastmod.`);
      continue;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lastmod) || lastmod > today) {
      errors.push(`sitemap.xml: ${loc} has invalid lastmod "${lastmod}".`);
    }
    if (file) {
      const page = readFileSync(join(HERE, file), "utf8");
      if (!page.includes(`<link rel="canonical" href="${loc}">`)) {
        errors.push(`sitemap.xml: ${loc} does not match the canonical link in ${file}.`);
      }
      const committed = gitDate(file);
      if (committed && lastmod < committed) {
        errors.push(`sitemap.xml: ${loc} lastmod ${lastmod} is older than ${file}'s last commit ${committed}. Run apply-snapshot.mjs.`);
      }
    }
  }
  for (const loc of entries.keys()) {
    if (!SITEMAP_PAGES.some(([known]) => known === loc)) errors.push(`sitemap.xml: unexpected URL ${loc}.`);
  }
  if (!errors.some((e) => e.startsWith("sitemap.xml"))) notes.push(`sitemap.xml lists ${entries.size} pages with lastmod dates.`);
}
const vercel = JSON.parse(readFileSync(join(HERE, "vercel.json"), "utf8"));
for (const rule of [...(vercel.rewrites ?? []), ...(vercel.redirects ?? [])]) {
  const source = String(rule.source ?? "");
  // A root-level catch-all (/:path*, /(.*)) or an exact match would swallow them.
  if (/^\/(?:robots\.txt|sitemap\.xml)$/.test(source) || /^\/[:(]/.test(source)) {
    errors.push(`vercel.json: rule "${source}" can capture /robots.txt or /sitemap.xml.`);
  }
}
if (/^(?:robots\.txt|sitemap\.xml)$/m.test(deployIgnore)) errors.push(".vercelignore excludes robots.txt or sitemap.xml.");

// ---------- 11. Shared assets and plates (added with the 2026-12-15 lift) ----------
// Why this section exists: before the lift each page carried its own <style>
// and no local files. Now the three pages share one stylesheet, one script,
// two font files and the plate art under assets/. A missing or excluded file
// would ship a page in fallback fonts or with an empty plate, and a remote
// URL would break the rule that nothing is requested from another origin.
// Nothing above this line was loosened to make room for it.
const ASSETS_DIR = join(HERE, "assets");
const PAGE_FILES = [["index.html", html], ["guide.html", existsSync(GUIDE_FILE) ? readFileSync(GUIDE_FILE, "utf8") : ""], ["about.html", existsSync(ABOUT_FILE) ? readFileSync(ABOUT_FILE, "utf8") : ""]];
const cssFile = join(ASSETS_DIR, "site.css");
const jsFile = join(ASSETS_DIR, "plates.js");
const css = existsSync(cssFile) ? readFileSync(cssFile, "utf8") : "";
const js = existsSync(jsFile) ? readFileSync(jsFile, "utf8") : "";
if (!css) errors.push("assets/site.css missing.");
if (!js) errors.push("assets/plates.js missing.");
if (/^assets\/?$/m.test(deployIgnore)) errors.push(".vercelignore excludes assets/.");
const localRefs = new Set();
for (const [name, source] of PAGE_FILES) {
  if (!source) continue;
  // Subresources only: links in <a> may point anywhere, files the page loads may not.
  for (const tag of source.match(/<(?:link|script|img|image|source|video|audio|iframe)\b[^>]*>/gi) ?? []) {
    if (/\brel\s*=\s*["'](?:canonical|icon)["']/i.test(tag)) continue;
    // data-href-alt (round 2): the fallback file of a plate print that loads on demand. Added so it is checked like the rest.
    for (const m of tag.matchAll(/\b(?:href|src|data-href|data-href-alt|srcset)\s*=\s*["']([^"']+)["']/gi)) {
      const ref = m[1];
      if (/^(?:https?:)?\/\//i.test(ref)) errors.push(`${name}: loads a file from another origin (${ref}). Fonts, art and script are served from assets/.`);
      else if (ref.startsWith("/assets/")) localRefs.add(ref);
    }
    for (const m of tag.matchAll(/setAttribute\('href','([^']+)'\)/g)) localRefs.add(m[1]);
  }
  if (!source.includes('href="/assets/site.css"')) errors.push(`${name}: shared stylesheet /assets/site.css is not linked.`);
  if (!source.includes('src="/assets/plates.js"')) errors.push(`${name}: shared script /assets/plates.js is not loaded.`);
  if (/<style\b/i.test(source)) errors.push(`${name}: carries its own <style> block. Styles live in assets/site.css so the three pages stay one site.`);
}
for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
  if (m[1].startsWith("data:")) continue;
  if (/^(?:https?:)?\/\//i.test(m[1])) errors.push(`assets/site.css: loads a file from another origin (${m[1]}).`);
  else if (m[1].startsWith("/assets/")) localRefs.add(m[1]);
}
for (const ref of localRefs) {
  if (!existsSync(join(HERE, ref.replace(/^\//, "")))) errors.push(`Referenced file ${ref} does not exist under design/specimen/.`);
}
// Plates and their controls (the DOM contract the page script relies on).
const countOf = (source, re) => (source.match(re) ?? []).length;
for (const [name, source, wantPlates] of [["index.html", PAGE_FILES[0][1], ["a", "b"]], ["guide.html", PAGE_FILES[1][1], ["c"]], ["about.html", PAGE_FILES[2][1], []]]) {
  if (!source) continue;
  const found = [...source.matchAll(/<figure class="plate" data-plate="([abc])"/g)].map((m) => m[1]);
  if (found.join() !== wantPlates.join()) errors.push(`${name}: expected plates [${wantPlates.join(", ")}], found [${found.join(", ")}].`);
  const events = countOf(source, /<button\b[^>]*\bdata-event="(?:clear|compact|new)"/g);
  const pauses = countOf(source, /<button\b[^>]*\bdata-plates-pause\b/g);
  // Plate B is driven by the table, not by buttons, so each page with a plate carries one set of three.
  if (events !== (wantPlates.length ? 3 : 0)) errors.push(`${name}: expected ${wantPlates.length ? 3 : 0} event buttons, found ${events}.`);
  if (pauses !== (wantPlates.length ? 1 : 0)) errors.push(`${name}: expected ${wantPlates.length ? 1 : 0} pause control, found ${pauses}.`);
}
// The accent stays reserved: outside its definitions, --measured may be used
// only by the measured value class and the measured row marker (direction 3.2).
const measuredUses = [...css.matchAll(/([^{}]*)\{([^{}]*var\(--measured\)[^{}]*)\}/g)].map((m) => m[1].trim());
for (const selector of measuredUses) {
  if (!/^(?:\.fig-m \.val|table\.plain tr\.row-m td:first-child::before)$/.test(selector)) {
    errors.push(`assets/site.css: --measured is used by "${selector}". It may colour measured values and the measured row marker only.`);
  }
}
if (/#147A5C|#3FB489/i.test(js)) errors.push("assets/plates.js: carries the measured accent colour. Live marks are ink or cobalt, never green.");
// Copy rules on the strings the lift added: the about page and the words the
// script prints into readouts are user-visible text too.
const aboutVisible = PAGE_FILES[2][1].replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<[^>]+>/g, " ");
if (aboutVisible.includes(EM_DASH)) errors.push("about.html: em dash (U+2014) found in visible text.");
if (js.includes(EM_DASH)) errors.push("assets/plates.js: em dash (U+2014) found. Readout strings are user-visible text.");
if (!errors.some((e) => /assets|plates|event buttons|pause control|another origin|<style>|Referenced file|about\.html: em dash/.test(e))) {
  notes.push(`Shared assets: ${localRefs.size} local files referenced and present, no file loaded from another origin, plates a and b on the home page and c on the guide, accent unused outside its two reserved selectors.`);
}

// ---------- 12. First-screen correction line and the plate stills (added 2026-12-15, round 2) ----------
// Why this section exists. (a) A review found that no part of the correction was
// on the first screen of the home page. The hero now carries a correction line
// above the page title; it must keep the date, all three struck figures and a
// link to the full notice, and it must come before the h1 in the source.
// (b) Plate B's six dots are also written into the markup, so a page without the
// script shows what its text alternative says. Those copies are figures on the
// page, so they must equal the "Cost with RTK" cells of the table, in order.
// Nothing above this line was loosened to make room for it.
{
  const line = html.match(/<p class="corrline">([\s\S]*?)<\/p>/);
  if (!line) errors.push("index.html: the first-screen correction line (p.corrline) is missing.");
  else {
    const body = line[1];
    if (!body.includes("Correction, 2026-12-15")) errors.push("Correction line: the dated label \"Correction, 2026-12-15\" is missing.");
    for (const struck of ["50.3%", "983.6M tokens", "~50%"]) {
      if (!body.includes(`<s>${struck}</s>`)) errors.push(`Correction line: the struck figure ${struck} is missing or not struck.`);
    }
    if (!/<a href="#correction">/.test(body)) errors.push("Correction line: no link to the full notice (#correction).");
    if (!/withdrawn/.test(body) || !/no longer recommended/.test(body)) errors.push("Correction line: it must say the figures are withdrawn and that RTK is no longer recommended. It may not be softer than the notice.");
    if (html.indexOf(line[0]) > html.indexOf("<h1")) errors.push("Correction line: it must come before the page title so it sits on the first screen.");
  }
  if (!/id="correction"/.test(html)) errors.push("index.html: the full correction notice (#correction) is missing.");
  // (c) The full notice itself (added 2026-12-15, round 3). Why this check exists:
  // once the short line above was on the page, a review found that this script
  // still passed with the full notice hidden, and with it softened, because the
  // line alone satisfied every check. The block with id="correction" must
  // therefore, by itself: not be hidden; hold the dated label, the three struck
  // figures, "they are withdrawn" and "RTK is no longer recommended here"; and
  // read, word for word, as the notice read at commit 6d917b4, where it was
  // published. NOTICE_AT_6D917B4 was produced from `git show 6d917b4` with the
  // same normalisation as below (a space at each block tag, tags removed,
  // whitespace collapsed), not typed in. To change the notice's wording, change
  // it on the page and here in the same commit, and say why in that commit.
  {
    const NOTICE_AT_6D917B4 = "Correction, 2026-12-15. This page showed 50.3% and 983.6M tokens as measured savings from the RTK output filter. Those were counter readings, not savings on the bill, and they are withdrawn. RTK is no longer recommended here: what the tests found. The ~50% caveman estimate is withdrawn too. It assumed a baseline and counted every output token as prose. With caveman on, reply text is a small part of what the agent writes. How much the style saves on the bill is not measured.";
    const open = html.match(/<(\w+)\b[^>]*\bid="correction"[^>]*>/);
    if (open) {
      // the block's own markup: from its opening tag to the matching closing tag
      const start = open.index + open[0].length;
      const tagRe = new RegExp(`<(/?)${open[1]}\\b[^>]*>`, "g");
      tagRe.lastIndex = start;
      let depth = 1;
      let end = -1;
      for (let m; (m = tagRe.exec(html)); ) {
        depth += m[1] ? -1 : 1;
        if (depth === 0) { end = m.index; break; }
      }
      const inner = end < 0 ? "" : html.slice(start, end);
      // hidden: on the block, on anything inside it, or on an element that encloses it
      const HIDES = /\shidden(?=[\s>=])|\saria-hidden="true"|style="[^"]*(display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?![.\d])|font-size\s*:\s*0(?![.\d])|height\s*:\s*0(?![.\d]))|class="[^"]*\b(sr-only|needs-js|visually-hidden)\b/i;
      const hiddenWhy = [];
      if (HIDES.test(open[0])) hiddenWhy.push("the block itself");
      for (const m of inner.matchAll(/<\w+\b[^>]*>/g)) if (HIDES.test(m[0])) hiddenWhy.push(`an element inside it (${m[0].slice(0, 60)})`);
      const stack = [];
      const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|path|rect|circle|line|use|image|stop|feFunc[RGBA])$/i;
      const before = html.slice(0, open.index).replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "");
      for (const m of before.matchAll(/<(\/?)([\w-]+)\b([^>]*)>/g)) {
        if (m[1]) { const at = stack.map((s) => s.name).lastIndexOf(m[2]); if (at >= 0) stack.length = at; }
        else if (!VOID.test(m[2]) && !/\/$/.test(m[3])) stack.push({ name: m[2], tag: m[0] });
      }
      for (const s of stack) if (HIDES.test(s.tag)) hiddenWhy.push(`an enclosing element (${s.tag.slice(0, 60)})`);
      const css = existsSync(join(HERE, "assets", "site.css")) ? readFileSync(join(HERE, "assets", "site.css"), "utf8") : "";
      for (const m of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
        if (/#correction|\.notice-body|\.notice(?![\w-])/.test(m[1]) && /display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?![.\d])|font-size\s*:\s*0(?![.\d])|clip-path|(?:^|;|\s)height\s*:\s*0(?![.\d])/.test(m[2])) hiddenWhy.push(`a rule in site.css (${m[1].trim().slice(0, 60)})`);
      }
      if (hiddenWhy.length) errors.push(`#correction: the notice is hidden by ${[...new Set(hiddenWhy)].join("; ")}.`);
      if (!inner.includes("Correction, 2026-12-15")) errors.push("#correction: the dated label \"Correction, 2026-12-15\" is missing from the notice.");
      for (const struck of ["50.3%", "983.6M tokens", "~50%"]) {
        if (!inner.includes(`<s>${struck}</s>`)) errors.push(`#correction: the struck figure ${struck} is missing from the notice or not struck.`);
      }
      const noticeText = inner.replace(/<\/?(p|div|li|ul|ol|h[1-6]|section|aside|br|dl|dt|dd)\b[^>]*>/gi, " ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (!noticeText.includes("they are withdrawn")) errors.push("#correction: the notice no longer says \"they are withdrawn\".");
      if (!noticeText.includes("RTK is no longer recommended here")) errors.push("#correction: the notice no longer says \"RTK is no longer recommended here\".");
      if (noticeText !== NOTICE_AT_6D917B4) errors.push(`#correction: the notice's text differs from the text published at commit 6d917b4. It reads: "${noticeText.slice(0, 120)}..."`);

      // (d) The notice's frame and place (added 2026-12-15, round 4). Why this check
      // exists: a review made 13 broken copies of the page and this script passed 8 of
      // them. The notice was hidden by a class the list above does not name, by a class
      // on the element around it, inside a closed <details>, in paper-coloured text and
      // in 1 px text, and it was moved below the tests table and into the footer. This
      // script has no browser, so it cannot work out what a rule does on screen. It pins
      // the structure instead: the notice's opening tag, the elements around it up to
      // <main>, its place in the page, and the properties site.css declares for the
      // classes on that chain. Any change to one of them fails here and becomes a
      // deliberate edit of the constant beside it, made in the same commit, with the
      // reason in that commit's message.
      // What stays out of reach here is the rendered result: the computed colour, the
      // size on screen and the position in the viewport. Those are measured in a browser
      // by check S8 of the acceptance script (check.mjs). So are the ways to hide the
      // notice that name none of these classes: a tag-only selector (div, p), a changed
      // colour variable, a script.
      // Changed 2026-12-15, round 5, after a review showed the pin failing harmless edits
      // and blaming the notice for them: a reordered class list, a space removed from a
      // selector list, a rule for another element inside .lead, and plate A's height.
      // Since then a class list is compared as a set, selectors are compared with their
      // whitespace normalised, and a rule is pinned only when it styles the notice, a
      // thing inside it, or an element around it (see pins() below). Each message ends
      // with the constant to edit when the change is meant.
      const NOTICE_TAG = '<div class="notice-body" id="correction">';
      const NOTICE_CHAIN = ["<main>", '<section class="hero">', '<div class="lead">', '<div class="notice wide">'];
      // Every rule in site.css that pins() selects, with the properties it declares, in
      // file order. Produced from site.css by the parser below, not typed in.
      const NOTICE_CSS = [
        [".section, .lead", "column-gap display grid-template-columns margin scroll-margin-top width"],
        [".lead", "margin-top"],
        [".section > *, .lead > *", "grid-column min-width"],
        [".section > .wide, .lead > .wide, .section > h2, .section > .scale", "grid-column"],
        ["@media (max-width: 1099px) .section, .lead", "grid-template-columns margin-top"],
        ["@media (max-width: 1099px) .lead", "margin-top"],
        ["@media (max-width: 1099px) .section > *, .lead > *, .section > .rail, .lead > .rail, .section > .margin, .lead > .margin", "grid-column"],
        [".notice", "border column-gap display grid-template-columns padding"],
        [".notice .label", "color font-weight padding-top"],
        [".notice-body", "max-width scroll-margin-top"],
        [".notice-body > :last-child", "margin-bottom"],
        [".notice.quiet", "border-width"],
        ["@media (max-width: 1099px) .notice", "grid-template-columns padding row-gap"],
        [".section > .moves, .section > .tablewrap + .notice", "margin-top"],
      ];
      // A new rule that declares nothing but these is let through: they add room below
      // an element and cannot hide, shrink, recolour or move it.
      const ROOM_BELOW = ["padding-bottom"];
      // An opening tag in a form that can be compared: name, then attributes in
      // alphabetical order, the class list sorted and without repeats.
      const tagForm = (tag) => {
        const m = tag.match(/^<([\w-]+)([^>]*)>$/);
        if (!m) return tag;
        const attrs = [...m[2].matchAll(/([\w:-]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g)].map(([, k, v]) => {
          if (v === undefined) return k.toLowerCase();
          const val = v.replace(/^["']|["']$/g, "");
          return k.toLowerCase() + '="' + (k.toLowerCase() === "class" ? [...new Set(val.trim().split(/\s+/))].sort().join(" ") : val) + '"';
        });
        return "<" + [m[1].toLowerCase(), ...attrs.sort()].join(" ") + ">";
      };
      // 1. the notice's own opening tag: tag name, class list, no other attribute
      if (tagForm(open[0]) !== tagForm(NOTICE_TAG)) errors.push(`#correction: the notice's opening tag is ${open[0]} and must be ${NOTICE_TAG} (the order of classes is free). A new class or attribute on it can hide or demote the notice. If the change is meant, update NOTICE_TAG.`);
      // 2. the elements around it, from <main> inward, each by its whole opening tag
      const mainAt = stack.map((s) => s.name).lastIndexOf("main");
      const chain = mainAt < 0 ? [] : stack.slice(mainAt).map((s) => s.tag);
      if (chain.map(tagForm).join(" ") !== NOTICE_CHAIN.map(tagForm).join(" ")) errors.push(`#correction: the notice sits inside ${chain.join(" ") || "no <main>"} and must sit inside ${NOTICE_CHAIN.join(" ")} (the order of classes is free). If the change is meant, update NOTICE_CHAIN.`);
      for (const s of stack) {
        if (/^(details|dialog|template|noscript)$/i.test(s.name)) errors.push(`#correction: the notice is inside a <${s.name}> element. No constant allows this: if it is meant, change this check (verify.mjs, section 12 d) in the same commit.`);
        if (/\s(hidden|inert|style)(?=[\s>=])/i.test(s.tag)) errors.push(`#correction: an element around the notice carries hidden, inert or an inline style (${s.tag.slice(0, 80)}). No constant allows this: if it is meant, change this check (verify.mjs, section 12 d) in the same commit.`);
      }
      // 3. its place in the page: first-screen line, notice, estimates, tests
      const at = { line: html.indexOf('<p class="corrline">'), notice: open.index, estimates: html.indexOf("<!-- LIVE:hero-stats -->"), tests: html.search(/<section\b[^>]*\bid="numbers"/) };
      if (!(at.line >= 0 && at.line < at.notice && at.notice < at.estimates && at.estimates < at.tests)) {
        errors.push(`#correction: the page order must be the first-screen line, the notice, the estimates, then the tests (#numbers). Offsets found: line ${at.line}, notice ${at.notice}, estimates ${at.estimates}, tests ${at.tests}. No constant allows another order: if it is meant, change this check (verify.mjs, section 12 d) in the same commit.`);
      }
      // 4. what site.css declares for the notice and for the elements around it
      // pins(): does this rule style the notice, a thing inside it, or an element of its
      // chain? Yes when any selector in its list (a) names .notice-body, .notice or
      // #correction anywhere, or (b) names .wide, .lead or .hero and ends on one of
      // them, or on a bare tag or "*" (".lead > *", ".hero div": these can match the
      // notice's own frame). No when it names one of those three only as an ancestor
      // of another named element (".hero > .plate[data-plate]", ".lead .stats-lead"):
      // that rule styles the other element.
      const NOTICE_NAMES = /(?:\.notice-body|\.notice|#correction)(?![\w-])/;
      const CHAIN_NAMES = /\.(?:wide|lead|hero)(?![\w-])/;
      const pins = (selectors) => {
        let flat = selectors.replace(/\[[^\]]*\]/g, "[]");
        if (NOTICE_NAMES.test(flat)) return true;
        // fold each :not(), :is(), :has() argument away, keeping only whether it named a chain class
        for (let prev = ""; prev !== flat; ) { prev = flat; flat = flat.replace(/\(([^()]*)\)/g, (m, inner) => (CHAIN_NAMES.test(inner) ? "<.lead>" : "<>")); }
        return flat.split(",").some((sel) => {
          if (!CHAIN_NAMES.test(sel)) return false;
          const subject = sel.trim().split(/\s*[>+~]\s*|\s+/).pop();
          return CHAIN_NAMES.test(subject) || !/[.#\[]/.test(subject);
        });
      };
      const selForm = (sel) => sel.replace(/\s+/g, " ").replace(/\s*([,>+~])\s*/g, "$1").trim();
      const rulesOf = (source) => {
        const out = [];
        const walk = (block, media) => {
          let i = 0;
          while (i < block.length) {
            const brace = block.indexOf("{", i);
            if (brace < 0) break;
            let depth = 1;
            let j = brace + 1;
            while (j < block.length && depth) { if (block[j] === "{") depth++; else if (block[j] === "}") depth--; j++; }
            const head = block.slice(i, brace).replace(/\s+/g, " ").trim();
            const body = block.slice(brace + 1, j - 1);
            if (/^@(media|supports)\b/.test(head)) walk(body, (media ? media + " " : "") + head);
            else if (!head.startsWith("@")) out.push([(media ? media + " " : "") + head, body, head]);
            i = j;
          }
        };
        walk(source.replace(/\/\*[\s\S]*?\*\//g, ""), "");
        return out;
      };
      const propsOf = (body) => [...new Set(body.replace(/"[^"]*"|'[^']*'/g, '""').split(";").map((d) => d.split(":")[0].trim().toLowerCase()).filter(Boolean))].sort().join(" ");
      const pinned = NOTICE_CSS.map(([sel, props]) => ({ sel, key: selForm(sel), props }));
      for (const [sel, body, selectors] of rulesOf(css)) {
        if (!pins(selectors)) continue;
        const props = propsOf(body);
        const key = selForm(sel);
        const same = pinned.findIndex((p) => p.key === key && p.props === props);
        if (same >= 0) { pinned.splice(same, 1); continue; }
        const old = pinned.findIndex((p) => p.key === key);
        if (old < 0) {
          if (props && props.split(" ").every((p) => ROOM_BELOW.includes(p))) continue;
          errors.push(`#correction: site.css has a rule this check does not know, for the notice or an element around it: "${sel}" declares ${props || "nothing"}. If the change is meant, add the rule to NOTICE_CSS.`);
          continue;
        }
        const was = pinned.splice(old, 1)[0].props.split(" ");
        const now = props.split(" ");
        const added = now.filter((p) => !was.includes(p));
        const gone = was.filter((p) => !now.includes(p));
        errors.push(`#correction: site.css rule "${sel}" changed its declared properties${added.length ? `; new: ${added.join(", ")}` : ""}${gone.length ? `; removed: ${gone.join(", ")}` : ""}. If the change is meant, update the rule in NOTICE_CSS.`);
      }
      for (const p of pinned) errors.push(`#correction: site.css no longer has the rule "${p.sel}" (${p.props}). If the change is meant, remove the rule from NOTICE_CSS.`);
    }
  }
  const costCells = [...html.matchAll(/<td class="n cost"[^>]*>([^<]+)<\/td>/g)].map((m) => Number(m[1].replace(/&minus;|−/g, "-").replace(/[%+\s]/g, "")));
  const still = html.match(/<!-- STILL:b -->([\s\S]*?)<!-- \/STILL:b -->/);
  const stillDots = still ? [...still[1].matchAll(/<circle\b[^>]*\bdata-dot\b[^>]*>/g)].map((m) => ({ v: Number((m[0].match(/data-value="([^"]+)"/) ?? [])[1]), row: Number((m[0].match(/data-row="([^"]+)"/) ?? [])[1]), cy: Number((m[0].match(/\bcy="([^"]+)"/) ?? [])[1]) })) : [];
  if (costCells.length !== 6) errors.push(`Tests table: expected 6 "Cost with RTK" cells, found ${costCells.length}.`);
  if (stillDots.length !== costCells.length) errors.push(`Plate B still: ${stillDots.length} dots in the markup, ${costCells.length} rows in the table. Rerun the still export after changing the table.`);
  else {
    stillDots.forEach((d, i) => { if (d.v !== costCells[i] || d.row !== i) errors.push(`Plate B still: dot ${i + 1} carries ${d.v}, the table row says ${costCells[i]}.`); });
    const byValue = [...stillDots].sort((p, q) => p.v - q.v);
    for (let i = 1; i < byValue.length; i++) if (!(byValue[i].cy < byValue[i - 1].cy)) errors.push("Plate B still: dot heights do not follow the values (a higher cost must sit higher on the paper).");
  }
  if (!errors.some((e) => /Correction line|Plate B still|Tests table|#correction/.test(e))) {
    notes.push(`Correction line on the first screen holds the date, 3 struck figures and a link to the notice; the notice (#correction) is not hidden and reads as it did at commit 6d917b4, and its tag, the elements around it, its place in the page and the site.css rules for its classes match the pinned structure; plate B still: ${stillDots.length} dots equal the table's cost cells.`);
  }
}

// ---------- Report ----------
if (errors.length) {
  console.error("VERIFY FAILED:");
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}

console.log("VERIFY PASS");
for (const n of notes) console.log("  + " + n);
console.log(`  + File: ${FILE}`);
