<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/masthead-dark.svg">
  <img src=".github/assets/masthead-light.svg" alt="savetokens.tips, token-saving techniques for AI coding agents, document STK-001">
</picture>

<p align="center">
  <a href="https://savetokens.tips"><img src="https://img.shields.io/badge/live_site-savetokens.tips-00875f" alt="Live site"></a>
  <a href="https://savetokens.tips/guide"><img src="https://img.shields.io/badge/guide-%2Fguide-111417" alt="Guide"></a>
  <img src="https://img.shields.io/badge/figures-refreshed_by_hand-5f6672" alt="Figures refreshed by hand">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-5f6672" alt="MIT license"></a>
</p>

Source for [savetokens.tips](https://savetokens.tips): token-saving techniques for AI coding agents (Claude Code, Codex), published as a component datasheet. A measured figure needs a before-and-after on the bill from the author's own logs; none qualifies today, so the measured slots stay empty. Estimates carry no such log and print gray with a tilde. No number on the site is invented.

**Correction, 2026-12-15.** Earlier versions showed RTK's `rtk gain` counter readings as measured savings, but that counter measures how much shell output it trimmed, not the bill, and paired tests found no saving they could tell apart from noise: [JetBrains](https://blog.jetbrains.com/ai/2026/07/rtk-claude-code-token-savings/) saw median cost per task rise 7.6% at low effort and no difference at high effort, and [Quesma](https://quesma.com/blog/does-rtk-make-ai-coding-cheaper/) found per-task cost flat with Claude Fable (total bill 5% lower, almost all from one task). Those readings are withdrawn and RTK is no longer recommended; no published test covers rtk 1.3.0 or its API proxy mode. The "~50% saved" caveman estimate is withdrawn too: it assumed a 2x baseline and counted every output token as prose.

<!-- LIVE:readme-figures -->
> **Current figures** (snapshot 2026-12-15)
>
> | | |
> |---|---|
> | **[M] none** | no measured figure at present. RTK counter readings were withdrawn on 2026-12-15: the counter measures output size, not the bill |
> | **[E] ~5%** | of what the agent writes is reply text, with caveman mode on. The saving from the style is not measured. text-block length / 3.5 over 64.0 million output tokens, 793 sessions with caveman on, no before-and-after log |
<!-- END:readme-figures -->

<a href="https://savetokens.tips"><img src="design/specimen/renders/desktop-1440.png" alt="The savetokens.tips home page, laid out as an engineering datasheet"></a>

## The guide, condensed

Tokens are metered and billed, and every word in a session gets reread on every turn, so cost compounds as the transcript grows. Everything below fights that one fact. The full version, with copy-paste blocks for `CLAUDE.md` and `AGENTS.md`, is at [savetokens.tips/guide](https://savetokens.tips/guide).

Audit before you optimize: `/context` shows what fills the window at session start, `/usage` shows plan spend. Then fix what the audit actually shows.

| Habit | Why it works | Do this |
|---|---|---|
| One task per session | Every leftover token is reread on every later turn | Start fresh when the task changes |
| `/clear` between unrelated tasks | Wipes context at zero loss when nothing carries over | Cheapest move there is; use it often |
| `/compact` with work left | Keeps conclusions, drops the transcript; the summary costs extra up front | With plenty of the task left; not mid-investigation or right before you finish. Say what to keep, or use [`/smart-compact`](https://github.com/ryanportfolio/Harness-Firmware/tree/main/.claude/skills/smart-compact) |
| Name paths, do not paste files | A pasted file is reread every turn; an agent read happens once | "Fix the expiry check in auth middleware" beats "look at auth" |
| Work in bursts | Cached rereads cost a tenth of input or less until the cache expires: 1 hour for Claude Code's main chat within a subscription's included usage, 5 minutes otherwise; at least 30 minutes by default for Codex on GPT-5.6 and later | Reply before it expires; before a longer break, `/clear` or `/compact` |
| Caveman mode | Shorter replies that are quicker to read, without dropping facts. The saving on the bill is not measured | Paste the [copy block](https://savetokens.tips/guide#copy) into your instruction file |
| Thin instruction file | `CLAUDE.md` / `AGENTS.md` reloads every session, so every line is a recurring cost | Cross-cutting rules only; topical detail in files loaded on demand |
| Prune connectors | Every MCP server ships its tool definitions into context at session start, used or not | `/context` shows each one's cost; disconnect the idle ones |
| Match the model to the task | Mechanical work does not need the strongest model at the highest effort | Route bulk work to a cheaper tier, keep the strong tier for hard problems |
| Subagents are not a discount | Fresh context, rereads, plus a report-back tax; total spend usually rises | Dispatch for big independent scopes to keep the main transcript short |
| Scripts over agent turns | Writing the script costs tokens once; every later run is free | Deterministic, repeatable work goes in a script |

## Measured versus estimated

The site borrows a hard convention from real datasheets: production-tested figures versus design nominals. A measured figure has a real before-and-after on the bill from the author's own logs and prints green at source precision. An estimate has no counterfactual, prints gray, coarse, and with a leading tilde. Empty cells are legal; a guess never fills one. No figure is measured at present.

## How the figures stay live

The refresh runs by hand. Its daily scheduled task was disabled on 2026-12-15, when the RTK readings were withdrawn, and stays off until a new measured source exists.

1. [`export-snapshot.mjs`](design/specimen/scripts/export-snapshot.mjs) scans the local Claude Code session logs (`~/.claude/projects/**/*.jsonl`) and STK's own log for the caveman and STK estimates and writes [`data/snapshot.json`](design/specimen/data/snapshot.json): the snapshot date and those estimates, nothing else (also served publicly as the machine-readable feed).
2. [`apply-snapshot.mjs`](design/specimen/scripts/apply-snapshot.mjs) injects it into `index.html`, `guide.html`, `llms.txt`, and this README through `LIVE` region markers. Figures inside those markers are generated; edit the templates, never the output.
3. [`verify.mjs`](design/specimen/verify.mjs) is the release gate: stale figures, a missing tilde, or a mislabeled kind fails the build.
4. [`daily-refresh.ps1`](scripts/daily-refresh.ps1) runs the three above, commits, and pushes; merging to `main` auto-deploys.

## Repo map

| Path | What it is |
|---|---|
| [`design/specimen/`](design/specimen/) | The deployed site: three static pages, no build step, no dependencies |
| [`design/specimen/data/snapshot.json`](design/specimen/data/snapshot.json) | Current figures, machine-readable |
| [`design/conceit.md`](design/conceit.md) · [`direction.md`](design/direction.md) · [`constraint-contract.md`](design/constraint-contract.md) | The design system: why a datasheet, and the rules the pages obey |
| [`scripts/daily-refresh.ps1`](scripts/daily-refresh.ps1) | The pipeline runner, run by hand (its scheduled task is disabled) |

## Run it locally

```bash
npx -y serve design/specimen        # or any static file server
node design/specimen/verify.mjs     # release gates; must pass before merging
```

## License

[MIT](LICENSE). The figures describe one developer's logged usage; your numbers will differ, which is rather the point of measuring.
