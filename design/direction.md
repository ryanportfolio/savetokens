# savetokens.tips design direction

This document implements the constraint contract (`design/constraint-contract.md`). Where it adds detail, that detail serves the contract. Where the contract states a rule, this document does not relax it.

The site is one engineering datasheet for token-saving techniques, in three pages: the home page, a practical guide and an about page. Sections 1 to 4, 8 and 12 to 14 describe the site as built. Sections 5 to 7 and 9 to 11 are the design-phase specification of a parameter table, curves and a live feed; each opens with a line that says how much of it is on the site today.

## 1. Document structure

The three pages share one top bar (the site name, the section links, the Pause control on pages with a plate, the Invert control), one stylesheet and one script.

Text is kept to what a reader needs (owner, 2026-12-15: "as little text as possible"). There are no facts strips under the plates, no numbered section labels above the titles, no captions over the event buttons and no host names beside links. A label stays only where it names a figure, keys a chart, or reports an event.

1.1 Home (`index.html`), top to bottom:
- Plate A.
- The recommendations: a ruled block labelled "Recommended" with four numbered rows, each a link to where the point is covered (three session habits from the guide, and skipping output filtering with RTK). It sits above the page title so it is on the first screen.
- The page title, beside the scope's three event buttons and its readout.
- The estimates, each in a number drum, and two link rows.
- The tests (`#numbers`): plate B with one line that keys the chart, the 4 / 0 / 3 tally beside the title, the "Not recommended for new designs" stamp, and the table of other people's test results.
- Why (`#how`): the block diagram of the RTK filter.
- A strip of punched tape that links to the guide.
- Techniques (`#techniques`) and FAQ (`#faq`).
- The footer, a revision strip.

1.2 Guide (`guide.html`): plate C, the page title beside the tape's three event buttons and its readout, one estimate, "If you only do three things", then eight sections: Why, Basics, Cache, Caveman, Copy, Advanced, FAQ, Reading.

1.3 About (`about.html`): what the site is, how the figures are labelled, how the estimates are computed.

1.4 (2026-12-15) The owner removed the correction notice, the first-screen correction line and the struck figures. The site states its recommendations without reference to earlier statements: no page says what a figure used to be or that one was changed.

## 2. Type

Families and roles are fixed by the contract (Section 4). Restated in build terms.

2.1 Two families ship as self-hosted variable WOFF2 files, Latin subset, in `design/specimen/assets/fonts/`: Archivo (weights 100 to 900, widths 62 to 125 percent) for titles and prose, and Geist Mono (weights 100 to 900) for every number, label, readout, strip and stamp. Both are preloaded and use `font-display: swap`. Each family sits in one CSS variable (`--font-sans`, `--font-mono`).

2.2 Fallback stacks are declared in the contract (4.1) and must be set so a font-load failure still yields a tabular, monospaced numeric column.

2.3 Apply `font-variant-numeric: tabular-nums lining-nums` to every element that holds a number in a column. This is not optional styling; misaligned digits are a bug.

2.4 Four levels, fixed in the contract (4.4): display for the page's one `h1`, section title at 0.6 of display, body, and the mono label. The contract also lists the few Mono sizes outside them (the brand, copy blocks, table numbers and code). Titles narrow through Archivo's width axis as the window narrows: 100 percent from 1100 px up, 86 below that, 70 under 640 px. Body prose sits in the 43rem text column.

