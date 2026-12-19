<p align="center">
  <img src="public/icon.svg" width="96" height="96" alt="Local Usage Dashboard icon">
</p>

# Local Usage Dashboard for Codex

Local Usage turns the Codex session metadata stored on your computer into a fast, privacy-conscious usage dashboard. It can run entirely on one machine, or several machines can send signed, minimized usage snapshots to an optional central dashboard hosted with OpenAI Sites or on your own server.

[**Stable release 1.8.5**](https://github.com/capisoft-lib/codex_usage/releases/tag/v1.8.5) · [Docker Hub tags](https://hub.docker.com/r/capitaine/codex-usage-dashboard) · [AGPL-3.0-or-later](LICENSE) · [Changelog](CHANGELOG.md) · [CI status](https://github.com/capisoft-lib/codex_usage/actions/workflows/ci.yml)

![Local Usage dashboard with API costs, Codex credits and subscription estimates by project](docs/screenshots/overview.png)

*The real dashboard with synthetic demo data. [Explore the screenshots](#screenshots) · [Quick start](#quick-start-local-gui-only)*

Setup guides: [deploy the central dashboard with OpenAI Sites](docs/sites-deployment.md) · [deploy the public Mesh ingress](docs/mesh-ingress.md) · [install a reporting agent](docs/reporting-agent.md)

## What the application shows

- API-equivalent cost using the observed Standard or Fast service tier, split between fresh input, cached input, and output;
- estimated ChatGPT Codex credits, including the observed Fast-mode multiplier for each call;
- projects, conversations, model calls, turns, duration, tokens, cache rate, and cost share;
- hourly, daily, and monthly activity charts with click-to-zoom drill-down;
- a transient **Custom** date range while drilling into a chart, applied to the rest of the page without overwriting the user's saved Custom range;
- current and historical weekly quota periods, including the subscription tier observed during each period;
- a private annual recap in **Statistics**, with shareable PNG cards;
- early or free-reset boundaries, hourly activity bars, cumulative quota consumption, and a projection to the end of the current quota period;
- editable target dates on the forecast, with vertical markers and the projected usage at each deadline;
- filters by project, model, period, usage, and conversation name.

The interface is available in French, English, German, Spanish, Italian, Portuguese, Japanese, Russian, and Simplified Chinese. The browser language is used on first visit when supported. Explicit language choices, date preferences, and custom pricing remain in browser storage.

Available Codex reset credits automatically appear under the quota forecast with their account-provided expiry dates in UTC. Each expiry within the current quota period gets a vertical marker and the projected usage at that instant; used or expired credits disappear on refresh. No date needs to be entered. Credits expiring after the displayed period remain listed without extrapolating across the weekly reset.

When Codex reports a finite account credit balance, the weekly quota page shows that balance and its observation time. The consumption panel plots the balance on a separate credit scale using readings from Codex session logs and the local App Server. It shows the net balance change over the observed part of the selected week. Readings can include complimentary and purchased credits in a single balance.

### Quota notifications

Open **Settings → Quotas → Manage notifications** to enable alerts. Select the channels for each rule and save. The bell opens the last 100 events and marks them read. Use **Channels** to grant browser permission, register a Web Push device or send a real test. Tests bypass the master switch and quiet hours.

- **Banked Resets** defaults to reminders 60 and 10 minutes before each expiry. Enter minutes separated by commas. Credits sharing a deadline are grouped. An increase indicates a new credit. A decrease before the deadline suggests redemption, and disappearance at or after the deadline suggests expiry. Codex supplies quantities and deadlines, so a change during a monitoring gap can be ambiguous.
- **5-hour and weekly quotas** support remaining percentages, exhaustion, advance reminders, confirmed renewals and optional depletion forecasts. The 5-hour rule can also report the first activity in a new window. Forecasts extrapolate recent observations over up to 30 minutes or six hours respectively. They need at least five minutes or one hour of history. An elapsed countdown alone never confirms renewal.
- **Preferences** controls the monitored source, sound where supported and quiet hours in the time zone of the browser saving the settings. Quiet events only appear in history. Turning alerts off retains the rules. Alerts start disabled.

The Node dashboard checks every 15 seconds while running. Allow for the collector refresh interval. Observations older than five minutes are ignored for consumption and renewal. The hosted scheduler can remind you of an upcoming Banked Reset using the last known deadline while collectors are offline, with its observation time in the message. Banked Reset alerts need a collector with live Codex account access. A container reading only session files does not have those credentials. Use one dashboard server per account to share alerts across machines. Independent servers cannot coordinate. The private Sites hub uses D1 and a minute trigger on the Mesh ingress for Web Push. In **Channels**, enable Web Push on each device to subscribe. The first subscription routes enabled browser alerts to push. Deployments without access to the notification API use browser storage and browser delivery with the tab open. Background tabs can be throttled.

| Channel | Setup |
| --- | --- |
| Browser | Allow notifications on a secure origin or localhost and keep a dashboard tab open. One tab claims each browser alert. |
| Desktop | Start the dashboard through `npm run start:desktop` with its local port free. The helper owns the server and can notify while the mini window is closed. |
| Mobile Web Push | Set `NOTIFY_PUSH_CONTACT` to a valid mailto URL. On the phone open the HTTPS dashboard, install the web app if required, and connect from Channels. Repeat for each device. |
| Telegram | Set `NOTIFY_TELEGRAM_TOKEN` and `NOTIFY_TELEGRAM_CHAT` on the server. |
| Email | Set `NOTIFY_RESEND_KEY`, `NOTIFY_EMAIL_FROM` and `NOTIFY_EMAIL_TO` on the server for Resend. |

Pass these variables to the Node process or use the Compose environment file. Restart after changing them. The browser never receives provider secrets. Outbound messages contain quota information and dates. Sent indicates acceptance by the channel, not confirmation that the person saw it. Keep the private `notifications.json` beside the snapshot or `mesh-notifications.json` beside the hub store (override with `NOTIFY_STATE_PATH`) out of version control. It contains rules, event history, push subscriptions and the VAPID key.

By default the notification API is loopback-only. For a trusted private reverse proxy, set `NOTIFY_ORIGIN` to the exact HTTPS origin without a trailing slash. The proxy must authenticate access, preserve Host and prevent direct access to the backend. Origin checks do not authenticate users. Settings and push recipients are shared across this server. Keep it private.

### Weekly quota chart behavior

- The activity bars show hourly API-equivalent cost. The forecast chart below uses the percentage of the account's weekly quota consumed. The credit balance has its own chart and units.
- The quota and credit balance charts each connect all readings within the selected week, including gaps of more than a day. Each solid line spans the first through last reading and marks only the latest reading. A single quota reading appears as a marker, and a week without readings shows an unavailable state. Quota hover reports the date and value of the nearest actual reading.
- Dashed projections begin at the latest reported reading for the current week and are marked as approximate. The current projection uses average quota consumption since the reset or the latest plan change. The rolling projection uses historical account readings. Project proration requires an attributable quota increase or a reported threshold.
- The browser regression check covers the solid line, sparse weekly readings, forecast goals and mobile overflow. Run `node scripts/verify-forecast-goals.mjs --dist` after `npm run build:ui`, with the desktop dependencies and Chrome installed. CI runs this check before the native desktop tests.

**Target dates → Add a date** also lets you name personal deadlines, such as a project delivery. Dates are entered and displayed in UTC and saved in this browser. Each date within the displayed quota period gets a numbered vertical guide and the corresponding usage estimate. Dates outside that period remain listed; forecasts do not extend across a reset. Targets can be edited or deleted and do not change the quota or simulate a reset.

Choose your theme in **Settings → Interface**. The choice applies immediately to the dashboard and its charts, persists in this browser and synchronizes across tabs on the same origin. Local and hosted dashboards share the same themes. See [UI themes](docs/ui-themes.md) to add a palette.

The **Projects** page combines conversations without an identifiable project into one **No project** entry, across machines. Its totals and recent conversations follow the selected period. Open its conversations to filter by this project identity, including sessions without a working folder. The entry also appears in the overview and project group settings when relevant sessions exist.

The server indexes sessions incrementally and persists a derived snapshot. An open page checks for newer data every 15 seconds, while **Refresh** forces an immediate source check.

Subscription changes within a quota week retain their observed date and percentage. Forecasts and capacity estimates use consumption since the latest plan change, without treating the capacity adjustment as new activity or a weekly reset. The first 24 hours are marked provisional. Monthly amounts are saved separately per plan; the user-reported Pro Lite base is $100 and remains editable in Settings.

Project pages read lightweight quota metadata independently of the full quota history. Temporary D1 read failures receive bounded retries; a failed refresh keeps the matching cached page visible with its original update time. Cached pages remain in the current browser tab and are never substituted across filters or data sources.

## Screenshots

Compare the API equivalent with the estimated subscription cost of each project, then sort individual conversations by either price.

| Projects | Conversations by subscription price |
| --- | --- |
| [![API costs, subscription estimates and model breakdown for a selected project](docs/screenshots/projects.png)](docs/screenshots/projects.png) | [![Conversations sorted by estimated subscription price, highest first](docs/screenshots/conversations.png)](docs/screenshots/conversations.png) |
| **Weekly quota and reset deadlines** | **Annual statistics** |
| [![Weekly activity, two forecasts and Banked Reset deadlines](docs/screenshots/weekly-quota.png)](docs/screenshots/weekly-quota.png) | [![Annual recap with a calendar of active days](docs/screenshots/statistics.png)](docs/screenshots/statistics.png) |

<details>
<summary>Cost settings, notifications and mobile view</summary>

| Cost settings | Notifications |
| --- | --- |
| [![Choose which prices to display and set the monthly amount and renewal day](docs/screenshots/settings.png)](docs/screenshots/settings.png) | [![Configure reminders before a Banked Reset expires](docs/screenshots/notifications.png)](docs/screenshots/notifications.png) |

<p align="center">
  <img src="docs/screenshots/mobile.png" width="300" alt="Project costs and bottom navigation at mobile width">
</p>

</details>

All screenshots use fictional projects and usage data. [Full-size gallery and capture instructions](docs/screenshots/README.md).

## Deployment models

The same dashboard supports four complementary modes:

| Mode | Start it with | Interface | Data destination |
| --- | --- | --- | --- |
| Local GUI | `npm start`, the launch scripts, or the dashboard Docker image | Local web GUI on port 4317 | This machine only |
| Local GUI + reporting agent | Local GUI with `MESH_HUB_URL` configured | Local and Centralized views | Signed minimized snapshots are sent to the selected hub |
| Headless reporting agent | `npm run start:agent` or the Docker `agent` target | None; no HTTP port | Signed minimized snapshots are sent to the selected hub |
| Central hub | `sites-hub/` on OpenAI Sites, or `DASHBOARD_MODE=hub` locally | Aggregated web GUI and machine administration | D1 on Sites, or the self-hosted hub store |

Docker Hub serves the dashboard under `latest` and the headless collector under `agent` for Linux AMD64 and ARM64. To pin a deployment, select the matching versioned tags from the [published tag list](https://hub.docker.com/r/capitaine/codex-usage-dashboard/tags).

The “agent” in this README is a collector and reporter belonging to this project. It is not an autonomous Codex AI agent: it cannot execute tasks, read arbitrary files, or receive commands from the hub.

```mermaid
flowchart LR
  subgraph A["Windows, macOS, or Linux machine"]
    LogsA["Local Codex session metadata"] --> CollectorA["Local collector"]
    CollectorA --> GuiA["Optional local GUI"]
  end
  subgraph B["Another machine"]
    LogsB["Local Codex session metadata"] --> CollectorB["Headless or GUI collector"]
  end
  CollectorA -->|"signed minimized snapshots"| Hub["OpenAI Sites or self-hosted hub"]
  CollectorB -->|"signed minimized snapshots"| Hub
  Hub --> Central["Centralized dashboard"]
```

Local mode is always the default. Nothing is sent to a hub unless `MESH_HUB_URL` is explicitly configured.

## What is new on `develop` compared with `main`

- a persistent Custom date-time range, including an unbounded **Now** end;
- chart click drill-down that temporarily filters the entire page to the visible range;
- current and navigable historical weekly quota periods, with observed plan tiers and correct early-reset boundaries;
- responsive hourly historical charts and cumulative current-period quota projections;
- Standard/Fast API-equivalent pricing and separate ChatGPT Codex credit calculations;
- one deterministic browser bundle shared by local Node, Docker, and Sites deployments;
- versioned `/api/capabilities` and `/api/usage` contracts across all runtimes;
- an optional signed multi-machine Usage Mesh;
- a reusable collector, a headless agent entrypoint, and a dedicated Docker target;
- an authenticated OpenAI Sites hub backed by D1, with enrollment and node revocation.

## Requirements

- [Node.js](https://nodejs.org/) 22.15 or newer for the local dashboard/agent, or [Docker](https://www.docker.com/);
- a local Codex installation with session files under the Codex home directory;
- Node.js 22.19 or newer when developing or testing `sites-hub/` locally.

The root application has no npm runtime dependencies. Windows, macOS, and Linux are supported anywhere Node.js or Docker can access the user's Codex data directory.

Usage is stored relationally in embedded SQLite locally and in Docker, and D1 on Sites. No database server or SQL container is needed. Existing JSON caches are imported automatically without deleting the originals. See [storage, migrations, backups and performance](docs/relational-storage.md).

## Quick start: local GUI only

Clone the repository:

```bash
git clone https://github.com/capisoft-lib/codex_usage.git
cd codex_usage
```

On Windows, double-click `start-dashboard.cmd`, or run:

```powershell
.\start-dashboard.cmd
```

On macOS or Linux:

```bash
chmod +x start-dashboard.sh
./start-dashboard.sh
```

The equivalent direct command on every OS is:

```bash
npm start
```

Open [http://127.0.0.1:4317](http://127.0.0.1:4317). With no `MESH_HUB_URL`, the GUI stays local and does not start outbound reporting.

Direct mode reads only these paths under the current user's Codex directory:

```text
~/.codex/sessions/
~/.codex/archived_sessions/
~/.codex/session_index.jsonl
```

It does not authenticate with OpenAI and never opens `auth.json`.

Both plain `.jsonl` sessions and Zstandard-compressed `.jsonl.zst` archives are indexed directly. Compressing a Codex archive preserves its usage history; no extracted copy is needed. If an archive cannot be read, the collector keeps its last successful snapshot and skips synchronization instead of sending historical deletions.

## Optional mini quota window

In dashboard Settings, choose the five-hour quota, weekly quota, or both, then open the compact window. It uses the selected data source, language and palette. The browser popup does not guarantee always-on-top behavior. When the button opens a browser popup, Settings also shows the desktop launch command and a link to this guide. Hosted dashboards include their address in the command.

For a native always-on-top window, install the **separate** desktop helper with Node.js 22.15 or newer:

```bash
npm ci --prefix desktop
npm run start:desktop
```

Electron is confined to `desktop/`; `npm start`, the existing platform launchers, Docker and the headless agent keep their dependency-free behavior. The Electron binary downloads on first launch if necessary.

The desktop helper opens the miniature immediately and respects `HOST` and `PORT`. It reuses a compatible dashboard already running at that address, or starts its own server. Closing the window keeps the tray menu available; **Quit Codex Usage desktop** stops only a server started by this helper. The application menu provides the same actions if the tray is unavailable.

To display quotas from an existing local server, Docker deployment or hosted Site, run the helper **on your desktop computer** with the dashboard URL:

```sh
npm run start:desktop -- --url https://your-dashboard.example/
```

This mode starts no local collector or server. The miniature is bundled locally; the remote deployment does not need to provide `mini.html`. An accessible dashboard API works directly. For a private Mesh hub, open **Configure access**, create a one-time association code in the site's administration (the same operation used for an agent), and enter the supplied **hub address** and **code**. Use the public Mesh ingress address supplied by the administration, which can differ from the dashboard URL. No OpenAI login runs inside Electron.

The helper stores its own Mesh identity in its operating-system user-data directory and reconnects on subsequent launches with the same dashboard URL. It only sends signed read requests, never collects or uploads sessions, and never shares the sending agent's identity. The current Mesh protocol grants the same node permissions as an agent; it does not issue a read-only credential. Revoke the **Quota desktop** node in the administration to withdraw access. The existing sending agent remains responsible for fresh observations.

When the helper starts the server, the dashboard Settings button opens the native window and passes its preferences. When reusing an independently started server, that button remains a browser popup; use the desktop menu to reopen the native window. Browser and Electron preferences live in separate storage, so existing native windows do not live-sync preferences from an external browser. Reopening through Settings passes the latest selection to a helper-owned server.

The miniature polls every 15 seconds and updates countdowns every second. It displays the last observation time separately from the last successful check, labels observations older than five minutes, and keeps the last values visibly marked on connection loss. Expired balances are not reused for a new quota window. A hosted dashboard selects its centralized source automatically.

Desktop validation: after `npm run build:ui`, run `npm test --prefix desktop` in a graphical desktop session (or under Xvfb on Linux). The smoke tests use isolated profiles and empty Codex directories. Windows CI runs them alongside the existing checks; screenshots are saved in the temporary directory printed by the test. Native behavior on macOS and Linux still requires platform-specific verification.

## Docker

The dashboard image runs as a non-root user with all Linux capabilities removed. Only the three required Codex sources are mounted read-only; the `.codex` root and `auth.json` are never mounted. A named volume preserves the derived snapshot and, when enabled, the reporting agent's device identity.

### Build the 1.8.6 dashboard from source

Build the dashboard image from this checkout.

```sh
docker build --target dashboard -t capitaine/codex-usage-dashboard:1.8.6 .
```

### Published dashboard image

Docker Hub publishes the dashboard and headless collector for Linux AMD64 and ARM64. Starting with 1.8.3, both containers launch Node directly and omit BusyBox and the shell. Use `docker logs <container>` and `docker exec <container> node --version` for diagnostics. Custom commands must invoke an executable directly.

```text
capitaine/codex-usage-dashboard:1.8.5
capitaine/codex-usage-dashboard:latest
capitaine/codex-usage-dashboard:1.8.5-agent
capitaine/codex-usage-dashboard:agent
```

The 1.0.2 release is also mirrored at `ghcr.io/capisoft-lib/codex-usage-dashboard:1.0.2`.

On Windows PowerShell:

```powershell
$codexData = Join-Path $env:USERPROFILE ".codex"
$image = "capitaine/codex-usage-dashboard:latest"

docker pull $image
docker volume create codex-usage-dashboard-storage
docker run -d `
  --name codex-usage-dashboard `
  --restart unless-stopped `
  --init `
  --read-only `
  --security-opt no-new-privileges:true `
  --cap-drop ALL `
  --pids-limit 128 `
  -p 127.0.0.1:4317:4317 `
  --mount "type=bind,source=$codexData\sessions,target=/codex-data/sessions,readonly" `
  --mount "type=bind,source=$codexData\archived_sessions,target=/codex-data/archived_sessions,readonly" `
  --mount "type=bind,source=$codexData\session_index.jsonl,target=/codex-data/session_index.jsonl,readonly" `
  --mount "type=volume,source=codex-usage-dashboard-storage,target=/app-cache" `
  --tmpfs /tmp `
  $image
```

On macOS or Linux:

```bash
IMAGE="capitaine/codex-usage-dashboard:latest"

docker pull "$IMAGE"
docker volume create codex-usage-dashboard-storage
docker run -d \
  --name codex-usage-dashboard \
  --restart unless-stopped \
  --init \
  --read-only \
  --security-opt no-new-privileges:true \
  --cap-drop ALL \
  --pids-limit 128 \
  -p 127.0.0.1:4317:4317 \
  --mount "type=bind,source=$HOME/.codex/sessions,target=/codex-data/sessions,readonly" \
  --mount "type=bind,source=$HOME/.codex/archived_sessions,target=/codex-data/archived_sessions,readonly" \
  --mount "type=bind,source=$HOME/.codex/session_index.jsonl,target=/codex-data/session_index.jsonl,readonly" \
  --mount "type=volume,source=codex-usage-dashboard-storage,target=/app-cache" \
  --tmpfs /tmp \
  "$IMAGE"
```

Then open [http://127.0.0.1:4317](http://127.0.0.1:4317).

```bash
docker logs -f codex-usage-dashboard
docker stop codex-usage-dashboard
```

### Build from source with Compose

Copy `.env.example` to `.env`, then set `CODEX_DATA_PATH` to the absolute path of the local `.codex` directory.

Windows:

```powershell
Copy-Item .env.example .env
# Set CODEX_DATA_PATH=C:/Users/your-name/.codex in .env
docker compose up -d --build
```

macOS or Linux:

```bash
cp .env.example .env
# Set CODEX_DATA_PATH=/home/your-name/.codex in .env
docker compose up -d --build
```

The following sources must exist before Compose starts:

```text
$CODEX_DATA_PATH/sessions/
$CODEX_DATA_PATH/archived_sessions/
$CODEX_DATA_PATH/session_index.jsonl
```

Compose deliberately refuses to create missing host paths. `docker compose down` keeps the named storage volume; avoid `docker compose down -v` unless you intend to delete the cached analysis and agent identity.

## Add a reporting agent to a machine

An agent can be added to any Windows, macOS, or Linux computer that runs Codex and can run Node.js or Docker. Each machine remains authoritative for its own logs: it analyzes locally, removes disallowed fields, signs the result with an Ed25519 key created on that machine, and pushes the minimized snapshot to the hub.

For a complete installation procedure, including Node.js and Docker operation, verification, updates, revocation, and recovery, read [Install a reporting agent](docs/reporting-agent.md). Windows laptops should use the official [Task Scheduler supervisor](docs/windows-agent.md) for sleep/resume recovery and automatic restart.

### 1. Create an association command

For a Sites hub, sign in with ChatGPT, open `/admin`, and select **Add a machine**. The page generates a ready-to-copy command containing the public ingress address and a code that expires after ten minutes and can be used once.

For a self-hosted hub, create the same code through its administration endpoint as described below.

### 2. Associate and start the machine

From the checked-out project folder on the new machine, run the command copied from `/admin`:

```bash
npm run start:agent -- --hub-url "https://your-mesh-ingress.example" --associate "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-0000-1111"
```

The first successful synchronization persists the non-secret ingress address and the machine's private Ed25519 identity in `.cache/mesh-agent.json`. Later starts need only `npm run start:agent`; neither the one-time code nor any shared infrastructure token remains configured.

Optional but recommended settings are:

```text
MESH_NODE_ALIAS=Office PC
MESH_AGENT_STATE_PATH=.cache/mesh-agent.json
MESH_PROJECT_MODE=hash
MESH_INCLUDE_TITLES=false
```

For a private Sites hub, `MESH_HUB_URL` is the dedicated public Mesh ingress, not the private Site. Reporting machines never receive a Site bypass credential.

### 3. Choose GUI or headless operation

To run the local GUI and the reporting agent together:

```bash
npm start
```

Because the persistent association is present, the GUI exposes both **Local** and **Centralized** sources. The browser requests centralized data through its local server; the enrolled agent signs that read request and the hub returns only the current owner's aggregate.

To report without serving a GUI:

```bash
npm run start:agent
```

The headless process uses the same incremental collector but opens no HTTP port. The Dockerfile also exposes a dedicated target:

```bash
docker build --target agent -t codex-usage-agent .
```

Run it with the same three read-only Codex mounts, the `/app-cache` volume, and the `MESH_*` environment variables used by the dashboard container. Keep `MESH_AGENT_STATE_PATH` persistent: it contains the machine's private signing key and enrollment identity. Remove `MESH_ENROLLMENT_CODE` after the first successful enrollment.

## OpenAI Sites as the central dashboard

[OpenAI Sites](https://learn.chatgpt.com/docs/sites) can build, host, refine, and share web applications from ChatGPT. Sites is currently documented as a public beta; availability and limits depend on plan, region, and workspace settings. Site management happens in ChatGPT on the web or desktop, rather than from the standalone Codex CLI or IDE extension.

You do not install this Site *inside* Codex. Open this repository in the desktop app and give the deployment request directly to Codex in a conversation where Sites is available. Mentioning `@Sites` starts that workflow explicitly. ChatGPT on the web can then manage the existing Site; a web conversation can update source only when that source is available to it. The detailed procedure is in [Deploy the central dashboard with OpenAI Sites](docs/sites-deployment.md).

For a first deployment or an update, give Codex this request first:

```text
@Sites Prepare the Sites application in sites-hub/. If the ignored
sites-hub/.openai/hosting.json exists, reuse only that linked Site. Otherwise,
create a new private Site in my account with access limited to me. Never commit
the project ID or production URL. Run the relevant tests and build, then save a
new version without deploying it. Show me the result before changing access,
secrets, or production.
```

After reviewing the saved version, ask:

```text
Deploy the approved saved version. Keep the current access policy, database
binding, and runtime settings unchanged, then give me the production URL and
deployment status.
```

Saving and deploying are deliberately separate: every Sites deployment URL is a production URL. If immediate publication is intended, Codex can perform both operations in one request, but the two-step prompt above is the safer default.

This repository's Sites application lives in `sites-hub/`. It provides:

- the same generated dashboard UI as the local server and Docker image;
- ChatGPT identity for browser visitors;
- an `/admin` page for one-time enrollment codes, machine status, and revocation;
- D1 storage for owners, enrollments, machines, sanitized snapshots, and quota history;
- signed endpoints for enrollment, ingestion, and owner-scoped reads;
- a separate stateless public ingress that keeps private-Site authorization server-side.

The repository contains no production project ID or private Site URL. Every
user creates their own private Site, D1 database, ingress configuration, and
server-side upstream secret. Do not share deployment files between users. This
keeps deployments as separate data silos, while authenticated Mesh reads are
also scoped to the owning Site user.

The local GUI and the Site are separate deployments, but both use the bundle generated from root `public/`. `npm run build:ui` writes a deterministic bundle and SHA-256 manifest under `dist/dashboard/`; a Sites build regenerates and copies that exact bundle. Do not edit generated dashboard copies.

### Prepare and verify the Site

```bash
cd sites-hub
npm install
npm test
npm run lint
```

Run `npm run db:generate` only after changing the D1 schema, then review the
generated migration before deployment. The committed
`sites-hub/.openai/hosting.example.json` declares the `DB` binding shape. The
ignored `hosting.json` links only the local checkout to that user's private Site
and must never contain secrets.

### Publish with Sites

Use the Sites workflow in ChatGPT desktop or web to open the existing project, save a version, and deploy it. The official documentation separates saving a version from deployment and notes that every deployment URL is a production URL, so verify the saved version before publishing.

In the Sites settings:

1. bind the D1 database declared as `DB` and apply the checked-in migrations;
2. configure any secret or environment value in Sites settings, not in `.openai/hosting.json`;
3. keep access private and limited to the deploying user's account unless other trusted users are deliberately authorized;
4. deploy `mesh-ingress/` and store the Site bypass value only as its encrypted `SITES_UPSTREAM_AUTH_TOKEN` server-side secret;
5. configure machines with the public ingress URL and a one-time enrollment code only.

After deployment, sign in to `/admin`, create a one-time code, enroll each machine, and use `/dashboard/index.html` for the aggregate. Keep Sites and reporting agents on compatible Mesh protocol versions when deploying schema or protocol changes.

## Self-hosted central hub

Sites is optional. A local or private-network hub can use the same root server in `hub` mode.

Create a long random administrator token in a non-versioned environment and start it:

```powershell
$env:MESH_ADMIN_TOKEN = '<long-random-secret>'
docker compose -f compose.mesh-hub.yaml up -d --build
```

Create a ten-minute enrollment code:

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:4318/api/mesh/enrollments `
  -Headers @{ Authorization = "Bearer $env:MESH_ADMIN_TOKEN" }
```

Configure each machine with:

```text
MESH_HUB_URL=http://private-hub-address:4318
MESH_ENROLLMENT_CODE=AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-0000-1111
```

If the hub is reachable outside a trusted private network, place it behind HTTPS and protect its browser interface. Mesh requests remain protected by signatures, timestamps, monotonic sequence numbers, and node revocation.

## Mesh privacy model

The default transmitted snapshot contains counters, tokens, models, timestamps, duration, state, a machine name or explicit alias, and minimized project identity. A canonical GitHub URL already present in session metadata may identify the same project across machines; credentials and query parameters are removed. Otherwise, the working path is hashed by default.

The agent never sends:

- `auth.json` or any OpenAI/Codex credential;
- raw JSONL logs;
- prompts, responses, reasoning, tool output, or commands;
- file contents, secrets, usernames, or full working paths in the default mode.

Additional guarantees:

- `MESH_PROJECT_MODE=hash` is the default; `basename` and `full` are explicit, more revealing choices;
- `MESH_INCLUDE_TITLES=false` removes conversation titles by default;
- the hub is push-only and cannot browse the machine or request extra fields;
- revoking a node immediately blocks future uploads and signed reads;
- sequence numbers prevent replay and duplicate processing from the same node;
- quota is account-level: the hub keeps the newest observation and never adds percentages from multiple machines.

## Shared UI and API contract

`public/` is the only editable browser UI source. The local server, dashboard container, self-hosted hub, and Sites adapter all implement the same versioned contract:

- `GET /api/capabilities` describes runtime, available sources, default source, and refresh support;
- `GET /api/usage?source=local|centralized` returns the public usage snapshot.

The browser maintains separate Local and Centralized caches. The local view is not replaced by enrolling a machine.

While the dashboard tab is visible, it checks for updated data every 15 seconds in both modes and refreshes immediately when you return to the tab. Failed requests retry automatically, including after a failed first load. This reads the latest available snapshot; source collection and Mesh synchronization still follow the agent's configured interval (`REFRESH_INTERVAL_MS`, 60 seconds by default).

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Interface used by the local HTTP server. |
| `PORT` | `4317` | Local dashboard port. |
| `CODEX_HOME` | `$HOME/.codex` | Codex data directory. |
| `CODEX_SESSIONS_PATH` | `$CODEX_HOME/sessions` | Explicit session directory, used by scoped Docker mode. |
| `CODEX_ARCHIVED_SESSIONS_PATH` | `$CODEX_HOME/archived_sessions` | Explicit archived-session directory. |
| `CODEX_SESSION_INDEX_PATH` | `$CODEX_HOME/session_index.jsonl` | Explicit conversation-title index. |
| `REFRESH_INTERVAL_MS` | `60000` | Source reindex interval in milliseconds, minimum 1000. |
| `SNAPSHOT_PATH` | `.cache/usage-snapshot.json` | Legacy import source; SQLite defaults to this path plus `.sqlite`. Empty uses in-memory SQLite unless `USAGE_DATABASE_PATH` is set. |
| `USAGE_DATABASE_PATH` | `${SNAPSHOT_PATH}.sqlite` | Optional embedded SQLite path; use a persistent Docker volume. |
| `MESH_HUB_PATH` | `.cache/mesh-hub.json` | Legacy hub import source; SQLite defaults to this path plus `.sqlite`. |
| `MESH_DATABASE_PATH` | `${MESH_HUB_PATH}.sqlite` | Optional embedded SQLite path for self-hosted hubs. |
| `DASHBOARD_ASSETS_PATH` | `dist/dashboard` | Generated UI bundle served locally. |
| `DASHBOARD_MODE` | `local` | `local` analyzes this machine; `hub` accepts and aggregates Mesh snapshots. |
| `MESH_HUB_URL` | empty | Enables the outbound reporting agent and Centralized source. |
| `MESH_NODE_ALIAS` | system machine name | Optional display-name override. |
| `MESH_ENROLLMENT_CODE` | empty | One-time code required only for initial enrollment. |
| `MESH_AGENT_STATE_PATH` | `.cache/mesh-agent.json` | Persistent enrollment identity and private key. |
| `MESH_BATCH_SIZE` | `25` (`100` in Compose) | Maximum minimized sessions per request. |
| `MESH_PROJECT_MODE` | `hash` | Project privacy mode: `hash`, `basename`, or `full`. |
| `MESH_INCLUDE_TITLES` | `false` | Explicitly allow sanitized conversation titles. |

Windows PowerShell example:

```powershell
$env:PORT = "8080"
$env:CODEX_HOME = "D:\CodexData"
npm start
```

macOS/Linux example:

```bash
PORT=8080 CODEX_HOME=/path/to/.codex npm start
```

## Pricing and weekly quota estimates

The dashboard derives two separate estimates from locally observed model calls. It does not require an API key or actual API billing data.

- **Codex credits** use the published ChatGPT Codex rate card. Each call inherits its recorded service tier, and known Fast/Priority calls receive the documented credit multiplier.
- **API-equivalent cost** estimates what the same calls would have cost through the API. Standard prices, published API Fast rates, and long-context adjustments are applied independently from ChatGPT credit multipliers.
- Both estimates select the rate applicable at each call's original timestamp from a shared, versioned catalog. Later price cuts do not reduce earlier consumption; late imports retain their historical rate.
- GPT-6.3 Astra pricing starts on December 11, 2026. Per million input, cached input and output tokens, the Standard rates are $8 / $0.40 / $40 for the API and 200 / 10 / 1,000 for Codex credits. The API estimate includes Fast, Batch, long context and observed 30-minute cache writes.
- GPT-6 Astra, Sol, Luna and GPT-6.1 Sol and Terra are supported with distinct model IDs, dated rates and API long-context rules. Fast uses 2x purchased credits and 2.5x included-subscription weighting. Astra and Sol 6.1 Ultrafast use 6x API/credits and 8x quota weighting, with independent dated availability. Historical speed factors before September 30 are explicitly reconstructed. Supported Batch/Flex API cards use a 50% discount from the October 9 observation; unsupported tiers remain unrated.
- Unknown models, dates outside documented coverage and unsupported tiers remain visibly unrated and are excluded from totals. A reference API price is available only in explicitly selected custom simulation.
- The pricing dialog includes historical/current/custom modes, sourced rate history, catalog verification status and an export of the applied calculation. Legacy custom browser prices are preserved for custom simulation.

See [Dated pricing research and maintenance](docs/pricing-history.md) for the August 2025–December 2026 research ledger, evidence gaps, UTC day-boundary convention and update procedure. Historical Codex credit coverage begins at the documented observation on August 11, 2026.

Weekly quota history is reconstructed only from observed 10,080-minute rate-limit windows. Reset timestamps within five minutes are grouped. If a free or early reset starts a new quota before the previous nominal reset, the new start becomes the previous period's effective end.

Each historical period displays the plan code observed at that time, hourly activity bars, and cumulative usage through its effective end. Capacity is calibrated from rated credits and the peak observed quota percentage; it is an estimate, not an official plan allowance, and no plan-specific capacity is invented. The current-period chart compares two projections anchored at the latest quota percentage: the average quota pace since this window started, and the arithmetic average of estimated subscription credits over the available history within the last 30 days. Historical credits are converted to quota percentage using an estimated capacity, not an official allowance. The chart reports the span since the first recorded call; missing collection periods cannot be distinguished from inactivity. If credits are not fully rated, it instead averages usable measured quota intervals within the last 30 days and reports their total coverage, excluding outages and saturated readings. The target-date markers use the current-window pace.

Pricing references: [ChatGPT Codex plans and credits](https://learn.chatgpt.com/docs/pricing), [Codex Fast multipliers](https://learn.chatgpt.com/docs/agent-configuration/speed), [API pricing](https://developers.openai.com/api/docs/pricing), and [API Fast mode](https://developers.openai.com/api/docs/guides/fast-mode).

The main dollar amount is theoretical API-equivalent cost, not a bill or the subscription price. Observed cache writes are included with their dated rates. Tool fees and unobserved charges remain excluded. Analyzer v8 preserves optional cache-write counters; deploy the receiving hub before updating reporting agents.

Project rows and Conversations show estimated subscription cost alongside the API equivalent. Set your monthly amount and billing renewal day in Settings → Costs, where you can also turn either price display on or off. In Conversations, click either price heading to sort all matching conversations before pagination. A second click reverses the order. The sort uses unrounded amounts and keeps unavailable prices last. Only relative plan weights are needed for subscription sorting. The estimate divides each monthly fee across the tokens recorded in that billing cycle, including calls made after a reset. The date selection shows the matching usage and the current cycle remains provisional.

## Privacy and security

- The local server listens on `127.0.0.1` by default.
- Session files are opened read-only.
- The dashboard never needs an OpenAI API credential and never reads `auth.json`.
- Docker mounts only the two session directories and title index, not the `.codex` root.
- Browser API responses use an explicit allowlist and exclude analyzer paths, modification times, parse details, message text, and file contents.
- There is no analytics, telemetry, external font, or CDN asset.
- In local-only mode, no Codex usage data leaves the machine.
- In Mesh mode, only the documented minimized snapshot is sent to the explicitly configured hub.

Do not change `HOST` to `0.0.0.0` unless you intend to expose the local dashboard and its metadata to other reachable devices. Protect `MESH_AGENT_STATE_PATH` and administrator tokens as secrets. A reporting machine must never hold the private Site's bypass credential.

## Data sources and limitations

The dashboard reads:

```text
$CODEX_HOME/sessions/
$CODEX_HOME/archived_sessions/
$CODEX_HOME/session_index.jsonl
```

Codex session logs are an internal format and may change. Malformed or partially written JSONL lines are ignored so an active session does not break the dashboard.

A user turn can trigger multiple model calls, especially when tools are used. Input usage may include instructions, repository context, prior messages, and tool results—not only text typed by the user.

## Development

Root application:

```bash
npm run build
npm test
npm run check
```

Sites application:

```bash
cd sites-hub
npm test
npm run lint
```

The root runtime uses Node.js built-ins and browser-native HTML, CSS, and JavaScript. The Sites adapter uses React/vinext and D1.

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting changes, especially the privacy requirements for fixtures, logs, and local Codex data.

## Donate

If you like this project and want to support its ongoing development, you can [buy me a coffee](https://buymeacoffee.com/capitaine). Donations are entirely optional; the dashboard remains free and open source.

## Independence, branding, and license

Local Usage is an independent free-software project and is not affiliated with, endorsed by, or sponsored by OpenAI. “Codex” and “OpenAI” describe compatibility; their trademarks remain the property of their respective owners. The project does not include OpenAI logo artwork.

The complete project, including its original icon and documentation, is free software licensed under [GNU AGPL version 3 or any later version](LICENSE). Modified distributed versions remain under the same license, and a modified version used through a computer network must offer its corresponding source code to its users.

Copyright © 2026 capisoft-lib and contributors.

## Project structure

```text
public/                  Editable source for the shared browser interface
dist/dashboard/          Generated UI bundle for local, Docker, and Sites builds
docs/                    Sites deployment and reporting-agent guides
mesh-ingress/             Stateless public gateway for signed machine traffic
scripts/                 Deterministic UI build and synchronization tools
src/analyzer.mjs         Read-only Codex session parser
src/usage-collector.mjs  Reusable local collector and optional Mesh sender
src/public-usage.mjs     Browser API privacy boundary and allowlist
src/mesh-*.mjs           Signing, privacy, agent, protocol, and self-hosted storage
agent.mjs                Headless reporting-agent entrypoint
server.mjs               Local dashboard and self-hosted hub HTTP adapter
sites-hub/               Authenticated OpenAI Sites adapter and D1 aggregation
test/                    Parser, UI, pricing, privacy, and Mesh regression tests
start-dashboard.*        Direct Windows/macOS/Linux launchers
```

## Troubleshooting

### The dashboard shows no sessions

Confirm that `CODEX_HOME` contains `sessions` or `archived_sessions`, then restart. For Docker, also confirm that all three scoped sources exist below `CODEX_DATA_PATH`.

### The Centralized selector is unavailable

The local server only advertises Centralized mode after `MESH_HUB_URL` is configured and the machine has valid persistent enrollment state. Provide a fresh one-time code for initial enrollment, then keep the state file and remove the code.

### The public Mesh ingress rejects the agent

Confirm that `MESH_HUB_URL` is the ingress origin and that `/healthz` returns HTTP 200. Do not give the Site bypass token to the machine. Follow the [Mesh ingress guide](docs/mesh-ingress.md) to verify server-side configuration.

### A model uses the reference price

Open the pricing dialog with the `$` button, choose **Custom simulation**, and enter that model's input, cached-input, and output prices per million tokens. Historical mode always uses the dated official catalog; custom rates do not rewrite it.

### Port 4317 is already in use

```bash
PORT=8080 npm start
```

PowerShell:

```powershell
$env:PORT = "8080"
npm start
```


### Custom project groups

Open **Projects → Project groups** (also available from Settings) to combine two or more projects under a custom name. Edit a group to rename it or change its members; **Ungroup** restores the original projects. Groups affect project totals, model breakdowns and conversation labels without modifying source sessions. The editor lists projects across all dates. Each project can belong to one custom group. Preferences are saved in this browser only and are not synchronized between browsers or devices.

Exact-name duplicates with a single matching GitHub repository are automatically combined by default. Expand **Automatic grouping options** on the grouping page to inspect the matches or disable this browser preference. Ambiguous repositories and explicit manual memberships are never combined automatically.
