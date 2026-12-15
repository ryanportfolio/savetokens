# savetokens.tips constraint contract

Binding rules for the whole site. A violation is a bug, not a preference. The site is one engineering datasheet for token-saving techniques. Every rule below exists to protect one promise: an expert reader can tell, at a glance and without trusting the author, which numbers are measured and which are estimated.

This document governs both the production site and any design specimen or mockup. If a build decision is not covered here, it must not contradict here.

> **Note, 2026-12-15.** Where this contract names RTK (`rtk gain`) as the measuring instrument or the 2026-07-18 snapshot as the real numbers, read it as withdrawn. The RTK counter measures how much shell output it trimmed, not the bill, so its readings no longer count as measured. A measured figure now requires a before-and-after on the bill from the author's own logs. No figure qualifies at present; every measured slot renders the no-data state, which Sections 8.3 and 9 already make legal. The accent rule is unchanged: the accent color appears only on measured values.

> **Note, 2026-12-15 (lift).** The owner changed two things that day and this contract was amended to match. First, IBM Plex is replaced by Archivo and a monospace, self-hosted (Section 4; the monospace was JetBrains Mono that morning and Geist Mono from the second review round the same day). Second, one more colour is allowed: cobalt blue, for the machines in the three engraved plates and for the controls that drive them (Section 3.7). Sections 2.14 to 2.19 give the new elements their meanings. The honesty rules are unchanged: the accent green still marks measured values only, none qualifies today, and nothing is drawn in it.

> **Note, 2026-12-15 (recommendations).** The owner removed the correction notice, the first-screen correction line and the struck figures from the site that day. The site states its recommendations without reference to earlier statements; no rule in this contract requires a notice of a changed figure. What counts as measured is unchanged.

## 1. Scope and precedence

1.1 These rules bind all pages, components, print stylesheets, and generated specimens.

1.2 When a rule here conflicts with a visual preference, the rule wins. When two rules here conflict, the one earlier in this document wins.

1.3 The direction document (`design/direction.md`) implements these rules. It may add detail. It may not relax a rule stated here.

## 2. Element semantics

Nothing on the page is decorative. Every line, rule, box, mark, and label carries one fixed meaning. If an element cannot be assigned a meaning from this list, it does not ship.

2.1 Section rule (heavy horizontal, full content width). Marks the start of a numbered datasheet section. Carries the section number and title. One per section, never used mid-section.

2.2 Table frame (boxed border around a parameter table). Marks a set of characterized parameters. A frame implies the rows inside share a Test Conditions convention.

2.3 Column rule (thin vertical). Separates parameter columns (Symbol, Min, Typ, Max, Unit, Test Conditions). Never used for visual rhythm outside a table.

2.4 Row rule (thin horizontal, inside a table). Separates one parameter from the next. Zebra fill may substitute but never both at once.