2.5 Neither family holds an arrow glyph, so every arrow is a small inline SVG (`.arr`), drawn at the weight of the letters beside it. Where the arrow is part of a quoted example (the caveman reply in the guide's table), the typed character stays in the text beside the drawn one (`.arr-ch`), so a selection copies it and a screen reader reads it. It is set in `savetokens-arrow.otf`, a face of the site's own whose one glyph has no outline and no width (built by `design/specimen/scripts/build-arrow-face.mjs`), so it paints nothing and no system font is used.

## 3. Color

3.1 The named palette, light and dark, is fixed in the contract (Section 3). Implement it as CSS custom properties on `:root` and a `prefers-color-scheme: dark` block, plus a manual `[data-theme]` override that wins in both directions.

3.2 The accent variable is named `--measured`. It is referenced only by the measured value class and the measured-row marker. `verify.mjs` section 11 fails when `--measured` appears in any other selector. No figure qualifies as measured today, so nothing on the site is drawn in it.

3.3 Focus rings, hover states, and buttons use `--ink`, `--graphite` or `--faint`; the one exception is the pressed state of a machine control, which is `--machine` (3.4). The accent is never an interaction color. The focus ring is a 2 px `--ink` outline. On plate A it is two lines, the print's ink at the edge and the print's cream just inside, the same pair in both themes, because the ring crosses the cream print, the cobalt machine and the dark linework.

3.4 `--machine` is the cobalt of contract 3.7: the pressed state of a machine control, and the mark that links a table row to its dot on plate B. Three more variables hold the colours of the prints (`--print`, `--print-ink`, `--print-cobalt`). They do not change with the theme, because a plate stays a cream print on the dark page.

## 4. Grid and spacing

4.1 Spacing is set in rem, so it follows the type size. It is not held to a pixel grid.

4.2 Page content is `min(82.5rem, 100% - 2 gutters)` wide, 1320 px at most, centered. The gutter is `clamp(16px, 4.2vw, 60px)`. The page body never scrolls horizontally. A wide table scrolls inside its own container; under 768 px it stacks instead (8.1).

4.3 A section is a three-track grid: a 13.5rem rail for its label, the 43rem text column, and a margin for notes, 2.5rem apart. Plates, tables and titles span all three. Under 1100 px the grid is one column.

4.4 Vertical rhythm: 6rem between numbered sections, 4.25rem under 1100 px.

4.5 A numbered section opens with the steel rule (a 2 px `--ink` rule with ruler ticks under it, contract 2.18), then its numbered mono label, then its title. This is the only heavy horizontal rule inside a section.

4.6 A plate's band runs the full width of the window. Its height is `clamp(15rem, content width / the plate's aspect, max(17rem, 100vh - 21rem))`. The home hero's plate A stops at `100vh - 25.5rem` so the recommendations and the page title fit on the first screen. Under 640 px the height is `max(15.125rem, 100vw / 1.3)` and the plate shows its phone crop (Section 12).

4.7 The tests table has five columns: Test, RTK version, Model, Cost with RTK, Notes. The cost column is mono and right-aligned so digits stack. Text columns are left-aligned. Column and row rules are `--rule` hairlines; rows are separated by rules only, never by zebra fill.

4.8 Nothing is centered for effect. Every element sits where a datasheet section would place it.

## 5. Component: number slot

On the site today a figure is a `span.fig` with a kind class (`fig-m`, `fig-e`, `fig-s`), a word tag that names the kind for screen readers, the value and the unit. Estimates sit in a number drum (contract 2.19). `verify.mjs` checks the word tag against the class, and the tilde rule. The typed shape, the bracket tags, the table cells, the footnotes and the provenance chip described below are the design-phase specification and are not on the site today.

The number slot is the single most important component. It renders one figure in one of three data states and one of two kinds. It is used in the table, inline in prose, and as a curve label.

5.1 Data shape the slot expects.

```
type FigureState = "live" | "snapshot" | "none";
type FigureKind = "measured" | "estimated" | "spec";

