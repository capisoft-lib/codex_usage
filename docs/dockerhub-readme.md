<p align="center">
  <img src="https://raw.githubusercontent.com/capisoft-lib/codex_usage/main/public/icon.svg" width="96" height="96" alt="Local Usage Dashboard icon">
</p>

# Local Usage Dashboard for Codex

Local Usage turns the Codex session metadata stored on your computer into a fast, privacy-conscious usage dashboard. It can run entirely on one machine, or several machines can send signed, minimized usage snapshots to an optional central dashboard.

[**Stable release 1.8.5**](https://github.com/capisoft-lib/codex_usage/releases/tag/v1.8.5) · [Docker Hub tags](https://hub.docker.com/r/capitaine/codex-usage-dashboard/tags) · [Source code](https://github.com/capisoft-lib/codex_usage) · [AGPL-3.0-or-later](https://github.com/capisoft-lib/codex_usage/blob/main/LICENSE) · [Changelog](https://github.com/capisoft-lib/codex_usage/blob/main/CHANGELOG.md) · [CI status](https://github.com/capisoft-lib/codex_usage/actions/workflows/ci.yml)

## Donate

If you like this project and want to support its ongoing development, you can [buy me a coffee](https://buymeacoffee.com/capitaine). Donations are entirely optional; the dashboard remains free and open source.

## What it shows

- API-equivalent cost split between fresh input, cached input, and output;
- estimated ChatGPT Codex credits, including observed Fast-mode multipliers;
- projects, conversations, model calls, turns, duration, tokens, and cache rate;
- hourly, daily, monthly, and full-history activity charts;
- current and historical weekly quota periods with cumulative consumption and end-of-window forecasts;
- project, model, period, usage, and conversation filters;
- configurable notifications for quota limits and Banked Resets, with quiet hours and notification history
- estimated subscription costs by project and conversation
- nine interface languages.

## New in 1.8.5

- Update the optional desktop helper to Electron 45.8.2 and Playwright 1.66.1.
- Update the Sites hub to React 19.3.1, Vite 8.4.4 and Vinext 1.4.9. Test sign-in and dashboard redirects in Miniflare.
- Update Wrangler to 4.176.0. Building or testing the Sites hub or Mesh ingress now requires Node.js 22.19 or newer. The local dashboard and collector still support Node.js 22.15.
- Keep the existing subscription cost calculation based on tokens recorded in each billing cycle.

## Included from 1.8.4

- Hover over the credit balance chart to see the nearest recorded balance and its timestamp. Use the arrow keys to step between readings, or Home and End to jump to the first and last readings.
- Keep activity tooltips fully visible near both edges of the hourly quota and overview charts, including on narrow screens.

## Included from 1.8.3

- Speed up Projects and Conversations over long date ranges by reusing daily usage totals. Full session history stays available.
- Sort Conversations by subscription price or API cost across all matching pages. Both sorts use unrounded amounts and keep unavailable prices last.
- Reduce the data read for search and calculate API prices only after filtering the results.
- Ship smaller Docker runtimes for both the dashboard and the headless collector. Both start Node directly and omit BusyBox and the shell. Use `docker exec <container> node --version` for a runtime check.

## Included from 1.8.2

Project lists show **Subscription Price** under **API Cost**. Enter the monthly fee and renewal day in **Settings → Costs**. The estimate uses recorded token usage across billing cycles and includes usage after free banked or automatic resets. The date filter shows the portion attributable to the selected dates.

## Included from 1.8.0

- Configure alerts for the 5-hour quota, weekly quota and Banked Resets, with quiet hours and notification history.
- Find notifications, quota display and the mini quota window in the **Quotas** tab in Settings. Choose which summaries appear on the dashboard independently of the mini window.

## Included from 1.7.12

Open **Statistics** for a private annual recap covering activity, projects, models, and your busiest month. Expand a card for more detail or share it as a PNG through your device's share menu.

## Included from 1.7.11

The dashboard prices GPT-6.3 Astra calls from December 11, 2026. Per million input, cached input and output tokens, the Standard rates are $8 / $0.40 / $40 for API usage and 200 / 10 / 1,000 for Codex credits. Pricing history and exports include the new model.

## Included from 1.7.10

Read only the selected quota week from Cloudflare D1 and reuse all-history pricing for the dialog and JSON exports. Both container images use Node.js 22.24.0 and updated Alpine security packages.

## Included from 1.7.7

- Attribute isolated increases in measured weekly quota to a project and calculate the corresponding subscription share. Show only reported history and forecast from measured account pace.

## Included from 1.7.4

- Estimate API costs and Codex credits for GPT-6.2 Astra and Sol with dated rates and separate Ultrafast quota weighting.
- Update Node.js in both images to 22.23.5 for the November security fixes.

## Included from 1.7.3

- Show the last reported Codex credit balance and its timestamp next to the weekly quota.
- Chart the observed balance and net change in credits. Session logs can restore earlier balance readings.
- Flush Mesh agent state to disk before replacing it.

## Included from 1.7.2

- Preserve dated plan changes within a week and calculate forecasts and capacity from consumption after the change.
- Keep projects visible during refresh failures, with a timestamped notice on desktop and mobile.
- Retry temporary D1 reads with bounded backoff and sanitized diagnostics.
- Keep monthly subscription amounts separate per plan.

## New in 1.7.0

- Available Codex resets appear automatically at their expiry dates, with vertical forecast markers and projected usage. Used or expired resets disappear on synchronization.
- Add, edit and remove personal UTC target dates; their markers and estimates are saved in your browser.
- Reset metadata stays minimized and works alongside older reporting agents. An updated agent with access to its signed-in Codex App Server supplies the expiry readings; session-only Docker collectors do not need account credentials.

### Included since 1.6.2

- Faster weekly forecasts and recent-page reads, cached completed days, and bounded history queries.
- Windows tray controls, refreshed dashboard screenshots, and dependency security fixes.

## Included from 1.6.1

Restore historical usage from Codex's compressed `.jsonl.zst` archives without extracting them. Compressed and plain copies keep the same session identity, calls and tokens. An unreadable archive preserves the last successful snapshot instead of triggering historical deletions. The image includes the required Zstandard-capable Node runtime; keep the existing storage volume when upgrading.

### Included since 1.6.0

- Astra and Sol 6.1 Ultrafast are recognized, displayed and priced with dated eligibility.
- Fast credit billing (2x) and quota weighting (2.5x), plus Ultrafast credit billing (6x) and quota weighting (8x), are calculated separately.
- Recent releases added relational SQLite storage, faster history queries, and clearer loading and error states.

## Docker

The public image supports Linux AMD64 and ARM64 and runs as a non-root user:

Use `1.8.5` or `latest` for the dashboard and `1.8.5-agent` or `agent` for the headless collector. The `1.8.4` and `1.8.4-agent` tags are available for rollback.

```text
capitaine/codex-usage-dashboard:1.8.5
```

```bash
docker pull capitaine/codex-usage-dashboard:1.8.5
docker compose up -d
```

Inspect the published multi-platform manifest and digest:

```text
docker buildx imagetools inspect capitaine/codex-usage-dashboard:1.8.5
```

The published manifests include SBOM and provenance attestations. See the [full README](https://github.com/capisoft-lib/codex_usage#readme) for scoped read-only mounts, PowerShell/macOS/Linux commands, Compose configuration, and hardened deployment examples.

## Deployment modes

- **Local GUI:** reads only this machine's Codex session metadata and serves the dashboard locally.
- **Local GUI plus reporting:** keeps the local interface while sending signed minimized snapshots to a configured hub.
- **Headless reporting agent:** sends minimized snapshots without opening an HTTP port.
- **Central hub:** aggregates independently signed machine snapshots through OpenAI Sites or a self-hosted server.

Local mode is the default. Nothing is sent to a hub unless `MESH_HUB_URL` is explicitly configured.

## Privacy and security

- The local server listens on `127.0.0.1` by default.
- Session files are opened read-only.
- The dashboard never needs an OpenAI API credential and never reads `auth.json`.
- Docker mounts only the session directories and title index, not the entire `.codex` directory.
- Browser responses use an explicit allowlist and exclude message text, file contents, local paths, parse details, and modification times.
- Mesh reporting removes disallowed fields before signing and transmission.
- Reporting machines never receive the private Site credential.
- There is no analytics, telemetry, external font, or CDN asset.

Each OpenAI Sites deployment is private to its authenticated owner. Every machine has its own revocable Ed25519 identity and enrolls with a short-lived one-time code.

## Documentation

- [Complete project README](https://github.com/capisoft-lib/codex_usage#readme)
- [Install a reporting agent](https://github.com/capisoft-lib/codex_usage/blob/main/docs/reporting-agent.md)
- [Install the Windows supervised agent](https://github.com/capisoft-lib/codex_usage/blob/main/docs/windows-agent.md)
- [Deploy the central dashboard with OpenAI Sites](https://github.com/capisoft-lib/codex_usage/blob/main/docs/sites-deployment.md)
- [Deploy the public Mesh ingress](https://github.com/capisoft-lib/codex_usage/blob/main/docs/mesh-ingress.md)

Local Usage is independent free software and is not affiliated with, endorsed by, or sponsored by OpenAI. “Codex” and “OpenAI” describe compatibility; their trademarks remain the property of their owners. The complete project is licensed under GNU AGPL version 3 or any later version.