2.5 Measured-row marker (short accent rule at the row's leading edge, plus the accent-colored value). Means: this row is production tested and has a real counterfactual behind it. See Section 6.

2.6 Footnote superscript (small raised numeral after a value). Resolves to a statement at the foot of the same section; numbering is section-local. A numbered footnote must be anchored by at least one superscript in its section, and a superscript must resolve in its section. Blanket cautions that anchor to no cell are unnumbered lines led by "Note:" and never carry a number. Three resolutions are reserved and may not be reused for other purposes: "production tested", "guaranteed by design, characterization only, not production tested", and "vendor specification, not measured here, no counterfactual."

2.7 Provenance chip (compact inline label under or beside a number). States where the number came from, its date, its scope, and its sample count. Required on every number. See Section 8.

2.8 Not-characterized mark (a middot, "·"). Means: no value exists for this cell yet. It is the only legal filler for an empty numeric cell. It is never a zero, never a dash that could read as a minus, never "TBD" styled as a value. The middot is reserved for this meaning alone: provenance chips, test-condition cells, and any other field lists use commas as separators, never the middot.

2.9 Absolute Maximum box (boxed panel, heavier frame than a normal table). Reserved for the context-window limits section. Its heavier frame means "exceeding these values degrades behavior." Used exactly once per document.

2.10 Handling-caution panel (ESD-warning style: ruled box, caution glyph, short imperative text). Reserved for the estimate-handling notice. Used at most once per document.

2.11 End-of-life stamp ("Not recommended for new designs"). A rotated or ruled stamp applied only to a technique a newer approach supersedes. It is a status, not a decoration, and appears only on a superseded technique.

2.12 Revision strip (ruled rows at the document foot). Ties a revision letter to a snapshot date and is the authoritative version record. The masthead may carry a current-revision field that mirrors the strip's latest row; no other element states a version.

2.13 Any gradient, blur, glow, shadow-for-depth, floating shape, or symmetric ornament is prohibited. These carry no datasheet meaning and are anti-slop tells. The hatching and stipple inside a plate (2.14) are engraved linework in the art, not page effects, and are allowed.

2.14 Plate (added 2026-12-15). An engraving of a bench instrument, shown as one inline SVG whose `viewBox` is in the plate's own pixels. Three exist: A, a chip under test wired to an oscilloscope (home, top); B, a struck-out tally counter beside a strip-chart recorder (home, "What the tests found"); C, a paper-tape reader with one loop of tape (guide, top). A plate is a figure, not decoration: each one pictures a claim the text beside it makes. In the light theme the page paper is the plate's cream and the plate's drafting grid continues to the edge of the window. In the dark theme a plate stays a cream print with a 1 px rule. A plate never carries a caption, a headline or a number inside the art.

2.15 Live layer (added 2026-12-15). The one part of a plate that works: the scope traces on A, the six dots and the reading hairline on B with the pen carriage that lays the dots, the moving feed holes on C and the tape itself when its loop is shortened. The pen carriage and the three prints of plate C are engraved art moved or revealed by the script, never redrawn by it. It is drawn in the same user space as the engraving, in ink sampled from the plate's linework, at the plate's line weight, so it reads as part of the print. A live layer shows states and events, or values read from the page at run time. It never shows a number of its own. The dots on B take their position from the "Cost with RTK" cells of the table under the plate, on a linear scale (the heavy line is zero; the script picks the step per minor grid row that keeps every dot on the paper and inside the pen arm's reach; one line under the plate keys the chart and prints no number). On plate C the pile is the full print laid over the short print one drawn fold at a time, in step with the tape feed; the short print's tape runs in and out along its own path; the empty print, whose basket is a different drawing, changes in one frame and only when the pile has gone. One print is never faded over another (2.13). The scope and the tape are not to scale; the scope's text alternative says so (the owner removed the visible strips on 2026-12-15). Under `prefers-reduced-motion` a live layer shows its finished state and does not move.

2.16 Facts strip (added 2026-12-15). One line of small spaced mono capitals directly under a plate, facts separated by slashes, with a thin rule under it. It names what the plate shows and states its scale or the lack of one. It is the plate's only caption.

2.17 Machine control (added 2026-12-15). A button that makes a plate do something: the three event buttons under plate A and plate C (`/clear`, `/compact`, new session) and the one pause control in the top bar, which stops every plate on the page. Each is a real button, works from the keyboard, and shows the ink focus ring. Plate A, which takes the focus for its keyboard cursor, shows the ring as two lines, the print's ink and the print's cream, so one of them stands out on the cream print, on the cobalt machine and on the dark linework alike. Its pressed state is cobalt (3.7), and an event button stays cobalt while its event is still on the plate. Machine controls need the page script (`assets/plates.js`), so they hold their place and stay hidden until it has attached their handlers; without it each plate shows its finished state and its text alternative describes that state.

2.18 Section rule as a scale (amends 2.1, 2026-12-15). The heavy rule that opens a section carries ruler ticks under it: one every 8 px, a long one every 40. It still means "a section starts here" and is still used once per section. The same tick language draws the cache-window scale in the guide, where a bar's length is the stated window on a one-hour rule.

2.19 Number drum (added 2026-12-15). The window an estimate figure sits in: a ruled box with the digits spaced like wheels and the unit in its own cell. It changes nothing about the figure's kind: an estimate in a drum is still gray, still carries its tilde and its word tag (Section 6).

## 3. Color

The site is one ink on paper plus exactly one accent, and since 2026-12-15 one machine colour (3.7). The accent has one meaning and a hard usage budget.

3.1 Named palette (light). (Values retuned to the plates on 2026-12-15; the roles are unchanged.)
- Paper (page background): `#FDF1DC`, the cream of the plates, so a plate sits in the page without a box. Every plate is tone-matched to this value when it is exported.
- Ink (primary text, heavy rules, table frames): `#15161C`.
- Graphite (secondary text, provenance chips, footnotes): `#595B62`.
- Rule (thin column and row rules, hairlines): `#D8C9AE`.
- Faint (zebra fill, panel fill): `#F6E8D0`.
- Measured (the one accent): `#147A5C`.
- Machine (cobalt, see 3.7): `#0A3FCF`, sampled from the machine bodies in the plates.

3.2 Named palette (dark). Same roles, inverted stock.
- Paper: `#141519`.
- Ink: `#ECEAE2`.
- Graphite: `#A2A5AC`.
- Rule: `#3A3C41`.
- Faint: `#1E2025`.
- Measured: `#3FB489` (lightened so its contrast against dark paper matches the light-mode ratio).
- Machine: `#6A8DFF` for controls on the dark page. Inside a plate the cobalt, the ink and the cream are the print's own and do not change with the theme.

3.3 The accent Measured means one thing only: this number is production tested and has a real counterfactual behind it. It appears on measured numeric values, on measured data points and traces in performance curves, and on the measured-row leading marker. Nowhere else. The bracket kind tag itself ([M], [E], [S]) prints in Ink or Graphite, never in the accent; the tag is the grayscale channel and the accent belongs to the value.

3.4 Accent usage budget. The accent covers no more than five percent of inked area on any screen. It is never used for links, buttons, headings, section rules, backgrounds, icons, hover states, focus rings, or any decorative purpose. Focus rings and interactive affordances use Ink or Graphite, never the accent.

3.5 Estimated figures never receive the accent. They stay in Ink or Graphite. An estimated value shown in the accent color is a bug.

3.6 Color is a redundant reinforcement of the measured signal, never its sole carrier. The site must remain fully readable and fully distinguishable in grayscale (Section 6.5).

3.7 Machine cobalt (added 2026-12-15). Cobalt means "this is the machine". It appears in three places only: the machine bodies inside the plates, the pressed state of a machine control (2.17), and the mark that links a table row to its dot on plate B (the ring on the dot, the square marker on the row). Cobalt is never a number, never a link, never a heading, never a focus ring, and never stands for "measured" or "good". A figure printed in cobalt is a bug.

## 4. Type system

One grotesque with a width axis, one monospace, one numeric rule. (Amended 2026-12-15: IBM Plex is replaced. The site never shipped the Plex files, so visitors saw system fonts.)

4.1 Families. Both ship as self-hosted variable WOFF2 files, Latin subset, in `design/specimen/assets/fonts/`, preloaded, with `font-display: swap`. Each is held in one CSS variable in `assets/site.css`, so a swap is one line plus its `@font-face` block.
- Sans (`--font-sans`: titles, body prose, question and tactic headings): Archivo, weights 100 to 900, width 62 to 125 percent. Fallback stack: `Archivo, Segoe UI, Roboto, Helvetica, Arial, sans-serif`. Titles narrow with the window through the width axis (100 percent on a desktop, 86 on a tablet, 70 on a phone) so a line still holds twelve characters or more.
- Mono (`--font-mono`: every number, readout, strip, stamp, label, table header, code and copy block): Geist Mono, weights 100 to 900. Fallback: `Geist Mono, ui-monospace, SFMono-Regular, Consolas, Liberation Mono, monospace`. Chosen over JetBrains Mono because its minus sign reads longer than its hyphen in the tests table. The owner's pick of the pair is still open, which is why the family sits in one variable.
- Both are under the SIL Open Font License 1.1; the licence texts sit beside the files.

4.2 No expressive or branded face appears anywhere. A datasheet earns trust by looking uniform and unmarketed. Titles are the same grotesque as the body, heavier and larger, never a second family.

4.3 Tabular figures are mandatory for every number that sits in a column. Mono is fixed width by nature; where Sans shows figures in a column, apply `font-variant-numeric: tabular-nums lining-nums`. Percent columns and token-count columns must align digit for digit.

4.4 Type scale (amended twice on 2026-12-15; rem at a 16px root). Four levels: display, section title, body and mono label. Mono also runs at a few sizes outside them: the brand in the top bar (0.875rem), the guide's copy blocks (0.8125rem), and table numbers and code at close to the body size.
- Display (the page's one `h1`, nothing else): Sans, weight 800, `clamp(3.25rem, 1.6rem + 3.4vw, 4.25rem)`, line-height 0.98. It is at least three times the body size at every width.
- Section title (every section `h2` on the home page and the guide): Sans, weight 800, 0.6 of the display size, line-height 1.04. The about page's `h2` headings are set at the body size, weight 700. It opens a section under the steel rule (2.18) and the section's numbered label. Counts shown beside a title (the tally over the tests table) and the command on the guide link use Mono at this size.
- Body (prose, table cells, question and tactic headings at weight 700): Sans, 1.125rem on a desktop, 1.0625rem on a tablet, 1rem on a phone, line-height 1.55.
- Mono label (strips, table headers, readouts, stamps, section labels, buttons, footer): Mono, 0.75rem (0.71875rem on a phone), weight 500, uppercase, letter-spacing 0.1em. Two exceptions: an event button keeps the case of the command it fires (`/clear`) at weight 600 and letter-spacing 0.04em, and on a phone the top-bar buttons tighten to 0.06em. Numbers in table cells and code inside prose are Mono at close to the body size.

4.5 Headings never end with a period (also a copy rule, Section 7).

## 5. Wit budget

Wit is rationed and homed. It reinforces the genre; it never floats free.

5.1 At most one wit detail per numbered section. At most six across the whole document.

5.2 Wit may live only in these homes: the Absolute Maximum Ratings footnotes, the handling-caution panel, an end-of-life stamp, the Ordering Information part-number decoder, a functional block diagram caption, and the Revision History strip.

5.3 A wit detail must be true and must carry datasheet meaning. A joke that states something false about the tooling, or that exists only to amuse, does not ship.

5.4 Functional furniture is not wit. An element that carries required information (the part-number decoder, a block-diagram caption, a provenance chip) does not spend a wit slot even when it lives in an allowed wit home. Only a detail whose reward is the close read itself counts against the budget.

## 6. Measured versus estimated: the hard rule

This is the reason the site exists. A measured figure and an estimated figure must be impossible to confuse, distinguishable at a glance, and distinguishable without color. The distinction is carried on six channels at once. All six are required on every figure; none alone is sufficient.

6.1 Kind tag (primary, colorblind-safe channel). Every figure carries a leading bracket tag: `[M]` for measured, `[E]` for estimated, `[S]` for a vendor specification (a limit stated by a supplier, not measured here and holding no counterfactual). This tag is text, reads in grayscale, and reads to a screen reader. It is the load-bearing signal. One tag never covers two meanings: an estimate the author derived is `[E]`, a number a vendor states is `[S]`, and neither may borrow the other's footnote.

6.2 Table structure. A measured figure fills Typ, and fills Min and Max when a distribution exists, and always fills a Test Conditions cell. An estimated figure fills Typ only. Its Min and Max cells show the not-characterized mark (Section 2.8); its Test Conditions cell carries the figure's required provenance statement (no counterfactual, design target only), since provenance (2.7) outranks the empty-cell convention. An estimated figure with a populated Min or Max cell is a bug.

6.3 Precision as a signal. A measured value prints to the precision RTK actually reports (for example 83.5 percent, 24.9 percent, 8.9M). An estimated or vendor-spec value prints deliberately coarse and always carries a leading tilde (for example ~75 percent, ~200,000 tokens). The tilde is mandatory on every [E] and [S] figure and forbidden on every measured figure.

6.4 Footnote. A measured value's superscript resolves to "production tested." An estimated value's superscript resolves to "guaranteed by design, characterization only, not production tested." A vendor-spec value's superscript resolves to "vendor specification, not measured here, no counterfactual." These three resolutions are reserved (Section 2.6).

6.5 Color reinforcement. A measured value prints in the accent (Measured). An estimated value prints in Ink or Graphite. Removing all color must not remove the distinction: tags, table structure, tilde, and footnotes still separate the two. Verify in grayscale as a release gate.

6.6 Single-observation caution. Any measured parameter with a small sample count states n in its Test Conditions cell. Rows with n=1 or n=3 carry an added footnote reading "single observation, not a distribution." A flattering single-sample number without this caution is a bug. This applies today to rtk git log --all -p (2.0M saved, 100.0 percent, n=1) and rtk git diff (5.6M saved, 99.2 percent, n=3).

6.7 The estimate example that must stay honest. The terse-prompting claim renders as `[E] ~75 percent`, Typ only, no counterfactual, footnoted "guaranteed by design." It may never be dressed as a tested number.

## 7. Copy rules (binding clauses)

These govern every user-visible string, including this document and any specimen.

7.1 No em dashes anywhere. Use commas, periods, colons, and parentheses.

7.2 Plain, specific language. No invented coinages, no insider jargon, no aphorism flourishes. Name a thing by what it does.

7.3 Headings never end with a period.

7.4 Paragraphs run one to four sentences.

7.5 No death metaphors. Do not write "killed" or "dies" for a saved or dropped token. State the specific verb (dropped, filtered, removed, truncated).

7.6 Every sample number is visibly labeled as sample data. A dated snapshot label satisfies this. The current label is "Characterization data: snapshot 2026-07-18, global scope, values subject to revision."

7.7 No placeholder-flavored microcopy. No "lorem", no "your text here", no "coming soon" styled as content.

## 8. Provenance and the no-fabrication rule

Every number states where it came from. No number is invented.

8.1 Provenance chip contents. A measured figure shows source, date, scope, and sample count, for example: `M, rtk gain, 2026-07-18, global, n=571`. An estimated figure shows: `E, by design, no counterfactual`. A vendor-spec figure shows: `S, vendor spec, no counterfactual`. Chip fields separate with commas; the middot is reserved for the not-characterized mark (Section 2.8).

8.2 (Amended 2026-12-15: the rtk gain snapshot is withdrawn, so no measured number is permitted today; see the note at the top.) The only real numbers permitted today are the 2026-07-18 rtk gain global snapshot listed in the project brief. No additional measured numbers may be invented, rounded into new figures, or interpolated. When a figure is not in that snapshot, its slot renders in the no-data state (Section 9), never a guess.

8.3 Empty is an honest state. A parameter with no measured Min or Max leaves those cells at the not-characterized mark. Blank is legal and expected in a datasheet.

## 9. Live-data reservation: three-state number slots

The Electrical Characteristics table and the Typical Performance Characteristics curves are live-data regions. A later phase pipes rtk gain output and Claude Code and Codex session logs into the same cells. The layout does not change when live data arrives, because every number slot is built to render three states from day one.

9.1 Every number slot renders exactly one of three states, chosen by the data it receives.
- Live: the slot shows a value from the feed plus a freshness timestamp. Its provenance chip date is the feed time.
- Snapshot: the slot shows a value from a dated capture plus the snapshot label (Section 7.6). This is today's default for all measured figures.
- No data yet: the slot shows the not-characterized mark in Typ, leaves Min and Max blank, and its Test Conditions cell reads "not yet characterized." It shows no number.

9.2 A number slot must never fabricate a filler. Zero, a random value, a rounded guess, a "TBD" styled as a value, or lorem text in a no-data slot is a bug.

9.3 State is a property of the data, not the styling. The same slot component accepts all three states and picks its rendering. No separate "placeholder component" that could be mistaken for real data may exist.

9.4 When live data replaces the snapshot, only the values, the provenance dates, and the Revision History strip change. The grid, the columns, the tags, and the footnotes stay put.

## 10. Release gates

Before any deploy, these checks pass or the deploy stops.

10.1 Grayscale check: render the page with color removed. Measured and estimated figures remain distinguishable by tag, structure, tilde, and footnote.

10.2 Accent budget check: the accent appears only on measured values, measured curve points, and measured-row markers, and covers no more than five percent of inked area.

10.3 Number audit: every visible number is either in the 2026-07-18 snapshot with a full provenance chip, or in a no-data slot. No number lacks provenance. No number outside the snapshot appears as a measured value.

10.4 Copy audit: no em dashes, no headings ending in a period, no death metaphors, no placeholder microcopy, every sample number carries its snapshot label.

10.5 Wit audit: at most one wit detail per section, at most six per document, each in an allowed home and each true.