interface Figure {
  id: string;              // e.g. "RTK-READ-01"
  parameter: string;       // "Tokens saved, rtk read"
  kind: FigureKind;
  unit: "tokens" | "percent" | "count";
  // values are null when not characterized
  min: number | null;
  typ: number | null;
  max: number | null;
  // precision the source reported, used verbatim for display
  display: {               // pre-formatted strings, source precision preserved
    min: string | null;    // measured: "24.9 percent"; estimated: null
    typ: string;           // measured: "83.5 percent"; estimated: "~75 percent"
    max: string | null;
  } | null;                // null in the no-data state
  testConditions: {
    counterfactual: string; // "raw vs filtered"
    n: number;
    scope: string;          // "global"
    singleObservation: boolean; // true when n <= 3
  } | null;                 // null for estimated and for no-data
  provenance: {
    source: string;         // "rtk gain" | "session log" | "by design"
    date: string | null;    // ISO date of the snapshot or feed time
    state: FigureState;
    freshness?: string;     // ISO timestamp, only in live state
  };
}
```

5.2 Rendering rules by kind and state.
- Measured and snapshot: leading `[M]` tag, value in `--measured` at source precision, no tilde, Min and Max filled when present else the not-characterized mark, Test Conditions cell filled with counterfactual and n and scope, footnote superscript resolving to "production tested". If `singleObservation` is true, add the "single observation, not a distribution" footnote.
- Measured and live: same as snapshot, plus the provenance chip date is the feed freshness time.
- Estimated (always snapshot or by-design, never live): leading `[E]` tag, value in `--graphite` printed coarse with a mandatory leading tilde, Min and Max and Test Conditions cells show the not-characterized mark, footnote resolving to "guaranteed by design, characterization only, not production tested".
- Spec (vendor-stated, never live): leading [S] tag, value in --graphite printed coarse with a mandatory leading tilde, provenance chip S, vendor spec, no counterfactual, footnote resolving to "vendor specification, not measured here, no counterfactual". Used only for supplier-stated limits such as the context window.
- No data (state "none"): leading kind tag still shown, Typ shows the not-characterized mark, Min and Max blank, Test Conditions reads "not yet characterized", no number, no color. Never a fabricated filler.

5.3 The slot never invents a value. If `display` is null it renders the no-data state. There is no separate placeholder component that could be mistaken for real data.

5.4 Accessibility: the `[M]` and `[E]` tags are real text, not color and not an icon font, so a screen reader announces kind. The provenance chip is associated with its value via `aria-describedby`.

## 6. Component: parameter table (Section 3)

Not on the site today. No page carries a parameter table. The home page has two data tables: the tests table, which lists other people's test results in plain ink (1.1, 4.7), and "Techniques at a glance", which gives each technique's status and where it is covered. This section is the design-phase specification.

6.1 The table is a set of number slots sharing one Test Conditions convention, wrapped in a boxed frame.

6.2 A measured row carries a short `--measured` marker rule at its leading edge (contract 2.5). An estimated row carries no marker. This gives a scannable left-edge rhythm of which rows are tested.

6.3 Today the table holds the 2026-07-18 snapshot only, under the header note "Characterization data: snapshot 2026-07-18, global scope, values subject to revision." The rows present today, each as a measured figure with full Test Conditions, are: rtk read (n=571, 8.9M saved, 24.9 percent), rtk git diff (n=3, 5.6M saved, 99.2 percent, single observation), rtk git log --all -p (n=1, 2.0M saved, 100.0 percent, single observation), rtk grep (n=1199, 448.6K saved, 23.0 percent), rtk vitest run (n=38, 208.4K saved, 92.5 percent), rtk git pull (n=73, 38.9K saved, 92.3 percent). A totals row shows 92,695 commands proxied, 18.4M saved, 83.5 percent. The terse-prompting estimate sits as one estimated row: ~75 percent, Typ only.

6.4 No number outside that snapshot appears in the table as a measured value. Additional technique rows that lack a logged counterfactual appear only as estimated rows or as no-data rows.

## 7. Component: performance curves (Section 4)

Not on the site today. No page draws a curve. This section is the design-phase specification.

7.1 Curves plot characterized behavior, for example saved-percent against command frequency or against input size. Each series is a set of points, each flagged measured or estimated.

7.2 Data shape.

```
interface CurveSeries {
  id: string;
  xLabel: string;
  yLabel: string;
  state: FigureState;
  points: Array<{
    x: number;
    y: number;
    kind: FigureKind;     // measured points carry the accent, estimated do not
    label?: string;       // e.g. part number
  }>;
}
```

7.3 Measured points render in `--measured` with a solid mark. Estimated points or design-target regions render in `--graphite` with a hollow or dashed mark, never in the accent. A curve legend states which marks are measured.

7.4 Before data arrives, a curve renders its axes, labels, and a "not yet characterized" note in the plot area. It draws no line and no invented points.

7.5 Curves scroll horizontally inside their own container on narrow viewports rather than compressing until unreadable.

## 8. Responsive behavior

8.1 What changes, by window width:
- Under 1100 px: the section grid becomes one column and titles narrow to 86 percent width.
- Under 1024 px: the plate controls move under the page title, and the tally moves under its section title.
- Under 900 px: the section links fold behind a Menu button, and the estimates stack.
- Under 768 px: a table stacks into one block per row, each cell under its column name.
- Under 640 px: each plate shows its phone crop, the block diagram stacks, and titles narrow to 70 percent width.
- Under 480 px: the tally stacks into three ruled rows, the numeral first and its label beside it.

8.2 Stacking may not drop the measured-versus-estimated signal on any channel: the word tag, the tilde and the gray of an estimate hold at every width.

8.3 Theme follows `prefers-color-scheme` with a manual toggle (Invert) that stamps `data-theme` on the root and wins in both directions.

## 9. How live data slots in later

Not on the site today: no live feed exists. The figures inside `<!-- LIVE:key -->` regions are written by `design/specimen/scripts/apply-snapshot.mjs` from `data/snapshot.json`. This section is the design-phase specification.

9.1 Two regions are wired for live data: the Section 3 table and the Section 4 curves. Both consume the `Figure` and `CurveSeries` shapes above. Nothing else changes shape when live data arrives.

9.2 The RTK feed. rtk gain output maps one command to one measured Figure: raw-versus-filtered counts become saved tokens and saved percent, the command becomes the parameter and part number, the run count becomes n, scope and date become the provenance and Test Conditions. A build-time or request-time adapter transforms rtk gain JSON into `Figure[]`. Until that adapter runs live, the same shape is filled from the committed 2026-07-18 snapshot file and every provenance state reads "snapshot".

> **Note, 2026-12-15.** The RTK feed is withdrawn. rtk gain counts how much shell output it trimmed, not the bill, so its readings are no longer measured Figures and the 2026-07-18 snapshot no longer fills any measured slot. A measured Figure now requires a before-and-after on the bill from the author's own logs. No figure qualifies at present; measured slots render the no-data state, which the contract already allows (Sections 8.3 and 9). The accent color still marks measured values only.

9.3 The session-log feed. Claude Code and Codex per-message token counts feed the curves and any per-session parameters. Each session log entry maps to curve points flagged measured. A message with no clean counterfactual maps to an estimated point, never a measured one.

9.4 Before data arrives, every consuming component renders its no-data state (Section 5.2, 7.4). The page is complete and honest with zero live numbers: it shows structure, the snapshot where it exists, and not-characterized marks everywhere else.

9.5 When live data replaces the snapshot, the adapter flips each Figure's `provenance.state` to "live" and sets `freshness`. The Revision History strip bumps its revision letter and date. The grid, columns, tags, footnotes, and accent budget do not move. This is the test that the design reserved space correctly: swapping snapshot for live changes values and dates only.

9.6 A single source-of-truth data module holds the current snapshot as typed `Figure[]` and `CurveSeries[]`. Components import from it. No component hard-codes a number in markup, so the live cutover touches one module, not the layout.

## 10. Build order suggestion

The design-phase plan for the components in Sections 5 to 7. The site as built did not follow it (Section 1).

10.1 Build the number slot first, with all three states and both kinds, and its grayscale and screen-reader behavior. Everything else composes it.

10.2 Build the parameter table and totals row on the committed snapshot module next, verifying the accent budget and the left-edge measured markers.

10.3 Add Sections 1, 2, 5, and 6 as static prose and boxed panels, honoring the wit budget (at most one per section, six total, in allowed homes).

10.4 Add the curves against the same data module in their no-data state, then wire the snapshot points.

10.5 Wire the release gates from contract Section 10 into the deploy check: grayscale, accent budget, number audit, copy audit, wit audit.

## 11. Refinement backlog from the adversarial passes

A design-phase backlog for the parameter table and the curves, which are not on the site today.

Four review rounds ran against rendered screenshots. All contract violations found were fixed in the specimen or resolved in the contract; the items below survived round 4 as refinements, not blockers, and belong to the build phase.

11.1 Chart insight bands. The performance scatter is bimodal: structural commands (diff, log, pull, vitest) cluster near 90 to 100 percent, content commands (read, grep) sit near 23 to 25 percent. Label the two bands so the empty middle reads as the finding (savings depend on command kind), not as dead space.

11.2 Mobile parameter cards. Collapse always-empty Min and Max rows into one compact "Min/Max, no distribution" line per card, keeping the honest signal while cutting the longest scroll on the page.

11.3 Distribution provenance note. State once in Section 3 why high-n rows carry no Min/Max in this snapshot (per-command percentages are aggregated, not retained per run), so empty cells read as a data-capture fact.

11.4 Small typography polish. Add a small gap (about 0.2em) between a display-size percent glyph and its footnote superscripts; left-align the wrapped [S] chip in the mobile AbsMax card; open 2 to 3px between the [E] reference-line label and the dashed line; keep chart point labels clear of their markers at 390px.

11.5 Accent budget check on mobile 5.1. The two large measured figures dominate that viewport; run the contract 10.2 accent-area gate against the mobile Section 5 screen specifically when the build lands.

11.6 More application notes. The specimen carries one tip by scope. The build adds short notes for at least RTK-READ-01 and RTK-GREP-01 so Section 5 carries the weight the conceit won on.

## 12. Plates and live layers

Three engraved plates, each with one working part (contract 2.14 to 2.17). Added with the showpiece lift on 2026-12-15.

12.1 Each plate is one inline SVG. The `viewBox` is in the raw plate's pixels (1536x1024), the engraving is an `<image>`, and the live layer is drawn in the same user space, so no mark is positioned in CSS pixels. Boxes (x y w h): A exported and shown `0 178 1536 653`, phone `772 178 624 480`; B exported `0 120 1536 780`, shown `0 196 1536 622`, phone `428 129 984 757`; C exported `0 60 1536 900`, shown `0 150 1536 682`, phone `56 60 1160 892`. Under 640 px the page swaps the `viewBox` to the phone crop; the layer does not change. Every phone crop is 1.3 to 1, so each plate is over 240 px tall at 320 px wide.

12.2 Export. Plates are cropped to the export box and tone-matched so their paper is `#FDF1DC`, the page paper (per-channel gain from each raw plate's median paper colour), then written as WebP (quality 80 to 86) with a JPEG beside each as the fallback an `onerror` handler switches to. Every plate file is under 400 kB, the JPEG fallbacks included. WebP and AVIF both pass the Firefox ESR check; WebP was chosen because an SVG `<image>` has no `<picture>`-style format fallback and WebP alone needs none in current browsers.

