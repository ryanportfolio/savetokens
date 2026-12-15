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
// No figure qualifies as measured at present: RTK's counter measures output
// size, not the bill. Any fig-m slot is an error until a source with a real
// before-and-after on the bill exists. Raise this, and the slot counts,
// together with that source.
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
// 2026-12-15; restore that check when a measured slot returns.
// 2026-12-15: the owner removed the correction notice and every reference to
// earlier statements. This section used to require the word "withdrawn" on the
// home page; that assertion is removed. The page's position on RTK is checked
// as a recommendation instead, in section 12 ("Not recommended" in the
// techniques table and the RTK row of the recommendations block).
if (!html.includes("no before-and-after log")) errors.push('Provenance statement "no before-and-after log" missing.');
if (!errors.some((e) => e.includes("Provenance statement"))) notes.push("Estimate provenance present.");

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

// ---------- 12. Recommendations, no reference to earlier statements, the tests table and the plate stills ----------
// 2026-12-15: the owner removed the correction notice and every reference to earlier
// statements. His words: "we don't need 'correction' and crossing things out, lets just
// put the actual recommendations and best practices and not reference what we've said
// before about it."
// Removed from this section with the feature they tested, each for that reason:
// - the first-screen correction line (p.corrline): its dated label, its three struck
//   figures, its link to the notice, its wording and its place before the page title;
// - the full notice (#correction): that it exists and is not hidden, its dated label,
//   its three struck figures, and its text against the constant NOTICE_AT_6D917B4;
// - the pinned notice structure: the constants NOTICE_TAG, NOTICE_CHAIN, NOTICE_CSS and
//   ROOM_BELOW, and the checks of the notice's tag, the elements around it, its place
//   in the page and the site.css rules for its classes.
// In their place:
// (a) the home page carries its recommendations before the page title, each row a link
//     that resolves, and states its position on RTK ("Not recommended");
// (b) no page, llms.txt or generated README region refers to an earlier statement
//     (contract v5, check S20): no struck-through element, no line-through, none of
//     the terms in EARLIER_TERMS;
// (c) the tests table keeps its six rows and its source links.
// Kept unchanged from round 2: plate B's six dots are also written into the markup, so
// a page without the script shows what its text alternative says. Those copies are
// figures on the page, so they must equal the "Cost with RTK" cells of the table.
// Nothing above this line was loosened to make room for it.
{
  // (a) The recommendations block.
  const reco = html.match(/<ol class="reco-list"[^>]*>([\s\S]*?)<\/ol>/);
  if (!reco) errors.push("Recommendations: the block (ol.reco-list) is missing from index.html.");
  else {
    if (html.indexOf(reco[0]) > html.indexOf("<h1")) errors.push("Recommendations: the block must come before the page title so it sits on the first screen.");
    const items = (reco[1].match(/<li\b/g) ?? []).length;
    const rows = [...reco[1].matchAll(/<li>\s*<a href="([^"]+)">([\s\S]*?)<\/a>\s*<\/li>/g)].map((m) => ({ href: m[1], text: tagText(m[2]) }));
    if (items !== 4 || rows.length !== 4) errors.push(`Recommendations: expected 4 rows, each one link, found ${items} rows and ${rows.length} links.`);
    for (const row of rows) {
      const [path, id] = row.href.split("#");
      const target = path === "" ? html : path === "/guide" ? PAGE_FILES[1][1] : null;
      if (target === null || !id || !new RegExp(`\\bid="${id}"`).test(target)) errors.push(`Recommendations: "${row.text}" links to ${row.href}, which is not a section of the home page or the guide.`);
    }
    const rtk = rows.find((row) => /\bRTK\b/.test(row.text));
    if (!rtk || rtk.href !== "#numbers" || !rtk.text.startsWith("Skip output filtering with RTK.")) errors.push('Recommendations: one row must open "Skip output filtering with RTK." and link to the tests (#numbers).');
  }
  const rtkRow = [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1]).find((row) => /data-label="Technique">[^<]*\(RTK\)/.test(row));
  if (!rtkRow || !/<span class="notrec">Not recommended<\/span>/.test(rtkRow)) errors.push('RTK recommendation: the techniques table must list output filtering with RTK as "Not recommended".');
  if (!/RTK output filtering is not recommended/.test(meta("description") ?? "")) errors.push('RTK recommendation: the meta description must say that RTK output filtering is not recommended.');

  // (b) Nothing refers to an earlier statement. The terms are those of contract v5, check
  // S20. A term is looked for in what a reader or a crawler is given: the text between
  // tags (JSON-LD included, other scripts and comments left out) and the attributes that
  // carry words. Path data and other geometry are not text, so a coordinate such as
  // "450.3" does not count. If a later snapshot gives an estimate between ~50 and ~59,
  // the "~50" term will stop this gate: narrow that one term then, in the same commit.
  const EARLIER_TERMS = ["correction", "corrected", "withdrawn", "retracted", "no longer", "used to show", "this page showed", "earlier version", "previously", "for the record", "50.3", "983.6", "679,626", "~50", "about 50 percent", "2x baseline"];
  const readable = (source) => {
    const kept = source.replace(/<!--[\s\S]*?-->/g, " ").replace(/<script\b(?![^>]*application\/ld\+json)[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ");
    const words = [...kept.matchAll(/\s(?:content|alt|title|aria-label|placeholder)\s*=\s*"([^"]*)"/gi)].map((m) => m[1]);
    return (kept.replace(/<[^>]+>/g, " ") + " " + words.join(" ")).replace(/&nbsp;/g, " ").replace(/\s+/g, " ").toLowerCase();
  };
  const LLMS_FILE = join(HERE, "llms.txt");
  const README_FILE = join(HERE, "..", "..", "README.md");
  const readmeRegion = existsSync(README_FILE) ? (readFileSync(README_FILE, "utf8").match(/<!-- LIVE:readme-figures -->([\s\S]*?)<!-- END:readme-figures -->/)?.[1] ?? "") : "";
  const texts = [
    ...PAGE_FILES.map(([name, source]) => [name, readable(source)]),
    ["llms.txt", existsSync(LLMS_FILE) ? readFileSync(LLMS_FILE, "utf8").toLowerCase() : ""],
    ["README.md (generated region)", readmeRegion.toLowerCase()],
  ];
  for (const [name, text] of texts) {
    for (const term of EARLIER_TERMS) {
      if (text.includes(term)) errors.push(`Earlier statements: ${name} contains "${term}". The site states its recommendations without reference to what it said before.`);
    }
  }
  for (const [name, source] of PAGE_FILES) {
    const struck = source.match(/<(s|del|strike)\b[^>]*>/i);
    if (struck) errors.push(`Earlier statements: ${name} has a struck-through element (${struck[0]}).`);
    if (/line-through/i.test(source)) errors.push(`Earlier statements: ${name} uses line-through.`);
    if (/#correction\b|\bid="correction"/.test(source)) errors.push(`Earlier statements: ${name} still carries or links to the removed #correction anchor.`);
  }
  if (/line-through/i.test(css)) errors.push("Earlier statements: assets/site.css uses line-through.");
  // The words the script prints into readouts are page text too. Words only: its numbers are geometry.
  for (const term of EARLIER_TERMS.filter((t) => /^[a-z ]+$/.test(t))) {
    if (js.toLowerCase().includes(term)) errors.push(`Earlier statements: assets/plates.js contains "${term}".`);
  }

  // (c) The tests table: six rows, four of which open with a link to their source (two studies fill two rows each).
  const testsSection = html.match(/<section\b[^>]*\bid="numbers"[\s\S]*?<\/section>/)?.[0] ?? "";
  const testRows = [...(testsSection.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1]);
  const sourced = testRows.filter((row) => /<td data-label="Test"><a href="https:\/\/[^"]+">/.test(row)).length;
  if (testRows.length !== 6) errors.push(`Tests table: expected 6 body rows under "What the tests found", found ${testRows.length}.`);
  if (sourced !== 4) errors.push(`Tests table: expected 4 rows that open with a link to their source, found ${sourced}.`);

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
  if (!errors.some((e) => /Recommendations|RTK recommendation|Earlier statements|Plate B still|Tests table/.test(e))) {
    notes.push(`Recommendations block before the page title: 4 rows, each a link that resolves; RTK listed as "Not recommended"; no struck-through element, no line-through and none of ${EARLIER_TERMS.length} terms about earlier statements in the three pages, llms.txt or the generated README region; tests table: ${testRows.length} rows, ${sourced} source links; plate B still: ${stillDots.length} dots equal the table's cost cells.`);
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
