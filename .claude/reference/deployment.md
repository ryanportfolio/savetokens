# Deployment

> Deploy target, build output, asset paths, publish flow.

## Site / hosting

- Host: Vercel, project `savetokens`, team scope `sardonicasts-projects`, production domain `https://savetokens.tips`.
- **Git integration is connected (since 2026-07-19).** Merging to `main` auto-deploys to production. Project `rootDirectory` is `design/specimen` (set via API PATCH; `vercel git connect` had left it at `.`, which would have deployed the repo root).
- Deploy root: `design/specimen/` (static files, no build step). `vercel.json` sets `cleanUrls: true`, so `guide.html` serves at `/guide`.
- `/stk` is the STK site, proxied: `vercel.json` redirects `/stk` -> `/stk/` and rewrites `/stk/:path(.*)` to `https://ryanportfolio.github.io/STK/:path` (the STK repo's GitHub Pages deploy). Content updates land via pushes to ryanportfolio/STK main; no deploy here needed. Gotcha: `:path*` does NOT match the empty path after a trailing slash — the `(.*)` regex form is required or `/stk/` 404s.
- `.vercelignore` excludes `verify.mjs` and `scripts/`; `renders/` must stay deployed (og:image, checked by verify). `data/snapshot.json` deploys on purpose: it is the public machine-readable snapshot (estimates only since 2026-12-15).
- Manual fallback (if git integration is off or a deploy must bypass it):

  ```bash
  cd design/specimen
  npx -y vercel@latest link --yes --project savetokens --scope sardonicasts-projects   # once per checkout
  npx -y vercel@latest deploy --prod --yes
  ```

- `vercel git connect` quirks on this machine: it fails with "No local Git repository found" inside a `.claude/worktrees/*` worktree (the `.git` file confuses it) and even at a normal checkout's subdirectory; pass the repo URL explicitly: `vercel git connect https://github.com/ryanportfolio/savetokens --yes`.
- `link` writes `design/specimen/.vercel/` and `.env.local`; both are covered by `design/specimen/.gitignore`.
- Gate before merging: `node design/specimen/verify.mjs` must pass (release gates for both pages).
- Verify after deploying: `curl --ssl-no-revoke -s -o /dev/null -w "%{http_code}" https://savetokens.tips/guide` plus a sentinel grep for the newest change (see pitfalls: plain curl fails TLS on this machine).

## Live figure pipeline (manual refresh)

Single source of truth: `design/specimen/data/snapshot.json`. Since 2026-12-15 it holds `snapshotDate`, the `caveman` estimate and the `stk` estimates (outline size and the share of a clamped file that stays out). The RTK `rtk gain` readings (from `%LOCALAPPDATA%\rtk\history.db`) were withdrawn that day and the export no longer reads that database; RTK was removed from the machine on 2026-12-04.

1. `node design/specimen/scripts/export-snapshot.mjs` writes `data/snapshot.json` (`snapshotDate`, `caveman`, `stk`). The caveman estimate: assistant `output_tokens` summed from `~/.claude/projects/**/*.jsonl` (deduped by message id; a session counts only on an explicit activation record, hook default or Skill launch), plus the characters in assistant text blocks, converted at an assumed 3.5 characters per token. Their ratio is the share of output that is chat prose -> `[E]` figure, never `[M]`. The older "50% saved" estimate (assumed 2x baseline) was withdrawn on 2026-12-15. Scan results cache per file in `%LOCALAPPDATA%\savetokens-refresh-cache.json` (mtime+size keyed; safe to delete).
2. `node design/specimen/scripts/apply-snapshot.mjs` injects the snapshot into `index.html`, `guide.html`, `llms.txt` and the repo `README.md` via `<!-- LIVE:key --> ... <!-- END:key -->` region markers and JSON-LD parse-and-rewrite. Idempotent; writes LF. It also:
   - writes the STK card from the snapshot's `stk` block as two percentages, never a token count: how much smaller the outline is than the file (median, from `%LOCALAPPDATA%\stk\stats.jsonl`) and the share of the file that stays out once follow-up reads are counted (mean, from Claude Code transcripts). Both are estimates. The page no longer fetches STK's `gain.json`.
   - regenerates `sitemap.xml`: lastmod is each file's last commit date (`git diff HEAD` dirty means today), `/stk/` uses the last STK commit under `docs/` via the GitHub API, keeping the previous date if that call fails. `robots.txt` is static and allows all crawlers, AI crawlers included.
3. `node design/specimen/verify.mjs` is the release gate; its snapshot label is read from `data/snapshot.json`, so stale HTML fails.
4. `scripts/daily-refresh.ps1` orchestrates export, apply, verify, commit, push to `main`. Its Windows Task Scheduler task `savetokens-daily-refresh` was disabled on 2026-12-15; run the script by hand until a new measured source exists. It works in a dedicated clone at `%LOCALAPPDATA%\savetokens-refresh` (auto-created, hard-reset to `origin/main` each run) so the user's working checkout is never touched. Logs to `%LOCALAPPDATA%\savetokens-refresh.log`.

Editing rules: never hand-edit figures inside LIVE regions; change the templates in `apply-snapshot.mjs` instead, then re-run apply + verify. `renders/*.png` screenshots are static and show whatever figures existed when captured. `desktop-1440.png` is the og:image and README hero: a 1440x900 viewport capture (matching the og:image meta), not full page. `mobile-390.png` is full page at DPR 2; it exceeds Chrome's 16384 px capture limit, so a single `fullPage` screenshot repeats content and it must be captured in clips and stitched.