12.3 Paper. In the light theme each plate's drafting grid is continued left and right of the raster inside the same SVG (measured line positions, in plate pixels), so the band runs to the window edge with no box. In the dark theme that extension is hidden and the plate is a cream print with a 1 px rule. `@media print` forces the light palette.

12.4 Plate A. Four step traces on the scope screen (plate pixels 826.8,278.6 to 1203.9,506.9), swept left to right in 11 seconds with the next sweep overwriting the last behind a blank gap. Three buttons fire an event at the pen. A press made while the pens are held or flying back is not dropped: the readout names it at once and it lands on the next sweep, in order. With the plate in focus the arrow keys move a cursor across the screen.

12.5 Plate B. The print is `plate-b-recorder-nopen-raw.png`. The pen carriage is `pen-carriage-sprite-raw.png` at 0.4 plate px per sprite px, cut by three clip paths into block, arm and pen. Pose: the block's place on the rail, how far the arm is drawn back through the block, and the pen's lift in its holder. Six dots are read from the "Cost with RTK" cells and placed above or below the zero line at y 543, on every second major grid column. The scale is linear: the script picks the finest round step per minor grid row that keeps every dot on the paper and inside the arm's 88 px of reach. That step places the dots and is printed nowhere; the strip under the plate states the scale in words. Each dot is laid under the nib and grows to 4.5 px with no overshoot. Parked, the nib is at plate (1319.5, 497.5). The print and the pen are decoded at an idle moment after load, before the plate scrolls in.

