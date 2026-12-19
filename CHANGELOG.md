# Changelog

## 1.8.6 — 2026-12-19

- Show the always-on-top launch command and setup guide under the mini quota button in Settings whenever it opens a browser popup. Hosted dashboards include their address in the command. The hint is available in all nine languages. [#37](https://github.com/capisoft-lib/codex_usage/issues/37)

## 1.8.5 — 2026-12-19

- Update the optional desktop helper to Electron 45.8.2 and Playwright 1.66.1.
- Update the Sites hub to React 19.3.1, Vite 8.4.4 and Vinext 1.4.9. Test sign-in and dashboard redirects in Miniflare.
- Update Wrangler to 4.176.0. Building or testing the Sites hub or Mesh ingress now requires Node.js 22.19 or newer. The local dashboard and collector still support Node.js 22.15.
- Keep the existing subscription cost calculation based on tokens recorded in each billing cycle.

## 1.8.4 — 2026-12-19

- Hover over the credit balance chart to see the nearest recorded balance and its timestamp. Use the arrow keys to step between readings, or Home and End to jump to the first and last readings.
- Keep activity tooltips fully visible near both edges of the hourly quota and overview charts, including on narrow screens.

## 1.8.3 — 2026-12-16

- Speed up Projects and Conversations over long date ranges by reusing daily usage totals. Full session history stays available.
- Sort Conversations by subscription price or API cost across all matching pages. Both sorts use unrounded amounts and keep unavailable prices last.
- Reduce the data read for search and calculate API prices only after filtering the results.
- Ship smaller Docker runtimes for both the dashboard and the headless collector. Both start Node directly and omit BusyBox and the shell. Use `docker exec <container> node --version` for a runtime check.

## 1.8.2 — 2026-12-16

- Show **Subscription Price** under API Cost in Overview and Projects. Configure the monthly amount and billing renewal day in Settings → Costs.
- Show the allocated subscription share in Conversations. The same two visibility toggles control API and subscription prices in project lists and Conversations.
- Allocate each billing cycle's fee using recorded token usage, including usage after banked and automatic resets. Date filters show the matching portion of each cycle.
- Mark the current cycle as provisional and keep both cost estimates available when quota history is missing or malformed.
- Update the Site build to Vite 8.3.7 for the development-server security fix.

## 1.8.1 — 2026-12-16

- Label API costs, session counts, and token totals on the project lists in Overview and Projects.
- Show the recorded weekly quota and estimated subscription share in the selected project's details.
- Place the sort indicators before the Calls, Tokens, and API cost column labels in Conversations.

## 1.8.0 — 2026-12-16

- Configure quota and Banked Reset alerts from Settings and open unread history from the dashboard bell.
- Add optional browser, desktop, Web Push, Telegram and email delivery, quiet hours, test sends and per-rule routing.
- Deliver Web Push on the private Sites hub through a scheduled Mesh check, even with no open dashboard tab.
- Track observed renewals and estimate early depletion for the 5-hour and weekly windows.
- Organize Settings into Quotas, Costs, Machines and Projects, and Interface tabs. Remember the last tab on each browser.
- Control the dashboard's 5-hour and weekly quota summaries separately from the mini window.
- Show quota points on project rows only when a reading supports attribution or gives a measurable threshold.

## 1.7.12 — 2026-12-15

- Open **Statistics** for a private annual recap with five cards covering activity, projects, models, the busiest month, and the year in review. Expand each card for more detail and replay the introduction from the Statistics page.
- Share the displayed card as a PNG through the system share menu on desktop and mobile. The Recap tab exports its dedicated summary image. Copy and download are available when system sharing fails.
- Prepare daily totals for the hosted recap and reuse earlier aggregates so opening Statistics does less work.
- Keep the dashboard footer clear of the mobile navigation and device safe area.

## 1.7.11 — 2026-12-11

- Estimate API costs and Codex credits for GPT-6.3 Astra calls from December 11, including Fast mode, observed cache writes, API Batch and long-context pricing.
- Show the dated rates in pricing history and include them in exports. Unsupported Flex and Ultrafast calls stay unrated.

## 1.7.10 — 2026-12-10

### Dashboard and quota

- Limit Cloudflare D1 detail reads to the selected quota week and retain the observations used by the quota chart. Weekly capacity estimates use the subscription rates for Fast and Ultrafast calls.
- Load machine administration from per-machine totals. Failed reads show unavailable counts and a retry button. Adding or revoking a machine reports network errors, and used or expired enrollment commands are cleared and checked before copying.
- Restore quota readings in the hosted mini window and show the actual model names in the quota pricing dialog.
- Search conversations by the displayed project name, select sessions without a working folder, and apply the same search and usage filters to pricing details and JSON exports.
- Handle equal or reversed custom date bounds and count each local hour once across daylight-saving changes.
- Keep period controls within the mobile viewport, show the hosted privacy label after source detection, and retry theme synchronization after temporary storage failures.
- Cache the quota plan module for offline use, keep separate offline pages for the dashboard and mini window, and preserve caches owned by other applications.

### Performance

- Reuse the pricing report from the loaded all-history overview when opening the dialog or exporting JSON. Those actions need no additional pricing request. Other selections revalidate their report and share concurrent requests. [Dashboard fixes and verification](https://github.com/capisoft-lib/codex_usage/pull/75)

### Security

- Update both container images to Node.js 22.24.0 and require the patched Alpine BusyBox and OpenSSL packages. Update Electron to 44.12.2 and the build dependencies cross-spawn, minimatch, Terser and ws. [Security changes and verification](https://github.com/capisoft-lib/codex_usage/pull/74)

## 1.7.9 — 2026-11-23

- Connect all weekly quota and credit balance readings within the selected reset window, including multi-day gaps, with a single marker at the latest reading.
- Restore the orange projection based on the average pace since the weekly reset or the latest plan change. Quota history and project attribution continue to use reported observations.

## 1.7.8 — 2026-11-23

- Restore the solid line joining reported weekly quota readings and the matching legend on desktop and mobile.
- Document the expected chart behavior and verify sparse readings, hover, and mobile layout in browser CI.

## 1.7.7 — 2026-11-21

- Attribute observed weekly quota increases to a project when it is the only project recorded in every contributing interval. Derive the subscription proration from the attributable quota share, or show the reporting threshold for a flat reading.
- Use the latest account reading for balances. Display only real observations in quota history, and base clearly marked forecasts on measured pace.

Docker: `capitaine/codex-usage-dashboard:1.7.7` / `:latest` and `:1.7.7-agent` / `:agent` for Linux AMD64 and ARM64. Use `1.7.6` and `1.7.6-agent` for rollback.

## 1.7.6 — 2026-11-21

- Compare account quota readings before and after each project's activity in the selected period. Show unchanged whole-percent readings at their reporting resolution and identify observed increases as account-wide.
- Distinguish Codex credit equivalents from included quota and keep the weekly subscription base in settings.

Docker: `capitaine/codex-usage-dashboard:1.7.6` / `:latest` and `:1.7.6-agent` / `:agent` for Linux AMD64 and ARM64. Use `1.7.5` and `1.7.5-agent` for rollback.

## 1.7.5 — 2026-11-21

- Allocate observed weekly quota using subscription weights, including the subscription-specific speed multipliers, through the last quota observation.
- Show the observation time in project details and withhold allocation when the plan changes during the quota window.
- Keep monthly subscription settings and the calculation of the average weekly base.

Docker: `capitaine/codex-usage-dashboard:1.7.5` / `:latest` (dashboard) and `:1.7.5-agent` / `:agent` (headless collector) for Linux AMD64 and ARM64. Use the `1.7.4` and `1.7.4-agent` tags for rollback.

## 1.7.4 — 2026-11-17

- Add the dated GPT-6.2 Astra and Sol API and Codex credit rates, including the Ultrafast promotion and the separate quota multiplier.
- Update the Docker runtime to Node.js 22.23.5 and backport the Picomatch fix for CVE-2026-112366 in the Sites build tools.
- Update the optional desktop helper to Electron 44.11.3, including the revoked certificate block and Chromium security backports.

Docker: `capitaine/codex-usage-dashboard:1.7.4` / `:latest` (dashboard) and `:1.7.4-agent` / `:agent` (headless collector), each for Linux AMD64 and ARM64. Keep existing data volumes and Mesh identities when updating containers. The `1.7.3` and `1.7.3-agent` tags remain available for rollback.

## 1.7.3 — 2026-11-11

- Show the reported Codex credit balance and its observation time next to the weekly quota. Plot credit balances and their net change on a separate scale within the weekly consumption panel.
- Rebuild credit balance history from recorded sessions and synchronize the observed readings without adding balances across reporting machines. Older hubs continue to accept usage syncs from updated collectors.
- Flush the Mesh state file to disk before replacing it to improve durability during interruptions.
- Update React and its server components to 19.2.9 for the hosted dashboard to address CVE-2026-126187.

Docker: `capitaine/codex-usage-dashboard:1.7.3` / `:latest` (dashboard) and `:1.7.3-agent` / `:agent` (headless collector), each for Linux AMD64 and ARM64. Upgrade the receiving hub to display synchronized balances. Keep existing data volumes and Mesh identities when updating containers.

## 1.7.2 — 2026-11-02

- Retain dated subscription changes through repeated quota merges and recalibrate forecasts and estimated capacity after a change, without counting the adjustment as consumption.
- Keep project pages independent of quota history; retain matching cached pages with a visible stale-data notice after refresh failures.
- Retry temporary D1 reads with bounded backoff and emit sanitized diagnostics with request IDs; never replay signed ingestion writes automatically.
- Keep subscription amounts separate per tier, with an editable $100 Pro Lite base.
- Update development glob matching to patched Minimatch 11.0.4 while preserving the CommonJS interface required by ESLint and its plugins; dependency audits retain zero exceptions.

Docker: `capitaine/codex-usage-dashboard:1.7.2` / `:latest` (dashboard) and `:1.7.2-agent` / `:agent` (headless collector), each for Linux AMD64 and ARM64. Update the receiving hub before collectors so dated plan-change metadata is accepted. Preserve existing mounts, storage volumes, and Mesh identity when recreating containers.

## 1.7.1 — 2026-10-27

- Add GPT-6.1 Terra API and Codex credit rates with dated speed and long-context rules.
- Show project-level estimates of weekly quota and subscription allocation, and compare current and historical quota forecasts.
- Preserve project filters and improve page data handling.

## 1.7.0 — 2026-10-27

- Automatically show available Codex reset-credit expirations in the forecast, with a vertical marker and projected usage at each deadline. Used or expired credits disappear on synchronization.
- Add multiple personal target dates in UTC, with editable names, forecast markers, and browser-local persistence. Dates outside the selected quota period remain listed without projecting across a reset.
- Preserve the newest expiry reading across mixed collector versions, and synchronize only expiry dates and quantities, without credit identifiers or descriptions.
- Pin the Docker base to Node 22.23.4 and Alpine 3.24.3, require the stable-branch musl security fix, and audit installed APKs against the correct Alpine branch in CI.
- Update the Sites image renderer to `@vercel/og` 1.0.3 with Satori 0.33.5 to resolve its SVG escaping advisory.
- Package all shared browser modules in both Docker targets, fixing missing transitive imports in the headless agent, and verify its startup in CI.

Docker: `capitaine/codex-usage-dashboard:1.7.0` and `:latest` (Linux AMD64 and ARM64). Recreate containers with their existing configuration and storage volumes. Automatic expiry readings require an updated reporting agent with access to its signed-in Codex App Server; session-only Docker collectors still work without account credentials.

## 1.6.2 — 2026-10-19

- Speed up weekly quota forecasts by reading exact selected-week calls and aggregating older EMA samples and calibration history in SQL, preserving the forecast formula and dated subscription prices.
- Batch Sites metadata and read quota events across active machines with bounded keyset pagination. Measured uncached forecast requests on the private Site fell from 9.7 seconds to 2.1–4.0 seconds; a full reload displayed the chart in 4.4 seconds.
- Cache completed days from recent ranges, including the last seven days, with atomic preparation and invalidation after late writes. Today and partial days remain live.
- Return completed reads during concurrent synchronization without caching them, clear stale quota ETags, and time out requests whose response headers never arrive.
- Reuse bounded request-local pricing summaries without sharing custom prices between requests.

Docker: `capitaine/codex-usage-dashboard:1.6.2` and `:latest` (Linux AMD64 and ARM64). Recreate containers with their existing configuration and storage volumes.

## 1.6.1 — 2026-10-19

- Read Codex's Zstandard-compressed `.jsonl.zst` session archives directly, alongside plain JSONL logs. Compression no longer makes historical usage disappear locally or propagate as Mesh deletions.
- Preserve session identities, calls, tokens and incremental indexing when archives are compressed, and deduplicate compressed/plain copies.
- Keep the last successful snapshot and skip synchronization if a compressed archive cannot be read, preventing partial history from replacing stored data.
- Require Node.js 22.15 or newer for streaming Zstandard support. Existing Docker storage volumes and Mesh identities are retained.

Docker: `capitaine/codex-usage-dashboard:1.6.1` and `:latest` (Linux AMD64 and ARM64). Recreate containers with their existing configuration and storage volumes. Update reporting agents to restore collection of compressed archives.

## 1.6.0 — 2026-10-09

- Add dated Ultrafast pricing for GPT-6 Astra and GPT-6.1 Sol: API and purchased credits use 6x Standard; included-subscription quota calibration uses 8x.
- Correct the older Fast credit multiplier that conflated purchased credits with subscription consumption: 2x billing versus 2.5x quota weighting. Pre-September 30 speed factors remain explicitly reconstructed; this is a correction, not a new price cut.
- Support observed Batch/Flex API cards for GPT-6 and GPT-5.6, with conservative October 9 coverage, and keep these tiers unsupported for Codex credits.
- Add GPT-Rosalind Research with its explicit October 5 API billing boundary and observed credit card, plus the independently priced `chat-latest` API card without mapping it to a moving underlying model.
- Preserve service tiers through collection, Mesh, relational summaries and calculation exports; distinguish Ultrafast in badges, search, history and premium summaries.

Docker: `capitaine/codex-usage-dashboard:1.6.0` and `:latest` (Linux AMD64 and ARM64). Recreate containers with their existing configuration and storage volumes.

## 1.5.5 — 2026-09-30

- Add GPT-6.1 Sol as a distinct model with dated API and Codex rates from September 29, including the lower cached-input price, cache writes, Fast and API long-context pricing.
- Separate GPT-6.1 Sol purchased-credit Fast pricing (2x) from included-subscription quota weighting (2.5x) in quota calibration and forecasts.
- Preserve earlier model rates, historical Fast availability, saved custom prices and original model IDs through collection and Mesh synchronization.
- Include the previously merged recovery of recorded reasoning effort from thread settings.
- Patch vulnerable development-tool dependencies (`undici`, `brace-expansion` and `fast-uri`) without changing the deployed application dependency set.

Docker: `capitaine/codex-usage-dashboard:1.5.5` and `:latest` (Linux AMD64 and ARM64). Recreate containers with their existing configuration and storage volumes.

## 1.5.4 — 2026-09-23

- Add GPT-6 Sol and GPT-6 Luna API pricing to the current and historical catalogs, preserving dated prices and calculation support.
- Recover reporting agents from stale replay sequences after synchronization rejection.

Docker: `capitaine/codex-usage-dashboard:1.5.4` and `:latest` (Linux AMD64 and ARM64). Recreate containers with their existing configuration and storage volumes.

## 1.5.3 — 2026-09-16

- Store usage in relational SQLite/D1 tables and cache historical daily aggregates while preserving pricing boundaries and persistent container data.
- Fix Today-to-All failures during concurrent synchronization and keep old-period figures hidden when the requested data cannot be loaded.
- Reduce history database round trips with larger aggregate batches, select pages before aggregation, and read independent metadata concurrently.
- Add reversible custom project groups and automatic grouping of unambiguous duplicates.
- Show loading indicators per data region, restore legacy identifiers for untitled conversations, and default conversation sorting to the latest call.
- Add an explicit reporting-agent option to synchronize conversation titles.

Docker: `capitaine/codex-usage-dashboard:1.5.3` and `:latest` (Linux AMD64 and ARM64). Recreate containers with their existing configuration and storage volumes.

## 1.5.2 — 2026-09-16

- Load dashboard summaries for the requested page and period, with conversation pagination and on-demand details and pricing reports.
- Index session call dates in Sites and read bounded batches in parallel to avoid scanning unrelated historical snapshots on each visit. Existing snapshots are indexed on first use; subsequent updates maintain the index automatically.
- Preserve quota periods and chart selections across refreshes, merge equivalent reset timestamps, and exclude Spark observations from the standard Codex quota history.
- Keep conditional requests, owner isolation and revoked-machine filtering, and cancel stale page requests during navigation.
- Fix server module packaging for Docker and avoid unnecessary date-range evaluation when rendering standard chart periods.

Docker: `capitaine/codex-usage-dashboard:1.5.2` and `:latest` (Linux AMD64 and ARM64). Recreate containers with their existing configuration and storage volumes. Update reporting agents separately for Spark quota filtering.
## 1.5.1 — 2026-09-07

- Restored quota projections when credit calibration is blocked by unpriced calls, using time-weighted measured quota changes as a fallback. The projection explicitly reports percentage-per-hour/day rates rather than inventing credit amounts.
- Added safeguards for observations older than 24 hours, insufficient coverage, quota decreases, long gaps, and inconsistent current values. Observed history remains separate from the projection.
- Added grouped pricing diagnostics (reason, model, service tier, count and date range) to the pricing dialog and calculation export; exports from the quota page now use its selected quota period.
- Kept unpriced calls excluded from monetary and credit totals. This release restores eligible forecasts without requiring source-log reinjection; it does not assume that every unpriced call has a known rate.

## 1.5.0 — 2026-09-07

- Added five-hour quota tracking, responsive quota navigation, a current WeeklyQuota filter, and separate 12-month and full-history ranges.
- Added an optional always-on-top desktop quota window, including remote dashboard connections through Mesh.
- Added persistent dashboard themes shared with administration and linked desktop quota windows.
- Added GPT-6 Astra and dated pricing history, with historical/current/custom pricing modes and calculation exports.
- Improved forecasts with incomplete pricing history and preserved observed quota curves independently of pricing availability. Unknown rates can still prevent a reliable projection.
- Kept current and completed quota curves continuous through their display endpoint and clarified historical hover values.
- Restored automatic dashboard refresh and collected available reset counts from Codex App Server while preserving unknown values.
- Improved Windows reporting-agent recovery, hidden background execution, removal cleanup, and self-hosted hub diagnostics.
- Localized command-line output and refreshed audited Sites dependencies.

Docker images: `capitaine/codex-usage-dashboard:1.5.0` and `:latest` (Linux AMD64 and ARM64). Pull the new image and recreate the container while preserving its existing configuration and storage volume. Update Windows reporting agents separately to receive collector and supervision changes.

## 1.4.0 — 2026-08-26

- Added an official Windows `CodexUsageMesh` Task Scheduler installer, single-instance PowerShell supervisor, sleep/resume recovery, non-zero-exit restart loop, UTF-8 timestamped logs, state-preserving updates, and task/process/sync/hub diagnostics.
- Extended the observed quota curve horizontally to the current time when no newer usage sample exists, while keeping forecast projection visually distinct.
- Added axis-aligned quota forecast hover details with keyboard navigation and localized date/value feedback.
- Added an installable Android PWA with manifest icons, offline shell caching, and a native install prompt shown only when supported by the browser.
- Added the public project support link to the repository and Docker documentation.
- Updated Alpine runtime packages during Docker builds so published images include currently available operating-system security fixes.

## 1.3.0 — 2026-08-20

- Replaced quota-history arrow glyphs with font-independent CSS chevrons and improved disabled-state visibility on mobile screens.
- Replaced per-machine private-Site bypass credentials with a rate-limited public Mesh ingress; machines now use only one-time enrollment and their own revocable Ed25519 identity.
- Kept Sites and Cloudflare deployment linkage in ignored local files and added neutral templates so every user provisions an isolated private Site, D1 database, and ingress.
- Updated the Sites development toolchain to resolve all npm audit findings and made CI audit complete dependency trees.

## 1.2.0 — 2026-08-15

- Added a seven-day quota forecast with daily boundaries, EMA-weighted consumption, and localized Weekly Quota navigation.
- Added navigable historical weekly quota periods with observed subscription tiers, early-reset boundaries, hourly activity bars, cumulative consumption curves, calibrated credit-capacity estimates, and a centered sticky period navigator.
- Made `public/` the single editable dashboard UI source and generate one manifested bundle for the local server, Docker, and Codex Sites.
- Unified local and hosted reads behind versioned `/api/capabilities` and `/api/usage` contracts.
- Extracted the reusable local collector and added `npm run start:agent` plus a headless Docker target.
- Removed generated Sites dashboard assets from version control; every Sites build now regenerates them from the shared bundle.
- Escaped dynamic KPI metadata and enforced byte-level request limits on Sites Mesh endpoints.
- Updated the Sites build toolchain, added Sites validation to CI, and removed unused package managers from the runtime container image.

## 1.1.0 — 2026-08-14

- Increased all visible interface font sizes by 2 px, with responsive spacing adjusted to preserve the mobile layout.
- Added a sortable last-model-call column to the conversation table.
- Added a persistent custom start/end date-time range, including an unbounded “Now” end mode.
- Added the latest locally observed weekly Codex quota, reset date, and explicit reset-count availability.

## 1.0.2 — 2026-08-12

- Released the complete project as AGPL-3.0-or-later free software.
- Replaced the third-party OpenAI artwork with an original project icon covered by the project license.
- Repositioned Codex as a compatibility reference under the independent Local Usage identity.
- Added persistent source-code and license links to the web interface.
- Added license metadata and the license text to published container images.

## 1.0.1 — 2026-08-12

- Added API-equivalent cost, Codex credit, token, model-call, project, and conversation views.
- Added daily, weekly, monthly, and full-history activity periods with proportional stacked charts.
- Fixed chart baselines so labeled and hidden-label columns stay aligned.
- Added proportional cost and project progress bars.
- Added nine interface languages and persistent local pricing preferences.
- Added incremental on-disk indexing for fast reloads of large Codex histories.
- Restricted data access to sessions, archived sessions, and the session title index.
- Added hardened Docker deployment for Linux AMD64 and ARM64 through Docker Hub and GHCR.
- Added direct Windows, macOS, and Linux launchers, privacy documentation, and 29 automated checks.
