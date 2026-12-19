# Dashboard screenshots

These captures show [version 1.8.4](https://github.com/capisoft-lib/codex_usage/releases/tag/v1.8.4) in English with the green theme. The demo uses fictional sessions, quota readings and a sample monthly fee of $200. The clock is fixed at December 16, 2026, 12:00 UTC.

## Costs and activity

[![Seven days of activity and estimated costs by project](overview.png)](overview.png)

| Project details | Conversations sorted by subscription price |
| --- | --- |
| [![Compare project costs and see the selected project's models and conversations](projects.png)](projects.png) | [![Ten conversations ranked by their estimated share of the monthly fee](conversations.png)](conversations.png) |

## Weekly quota

The credit chart shows the balance and timestamp of a selected reading. The forecast marks a target date and a Banked Reset deadline within the current week.

[![Weekly quota, hourly activity, forecasts, reset deadlines and target dates](weekly-quota.png)](weekly-quota.png)

## Annual statistics

[![Activity calendar in the 2026 recap](statistics.png)](statistics.png)

## Settings

| Price visibility and billing cycle | Banked Reset alerts |
| --- | --- |
| [![API Cost and Subscription Price enabled with a sample monthly fee](settings.png)](settings.png) | [![Alert rules for receiving, using and losing Banked Resets](notifications.png)](notifications.png) |

## Mobile

<p align="center">
  <img src="mobile.png" width="320" alt="Project costs and navigation at a browser width of 430 pixels">
</p>

## Regenerate

From the repository root, with Node.js and Chrome installed:

```sh
npm ci --prefix desktop
node scripts/capture-screenshots.mjs
```

The script serves `public/` on an ephemeral loopback port, generates its data in memory, captures the eight views and closes its browser and server. It uses the existing Playwright development dependency in `desktop/`. The app needs no extra runtime dependency. Set `SCREENSHOT_BROWSER=msedge` to use Edge instead of Chrome.

To capture assets from a separately prepared release, pass `--source <public-directory>`. No build, collector, Mesh connection or live usage server is needed. The script checks page errors, HTTP responses, horizontal overflow, price visibility and the order of the ten displayed subscription prices. It writes the images after the checks pass. See [capture-manifest.json](capture-manifest.json) for the viewport and image dimensions. The mobile view uses a resized Chrome window. It has not been tested on a physical phone as part of this capture.

After regenerating, inspect all eight images and update the UI revision above before committing them.