12.6 Plate C. Feed holes move along the measured tape centrelines over a cover stroke that hides the printed holes. The short and empty prints are composites: the full print's pixels everywhere except where the tape, the pile or the basket differ (found by comparing the share of cream pixels, grown by 9 px, feathered over 3 px; the short print keeps the full print left of x 664). The full and the short print share one drawing of the basket; the empty print draws the basket differently (its back left rim lies up to about 25 px away and its wires are spaced differently).
- *The pile.* `assets/plates/plate-c-folds.png` is a fold map over plate x 664 to 1535, y 150 to 779: every pixel holds the step, 1 to 110, at which the fold of the full print drawn there is laid down, lowest in the picture first (stored as 255 minus twice the step). The page lays the full print over the short print through a mask made of that map and one SVG filter that keeps every step up to the pile's level. The level follows the tape feed, so the pile is laid and drawn off one drawn fold at a time and every edge on screen is an edge in the print. How the map is made (clean tape faces from the full print, slivers joined to the fold beside them, outlines kept with their fold, gaps closed when the last fold around them is laid) is in `design/specimen/scripts/folds-c.mjs`, which is committed and not deployed; rerun it after any change to the full or the short print.
- *The tape.* The short print's own tape runs in and out over the empty print along its measured centreline: the loop, its strand down to the basket's back rim, and the strand from the reader to the basket. The basket with the tape that lies in it changes in one frame, when the pile has gone.
- *Events.* `/compact`: the blade is ringed, the tape stops, then runs fast while the pile is drawn off down to the short loop. `/clear`: the pile is drawn off, the last tape leaves the basket, and the tail runs back over the top. New session: the tape stops, the pile is lifted off, and the loop is drawn out from the head end. Both end on the same drawing: an empty basket and a short length of tape in the head. An empty reader threads a new leader after a short rest, and the pile then grows back with the tape, steadily, until the basket overflows again.
- *What a press reports.* The readout answers a press at once with a word for what is happening and takes the final words when the drawing gets there. The figure's `data-state` (`full`, `short` or `empty`) names the picture last settled on, and changes in that same step. While a change is being drawn the figure carries `aria-busy`. With the plates paused, or the plate off screen, a change that has started stands still and `aria-busy` comes off until the frames run again.
- *Loading.* The two other prints and the fold map are not part of the first load. They load on the first event, or when the pointer or the focus first reaches the buttons. They are also fetched ahead at an idle moment once the page's own files are in, the plate is within a screen of the window, and the reader has scrolled or has stayed six seconds.

12.7 Screen readers. Each plate with buttons has one polite live region that says the result of a press, once per press; the per-frame readouts are silent. The held button on plate C carries `aria-pressed`.

12.8 Without the script. The head script sets `.js` on the root; controls that need it carry `.needs-js` and stay hidden otherwise. The same head script wires Invert and Menu, so they work from the first paint. The event buttons, Pause and the copy buttons get their handlers from `assets/plates.js`: they hold their place, hidden, until that file has attached them and set `.plates-on` on the root. Plates A and B carry their finished state in the markup (`<!-- STILL:a -->`, `<!-- STILL:b -->`), a copy of what the script draws under reduced motion; the script clears it when it runs. After changing the tests table, copy the new still from the reduced-motion page; `verify.mjs` section 12 fails until the six dots match the table.

## 13. Motion

13.1 One `requestAnimationFrame` loop serves every plate on a page. It draws at most 60 times a second (every second or third display frame on faster screens), and only while a plate is on screen and the tab is visible.

13.2 One Pause control in the top bar stops every plate on the page.

13.3 Under `prefers-reduced-motion` nothing moves and each plate shows its finished state: a full trace on A, six dots on B, a still tape on C. Nothing grows back on plate C there, so each press shows that event's end state on the full loop: `/compact` after `/clear` shows the short loop.

13.4 Motion is the instrument working (a sweep with retrace, a pen that lays a dot, tape fed by a sprocket). No print is faded over another (contract 2.13, 2.15).

## 14. Files and checks

14.1 The three pages carry no styles of their own. `design/specimen/assets/site.css` holds every rule, `assets/plates.js` holds the page chrome (except Invert and Menu, which the head script of each page wires) and the three plates, `assets/fonts/` holds Archivo, Geist Mono and a one-glyph face of the site's own (a blank arrow, so a quoted example can keep its typed arrow beside the drawn one; 2.5), `assets/plates/` holds the art. Nothing is loaded from another origin.

14.2 `verify.mjs` is the static release gate. Section 11 checks that the shared files exist, are referenced and are deployed. Section 12 checks the recommendations block (four rows before the page title, each a link that resolves, and RTK listed as "Not recommended"), that no page, `llms.txt` or generated README region refers to an earlier statement (no struck-through element, no `line-through`, none of a fixed list of terms), that the tests table keeps its six rows and source links, and that plate B's dots in the markup equal the table's cells.

14.3 What the browser renders is checked in a browser by the acceptance script, not by `verify.mjs`: the same list of terms in the rendered pages with the script on and off, and the plates in motion.
